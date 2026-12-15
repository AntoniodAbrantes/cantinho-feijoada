import { describe, expect, it } from "vitest";
import { compra26nov } from "@/data/seed";
import type { Compra, Producao } from "./types";
import { chaveDoTexto, chaveValida, comprasDoPeriodo, conferirNota, dividir, idNota, infoChave, insumosDaCompra, itemConfere, linhasDaNota, montarLancamento, normalizarNome, porCategoria, ratear, sugestao, type DadosNota, type LinhaNota } from "./nota";

// Exemplos de chave do próprio portal da SEFAZ-PB.
const NFCE = "25150145543915032547650030000299991670048446";
const MDFE = "35140701034009000429580000001212691302841009";

describe("chave de acesso", () => {
  it("dígito verificador", () => {
    expect(chaveValida(NFCE)).toBe(true);
    expect(chaveValida(MDFE)).toBe(true);
    expect(chaveValida(NFCE.slice(0, 43) + "7")).toBe(false);
    expect(chaveValida(NFCE.replace("3", "8"))).toBe(false); // um dígito lido errado
    expect(chaveValida(NFCE.slice(1))).toBe(false);
  });

  it("acha a chave no link do QR e no texto impresso", () => {
    expect(chaveDoTexto(`http://www.sefaz.pb.gov.br/nfce?p=${NFCE}|2|1|1|5A3F`)).toBe(NFCE);
    expect(chaveDoTexto("Chave de acesso: 2515 0145 5439 1503 2547 6500 3000 0299 9916 7004 8446")).toBe(NFCE);
    expect(chaveDoTexto(`2515 0145 5439 1503 2547 6500 3000 0299 9916 7004 8447`)).toBeNull();
    expect(chaveDoTexto("sem chave")).toBeNull();
  });

  it("partes da chave", () => {
    expect(infoChave(NFCE)).toEqual({ uf: "25", mes: "2015-01", cnpj: "45543915032547", modelo: "65", numero: 29999 });
  });
});

describe("nomes e sugestão", () => {
  it("normaliza acento, pontuação e caixa", () => {
    expect(normalizarNome("Ling. Calab. PERDIGÃO ")).toBe("LING CALAB PERDIGAO");
    expect(normalizarNome("LING  CALAB PERDIGAO")).toBe("LING CALAB PERDIGAO");
  });

  it("sugere pelo que o dono escolheu antes", () => {
    const apelidos = { "LING CALAB PERDIGAO": { id: "LING CALAB PERDIGAO", nome: "Linguiça calabresa Perdigão", categoria: "ingredientes" as const } };
    expect(sugestao("Ling Calab Perdigão", apelidos)?.nome).toBe("Linguiça calabresa Perdigão");
    expect(sugestao("PAIO PERDIGAO", apelidos)).toBeNull();
  });

  it("linhas da revisão já vêm com nome e categoria aprendidos", () => {
    const apelidos = { "LING CALAB PERDIGAO": { id: "LING CALAB PERDIGAO", nome: "Linguiça calabresa Perdigão", categoria: "ingredientes" as const } };
    const [a, b] = linhasDaNota(
      [
        { nome: "LING CALAB PERDIGAO", qtd: 0.514, unidade: "kg", preco: 2890, valor: 1485, desconto: 0 },
        { nome: "QUEIJO MUSS", qtd: 0.626, unidade: "kg", preco: 4299, valor: 2691, desconto: 50 },
      ],
      apelidos,
    );
    expect(a).toMatchObject({ nome: "Linguiça calabresa Perdigão", nomeNota: "LING CALAB PERDIGAO", categoria: "ingredientes", ignorar: false });
    expect(b).toMatchObject({ nome: "QUEIJO MUSS", categoria: null, desconto: 50 });
  });

  it("id da nota: chave, ou data + mercado + total", () => {
    expect(idNota({ chave: NFCE, data: "2026-11-26", mercado: "x", total: 1 })).toBe(NFCE);
    expect(idNota({ chave: null, data: "2026-11-26", mercado: "Rede Menor Preço", total: 45859 })).toBe("2026-11-26-rede-menor-preco-45859");
  });
});

describe("conferência", () => {
  it("peso × preço bate com o valor em todos os itens da compra de 26/11", () => {
    for (const i of compra26nov.itens!) expect(itemConfere(i), i.nome).toBe(true);
    expect(itemConfere({ qtd: 0.514, preco: 2890, valor: 1500 })).toBe(false);
  });

  it("soma dos itens contra o total pago, com desconto", () => {
    const linhas = [{ valor: 1000 }, { valor: 2000, desconto: 100 }];
    expect(conferirNota(linhas, 2800, 100)).toEqual({ soma: 2800, diferenca: 0 });
    expect(conferirNota(linhas, 3000, 0)).toEqual({ soma: 2900, diferenca: 100 }); // faltou ler um item
  });

  it("compra de 26/11 soma o total da nota", () => {
    expect(conferirNota(compra26nov.itens!, compra26nov.valor, 0).diferenca).toBe(0);
  });
});

describe("dividir e agrupar", () => {
  const linha = (o: Partial<LinhaNota>): LinhaNota => ({ nome: "Óleo", nomeNota: "OLEO SOJA LIZA", qtd: 3, unidade: "un", preco: 999, valor: 2997, para: "", categoria: null, ignorar: false, ...o });

  it("divide unidades sem perder centavo", () => {
    const [a, b] = dividir(linha({ desconto: 100 }), 2);
    expect([a.qtd, a.valor, a.desconto]).toEqual([2, 1998, 67]);
    expect([b.qtd, b.valor, b.desconto]).toEqual([1, 999, 33]);
  });

  it("divide peso", () => {
    const [a, b] = dividir(linha({ qtd: 0.626, unidade: "kg", preco: 4299, valor: 2691 }), 0.3);
    expect(a.valor + b.valor).toBe(2691);
    expect(b.qtd).toBe(0.326);
    expect(a).not.toHaveProperty("desconto");
  });

  it("não divide parte zero ou o item inteiro", () => {
    expect(() => dividir(linha({}), 0)).toThrow();
    expect(() => dividir(linha({}), 3)).toThrow();
  });

  it("agrupa por categoria, tira as ignoradas e barra linha sem categoria", () => {
    const g = porCategoria([linha({ categoria: "ingredientes" }), linha({ categoria: "ingredientes_bolinho" }), linha({ categoria: "ingredientes" }), linha({ ignorar: true })]);
    expect(Object.keys(g).sort()).toEqual(["ingredientes", "ingredientes_bolinho"]);
    expect(g.ingredientes).toHaveLength(2);
    expect(() => porCategoria([linha({})])).toThrow("OLEO SOJA LIZA");
  });
});

describe("salvar", () => {
  const linha = (o: Partial<LinhaNota>): LinhaNota => ({ nome: "x", nomeNota: "X", qtd: 1, unidade: "un", preco: 1000, valor: 1000, para: "", categoria: "ingredientes", ignorar: false, ...o });
  const dados: DadosNota = { chave: NFCE, data: "2026-11-26", mercado: "Rede Menor Preço", cnpj: "45543915032547", total: 0, desconto: 0, pagamento: "Débito", origem: "sefaz" };

  it("rateio fecha no centavo", () => {
    expect(ratear(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(ratear(1000, [30596, 15263])).toEqual([667, 333]);
    expect(ratear(0, [1, 2])).toEqual([0, 0]);
    expect(ratear(50, [0, 0])).toEqual([0, 0]);
    for (const [v, p] of [[999, [7, 13, 1]], [1, [5, 5]], [12345, [1, 2, 3, 4, 5]]] as const) expect(ratear(v, [...p]).reduce((s, x) => s + x, 0)).toBe(v);
  });

  it("compra de 26/11: uma compra pra feijoada e outra pro bolinho", () => {
    const linhas = compra26nov.itens!.map((i) => linha({ ...i, nomeNota: i.nome.toUpperCase(), categoria: i.para === "Bolinho" ? "ingredientes_bolinho" : "ingredientes" }));
    const r = montarLancamento(linhas, { ...dados, total: 45859 }, 1);
    expect(r.nota.id).toBe(NFCE);
    expect(r.compras.map((c) => [c.id, c.valor])).toEqual([
      [`${NFCE}-ingredientes`, 30596],
      [`${NFCE}-ingredientes_bolinho`, 15263],
    ]);
    expect(r.compras[1]).toMatchObject({ descricao: "Rede Menor Preço: ingredientes do bolinho", notaId: NFCE, obs: "Débito" });
    expect(r.compras[1].itens!.every((i) => i.para === "Bolinho")).toBe(true);
    expect(JSON.stringify(r)).not.toContain("undefined");
  });

  it("desconto da nota vai pros itens na proporção; o de fora leva a parte dele", () => {
    const linhas = [linha({ valor: 3000 }), linha({ valor: 1000, categoria: "ingredientes_bolinho" }), linha({ valor: 1000, ignorar: true, categoria: null })];
    const r = montarLancamento(linhas, { ...dados, total: 4500, desconto: 500 }, 1);
    expect(r.compras.map((c) => c.valor)).toEqual([2700, 900]);
    expect(r.compras[0].itens![0].desconto).toBe(300);
  });

  it("aprende nome e categoria; ignora a linha de fora e repete o último", () => {
    const linhas = [linha({ nome: " Linguiça calabresa ", nomeNota: "LING CALAB" }), linha({ nome: "Óleo", nomeNota: "OLEO", ignorar: true }), linha({ nome: "Linguiça", nomeNota: "Ling. Calab." })];
    expect(montarLancamento(linhas, dados, 1).apelidos).toEqual([{ id: "LING CALAB", nome: "Linguiça", categoria: "ingredientes" }]);
  });

  it("sem chave: id pela data, mercado e total", () => {
    expect(montarLancamento([linha({})], { ...dados, chave: null, total: 1000 }, 1).compras[0].id).toBe("2026-11-26-rede-menor-preco-1000-ingredientes");
  });
});

describe("puxar das compras pra produção", () => {
  it("compra de 26/11: só a feijoada, bandejas somadas, pelo valor pago", () => {
    const insumos = insumosDaCompra(compra26nov);
    const charque = insumos.find((i) => i.nome === "Charque")!;
    expect(charque).toMatchObject({ precoPago: 1222 + 1339 + 2350, pesoPacoteG: 1045, usadoG: null, custo: 4911, compraId: compra26nov.id, obs: "nota de 26/11/2026" });
    expect(insumos.some((i) => i.nome.startsWith("Queijo"))).toBe(false);
    expect(insumos.find((i) => i.nome.startsWith("Linguiça fininha"))).toMatchObject({ pesoPacoteG: null, precoPago: 1798 });
    expect(insumos.reduce((s, i) => s + i.custo, 0)).toBe(30596);
  });

  it("desconto do item sai do preço pago", () => {
    const c = { ...compra26nov, itens: [{ nome: "Paio", qtd: 0.234, unidade: "kg" as const, preco: 5690, valor: 1331, desconto: 31, para: "Feijoada" }] };
    expect(insumosDaCompra(c)[0]).toMatchObject({ precoPago: 1300, custo: 1300, pesoPacoteG: 234 });
  });

  it("período: depois da produção anterior até o dia desta, só feijoada (com itens ou à mão)", () => {
    const compra = (id: string, data: string, o: Partial<Compra> = {}): Compra => ({ ...compra26nov, id, data, ...o });
    const prod = (id: string, data: string): Producao => ({ id, data, rendimentoG: 1, rendimentoEstimativa: false, insumos: [] });
    const compras = [compra("a", "2026-11-19"), compra("b", "2026-11-26"), compra("c", "2026-11-27"), compra("d", "2026-11-25", { categoria: "embalagens" }), compra("e", "2026-11-25", { itens: undefined })];
    const p = prod("p2", "2026-11-26");
    expect(comprasDoPeriodo(compras, [prod("p1", "2026-11-20"), p], p).map((c) => c.id)).toEqual(["b", "e"]);
    expect(comprasDoPeriodo(compras, [p], p).map((c) => c.id)).toEqual(["a", "b", "e"]);
  });

  it("compra à mão (sem itens) vira um insumo só, pelo valor total", () => {
    const c: Compra = { id: "m", data: "2026-12-15", descricao: "Abacaxi na feira", categoria: "ingredientes", valor: 8900, obs: "", semNota: true };
    expect(insumosDaCompra(c)).toEqual([{ nome: "Abacaxi na feira", precoPago: 8900, pesoPacoteG: null, usadoG: null, custo: 8900, obs: "sem nota em 15/12/2026", compraId: "m" }]);
  });
});

