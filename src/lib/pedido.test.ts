import { describe, expect, it } from "vitest";
import { lembretes, panela, producaoDoDia, producaoPorId } from "./pedido";
import { premissas } from "@/data/seed";
import type { Pedido, Producao } from "./types";

const enc = (o: Partial<Pedido>) => ({ id: "x", status: "feito", dia: "2026-11-21", criadoEm: Date.parse("2026-11-10T12:00:00-03:00"), ...o }) as Pedido;
const em = (s: string) => Date.parse(`${s}-03:00`);

describe("lembretes de encomenda", () => {
  it("começa às 8h da véspera (Fortaleza) e segue no dia da entrega", () => {
    expect(lembretes([enc({})], em("2026-11-20T07:59:00"))).toHaveLength(0);
    expect(lembretes([enc({})], em("2026-11-20T08:00:00"))).toHaveLength(1);
    expect(lembretes([enc({})], em("2026-11-21T15:00:00"))).toHaveLength(1);
    expect(lembretes([enc({})], em("2026-11-22T08:00:00"))).toHaveLength(0);
  });
  it("visto, cancelado, entregue ou venda do próprio dia não avisa", () => {
    const t = em("2026-11-20T10:00:00");
    expect(lembretes([enc({ lembreteVistoEm: 1 }), enc({ status: "cancelado" }), enc({ status: "entregue" }), enc({ criadoEm: em("2026-11-21T09:00:00") })], t)).toHaveLength(0);
  });
});

describe("produção de encomenda (panela separada)", () => {
  const prod = (id: string, data: string, o: Partial<Producao> = {}): Producao => ({ id, data, rendimentoG: 10000, rendimentoEstimativa: false, insumos: [{ nome: "x", precoPago: 0, pesoPacoteG: null, usadoG: null, custo: 20000, obs: "" }], ...o });
  const fds = prod("fds", "2026-12-10");
  const encomenda = prod("enc", "2026-12-11", { tipo: "encomenda", rendimentoG: 5000 });
  const p = (producaoId: string, pesoG: number) => ({ fimDeSemana: "2026-12-11", status: "feito", producaoId, itens: [{ qtd: 1, preco: 0, custo: 0, maoDeObra: 0, pesoG }], desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, canal: "whatsapp", pagamento: "pix", taxas: { comissaoBp: 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 } }) as unknown as Pedido;

  it("a panela do fim de semana ignora a produção de encomenda", () => {
    expect(producaoDoDia([fds, encomenda], "2026-12-12", premissas)!.producao.id).toBe("fds");
    expect(producaoPorId([fds, encomenda], "enc", premissas)!.custoKg).toBe(4000);
  });

  it("pedido feito na panela de encomenda não tira da panela do fim de semana", () => {
    const pan = panela([fds, encomenda], [p("fds", 1000), p("enc", 3000)], premissas, "2026-12-12")!;
    expect(pan.producao.id).toBe("fds");
    expect(pan.vendido).toBe(1000);
  });
});
