import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { premissas as p, producoes, produtos } from "@/data/seed";
import { calcPedido, custoPorKg, custoPorcao, custoProducao, lucroCanal, precoMinimo } from "./calc";
import { corMargem, difereMuito, grupos, linhaPreco, realPorProduto } from "./precificacao";
import { planilhaXlsx } from "./xlsx";
import type { Pedido } from "./types";

const custoKg = custoPorKg(custoProducao(producoes[0], p), producoes[0].rendimentoG);
const prod = (id: string) => produtos.find((x) => x.id === id)!;

describe("tabela de preços", () => {
  it("dá o mesmo que Custo e preço para todos os produtos e canais", () => {
    for (const x of produtos) {
      const l = linhaPreco(x, custoKg, p);
      const c = custoPorcao(x, custoKg, p.maoDeObraKg.valor);
      expect(l.custo).toEqual(c);
      for (const [k, preco] of [["whatsapp", x.precoWhatsapp], ["ifood", x.precoIfood], ["food99", x.precoIfood]] as const) {
        expect(l.canais[k]).toMatchObject({ preco, ...lucroCanal(preco, c.total, k, p), minimo: precoMinimo(c.total, k, p) });
      }
    }
  });

  it("individual: 16,77 de custo; 99Food com a taxa food99TaxaBp sobre o preço do iFood", () => {
    const l = linhaPreco(prod("feijoada-individual"), custoKg, p);
    expect(l.custo.total).toBe(1677);
    expect(l.canais.whatsapp).toMatchObject({ preco: 3990, taxas: 0, lucro: 2313 });
    expect(l.canais.ifood).toMatchObject({ preco: 4490, taxas: 682, lucro: 2131 });
    expect(l.canais.food99).toMatchObject({ preco: 4490, taxas: Math.round((4490 * p.food99TaxaBp.valor) / 10000), lucro: 4490 - 1405 - 1677, minimo: 3443 });
  });

  it("vende no canal: bolinho sem preço do iFood fica fora do iFood e da 99", () => {
    const l = linhaPreco(prod("bolinho-feijoada"), custoKg, p);
    expect([l.canais.whatsapp.vende, l.canais.ifood.vende, l.canais.food99.vende]).toEqual([true, false, false]);
  });

  it("agrupa por categoria, só os ativos, na ordem do cardápio", () => {
    expect(grupos(produtos).map((g) => g.nome)).toEqual(["Feijoada completa", "Feijoada simples", "Petiscos", "Adicionais", "Bebidas"]);
    expect(grupos([{ ...prod("coca-lata"), ativoWhatsapp: false, ativoIfood: false, ativoSite: false }])).toEqual([]);
  });

  it("cor da margem: verde na meta, amarelo até 5 pontos abaixo, vermelho abaixo ou com prejuízo", () => {
    expect(corMargem(0.2, 100, 2000)).toBe("ok");
    expect(corMargem(0.1501, 100, 2000)).toBe("perto");
    expect(corMargem(0.15, 100, 2000)).toBe("perto");
    expect(corMargem(0.1499, 100, 2000)).toBe("abaixo");
    expect(corMargem(0.5, -1, 2000)).toBe("abaixo");
  });
});

describe("previsto × real", () => {
  const item = (id: string, qtd: number, preco: number, custo: number, o = {}) => ({ produtoId: id, nome: id, categoria: "feijoada" as const, qtd, preco, custo, maoDeObra: 0, pesoG: 0, embalagem: 500, ...o });
  const base = { status: "entregue", taxaEntrega: 500, custoEntrega: 300, desconto: { tipo: "valor", informado: 0, motivo: "" }, pagamento: "pix", taxas: { comissaoBp: 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 } };

  it("divide desconto, taxas e marketing pelo valor de cada item; entrega e presente ficam de fora", () => {
    const ped = { ...base, canal: "ifood", pagamento: "ifood_online", marketingApp: 300, desconto: { tipo: "valor", informado: 1000, motivo: "" }, taxas: { comissaoBp: 1200, onlineBp: 0, base: "liquido", pagamentoBp: 0 },
      itens: [item("feijoada-2", 1, 8000, 3000), item("coca-lata", 2, 1000, 400), item("feijoada-individual", 1, 0, 1677, { brinde: true })] } as unknown as Pedido;
    const t = calcPedido(ped);
    const deduz = t.desconto + t.taxasIfood + t.taxaPagamento + t.marketing;
    const r = realPorProduto([ped, { ...ped, status: "cancelado" } as Pedido]);
    expect(r.get("feijoada-2|ifood")!.lucro).toBeCloseTo(8000 - (deduz * 8000) / 10000 - 3000);
    expect(r.get("coca-lata|ifood")).toMatchObject({ qtd: 2 });
    expect(r.has("feijoada-individual|ifood")).toBe(false);
    expect(r.size).toBe(2);
  });

  it("site entra junto com WhatsApp; sem pote tira a embalagem do custo", () => {
    const r = realPorProduto([{ ...base, canal: "site", semPote: true, itens: [item("feijoada-2", 1, 7490, 3000)] } as unknown as Pedido]);
    expect(r.get("feijoada-2|whatsapp")).toEqual({ qtd: 1, lucro: 7490 - 2500 });
  });

  it("destaca diferença acima de 10% do previsto", () => {
    expect(difereMuito(2000, 2199)).toBe(false);
    expect(difereMuito(2000, 1799)).toBe(true);
    expect(difereMuito(-1000, -1200)).toBe(true);
  });
});

describe("planilha .xlsx", () => {
  it("tem uma aba por tabela, com texto e número; número infinito fica vazio", () => {
    const z = unzipSync(planilhaXlsx([{ nome: "Preços", linhas: [["Produto", "Preço"], ["Pra 2 & cia", 74.9], ["Sem mínimo", Infinity]] }, { nome: "Insumos", linhas: [["Item"]] }]));
    expect(Object.keys(z)).toEqual(expect.arrayContaining(["xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "[Content_Types].xml"]));
    expect(strFromU8(z["xl/workbook.xml"])).toContain('name="Preços"');
    const s1 = strFromU8(z["xl/worksheets/sheet1.xml"]);
    expect(s1).toContain('<c r="B2"><v>74.9</v></c>');
    expect(s1).toContain("Pra 2 &amp; cia");
    expect(s1).not.toContain("Infinity");
  });
});
