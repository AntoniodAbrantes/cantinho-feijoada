import { describe, expect, it } from "vitest";
import { JANELA_DUPLICATA, compraDuplicada, diaValido, intervalo, itensDaCompra, paginar } from "./mcp";

describe("período do MCP", () => {
  const hoje = "2026-12-13"; // domingo

  it("entende os nomes", () => {
    expect(intervalo("hoje", hoje)).toEqual([hoje, hoje]);
    expect(intervalo("ontem", hoje)).toEqual(["2026-12-12", "2026-12-12"]);
    expect(intervalo("fim_de_semana", hoje)).toEqual(["2026-12-11", "2026-12-13"]);
    expect(intervalo("fim_de_semana", "2026-12-09")).toEqual(["2026-12-04", "2026-12-06"]); // quarta: o fds anterior
    expect(intervalo("fim_de_semana_passado", hoje)).toEqual(["2026-12-04", "2026-12-06"]);
    expect(intervalo("mes", hoje)).toEqual(["2026-12-01", hoje]);
    expect(intervalo("mes_passado", hoje)).toEqual(["2026-11-01", "2026-11-30"]);
    expect(intervalo("mes_passado", "2026-03-10")).toEqual(["2026-02-01", "2026-02-28"]);
  });

  it("entende datas", () => {
    expect(intervalo("2026-02", hoje)).toEqual(["2026-02-01", "2026-02-28"]);
    expect(intervalo("2026-12", hoje)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(intervalo("2026-11-20", hoje)).toEqual(["2026-11-20", "2026-11-20"]);
    expect(intervalo("2026-11-01:2026-11-15", hoje)).toEqual(["2026-11-01", "2026-11-15"]);
  });

  it("recusa o que não é data", () => {
    for (const p of ["semana", "2026-02-31", "2026-13", "2026-11-15:2026-11-01", ""]) expect(() => intervalo(p, hoje)).toThrow(/não entendido/);
    expect(diaValido("2026-02-29")).toBe(false);
    expect(diaValido("2028-02-29")).toBe(true);
  });
});

describe("compra pelo MCP", () => {
  it("passa pra centavos e confere o total", () => {
    const itens = itensDaCompra([{ nome: " Charque ", qtd: 2, unidade: "kg", valor: 79.8 }, { nome: "Feijão", qtd: 3, unidade: "un", valor: 25.5 }], 105.3);
    expect(itens).toEqual([
      { nome: "Charque", qtd: 2, unidade: "kg", valor: 7980, preco: 3990, para: "" },
      { nome: "Feijão", qtd: 3, unidade: "un", valor: 2550, preco: 850, para: "" },
    ]);
  });

  it("recusa total que não bate", () => {
    expect(() => itensDaCompra([{ nome: "Charque", qtd: 1, unidade: "kg", valor: 40 }], 45)).toThrow(/somam R\$ 40.00/);
  });
});

describe("compra repetida pelo MCP", () => {
  const agora = Date.parse("2026-12-14T12:00:00-03:00");
  const c = { data: "2026-12-13", valor: 7980, categoria: "ingredientes" as const };
  it("mesma data, total e categoria nas últimas 24 h é duplicata", () => {
    expect(compraDuplicada([{ ...c, criadoEm: agora - 3_600_000 }], c.data, c.valor, c.categoria, agora)).toBe(true);
    expect(compraDuplicada([{ ...c, criadoEm: agora - JANELA_DUPLICATA }], c.data, c.valor, c.categoria, agora)).toBe(false);
  });
  it("compra lançada pelas telas (sem hora) conta sempre; outro total ou categoria não", () => {
    expect(compraDuplicada([c], c.data, c.valor, c.categoria, agora)).toBe(true);
    expect(compraDuplicada([c], c.data, c.valor + 1, c.categoria, agora)).toBe(false);
    expect(compraDuplicada([c], c.data, c.valor, "embalagens", agora)).toBe(false);
  });
});

describe("paginação", () => {
  it("divide em páginas e diz quantas são", () => {
    const xs = Array.from({ length: 101 }, (_, i) => i);
    expect(paginar(xs, 1, 100)).toMatchObject({ total: 101, pagina: 1, paginas: 2 });
    expect(paginar(xs, 2, 100).itens).toEqual([100]);
    expect(paginar([], 1, 100)).toEqual({ total: 0, pagina: 1, paginas: 1, itens: [] });
  });
});
