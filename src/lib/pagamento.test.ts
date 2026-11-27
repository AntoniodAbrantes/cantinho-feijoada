import { describe, expect, it } from "vitest";
import { caixaVendas, pagamentoDe } from "./pagamento";
import type { Pedido } from "./types";

const DIA = Date.parse("2026-11-27T12:00:00-03:00");
const taxas = { comissaoBp: 0, onlineBp: 0, base: "liquido" as const, pagamentoBp: 0 };
// Encomenda de R$ 200 (pix, sem taxa) lançada hoje pra dia 30.
const enc = (o: Partial<Pedido> = {}): Pedido => ({
  id: "e", canal: "whatsapp", criadoEm: DIA, dia: "2026-11-30", fimDeSemana: "2026-11-28", cliente: "Ana", bairro: "", status: "feito", obs: "", producaoId: "",
  itens: [{ produtoId: "feijoada-2", nome: "Pra 2", categoria: "feijoada", qtd: 1, preco: 20000, custo: 5000, maoDeObra: 0, pesoG: 750 }],
  desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, pagamento: "pix", taxas, ...o,
});

describe("sinal e quitação", () => {
  it("encomenda sem pagamento: nada entra no caixa, tudo a receber", () => {
    expect(pagamentoDe(enc())).toMatchObject({ status: "nao", caixa: 0, falta: 20000 });
    expect(caixaVendas([enc()])).toEqual({ entrou: 0, aReceber: 20000, encomendas: 1 });
  });
  it("sinal de 50%: entra só a metade", () => {
    const p = enc({ pagamentos: { sinal: { valor: 10000, em: DIA } } });
    expect(pagamentoDe(p)).toMatchObject({ status: "sinal", caixa: 10000, falta: 10000 });
  });
  it("quitada: entra o resto, completando os 100%", () => {
    const p = enc({ pagamentos: { sinal: { valor: 10000, em: DIA }, quitacao: { valor: 10000, em: DIA } } });
    expect(pagamentoDe(p)).toMatchObject({ status: "pago", caixa: 20000, falta: 0 });
  });
  it("maquininha: entra o recebido já sem taxa, na proporção do pago", () => {
    const p = enc({ pagamento: "credito", taxas: { ...taxas, pagamentoBp: 309 }, pagamentos: { sinal: { valor: 10000, em: DIA } } });
    expect(pagamentoDe(p).caixa).toBe(Math.round((20000 - 618) / 2));
  });
  it("pedido do dia e encomenda antiga já entregue contam inteiros, como antes", () => {
    expect(pagamentoDe(enc({ dia: "2026-11-27" }))).toMatchObject({ controlado: false, status: "pago", caixa: 20000 });
    expect(pagamentoDe(enc({ status: "entregue" }))).toMatchObject({ controlado: false, caixa: 20000 });
  });
  it("cancelada não entra no caixa nem no a receber", () => {
    expect(caixaVendas([enc({ status: "cancelado" })])).toEqual({ entrou: 0, aReceber: 0, encomendas: 0 });
  });
});
