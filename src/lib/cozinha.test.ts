import { describe, expect, it } from "vitest";
import { CAMPOS_COZINHA, espelhoCozinha } from "./cozinha";
import type { Pedido } from "./types";

const pedido = {
  id: "p1", canal: "site", status: "novo", numero: 7, criadoEm: 1, dia: "2026-12-13", fimDeSemana: "2026-12-11", obs: "sem cebola",
  cliente: "Cliente Teste", bairro: "Bairro", telefone: "83900000000", producaoId: "",
  endereco: { rua: "Rua A", numero: "1", bairro: "Bairro", complemento: "", referencia: "" },
  itens: [{ produtoId: "feijoada-2", nome: "Feijoada para 2 pessoas", categoria: "feijoada", qtd: 1, preco: 7490, custo: 3000, maoDeObra: 750, pesoG: 750 }],
  desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, pagamento: "pix",
  taxas: { comissaoBp: 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 },
} as Pedido;

describe("espelho da cozinha", () => {
  it("leva só itens, status e horários: nada de cliente, contato ou valor", () => {
    const e = espelhoCozinha(pedido);
    expect(e).toEqual({ canal: "site", status: "novo", numero: 7, criadoEm: 1, dia: "2026-12-13", obs: "sem cebola", itens: [{ nome: "Feijoada para 2 pessoas", qtd: 1 }] });
    expect(Object.keys(e).every((k) => (CAMPOS_COZINHA as readonly string[]).includes(k))).toBe(true);
    expect(JSON.stringify(e)).not.toMatch(/Cliente Teste|83900|Rua A|7490|3000/);
  });

  it("sem número nem horário: os campos ficam de fora (sem undefined)", () => {
    const e = espelhoCozinha({ ...pedido, numero: undefined, agendadoPara: undefined });
    expect("numero" in e || "agendadoPara" in e).toBe(false);
    expect(espelhoCozinha({ ...pedido, agendadoPara: 99 }).agendadoPara).toBe(99);
  });
});
