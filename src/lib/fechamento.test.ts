import { describe, expect, it } from "vitest";
import { premissas as prem } from "@/data/seed";
import { calcPedido, custoProducao } from "./calc";
import {
  chaveDe, comMarketing99, conferencia, contasDia, contasFds, contasMes, diasFechaveis, diferenca, esperadoPorFonte, fonteDoPedido, idFechamento,
  INFO_DIA, itensDoPeriodo, usaEstimativa, marketingSemPedido, mei, periodo, rateio, resumoTexto, sextasDoMes, ultimoDiaDoMes,
} from "./fechamento";
import { resumo } from "./painel";
import type { Canal, Compra, Fechamento, InformadoDia, Pedido, Premissas, Producao, StatusPedido } from "./types";

let n = 0;
const ped = (canal: Canal, preco: number, o: Partial<Pedido> = {}): Pedido =>
  ({
    id: `p${++n}`, canal, dia: "2026-12-12", status: "entregue" as StatusPedido, criadoEm: n, fimDeSemana: "2026-12-11", cliente: "", bairro: "", obs: "", producaoId: "",
    itens: [{ produtoId: "x", nome: "x", categoria: "feijoada", qtd: 1, preco, custo: 1000, maoDeObra: 200, embalagem: 100, pesoG: 400 }],
    desconto: { tipo: "valor", informado: 0, motivo: "" }, taxaEntrega: 0, custoEntrega: 0, pagamento: canal === "ifood" ? "ifood_online" : canal === "food99" ? "food99_online" : "pix",
    taxas: { comissaoBp: canal === "ifood" ? 1200 : canal === "food99" ? 1500 : 0, onlineBp: 0, base: "liquido", pagamentoBp: 0 },
    ...o,
  }) as Pedido;
const fDia = (dia: string, inf: Partial<InformadoDia>, fechadoEm: number | null = null): Fechamento => ({
  id: idFechamento("dia", dia), tipo: "dia", de: dia, ate: dia, informado: inf, fechadoEm, fechadoPor: null, chave: null, itens: null, snapshot: null, estimativa: false,
});
const p: Premissas = { ...prem, temperos: { ...prem.temperos, valor: 0 }, gasEnergia: { ...prem.gasEnergia, valor: 0 } };

describe("períodos", () => {
  it("ids, último dia do mês e sextas do mês", () => {
    expect(idFechamento("fds", "2026-12-11")).toBe("fds-2026-12-11");
    expect(periodo("fds", "2026-12-11")).toEqual({ de: "2026-12-11", ate: "2026-12-13" });
    expect(periodo("mes", "2026-12")).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(ultimoDiaDoMes("2028-02")).toBe("2028-02-29");
    expect(ultimoDiaDoMes("2026-11")).toBe("2026-11-30");
    expect(sextasDoMes("2026-12")).toEqual(["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"]);
    expect(sextasDoMes("2027-01")).toEqual(["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
  });

  it("dias que dá pra fechar: sexta, sábado, domingo e dia com pedido", () => {
    const d = diasFechaveis([ped("whatsapp", 100, { dia: "2026-12-09" }), ped("whatsapp", 100, { dia: "2026-12-08", status: "cancelado" })], "2026-12-15", 1);
    expect(d).toEqual(["2026-12-13", "2026-12-12", "2026-12-11", "2026-12-09"]);
  });
});

describe("dia: bateu?", () => {
  const pedidos = [
    ped("whatsapp", 3990), ped("site", 7490, { pagamento: "dinheiro" }), ped("whatsapp", 4000, { pagamento: "credito" }), ped("site", 1000, { pagamento: "debito" }),
    ped("ifood", 4490), ped("food99", 5000), ped("food99", 3000), ped("whatsapp", 9999, { status: "cancelado" }),
  ];

  it("cada pedido cai numa fonte: app pelo canal; direto pela forma de pagamento", () => {
    expect(fonteDoPedido({ canal: "ifood", pagamento: "dinheiro" })).toBe("ifood");
    expect(fonteDoPedido({ canal: "site", pagamento: "credito" })).toBe("maquininha");
    expect(esperadoPorFonte(pedidos)).toEqual({ ifood: 4490, food99: 8000, maquininha: 5000, pix: 3990, dinheiro: 7490 });
  });

  it("bate com até R$ 0,10; sem valor digitado fica sem selo", () => {
    const c = conferencia(pedidos, { ...INFO_DIA, pix: 4000, dinheiro: 7480, maquininha: 5011 });
    expect(c.pix).toEqual({ esperado: 3990, informado: 4000, dif: 10, bate: true });
    expect(c.dinheiro.bate).toBe(true);
    expect(c.maquininha).toMatchObject({ dif: 11, bate: false });
    expect(c.ifood).toEqual({ esperado: 4490, informado: null, dif: null, bate: null });
  });

  it("rateio do marketing pelo líquido: proporcional e a soma bate exata", () => {
    const [a, b, c] = [ped("food99", 1000), ped("food99", 1000), ped("food99", 1000)];
    const r = rateio([a, b, c], 100);
    expect([...r.values()].reduce((s, v) => s + v, 0)).toBe(100);
    expect([...r.values()].sort()).toEqual([33, 33, 34]);
    expect(rateio([ped("food99", 3000), ped("food99", 1000)], 1000).size).toBe(2);
    expect([...rateio([ped("food99", 3000), ped("food99", 1000)], 1000).values()]).toEqual([750, 250]);
    expect(rateio([], 500).size).toBe(0);
  });

  it("marketing da 99 do fechamento troca o dos pedidos 99 do dia; null deixa como está", () => {
    const x = [ped("food99", 3000, { marketingApp: 999 }), ped("food99", 1000), ped("ifood", 4490, { marketingApp: 100 }), ped("food99", 1000, { dia: "2026-12-13", marketingApp: 50 })];
    const com = comMarketing99(x, [fDia("2026-12-12", { marketing99: 400 })]);
    expect(com.map((q) => q.marketingApp ?? 0)).toEqual([300, 100, 100, 50]);
    expect(comMarketing99(x, [fDia("2026-12-12", { marketing99: null })])).toBe(x);
    expect(comMarketing99(x, [fDia("2026-12-12", { marketing99: 0 })])[0].marketingApp).toBe(0);
  });

  it("resultado do dia já com o marketing da 99; sem pedido da 99 o marketing entra solto", () => {
    const d = contasDia(pedidos, [fDia("2026-12-12", { marketing99: 800 })], "2026-12-12");
    const semMkt = resumo(pedidos);
    expect(d.resultado.lucro).toBe(semMkt.lucro - 800);
    expect(d.resultado.familia).toBe(d.resultado.lucro + semMkt.maoDeObra);
    expect(d.canais.food99).toMatchObject({ pedidos: 2, bruto: 8000, taxas: 1200, esperado: 8000 - 1200 - 800 });
    const so = [ped("whatsapp", 3990)];
    expect(marketingSemPedido(so, fDia("2026-12-12", { marketing99: 500 }))).toBe(500);
    expect(contasDia(so, [fDia("2026-12-12", { marketing99: 500 })], "2026-12-12").resultado.lucro).toBe(resumo(so).lucro - 500);
  });
});

describe("fim de semana: valeu a pena a produção?", () => {
  const prod = (id: string, data: string, custo: number, o: Partial<Producao> = {}): Producao => ({
    id, data, rendimentoG: 10000, rendimentoEstimativa: false, insumos: [{ nome: "tudo", precoPago: custo, pesoPacoteG: null, usadoG: null, custo, obs: "" }], ...o,
  });
  const producoes = [prod("antiga", "2026-12-04", 30000), prod("nova", "2026-12-10", 40000), prod("enc", "2026-12-10", 9000, { tipo: "encomenda" })];
  const pedidos = [
    ped("whatsapp", 3990, { dia: "2026-12-11" }), ped("whatsapp", 3990, { dia: "2026-12-12" }), ped("ifood", 4490, { dia: "2026-12-13" }),
    ped("whatsapp", 50000, { dia: "2026-12-12", producaoId: "enc" }), ped("whatsapp", 3990, { dia: "2026-12-12", status: "cancelado" }),
  ];
  const compras: Compra[] = [
    { id: "c1", data: "2026-12-07", descricao: "", categoria: "ingredientes", valor: 40000, obs: "" },
    { id: "c2", data: "2026-12-13", descricao: "", categoria: "embalagens", valor: 3000, obs: "" },
    { id: "c3", data: "2026-12-06", descricao: "", categoria: "ingredientes", valor: 1, obs: "" },
  ];

  it("custo pela produção inteira: tira a feijoada dos pedidos, põe a panela; encomenda com panela própria fica de fora", () => {
    const f = contasFds(pedidos, [], producoes, compras, p, "2026-12-11");
    const custo = custoProducao(producoes[1], p);
    expect(f.producao).toMatchObject({ id: "nova", custo, rendimentoG: 10000, vendidoG: 1200, sobraG: 8800, nova: true });
    expect(f.comidaNosPedidos).toBe(3 * 700);
    expect(f.resultado.lucro).toBe(resumo(f.pedidos).lucro + 2100 - custo);
    expect(f.resultado.faturado).toBe(3990 + 3990 + 4490 + 50000);
  });

  it("panela do fim de semana anterior não conta de novo", () => {
    const f = contasFds(pedidos.slice(0, 3), [], [producoes[0]], [], p, "2026-12-11");
    expect(f.producao?.nova).toBe(false);
    expect(f.resultado.lucro).toBe(resumo(f.pedidos).lucro);
  });

  it("status dos dias, fechar só com os dias de venda fechados, compras de segunda a domingo", () => {
    const aberto = contasFds(pedidos, [fDia("2026-12-11", {}, 1)], producoes, compras, p, "2026-12-11");
    expect(aberto.dias.map((d) => d.status)).toEqual(["fechado", "aberto", "aberto"]);
    expect(aberto.podeFechar).toBe(false);
    const fechado = contasFds(pedidos, ["2026-12-11", "2026-12-12", "2026-12-13"].map((d) => fDia(d, {}, 1)), producoes, compras, p, "2026-12-11");
    expect(fechado.podeFechar).toBe(true);
    expect(fechado.compras).toEqual({ ingredientes: 40000, embalagens: 3000 });
    expect(contasFds([], [], producoes, [], p, "2026-12-11").dias.map((d) => d.status)).toEqual(["sem venda", "sem venda", "sem venda"]);
  });
});

describe("mês: sobrou quanto?", () => {
  const pedidos = [ped("whatsapp", 3990, { dia: "2026-12-12" }), ped("ifood", 4490, { dia: "2026-12-13" }), ped("food99", 5000, { dia: "2026-12-05", fimDeSemana: "2026-12-04" })];
  const mes = (fech: Fechamento[] = []) => contasMes(pedidos, fech, [], [], p, [], [], "2026-12", "2026-12-15");

  it("fixos das premissas; mensalidade do iFood só acima do limite", () => {
    const m = mes();
    expect(m.informado.mensalidadeIfood).toBe(4490 > p.ifoodLimiteMensalidade.valor ? p.ifoodMensalidade.valor : 0);
    expect(m.fixos).toBe(p.das.valor + p.divulgacao.valor + p.outrosFixos.valor + m.informado.mensalidadeIfood);
    expect(m.resultado.lucro).toBe(resumo(pedidos).lucro - m.fixos);
  });

  it("fixos editados ficam no fechamento; repasse contra líquido − taxas − marketing", () => {
    const f: Fechamento = { ...fDia("x", {}), id: "mes-2026-12", tipo: "mes", de: "2026-12-01", ate: "2026-12-31", informado: { das: 7000, mensalidadeIfood: 0, divulgacao: 0, outrosFixos: 0, recebidoIfood: 3900 } };
    const m = mes([f]);
    expect(m.fixos).toBe(7000);
    expect(m.repasses.ifood).toEqual({ esperado: 4490 - 539, recebido: 3900, dif: 3900 - 3951 });
    expect(m.repasses.food99.recebido).toBeNull();
  });

  it("fecha com todos os fins de semana com venda fechados", () => {
    expect(mes().podeFechar).toBe(false);
    const fds = (s: string): Fechamento => ({ ...fDia(s, {}, 1), id: `fds-${s}`, tipo: "fds" });
    expect(mes([fds("2026-12-04"), fds("2026-12-11")]).podeFechar).toBe(true);
  });

  it("MEI: faturado no ano, quanto falta e ritmo de 12 meses desde o primeiro pedido do ano", () => {
    const m = mei([ped("whatsapp", 36500, { dia: "2026-11-10" }), ped("whatsapp", 1, { dia: "2025-12-31" })], "2026", "2026-11-19", 8100000);
    expect(m).toEqual({ ano: 36500, falta: 8100000 - 36500, ritmo12: Math.round((36500 / 10) * 365), limite: 8100000 });
    expect(mei([], "2026", "2026-11-19", 1).ritmo12).toBe(0);
  });
});

describe("chave do fechamento", () => {
  it("muda se um pedido ou compra do período muda; diz o que mudou", () => {
    const a = ped("whatsapp", 3990);
    const antes = itensDoPeriodo([a], [], "2026-12-12", "2026-12-12");
    const depois = itensDoPeriodo([{ ...a, status: "cancelado" }, ped("whatsapp", 100)], [], "2026-12-12", "2026-12-12");
    expect(chaveDe(antes)).toBe(chaveDe(itensDoPeriodo([a], [], "2026-12-12", "2026-12-12")));
    expect(chaveDe(antes)).not.toBe(chaveDe(depois));
    expect(diferenca(antes, depois)).toMatchObject({ alterados: [`p:${a.id}`], removidos: [], total: 2 });
    expect(Object.keys(itensDoPeriodo([a], [], "2026-12-13", "2026-12-13"))).toEqual([]);
  });
});

describe("selo de estimativa", () => {
  it("só quando o período usa uma premissa a confirmar", () => {
    const certo = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v, estimativa: false }])) as unknown as Premissas;
    expect(usaEstimativa([ped("whatsapp", 1)], certo)).toBe(false);
    const taxa99 = { ...certo, food99TaxaBp: { ...certo.food99TaxaBp, estimativa: true } };
    expect(usaEstimativa([ped("whatsapp", 1)], taxa99)).toBe(false);
    expect(usaEstimativa([ped("food99", 1)], taxa99)).toBe(true);
  });
});

describe("resumo pro WhatsApp", () => {
  it("texto curto com lucro e o que fica com a família", () => {
    const t = resumoTexto("dia", "2026-12-12", { pedidos: 2, faturado: 8000, taxas: 0, custo: 0, lucro: 3000, familia: 3500, margemBp: 3750, ticket: 4000 });
    expect(t).toBe("*Cantinho · sábado, 12/12/2026*\n2 pedidos · faturado R$ 80,00\nLucro: R$ 30,00 (37,5%)\nFica com a família: R$ 35,00");
    expect(calcPedido(ped("whatsapp", 1)).cobrado).toBe(1);
  });
});
