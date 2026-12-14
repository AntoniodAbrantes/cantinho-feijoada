// Servidor MCP contra o emulador: npm run test:regras
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as seed from "@/data/seed";

process.env.NEXT_PUBLIC_EMULADOR = "1";
process.env.MCP_TOKEN = "token-leitura-teste";
process.env.MCP_TOKEN_ESCRITA = "token-escrita-teste";
const host = process.env.FIRESTORE_EMULATOR_HOST;
let POST: (r: Request, c: { params: Promise<{ token?: string[] }> }) => Promise<Response>;
let db: FirebaseFirestore.Firestore;

// JSON-RPC pelo caminho /api/mcp/<token>; a resposta vem em SSE ("data: {...}").
async function rpc(token: string, method: string, params: object = {}) {
  const r = await POST(
    new Request(`http://localhost/api/mcp/${token}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    { params: Promise.resolve({ token: [token] }) },
  );
  if (r.status !== 200) return { status: r.status };
  const texto = await r.text();
  const linha = texto.split("\n").find((l) => l.startsWith("data: "));
  return { status: 200, ...JSON.parse(linha ? linha.slice(6) : texto) };
}
const chamar = async (token: string, name: string, args: object) => {
  const r = await rpc(token, "tools/call", { name, arguments: args });
  // Ferramenta que não existe pra esse token volta como erro do protocolo; erro da ferramenta, como isError.
  const erro = !!r.error || !!r.result?.isError;
  return { erro, texto: (r.result?.content?.[0]?.text ?? r.error?.message) as string, dados: erro ? null : JSON.parse(r.result?.content?.[0]?.text ?? "null") };
};
const ESC = "token-escrita-teste";
const LER = "token-leitura-teste";
const semId = (x: { id: string }) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "id"));

beforeAll(async () => {
  if (!host) throw new Error("Rode com o emulador: npm run test:regras");
  ({ POST } = await import("@/app/api/mcp/[[...token]]/route"));
  db = (await import("@/lib/servidor/admin")).adminDb();
});

beforeEach(async () => {
  await fetch(`http://${host}/emulator/v1/projects/demo-cantinho/databases/(default)/documents`, { method: "DELETE" });
  // Premissas sem as chaves novas (como o banco de produção): o MCP completa com o seed.
  const antigas = Object.fromEntries(Object.entries(seed.premissas).filter(([k]) => k !== "parteDiretoBp" && k !== "parte99Bp"));
  const b = db.batch();
  b.set(db.doc("config/premissas"), antigas);
  for (const p of seed.produtos) b.set(db.doc(`produtos/${p.id}`), semId(p));
  for (const p of seed.producoes) b.set(db.doc(`producoes/${p.id}`), semId(p));
  await b.commit();
});

const compra = { itens: [{ nome: "Charque", qtd: 1, unidade: "kg", valor: 46.99 }], data: "2026-12-13", total: 46.99 };

describe("MCP", () => {
  it("sem token ou com token errado: 401", async () => {
    expect((await rpc("errado", "tools/list")).status).toBe(401);
  });

  it("token de leitura não vê nem chama as ferramentas de escrita", async () => {
    const nomes = (await rpc(LER, "tools/list")).result.tools.map((t: { name: string }) => t.name);
    expect(nomes).toEqual(["listar_pedidos", "resumo_vendas", "listar_encomendas", "listar_compras", "custo_producao", "clientes_fidelidade"]);
    expect((await chamar(LER, "lancar_compra", compra)).erro).toBe(true);
    expect((await db.collection("compras").get()).empty).toBe(true);
  });

  it("token de escrita lança compra com log; a mesma compra de novo é recusada", async () => {
    expect((await rpc(ESC, "tools/list")).result.tools).toHaveLength(9);
    const r = await chamar(ESC, "lancar_compra", compra);
    expect(r.erro).toBe(false);
    const [c] = (await db.collection("compras").get()).docs.map((d) => d.data());
    expect(c).toMatchObject({ data: "2026-12-13", valor: 4699, categoria: "ingredientes" });
    expect(typeof c.criadoEm).toBe("number");
    const logs = (await db.collection("mcp_logs").get()).docs.map((d) => d.data());
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ ferramenta: "lancar_compra", quem: { via: "url" } });

    const de = await chamar(ESC, "lancar_compra", compra);
    expect(de.erro).toBe(true);
    expect(de.texto).toMatch(/Não lancei de novo/);
    expect((await db.collection("compras").get()).size).toBe(1);
  });

  it(`passa de 30 escritas na hora: recusa sem gravar`, async () => {
    await db.doc("limites/mcp-escrita").set({ hora: Math.floor(Date.now() / 3_600_000), n: 30 });
    const r = await chamar(ESC, "atualizar_tempo_entrega", { minutos: 50 });
    expect(r.erro).toBe(true);
    expect(r.texto).toMatch(/Limite de 30 escritas/);
    expect((await db.doc("config/tempo").get()).exists).toBe(false);
  });

  it("listar_pedidos pagina de 100 em 100, sem telefone nem endereço", async () => {
    const b = db.batch();
    for (let i = 0; i < 101; i++)
      b.set(db.collection("pedidos").doc(), {
        canal: "site", status: "feito", dia: "2026-12-13", fimDeSemana: "2026-12-11", criadoEm: 1_765_600_000_000 + i, cliente: "Cliente Teste", bairro: "Bairro Teste",
        telefone: "83900000000", endereco: { rua: "Rua Secreta", numero: "1", bairro: "Bairro Teste", complemento: "", referencia: "" }, obs: "", producaoId: "",
        itens: [{ produtoId: "feijoada-2", nome: "Feijoada para 2 pessoas", categoria: "feijoada", qtd: 1, preco: 7490, custo: 3000, maoDeObra: 750, pesoG: 750 }],
        desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, pagamento: "pix", taxas: { comissaoBp: 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 },
      });
    await b.commit();
    const p1 = await chamar(LER, "listar_pedidos", { data_inicio: "2026-12-13", data_fim: "2026-12-13" });
    expect(p1.dados).toMatchObject({ total: 101, pagina: 1, paginas: 2 });
    expect(p1.dados.pedidos).toHaveLength(100);
    const p2 = await chamar(LER, "listar_pedidos", { data_inicio: "2026-12-13", data_fim: "2026-12-13", pagina: 2 });
    expect(p2.dados.pedidos).toHaveLength(1);
    expect(p1.texto + p2.texto).not.toMatch(/83900|Rua Secreta/);
  });

  it("custo_producao funciona com premissas antigas (completa com o seed)", async () => {
    const r = await chamar(LER, "custo_producao", { fim_de_semana: "2026-11-14" });
    expect(r.erro).toBe(false);
    expect(r.dados).toMatchObject({ producao: "2026-11-11", custoTotal: 462.35 });
  });

  it("clientes_fidelidade lê o resumo: nome e bairro, sem telefone", async () => {
    const selos = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`p${i}`, { em: Date.parse("2026-12-10T12:00:00-03:00") + i, g: 400, s: "vale" }]));
    await db.doc("fidelidade/83911112222").set({ selos, nome: "Cliente Teste", bairro: "Bairro Teste" });
    const r = await chamar(LER, "clientes_fidelidade", {});
    expect(r.dados.clientes).toEqual([{ nome: "Cliente Teste", bairro: "Bairro Teste", selos: 5, meta: 5, presentesLiberados: 1, premio: "Feijoada individual", aCaminho: 0, ultimoPedido: "2026-12-10" }]);
    expect(r.texto).not.toMatch(/83911/);
  });
});
