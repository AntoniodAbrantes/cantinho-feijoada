import { describe, expect, it } from "vitest";
import { baixaEstoque, calcPedido, custoFicha, projecao, custoInsumo, custoPorKg, custoProducao, custoPorcao, itemDoProduto, lucroCanal, mensalidadeIfood, precoMinimo, totalProducao } from "./calc";
import { cenarios, compra26nov, diferencaNota, fichaBolinho, premissas as p, producoes, produtos } from "@/data/seed";
import { taxasDoMomento } from "./pedido";
import type { Canal, PedidoBase } from "./types";

const prod = (id: string) => produtos.find((x) => x.id === id)!;
const custoKg = custoPorKg(totalProducao(producoes[0]), producoes[0].rendimentoG);
const taxas = { comissaoBp: 1200, onlineBp: 320, base: "liquido" as const, pagamentoBp: 0 };

describe("custo e preço", () => {
  it("produção de 11/11 fecha com a nota e dá R$ 19,26/kg", () => {
    expect(totalProducao(producoes[0])).toBe(46235);
    expect(Math.round(custoKg)).toBe(1926);
  });

  it("custo de cada insumo sai do preço × usado ÷ pacote", () => {
    for (const i of producoes[0].insumos) expect(custoInsumo(i.precoPago, i.pesoPacoteG, i.usadoG), i.nome).toBe(i.custo);
  });

  it("temperos e gás entram no custo da produção", () => {
    const prem = { ...p, temperos: { ...p.temperos, valor: 1000 }, gasEnergia: { ...p.gasEnergia, valor: 500 } };
    expect(custoProducao(producoes[0], prem)).toBe(46235 + 1500);
  });

  it("individual custa R$ 16,77 (7,71 + 5,06 + 4,00)", () => {
    expect(custoPorcao(prod("feijoada-individual"), custoKg, p.maoDeObraKg.valor)).toEqual({ comida: 771, embalagem: 506, maoDeObra: 400, total: 1677 });
  });

  it("lucro da individual: 23,13 no WhatsApp e 21,31 no iFood", () => {
    expect(lucroCanal(3990, 1677, "whatsapp", p).lucro).toBe(2313);
    const ifood = lucroCanal(4490, 1677, "ifood", p);
    expect(ifood.taxas).toBe(682);
    expect(ifood.lucro).toBe(2131);
  });

  it("preço mínimo por canal", () => {
    expect(precoMinimo(1677, "whatsapp", p)).toBe(2097); // 1677 / 0,80
    expect(precoMinimo(1677, "ifood", p)).toBe(2588); // 1677 / 0,648
    expect(precoMinimo(1677, "food99", p)).toBe(3443); // 1677 / (1 − 0,3129 − 0,20)
  });

  it("99Food: taxa única sobre o preço do iFood", () => {
    const r = lucroCanal(4490, 1677, "food99", p);
    expect(r.taxas).toBe(1405); // 31,29% de 44,90
    expect(r.lucro).toBe(4490 - 1405 - 1677);
    expect(lucroCanal(4490, 1677, "site", p).taxas).toBe(0);
  });

  it("projeção com 99Food: parte e taxa próprias; partes fora de 100% valem na proporção", () => {
    const prem = { ...p, parteDiretoBp: { ...p.parteDiretoBp, valor: 4000 }, parteIfoodBp: { ...p.parteIfoodBp, valor: 4000 }, parte99Bp: { ...p.parte99Bp, valor: 2000 } };
    const x = projecao({ "feijoada-individual": 10 }, produtos, custoKg, prem);
    expect(x.fat99).toBe(Math.round(130 * 0.2 * 4490));
    expect(x.taxas99).toBe(Math.round((x.fat99 * 3129) / 10000));
    const dobro = projecao({ "feijoada-individual": 10 }, produtos, custoKg, { ...prem, parteDiretoBp: { ...prem.parteDiretoBp, valor: 8000 }, parteIfoodBp: { ...prem.parteIfoodBp, valor: 8000 }, parte99Bp: { ...prem.parte99Bp, valor: 4000 } });
    expect(dobro.faturamento).toBe(x.faturamento);
  });

  it("mensalidade do iFood só acima do limite", () => {
    expect(mensalidadeIfood(180000, p)).toBe(0);
    expect(mensalidadeIfood(180001, p)).toBe(11000);
  });
});

describe("pedido", () => {
  const ind = (canal: Canal, qtd = 1) => itemDoProduto(prod("feijoada-individual"), canal, qtd, custoKg, p);
  const ped = (o: Partial<PedidoBase>): PedidoBase => ({
    canal: "whatsapp", itens: [ind("whatsapp", 2)], desconto: { tipo: "valor", informado: 0, motivo: "" },
    taxaEntrega: 800, custoEntrega: 300, pagamento: "pix", taxas, ...o,
  });

  it("desconto em R$", () => {
    const t = calcPedido(ped({ desconto: { tipo: "valor", informado: 500, motivo: "cliente fiel" } }));
    expect(t).toMatchObject({ bruto: 7980, desconto: 500, liquido: 7480, taxasIfood: 0, custo: 3654 });
    expect(t.lucro).toBe(7480 + 800 - 3654);
  });

  it("desconto em % vira R$", () => {
    expect(calcPedido(ped({ desconto: { tipo: "pct", informado: 1000, motivo: "" } })).desconto).toBe(798);
  });

  it("desconto nunca passa do bruto", () => {
    expect(calcPedido(ped({ desconto: { tipo: "valor", informado: 99999, motivo: "" } })).liquido).toBe(0);
  });

  it("iFood com desconto: comissão sobre o líquido, online sobre o cobrado", () => {
    const t = calcPedido(ped({ canal: "ifood", itens: [ind("ifood")], desconto: { tipo: "valor", informado: 490, motivo: "" }, pagamento: "ifood_online" }));
    // líquido 4000; comissão 12% = 480; online 3,2% de 4800 = 154
    expect(t.taxasIfood).toBe(480 + 154);
    expect(t.lucro).toBe(4800 - 634 - (1677 + 300));
  });

  it("99Food usa o preço do iFood e a taxa do 99: 44,90 viram 30,85", () => {
    const t = calcPedido(ped({ canal: "food99", itens: [ind("food99")], taxaEntrega: 0, pagamento: "food99_online", taxas: taxasDoMomento("food99", "food99_online", p) }));
    expect(t.bruto).toBe(4490);
    expect(t.recebido).toBe(3085);
  });

  it("iFood com comissão sobre o bruto", () => {
    const t = calcPedido(ped({ canal: "ifood", itens: [ind("ifood")], desconto: { tipo: "valor", informado: 490, motivo: "" }, pagamento: "dinheiro", taxas: { ...taxas, base: "bruto" } }));
    expect(t.taxasIfood).toBe(539); // 12% de 4490, sem online
  });

  it("WhatsApp não tem taxa do iFood; maquininha incide sobre o cobrado", () => {
    const t = calcPedido(ped({ pagamento: "credito", taxas: { ...taxas, pagamentoBp: 309 } }));
    expect(t.taxasIfood).toBe(0);
    expect(t.taxaPagamento).toBe(271); // 3,09% de 8780 = 271,30
  });

  it("sem pote: a embalagem sai do custo", () => {
    const com = calcPedido(ped({}));
    const sem = calcPedido(ped({ semPote: true }));
    expect(com.custo - sem.custo).toBe(2 * prod("feijoada-individual").embalagem);
    expect(sem.cobrado).toBe(com.cobrado);
  });

  it("pote a mais entra no custo e não no cobrado", () => {
    const com = calcPedido(ped({ poteExtra: { tipo: "500", embalagemId: "pote-500", qtd: 1, custo: 120 } }));
    const sem = calcPedido(ped({}));
    expect(com.custo - sem.custo).toBe(120);
    expect(com.cobrado).toBe(sem.cobrado);
    expect(com.potesExtra).toBe(1);
  });

  it("pote a mais vale junto com \"usou pote? não\"", () => {
    const t = calcPedido(ped({ semPote: true, poteExtra: { tipo: "arroz-250", embalagemId: "pote-250", qtd: 2, custo: 50 } }));
    expect(t.custo).toBe(calcPedido(ped({ semPote: true })).custo + 100);
  });

  it("bolinho: R$ 29,90 no WhatsApp e no site, custo de R$ 18,71", () => {
    const b = itemDoProduto(prod("bolinho-feijoada"), "site", 1, custoKg, p);
    expect([b.preco, b.custo]).toEqual([2990, 1871]);
    expect(calcPedido(ped({ canal: "site", itens: [b], taxaEntrega: 0, custoEntrega: 0 })).lucro).toBe(2990 - 1871);
  });

  it("baixa de estoque só das bebidas", () => {
    const itens = [ind("whatsapp", 2), itemDoProduto(prod("coca-lata"), "whatsapp", 3, custoKg, p), itemDoProduto(prod("coca-lata"), "whatsapp", 1, custoKg, p)];
    expect(baixaEstoque(itens)).toEqual({ "coca-lata": 4 });
  });
});

describe("ficha técnica e nota", () => {
  it("bolinho: receita R$ 94,24, porção de 5 = R$ 18,71", () => {
    expect(fichaBolinho.itens.reduce((s, i) => s + i.custo, 0)).toBe(9424);
    expect(custoFicha(fichaBolinho)).toBe(1871);
    expect(prod("bolinho-feijoada").custo).toBe(custoFicha(fichaBolinho));
  });

  it("nota de 26/11 soma R$ 458,59: feijoada 305,96 e bolinho 152,63", () => {
    expect(diferencaNota(compra26nov)).toBe(0);
    const para = (x: string) => compra26nov.itens!.filter((i) => i.para === x).reduce((s, i) => s + i.valor, 0);
    expect([para("Feijoada"), para("Bolinho")]).toEqual([30596, 15263]);
    expect(diferencaNota({ ...compra26nov, valor: 45900 })).toBe(41);
  });
});

describe("projeção", () => {
  const inicio = projecao(cenarios[0].porDia, produtos, custoKg, p);

  it("cenário Início: kg, produções e pedidos", () => {
    expect(inicio.gDia).toBe(2 * 400 + 3 * 750 + 1 * 1000); // 4,05 kg por dia
    expect(inicio.pedidos).toBe(6 * 13);
    expect(inicio.producoes).toBeCloseTo((4050 * 13) / 24000);
  });

  it("faturamento dividido entre os canais", () => {
    // 50% direto, 50% iFood, 0% 99: metade das porções a preço de cada canal
    expect(inicio.fat99).toBe(0);
    expect(inicio.fatDireto).toBe(Math.round(26 * 0.5 * 3990) + Math.round(39 * 0.5 * 7490) + Math.round(13 * 0.5 * 9490));
    expect(inicio.fatIfood).toBe(Math.round(26 * 0.5 * 4490) + Math.round(39 * 0.5 * 7990) + Math.round(13 * 0.5 * 9990));
  });

  it("lucro fecha com as parcelas e mensalidade só acima do limite", () => {
    const x = inicio;
    expect(x.mensalidade).toBe(x.fatIfood > 180000 ? 11000 : 0);
    expect(x.lucro).toBe(x.receita - x.ingredientes - x.embalagens - x.maoDeObra - x.taxasIfood - x.taxas99 - x.custoEntregas - x.das - x.divulgacao - x.outrosFixos - x.mensalidade);
    expect(x.familia).toBe(x.lucro + x.maoDeObra);
  });

  it("limite do MEI: cenário Muito bom em 12 meses", () => {
    const mb = projecao(cenarios[2].porDia, produtos, custoKg, p);
    expect(mb.cabeMei).toBe(mb.receita12 <= 8100000);
  });
});
