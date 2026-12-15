// Fechamento do dia, do fim de semana e do mês. Contas puras: a tela só mostra e grava.
import { calcPedido, mensalidadeIfood, projecao } from "./calc";
import { dataBr, fimDeSemana, nomeDia, reais, somaDias } from "./format";
import { resumo, type Resumo } from "./painel";
import { ehEncomendaProducao, panela, producaoDoDia } from "./pedido";
import {
  conta, type Canal, type CategoriaCompra, type Cenario, type Compra, type Fechamento, type InformadoDia, type InformadoMes,
  type Pedido, type Premissas, type Producao, type Produto, type TipoFechamento,
} from "./types";

export const TOLERANCIA = 10; // centavos: até R$ 0,10 de diferença ainda bate
export const CANAIS_FECHAMENTO: Canal[] = ["whatsapp", "site", "ifood", "food99"];
export const FONTES = ["ifood", "food99", "maquininha", "pix", "dinheiro"] as const;
export type Fonte = (typeof FONTES)[number];
export const NOME_FONTE: Record<Fonte, string> = { ifood: "iFood", food99: "99Food", maquininha: "Maquininha", pix: "Pix", dinheiro: "Dinheiro" };

export const INFO_DIA: InformadoDia = { ifood: null, food99: null, marketing99: null, maquininha: null, pix: null, dinheiro: null };
export const infoDia = (f?: Fechamento): InformadoDia => ({ ...INFO_DIA, ...(f?.tipo === "dia" ? (f.informado as Partial<InformadoDia>) : {}) });
export const infoMes = (f: Fechamento | undefined, p: Premissas, vendaIfoodMes: number): InformadoMes => ({
  das: p.das.valor, mensalidadeIfood: mensalidadeIfood(vendaIfoodMes, p), divulgacao: p.divulgacao.valor, outrosFixos: p.outrosFixos.valor,
  recebidoIfood: null, recebido99: null, cenarioId: null,
  ...(f?.tipo === "mes" ? (f.informado as Partial<InformadoMes>) : {}),
});

// ---------- ids e períodos ----------

export const idFechamento = (tipo: TipoFechamento, ref: string) => `${tipo}-${ref}`; // ref: dia, sexta ou aaaa-mm
export const ultimoDiaDoMes = (mes: string) => somaDias(`${somaDias(`${mes}-28`, 4).slice(0, 7)}-01`, -1);
export function periodo(tipo: TipoFechamento, ref: string) {
  if (tipo === "dia") return { de: ref, ate: ref };
  if (tipo === "fds") return { de: ref, ate: somaDias(ref, 2) };
  return { de: `${ref}-01`, ate: ultimoDiaDoMes(ref) };
}
export const ehFimDeSemana = (dia: string) => ["sexta", "sábado", "domingo"].includes(nomeDia(dia));
// Sextas do mês: cada fim de semana entra no mês da sua sexta.
export function sextasDoMes(mes: string) {
  const out: string[] = [];
  for (let d = fimDeSemana(`${mes}-07`); d <= ultimoDiaDoMes(mes); d = somaDias(d, 7)) if (d.startsWith(mes)) out.push(d);
  return out;
}

// Dias que dá pra fechar: sexta, sábado e domingo das últimas semanas, e qualquer dia com pedido. Mais recente primeiro.
export function diasFechaveis(pedidos: Pedido[], hoje: string, semanas = 6) {
  const s = new Set<string>();
  for (let i = 0; i < semanas * 7; i++) {
    const d = somaDias(hoje, -i);
    if (ehFimDeSemana(d)) s.add(d);
  }
  for (const p of pedidos) if (conta(p.status) && p.dia <= hoje) s.add(p.dia);
  return [...s].sort().reverse();
}

// ---------- marketing da 99 ----------

// Divide o marketing do dia pelos pedidos, na proporção do líquido. A soma bate exata (maior resto).
export function rateio(pedidos: Pedido[], valor: number) {
  const out = new Map<string, number>();
  const base = pedidos.map((p) => ({ id: p.id, l: Math.max(0, calcPedido(p).liquido) }));
  const total = base.reduce((s, x) => s + x.l, 0);
  if (!base.length) return out;
  const partes = base.map((x) => {
    const exato = total ? (valor * x.l) / total : valor / base.length;
    return { id: x.id, v: Math.floor(exato), resto: exato - Math.floor(exato) };
  });
  let sobra = valor - partes.reduce((s, x) => s + x.v, 0);
  for (const x of [...partes].sort((a, b) => b.resto - a.resto)) if (sobra-- > 0) x.v++;
  for (const x of partes) out.set(x.id, x.v);
  return out;
}

// Dia com o marketing da 99 informado: os pedidos 99 do dia passam a ter a parte deles, no lugar do que foi lançado.
export function comMarketing99(pedidos: Pedido[], fechamentos: Fechamento[]) {
  const porDia = new Map<string, number>();
  for (const f of fechamentos) {
    const m = f.tipo === "dia" ? (f.informado as Partial<InformadoDia>).marketing99 : null;
    if (m !== null && m !== undefined) porDia.set(f.de, m);
  }
  if (!porDia.size) return pedidos;
  const partes = new Map<string, number>();
  for (const [dia, valor] of porDia) {
    for (const [id, v] of rateio(pedidos.filter((p) => p.dia === dia && p.canal === "food99" && conta(p.status)), valor)) partes.set(id, v);
  }
  return pedidos.map((p) => (partes.has(p.id) ? { ...p, marketingApp: partes.get(p.id)! } : p));
}

// Marketing da 99 informado num dia sem pedido da 99: não tem em quem ratear, entra como custo solto do dia.
export function marketingSemPedido(pedidos: Pedido[], f: Fechamento | undefined) {
  const m = infoDia(f).marketing99 ?? 0;
  return m && !pedidos.some((p) => p.dia === f!.de && p.canal === "food99" && conta(p.status)) ? m : 0;
}

// ---------- dia ----------

export const doPeriodo = (pedidos: Pedido[], de: string, ate: string) => pedidos.filter((p) => p.dia >= de && p.dia <= ate && conta(p.status));

export function fonteDoPedido(p: Pick<Pedido, "canal" | "pagamento">): Fonte {
  if (p.canal === "ifood" || p.canal === "food99") return p.canal;
  if (p.pagamento === "debito" || p.pagamento === "credito") return "maquininha";
  return p.pagamento === "dinheiro" ? "dinheiro" : "pix";
}

// O que cada fonte deve mostrar: o total cobrado dos pedidos que contam, por forma de pagamento (apps: tudo do app).
export function esperadoPorFonte(pedidos: Pedido[]) {
  const out = Object.fromEntries(FONTES.map((f) => [f, 0])) as Record<Fonte, number>;
  for (const p of pedidos) if (conta(p.status)) out[fonteDoPedido(p)] += calcPedido(p).cobrado;
  return out;
}

export function conferencia(pedidos: Pedido[], inf: InformadoDia) {
  const esp = esperadoPorFonte(pedidos);
  return Object.fromEntries(
    FONTES.map((f) => {
      const informado = inf[f];
      const dif = informado === null ? null : informado - esp[f];
      return [f, { esperado: esp[f], informado, dif, bate: dif === null ? null : Math.abs(dif) <= TOLERANCIA }];
    }),
  ) as Record<Fonte, { esperado: number; informado: number | null; dif: number | null; bate: boolean | null }>;
}

// Por canal: o que vendeu e o que o sistema espera receber (cobrado − taxas do app e da maquininha − marketing do app).
export function porCanal(pedidos: Pedido[]) {
  return Object.fromEntries(
    CANAIS_FECHAMENTO.map((c) => {
      const r = resumo(pedidos.filter((p) => p.canal === c));
      return [c, { pedidos: r.pedidos, bruto: r.bruto, desconto: r.desconto, liquido: r.liquido, taxas: r.taxasIfood, esperado: r.recebido - r.marketing }];
    }),
  ) as Record<Canal, { pedidos: number; bruto: number; desconto: number; liquido: number; taxas: number; esperado: number }>;
}

export function resultado(r: Resumo, extra = 0) {
  const lucro = r.lucro - extra;
  return {
    pedidos: r.pedidos, faturado: r.cobrado, taxas: r.taxasIfood + r.taxaPagamento, custo: r.custo + extra, lucro,
    familia: lucro + r.maoDeObra, margemBp: r.cobrado ? Math.round((lucro / r.cobrado) * 10000) : 0, ticket: r.ticket,
  };
}
export type Resultado = ReturnType<typeof resultado>;

export function contasDia(pedidosTodos: Pedido[], fechamentos: Fechamento[], dia: string) {
  const f = fechamentos.find((x) => x.id === idFechamento("dia", dia));
  const inf = infoDia(f);
  const ajustados = comMarketing99(doPeriodo(pedidosTodos, dia, dia), f ? [f] : []);
  return {
    pedidos: ajustados,
    canais: porCanal(ajustados),
    fontes: conferencia(ajustados, inf),
    resultado: resultado(resumo(ajustados), marketingSemPedido(ajustados, f)),
  };
}

// ---------- fim de semana ----------

// Custo da feijoada que cada pedido levou (gramas × custo/kg do dia), sem embalagem nem mão de obra.
const comidaDoPedido = (p: Pedido) => p.itens.reduce((s, i) => s + (i.pesoG > 0 ? i.qtd * (i.custo - i.maoDeObra - (i.embalagem ?? 0)) : 0), 0);

// A produção do fim de semana: a mais recente até o domingo, sem encomenda. Só é "nova" se foi feita depois
// do domingo anterior; senão é a mesma panela do fim de semana passado e o custo dela já foi contado lá.
export function producaoDoFds(producoes: Producao[], pedidos: Pedido[], prem: Premissas, sexta: string) {
  const pan = panela(producoes, pedidos, prem, sexta);
  if (!pan) return null;
  return {
    id: pan.producao.id, data: pan.producao.data, custo: pan.custo, rendimentoG: pan.total, vendidoG: pan.vendido, sobraG: pan.resta,
    custoKg: Math.round(pan.custoKg), nova: pan.producao.data > somaDias(sexta, -5), estimativa: pan.producao.rendimentoEstimativa,
  };
}

// Lucro do fim de semana pela produção inteira: tira o custo de feijoada que os pedidos levaram e põe o custo
// total da panela. O que sobrou vira prejuízo. Encomenda com panela própria fica com o custo dela.
export function contasFds(pedidosTodos: Pedido[], fechamentos: Fechamento[], producoes: Producao[], compras: Compra[], prem: Premissas, sexta: string) {
  const ate = somaDias(sexta, 2);
  const pedidos = comMarketing99(doPeriodo(pedidosTodos, sexta, ate), fechamentos);
  const prod = producaoDoFds(producoes, pedidosTodos, prem, sexta);
  const separadas = new Set(producoes.filter(ehEncomendaProducao).map((p) => p.id));
  const comidaNosPedidos = pedidos.filter((p) => !separadas.has(p.producaoId)).reduce((s, p) => s + comidaDoPedido(p), 0);
  const troca = prod?.nova ? prod.custo - comidaNosPedidos : 0;
  const soltos = [0, 1, 2].reduce((s, i) => s + marketingSemPedido(pedidos, fechamentos.find((f) => f.id === idFechamento("dia", somaDias(sexta, i)))), 0);
  const dias = [0, 1, 2].map((i) => {
    const dia = somaDias(sexta, i);
    const r = resumo(pedidos.filter((p) => p.dia === dia));
    const f = fechamentos.find((x) => x.id === idFechamento("dia", dia));
    return { dia, pedidos: r.pedidos, faturado: r.cobrado, lucro: r.lucro, status: f?.fechadoEm ? "fechado" : r.pedidos ? "aberto" : "sem venda" } as const;
  });
  const compraDe = somaDias(sexta, -4);
  const porCategoria: Partial<Record<CategoriaCompra, number>> = {};
  for (const c of compras) if (c.data >= compraDe && c.data <= ate) porCategoria[c.categoria] = (porCategoria[c.categoria] ?? 0) + c.valor;
  return {
    pedidos,
    dias,
    podeFechar: dias.every((d) => d.status !== "aberto"),
    producao: prod,
    comidaNosPedidos,
    canais: porCanal(pedidos),
    compras: porCategoria,
    resultado: resultado(resumo(pedidos), troca + soltos),
  };
}

// ---------- mês ----------

export function contasMes(
  pedidosTodos: Pedido[], fechamentos: Fechamento[], producoes: Producao[], compras: Compra[], prem: Premissas,
  produtos: Produto[], cenarios: Cenario[], mes: string, hoje: string,
) {
  const { de, ate } = periodo("mes", mes);
  const pedidos = comMarketing99(doPeriodo(pedidosTodos, de, ate), fechamentos);
  const r = resumo(pedidos);
  const ifood = resumo(pedidos.filter((p) => p.canal === "ifood"));
  const n99 = resumo(pedidos.filter((p) => p.canal === "food99"));
  const f = fechamentos.find((x) => x.id === idFechamento("mes", mes));
  const inf = infoMes(f, prem, ifood.cobrado);
  const fixos = inf.das + inf.mensalidadeIfood + inf.divulgacao + inf.outrosFixos;
  const fds = sextasDoMes(mes).map((sexta) => ({
    sexta,
    fechado: !!fechamentos.find((x) => x.id === idFechamento("fds", sexta))?.fechadoEm,
    lucro: contasFds(pedidosTodos, fechamentos, producoes, compras, prem, sexta).resultado.lucro,
    teveVenda: doPeriodo(pedidosTodos, sexta, somaDias(sexta, 2)).length > 0,
  }));
  const repasse = (esperado: number, recebido: number | null) => ({ esperado, recebido, dif: recebido === null ? null : recebido - esperado });
  const soltos = fechamentos.filter((x) => x.tipo === "dia" && x.de >= de && x.de <= ate).reduce((s, x) => s + marketingSemPedido(pedidos, x), 0);
  const res = resultado(r, soltos);
  const cenario = cenarios.find((c) => c.id === inf.cenarioId) ?? [...cenarios].sort((a, b) => a.ordem - b.ordem)[0];
  const custoKg = producaoDoDia(producoes, ate, prem)?.custoKg ?? 0;
  const proj = cenario ? projecao(cenario.porDia, produtos, custoKg, prem) : null;
  return {
    pedidos,
    informado: inf,
    fds,
    podeFechar: fds.every((x) => x.fechado || !x.teveVenda),
    fixos,
    repasses: { ifood: repasse(ifood.recebido - ifood.marketing, inf.recebidoIfood), food99: repasse(n99.recebido - n99.marketing, inf.recebido99) },
    resultado: { ...res, lucroPedidos: res.lucro, fixos, lucro: res.lucro - fixos, familia: res.familia - fixos, margemBp: res.faturado ? Math.round(((res.lucro - fixos) / res.faturado) * 10000) : 0 },
    projecao: proj && cenario ? { cenarioId: cenario.id, cenario: cenario.nome, receita: proj.receita, lucro: proj.lucro } : null,
    mei: mei(pedidosTodos, mes.slice(0, 4), hoje, prem.limiteMei.valor),
  };
}

// Faturamento do ano (cobrado dos pedidos que contam), o que falta pro limite e o ritmo de 12 meses pelos dias
// corridos desde o primeiro pedido do ano (quem começou no meio do ano não tem o ritmo diluído nos meses parados).
export function mei(pedidos: Pedido[], ano: string, hoje: string, limite: number) {
  const ate = hoje.startsWith(ano) ? hoje : `${ano}-12-31`;
  const doAno = doPeriodo(pedidos, `${ano}-01-01`, ate);
  const ano_ = resumo(doAno).cobrado;
  const inicio = doAno.reduce((m, p) => (p.dia < m ? p.dia : m), ate);
  const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86_400_000) + 1;
  return { ano: ano_, falta: limite - ano_, ritmo12: Math.round((ano_ / dias) * 365), limite };
}

// Alguma conta do período usa premissa marcada "a confirmar"? (mesmo critério do painel)
export function usaEstimativa(pedidos: Pedido[], p: Premissas) {
  const tem = (f: (q: Pedido) => boolean) => pedidos.some(f);
  return (
    (pedidos.length > 0 && p.rendimentoG.estimativa) ||
    (tem((q) => q.canal === "ifood") && (p.ifoodComissaoBp.estimativa || p.ifoodOnlineBp.estimativa)) ||
    (tem((q) => q.canal === "food99") && p.food99TaxaBp.estimativa) ||
    (tem((q) => q.pagamento === "debito") && p.maqDebitoBp.estimativa) ||
    (tem((q) => q.pagamento === "credito") && p.maqCreditoBp.estimativa)
  );
}

// ---------- chave: mudou algo depois de fechar? ----------

// FNV-1a de 32 bits: síncrono, funciona offline.
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

// Cada pedido (todos do período, até os cancelados), compra e produção vira um hash curto do que mexe nas contas.
export function itensDoPeriodo(pedidos: Pedido[], compras: Compra[], de: string, ate: string, producao?: { id: string; custo: number; rendimentoG: number } | null) {
  const out: Record<string, string> = {};
  for (const p of pedidos) {
    if (p.dia < de || p.dia > ate) continue;
    const t = calcPedido(p);
    out[`p:${p.id}`] = hash([p.status, t.cobrado, t.lucro, p.pagamento, p.canal, p.entregador ?? "loja", p.custoEntrega, p.marketingApp ?? 0].join("|"));
  }
  for (const c of compras) if (c.data >= de && c.data <= ate) out[`c:${c.id}`] = hash([c.valor, c.categoria].join("|"));
  if (producao) out[`x:${producao.id}`] = hash([producao.custo, producao.rendimentoG].join("|"));
  return out;
}
export const chaveDe = (itens: Record<string, string>) => hash(Object.keys(itens).sort().map((k) => `${k}=${itens[k]}`).join(";"));

export function diferenca(antes: Record<string, string>, agora: Record<string, string>) {
  const novos = Object.keys(agora).filter((k) => !(k in antes));
  const removidos = Object.keys(antes).filter((k) => !(k in agora));
  const alterados = Object.keys(agora).filter((k) => k in antes && antes[k] !== agora[k]);
  return { novos, removidos, alterados, total: novos.length + removidos.length + alterados.length };
}

// ---------- exportar ----------

const r$ = (c: number) => `R$ ${reais(c)}`;
const nomePeriodo = (tipo: TipoFechamento, ref: string) =>
  tipo === "dia" ? `${nomeDia(ref)}, ${dataBr(ref)}` : tipo === "fds" ? `fim de semana de ${dataBr(ref).slice(0, 5)} a ${dataBr(somaDias(ref, 2)).slice(0, 5)}` : `mês ${ref.slice(5)}/${ref.slice(0, 4)}`;

// Texto curto pro WhatsApp da família.
export function resumoTexto(tipo: TipoFechamento, ref: string, r: Resultado & { fixos?: number }, extra: string[] = []) {
  return [
    `*Cantinho · ${nomePeriodo(tipo, ref)}*`,
    `${r.pedidos} ${r.pedidos === 1 ? "pedido" : "pedidos"} · faturado ${r$(r.faturado)}`,
    ...(r.fixos ? [`Fixos do mês: ${r$(r.fixos)}`] : []),
    `Lucro: ${r$(r.lucro)} (${(r.margemBp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`,
    `Fica com a família: ${r$(r.familia)}`,
    ...extra,
  ].join("\n");
}

// Linhas do CSV: uma por linha de conta, valor em reais com vírgula.
export const linhasCsv = (pares: [string, number | string][]) => pares.map(([item, v]) => ({ item, valor: typeof v === "number" ? reais(v) : v }));
