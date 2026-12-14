import { describe, expect, it } from "vitest";
import { ajusteApps, comAjuste, conferir, fechamentoVazio, liquidoApp, pedidosDoDia, sistemaDoCanal } from "./fechamento";
import { resumo } from "./painel";
import type { Canal, Fechamento, Pedido, StatusPedido } from "./types";

let n = 0;
const ped = (canal: Canal, preco: number, o: Partial<Pedido> = {}): Pedido =>
  ({
    id: `p${++n}`, canal, dia: "2026-12-13", status: "entregue" as StatusPedido, criadoEm: n, fimDeSemana: "2026-12-11", cliente: "", bairro: "", obs: "", producaoId: "",
    itens: [{ produtoId: "x", nome: "x", categoria: "feijoada", qtd: 1, preco, custo: 1000, maoDeObra: 0, pesoG: 400 }],
    desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, pagamento: canal === "ifood" ? "ifood_online" : "pix",
    taxas: { comissaoBp: canal === "ifood" ? 1200 : 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 },
    ...o,
  }) as Pedido;

const pedidos = [ped("ifood", 4490), ped("ifood", 4490, { marketingApp: 300 }), ped("ifood", 4490, { status: "cancelado" }), ped("whatsapp", 3990), ped("whatsapp", 7490, { pagamento: "dinheiro" }), ped("ifood", 4490, { dia: "2026-12-12" })];

describe("fechar o dia", () => {
  it("sistema por canal: só pedidos que contam, do dia e do canal", () => {
    const s = sistemaDoCanal(pedidosDoDia(pedidos, "2026-12-13", "ifood"));
    expect(s).toMatchObject({ pedidos: 2, bruto: 8980, total: 8980, taxas: 539 * 2, marketing: 300 });
    expect(sistemaDoCanal(pedidosDoDia(pedidos, "2026-12-13", "whatsapp")).porForma).toEqual({ pix: 3990, dinheiro: 7490 });
  });

  it("app: bate com até R$ 0,50 e o mesmo nº de pedidos; senão mostra a diferença", () => {
    const s = sistemaDoCanal(pedidosDoDia(pedidos, "2026-12-13", "ifood"));
    const f = (bruto: number, qtd = 2): Fechamento => ({ ...fechamentoVazio("2026-12-13"), apps: { ifood: { pedidos: qtd, bruto, marketing: 0, taxas: 0, liquido: null } } });
    expect(conferir("ifood", s, undefined)).toBeNull();
    expect(conferir("ifood", s, f(8980 + 50))).toEqual({ difValor: 50, difPedidos: 0, bate: true });
    expect(conferir("ifood", s, f(8980 - 51))).toMatchObject({ difValor: -51, bate: false });
    expect(conferir("ifood", s, f(8980, 3))).toMatchObject({ difPedidos: 1, bate: false });
  });

  it("site e WhatsApp: o recebido nas formas de pagamento contra o total", () => {
    const s = sistemaDoCanal(pedidosDoDia(pedidos, "2026-12-13", "whatsapp"));
    const f = { ...fechamentoVazio("2026-12-13"), diretos: { whatsapp: { pix: 3990, dinheiro: 7000, debito: 0, credito: 0 } } };
    expect(conferir("whatsapp", s, f)).toEqual({ difValor: -490, difPedidos: 0, bate: false });
  });

  it("líquido calculado até o dono digitar outro", () => {
    expect(liquidoApp({ pedidos: 2, bruto: 8980, marketing: 300, taxas: 1200, liquido: null })).toBe(7480);
    expect(liquidoApp({ pedidos: 2, bruto: 8980, marketing: 300, taxas: 1200, liquido: 7000 })).toBe(7000);
  });

  it("taxas e marketing reais entram no lucro no lugar dos estimados, só nos dias conferidos", () => {
    const f: Fechamento = { ...fechamentoVazio("2026-12-13"), apps: { ifood: { pedidos: 2, bruto: 8980, marketing: 500, taxas: 1500, liquido: null } } };
    const a = ajusteApps(pedidos, [f], () => true);
    expect(a.ifood).toMatchObject({ taxas: 1500 - 1078, marketing: 200 });
    expect([...a.ifood.dias]).toEqual(["2026-12-13"]);
    expect(a.food99.dias.size).toBe(0);
    const doDia = pedidos.filter((p) => p.dia === "2026-12-13" && p.canal === "ifood");
    const r = comAjuste(resumo(doDia), a.ifood);
    expect(r.taxasIfood).toBe(1500);
    expect(r.marketing).toBe(500);
    expect(r.lucro).toBe(8980 - 1500 - 2000 - 500);
    expect(ajusteApps(pedidos, [f], () => false).ifood.taxas).toBe(0);
  });
});
