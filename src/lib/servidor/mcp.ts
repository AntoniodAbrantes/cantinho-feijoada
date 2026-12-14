// Ferramentas do servidor MCP (/api/mcp): o Claude lê e mexe nos dados com o Firebase Admin.
// Listagens mostram só nome e bairro do cliente: telefone e endereço nunca saem daqui.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { adminDb } from "./admin";
import { chaveConfere } from "./cozinha";
import { limitarPorHora } from "./pedido";
import { calcPedido } from "../calc";
import { FIDELIDADE_PADRAO, cartao, normalizarTelefone } from "../fidelidade";
import { diaLocal, fimDeSemana, horaLocal, somaDias } from "../format";
import { CANAIS, NOME_CANAL, campoPreco, centavos, compraDuplicada, diaValido, intervalo, itensDaCompra, normalizar, paginar, reais } from "../mcp";
import { premissasComPadrao } from "../meta";
import { CATEGORIAS_COMPRA } from "../nota";
import { pagamentoDe, ehEncomenda } from "../pagamento";
import { porCanal, resumo } from "../painel";
import { panela } from "../pedido";
import { PRESETS, tempoValido } from "../tempo";
import { ehApp, type AjusteSelo, type CategoriaCompra, type Compra, type ConfigFidelidade, type Embalagem, type ModoTempo, type Movimento, type Pedido, type Premissas, type Producao, type Produto, type TempoEntrega } from "../types";

// Dois tokens: MCP_TOKEN só lê; MCP_TOKEN_ESCRITA lê e escreve. Os dois iguais não valem como escrita.
export type Nivel = "leitura" | "escrita";
export function nivelDoToken(token: unknown, leitura = process.env.MCP_TOKEN, escrita = process.env.MCP_TOKEN_ESCRITA): Nivel | null {
  if (escrita && escrita !== leitura && chaveConfere(token, escrita)) return "escrita";
  return chaveConfere(token, leitura) ? "leitura" : null;
}

// shortcut: limite chutado pro uso de uma pessoa conversando com o Claude.
export const LIMITE_ESCRITAS_HORA = 30;

// Quem chamou: o MCP só tem o token, então fica a origem da chamada.
export interface Quem {
  via: "header" | "url";
  ip: string;
  agente: string;
}

const lista = <T>(s: FirebaseFirestore.QuerySnapshot) => s.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
const json = (d: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(d) }] });
const LEITURA = { readOnlyHint: true, openWorldHint: false };
const POR_PAGINA = 100;

const dia = z.string().refine(diaValido, "Data no formato aaaa-mm-dd.");
const periodo = z.string().describe("hoje, ontem, fim_de_semana, fim_de_semana_passado, mes, mes_passado, aaaa-mm, aaaa-mm-dd ou aaaa-mm-dd:aaaa-mm-dd");
const canal = z.enum(Object.keys(CANAIS) as [keyof typeof CANAIS, ...(keyof typeof CANAIS)[]]);

const pedidosEntre = async (de: string, ate: string) =>
  lista<Pedido>(await adminDb().collection("pedidos").where("dia", ">=", de).where("dia", "<=", ate).orderBy("dia").get());

// Pedido pra listagem: sem telefone, endereço, pino nem rastreio.
function pedidoPublico(p: Pedido) {
  const t = calcPedido(p);
  return {
    id: p.id,
    numero: p.numero,
    dia: p.dia,
    hora: horaLocal(p.criadoEm),
    canal: NOME_CANAL[p.canal],
    status: p.status,
    cliente: p.cliente,
    bairro: p.bairro,
    itens: p.itens.map((i) => ({ qtd: i.qtd, nome: i.nome, preco: reais(i.preco) })),
    desconto: reais(t.desconto),
    taxaEntrega: reais(p.taxaEntrega),
    total: reais(t.cobrado),
    pagamento: p.pagamento,
    obs: p.obs || undefined,
  };
}

// Escrita + log no mesmo lote: ou grava os dois, ou nenhum. Antes, o limite de escritas por hora.
async function gravar(quem: Quem, ferramenta: string, args: unknown, mudar: (b: FirebaseFirestore.WriteBatch) => object) {
  await limitarPorHora("mcp-escrita", LIMITE_ESCRITAS_HORA, `Limite de ${LIMITE_ESCRITAS_HORA} escritas por hora pelo MCP. Tenta de novo mais tarde.`);
  const db = adminDb();
  const b = db.batch();
  const mudanca = mudar(b);
  const em = Date.now();
  b.set(db.collection("mcp_logs").doc(), { em, dia: diaLocal(em), hora: horaLocal(em), ferramenta, args, ...mudanca, quem: { ...quem, nome: "Claude (MCP)" } });
  await b.commit();
}

export function registrarFerramentas(server: McpServer, quem: Quem, nivel: Nivel) {
  server.registerTool(
    "listar_pedidos",
    {
      title: "Listar pedidos",
      description: `Pedidos entre duas datas (dia da entrega), do mais antigo pro mais novo, ${POR_PAGINA} por página. Valores em reais. Cliente aparece só com nome e bairro.`,
      inputSchema: z.object({
        data_inicio: dia,
        data_fim: dia,
        canal: canal.optional().describe("site, whatsapp, ifood ou 99; vazio = todos"),
        pagina: z.number().int().min(1).default(1).describe("1 em diante; a resposta diz quantas páginas tem"),
      }),
      annotations: LEITURA,
    },
    async ({ data_inicio, data_fim, canal: c, pagina }) => {
      if (data_inicio > data_fim) throw new Error("data_inicio depois de data_fim.");
      const todos = (await pedidosEntre(data_inicio, data_fim)).filter((p) => !c || p.canal === CANAIS[c]);
      const pg = paginar(todos, pagina, POR_PAGINA);
      return json({ total: pg.total, pagina: pg.pagina, paginas: pg.paginas, pedidos: pg.itens.map(pedidoPublico) });
    },
  );

  server.registerTool(
    "resumo_vendas",
    {
      title: "Resumo de vendas",
      description: "Faturamento por canal, nº de pedidos, ticket médio, descontos e potes usados no período. Pedido novo (não aceito) e cancelado não contam. Valores em reais.",
      inputSchema: z.object({ periodo }),
      annotations: LEITURA,
    },
    async ({ periodo: p }) => {
      const [de, ate] = intervalo(p, diaLocal());
      const db = adminDb();
      const [pedidos, movs, embs] = await Promise.all([
        pedidosEntre(de, ate),
        db.collection("movimentacoes").where("dia", ">=", de).where("dia", "<=", ate).get().then(lista<Movimento>),
        db.collection("embalagens").get().then(lista<Embalagem>),
      ]);
      const linha = (r: ReturnType<typeof resumo>) => ({ pedidos: r.pedidos, faturamento: reais(r.cobrado), ticketMedio: reais(r.ticket), descontos: reais(r.desconto), lucro: reais(r.lucro), feijoadaKg: r.pesoG / 1000 });
      const canais = Object.fromEntries(Object.entries(porCanal(pedidos)).map(([k, r]) => [NOME_CANAL[k as keyof typeof NOME_CANAL], linha(r)]));
      // Potes: o que saiu do estoque pelas vendas (cancelamento devolve).
      const potes = new Map<string, number>();
      for (const m of movs) if (m.tipo === "venda" || m.tipo === "cancelamento") potes.set(m.embalagemId, (potes.get(m.embalagemId) ?? 0) - m.qtd);
      return json({
        de,
        ate,
        total: linha(resumo(pedidos)),
        porCanal: canais,
        potes: [...potes].filter(([, q]) => q).map(([id, qtd]) => ({ pote: embs.find((e) => e.id === id)?.nome ?? id, qtd })),
      });
    },
  );

  server.registerTool(
    "listar_encomendas",
    {
      title: "Listar encomendas",
      description: "Encomendas (pedido lançado antes do dia da entrega), com hora prevista e situação do sinal. pendentes=true: só as que ainda não foram entregues nem canceladas, de hoje em diante.",
      inputSchema: z.object({ pendentes: z.boolean().default(true) }),
      annotations: LEITURA,
    },
    async ({ pendentes }) => {
      const hoje = diaLocal();
      const todos = await pedidosEntre(pendentes ? hoje : somaDias(hoje, -60), "9999-12-31");
      const enc = todos.filter((p) => ehEncomenda(p) && (!pendentes || ["novo", "feito", "saiu"].includes(p.status)));
      return json(
        enc.map((p) => {
          const pg = pagamentoDe(p);
          const prevista = p.agendadoPara ?? p.previsaoEm;
          return {
            ...pedidoPublico(p),
            horaPrevista: prevista ? horaLocal(prevista) : null,
            pagamento: { situacao: pg.status, sinal: reais(p.pagamentos?.sinal?.valor ?? 0), pago: reais(pg.pago), falta: reais(pg.falta) },
          };
        }),
      );
    },
  );

  server.registerTool(
    "listar_compras",
    {
      title: "Listar compras",
      description: "Compras lançadas no período (nota do mercado, embalagem, etc.), com itens e total por categoria. Valores em reais.",
      inputSchema: z.object({ periodo }),
      annotations: LEITURA,
    },
    async ({ periodo: p }) => {
      const [de, ate] = intervalo(p, diaLocal());
      const compras = lista<Compra>(await adminDb().collection("compras").where("data", ">=", de).where("data", "<=", ate).orderBy("data").get());
      const porCategoria: Record<string, number> = {};
      for (const c of compras) porCategoria[c.categoria] = reais(centavos(porCategoria[c.categoria] ?? 0) + c.valor);
      return json({
        de,
        ate,
        total: reais(compras.reduce((s, c) => s + c.valor, 0)),
        porCategoria,
        compras: compras.map((c) => ({ id: c.id, data: c.data, descricao: c.descricao, categoria: c.categoria, valor: reais(c.valor), obs: c.obs || undefined, itens: c.itens?.map((i) => ({ nome: i.nome, qtd: i.qtd, unidade: i.unidade, valor: reais(i.valor) })) })),
      });
    },
  );

  server.registerTool(
    "custo_producao",
    {
      title: "Custo da produção",
      description: "Produção (panela) que vale para o fim de semana: insumos, custo total, custo por kg, quanto já foi vendido e quanto resta. Valores em reais.",
      inputSchema: z.object({ fim_de_semana: dia.optional().describe("Qualquer dia do fim de semana (aaaa-mm-dd); vazio = o atual") }),
      annotations: LEITURA,
    },
    async ({ fim_de_semana }) => {
      const d = fim_de_semana ?? diaLocal();
      const db = adminDb();
      const [producoes, premissas, pedidos] = await Promise.all([
        db.collection("producoes").get().then(lista<Producao>),
        db.doc("config/premissas").get().then((s) => premissasComPadrao(s.data() as Partial<Premissas> | undefined)),
        db.collection("pedidos").where("fimDeSemana", "==", fimDeSemana(d)).get().then(lista<Pedido>),
      ]);
      const pan = panela(producoes, pedidos, premissas, d);
      if (!pan) return json({ fimDeSemana: fimDeSemana(d), producao: null, aviso: "Nenhuma produção lançada até esse fim de semana." });
      const p = pan.producao;
      return json({
        fimDeSemana: fimDeSemana(d),
        producao: p.data,
        insumos: p.insumos.map((i) => ({ nome: i.nome, custo: reais(i.custo) })),
        temperos: reais(premissas.temperos.valor),
        gasEnergia: reais(premissas.gasEnergia.valor),
        custoTotal: reais(pan.custo),
        rendimentoKg: p.rendimentoG / 1000,
        rendimentoEstimado: p.rendimentoEstimativa,
        custoPorKg: reais(Math.round(pan.custoKg)),
        vendidoKg: pan.vendido / 1000,
        restaKg: pan.resta / 1000,
      });
    },
  );

  server.registerTool(
    "clientes_fidelidade",
    {
      title: "Clientes do Selo do Cantinho",
      description: "Progresso de cada cliente no Selo do Cantinho (site e WhatsApp): selos, meta, presentes liberados e qual feijoada ganha. Só nome e bairro do cliente.",
      inputSchema: z.object({}),
      annotations: LEITURA,
    },
    async () => {
      const db = adminDb();
      const [pedidos, produtos, ajustes, cfgS] = await Promise.all([
        db.collection("pedidos").where("telefone", ">", "").get().then(lista<Pedido>),
        db.collection("produtos").get().then(lista<Produto>),
        db.collection("fidelidade").get().then(lista<{ id: string; ajustes?: AjusteSelo[] }>),
        db.doc("config/fidelidade").get(),
      ]);
      const cfg = (cfgS.data() as ConfigFidelidade | undefined) ?? FIDELIDADE_PADRAO;
      // Um cliente por WhatsApp (apps ficam de fora), com nome e bairro do pedido mais recente.
      const porTel = new Map<string, Pedido[]>();
      for (const p of pedidos) {
        if (!p.telefone || ehApp(p.canal)) continue;
        const tel = normalizarTelefone(p.telefone);
        porTel.set(tel, [...(porTel.get(tel) ?? []), p]);
      }
      const clientes = [...porTel].map(([tel, ps]) => {
        const recente = [...ps].sort((a, b) => b.criadoEm - a.criadoEm);
        const c = cartao(ps, ajustes.find((a) => a.id === tel)?.ajustes ?? [], produtos, cfg);
        return { nome: recente.find((p) => p.cliente)?.cliente ?? "(sem nome)", bairro: recente.find((p) => p.bairro)?.bairro ?? "", selos: c.selos, meta: c.meta, presentesLiberados: c.liberados, premio: c.premio?.nome ?? null, aCaminho: c.aCaminho, ultimoPedido: recente[0].dia };
      });
      return json({ ativo: cfg.ativo, meta: cfg.meta, regra: cfg.regra, clientes: clientes.sort((a, b) => b.presentesLiberados - a.presentesLiberados || b.selos - a.selos) });
    },
  );

  // Escritas: só com o token de escrita. Tudo validado antes; cada uma grava em mcp_logs no mesmo lote.
  if (nivel !== "escrita") return;

  const categorias = CATEGORIAS_COMPRA.map((c) => c.v) as [CategoriaCompra, ...CategoriaCompra[]];
  server.registerTool(
    "lancar_compra",
    {
      title: "Lançar compra",
      description: "Lança uma compra no caixa. Valores em reais; a soma dos itens tem que bater com o total (senão nada é gravado). Conferir com o dono antes de chamar.",
      inputSchema: z.object({
        itens: z
          .array(
            z.object({
              nome: z.string().trim().min(1).max(80),
              qtd: z.number().positive().max(1000).describe("kg ou unidades"),
              unidade: z.enum(["kg", "un"]),
              valor: z.number().positive().max(10000).describe("valor total do item, em reais"),
              para: z.string().max(40).optional().describe("produto que usa, ex.: Feijoada, Bolinho"),
            }),
          )
          .min(1)
          .max(60),
        data: dia.refine((d) => d <= diaLocal(), "Data no futuro."),
        total: z.number().positive().max(20000).describe("total pago, em reais"),
        categoria: z.enum(categorias).default("ingredientes"),
        descricao: z.string().trim().max(80).optional().describe("ex.: Atacadão; vazio = nomes dos itens"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const itens = itensDaCompra(args.itens, args.total);
      const agora = Date.now();
      const mesmoDia = lista<Compra>(await adminDb().collection("compras").where("data", "==", args.data).get());
      if (compraDuplicada(mesmoDia, args.data, centavos(args.total), args.categoria, agora))
        throw new Error(`Já tem compra de ${args.categoria} em ${args.data} de R$ ${args.total.toFixed(2)} lançada. Não lancei de novo; se for outra compra, o dono lança pela tela do Caixa.`);
      const compra: Omit<Compra, "id"> = {
        data: args.data,
        descricao: args.descricao || itens.map((i) => i.nome).slice(0, 3).join(", ") + (itens.length > 3 ? "…" : ""),
        categoria: args.categoria,
        valor: centavos(args.total),
        obs: "Lançada pelo Claude (MCP)",
        itens,
        criadoEm: agora,
      };
      const ref = adminDb().collection("compras").doc();
      await gravar(quem, "lancar_compra", args, (b) => {
        b.set(ref, compra);
        return { caminho: ref.path, depois: compra };
      });
      return json({ ok: true, id: ref.id, descricao: compra.descricao, total: args.total });
    },
  );

  server.registerTool(
    "atualizar_preco",
    {
      title: "Atualizar preço",
      description: "Muda o preço de um produto num canal (reais). Site e WhatsApp usam o mesmo preço; iFood e 99 também: mudar um muda o par. Pedidos já lançados não mudam.",
      inputSchema: z.object({ produto: z.string().trim().min(1).describe("id, nome ou nome curto do produto"), canal, preco: z.number().positive().max(1000) }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const produtos = lista<Produto>(await adminDb().collection("produtos").get());
      const q = normalizar(args.produto);
      const achados = produtos.filter((p) => [p.id, p.nome, p.curto].some((x) => normalizar(x ?? "") === q));
      if (achados.length !== 1) {
        const parecidos = produtos.filter((p) => normalizar(p.nome).includes(q)).map((p) => p.nome);
        throw new Error(`${achados.length ? "Mais de um" : "Nenhum"} produto "${args.produto}". ${parecidos.length ? `Parecidos: ${parecidos.join("; ")}` : "Use o nome exato do cardápio."}`);
      }
      const p = achados[0];
      const campo = campoPreco(CANAIS[args.canal]);
      const antes = p[campo];
      const depois = centavos(args.preco);
      const ref = adminDb().doc(`produtos/${p.id}`);
      await gravar(quem, "atualizar_preco", args, (b) => {
        b.update(ref, { [campo]: depois });
        // Mesmo histórico que a tela de produtos grava (opsProduto).
        const precos = { whatsapp: p.precoWhatsapp, ifood: p.precoIfood };
        b.set(ref.collection("historicoPreco").doc(), { em: Date.now(), antes: precos, depois: { ...precos, [campo === "precoWhatsapp" ? "whatsapp" : "ifood"]: depois } });
        return { caminho: ref.path, antes: { [campo]: antes }, depois: { [campo]: depois } };
      });
      return json({ ok: true, produto: p.nome, canais: campo === "precoWhatsapp" ? "Site e WhatsApp" : "iFood e 99", antes: reais(antes), depois: args.preco });
    },
  );

  server.registerTool(
    "atualizar_tempo_entrega",
    {
      title: "Atualizar tempo de entrega",
      description: "Muda o tempo de entrega que o site mostra, na hora (entra no histórico). minutos = mínimo; minutos_max opcional (vazio = igual ao mínimo). Entre 10 e 240.",
      inputSchema: z.object({ minutos: z.number().int(), minutos_max: z.number().int().optional() }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const min = args.minutos;
      const max = args.minutos_max ?? min;
      if (!tempoValido(min, max)) throw new Error("Tempo inválido: mínimo de 10, máximo de 240 minutos, e o máximo não pode ser menor que o mínimo.");
      const modo = (Object.entries(PRESETS).find(([, v]) => v.min === min && v.max === max)?.[0] ?? "personalizado") as ModoTempo;
      const db = adminDb();
      const ref = db.doc("config/tempo");
      const antes = (await ref.get()).data() as TempoEntrega | undefined;
      const em = Date.now();
      const t = { modo, min, max, em };
      await gravar(quem, "atualizar_tempo_entrega", args, (b) => {
        b.set(ref, t);
        b.set(db.collection("tempoHistorico").doc(), { ...t, dia: diaLocal(em), hora: horaLocal(em) });
        return { caminho: ref.path, antes: antes ?? null, depois: t };
      });
      return json({ ok: true, site: min === max ? `${min} min` : `${min}–${max} min`, modo });
    },
  );
}
