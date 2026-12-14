import { ehApp, type Canal, type FichaTecnica, type FormaPagamento, type ItemPedido, type PedidoBase, type Premissas, type Producao, type Produto } from "./types";

export const pct = (valor: number, bp: number) => Math.round((valor * bp) / 10000);

export const totalProducao = (p: Producao) => p.insumos.reduce((s, i) => s + i.custo, 0);

// Nota do mercado + temperos e gás/energia das premissas (gastos por produção fora da nota).
export const custoProducao = (p: Producao, prem: Premissas) => totalProducao(p) + prem.temperos.valor + prem.gasEnergia.valor;

// Custo do insumo na produção: preço proporcional ao que foi usado; sem peso, o preço inteiro.
export const custoInsumo = (precoPago: number, pesoPacoteG: number | null, usadoG: number | null) =>
  pesoPacoteG && usadoG ? Math.round((precoPago * usadoG) / pesoPacoteG) : precoPago;

// Sem arredondar: o arredondamento acontece por item.
export const custoPorKg = (total: number, rendimentoG: number) =>
  rendimentoG > 0 ? (total * 1000) / rendimentoG : 0;

export function custoPorcao(produto: Pick<Produto, "pesoFeijoadaG" | "embalagem" | "custo">, custoKg: number, maoDeObraKg: number) {
  if (!produto.pesoFeijoadaG) return { comida: produto.custo, embalagem: 0, maoDeObra: 0, total: produto.custo };
  const comida = Math.round((produto.pesoFeijoadaG * custoKg) / 1000);
  const maoDeObra = Math.round((produto.pesoFeijoadaG * maoDeObraKg) / 1000);
  return { comida, embalagem: produto.embalagem, maoDeObra, total: comida + produto.embalagem + maoDeObra };
}

// Custo da porção pela ficha técnica: arredonda só no fim.
export const custoFicha = (f: FichaTecnica) =>
  (f.rendimento > 0 ? Math.round((f.itens.reduce((s, i) => s + i.custo, 0) * f.porPorcao) / f.rendimento) : 0) + f.embalagem;

export const taxasIfoodBp = (p: Premissas) => p.ifoodComissaoBp.valor + p.ifoodOnlineBp.valor;
// Taxas do app sobre o preço: iFood (comissão + online) e 99Food (tudo numa taxa só). Venda direta não tem.
export const taxasCanalBp = (canal: Canal, p: Premissas) => (canal === "ifood" ? taxasIfoodBp(p) : canal === "food99" ? p.food99TaxaBp.valor : 0);

export function lucroCanal(preco: number, custo: number, canal: Canal, p: Premissas) {
  const taxas = pct(preco, taxasCanalBp(canal, p));
  const lucro = preco - taxas - custo;
  return { taxas, lucro, margem: preco ? lucro / preco : 0 };
}

export function precoMinimo(custo: number, canal: Canal, p: Premissas) {
  const bp = taxasCanalBp(canal, p) + p.margemDesejadaBp.valor;
  return bp >= 10000 ? Infinity : Math.ceil(custo / (1 - bp / 10000));
}

export function taxaPagamentoBp(forma: FormaPagamento, p: Premissas) {
  if (forma === "debito") return p.maqDebitoBp.valor;
  if (forma === "credito") return p.maqCreditoBp.valor;
  return 0; // pix, dinheiro; online dos apps já está nas taxas do app
}

export function calcPedido(ped: PedidoBase) {
  const bruto = ped.itens.reduce((s, i) => s + i.qtd * i.preco, 0);
  const desconto = Math.min(
    bruto,
    ped.desconto.tipo === "valor" ? ped.desconto.informado : pct(bruto, ped.desconto.informado),
  );
  const liquido = bruto - desconto;
  const cobrado = liquido + ped.taxaEntrega;
  let taxasIfood = 0;
  if (ehApp(ped.canal)) {
    taxasIfood = pct(ped.taxas.base === "bruto" ? bruto : liquido, ped.taxas.comissaoBp);
    if (ped.pagamento === "ifood_online") taxasIfood += pct(cobrado, ped.taxas.onlineBp);
  }
  const taxaPagamento = pct(cobrado, ped.taxas.pagamentoBp);
  const potesExtra = ped.poteExtra?.qtd ?? 0;
  const custoPotesExtra = potesExtra * (ped.poteExtra?.custo ?? 0);
  const marketing = ped.marketingApp ?? 0; // marketing que o app desconta da loja: custo, não desconto do cliente
  const custo = ped.itens.reduce((s, i) => s + i.qtd * (i.custo - (ped.semPote ? (i.embalagem ?? 0) : 0)), 0) + ped.custoEntrega + custoPotesExtra + marketing;
  const recebido = cobrado - taxasIfood - taxaPagamento;
  const lucro = recebido - custo;
  const maoDeObra = ped.itens.reduce((s, i) => s + i.qtd * i.maoDeObra, 0);
  const pesoG = ped.itens.reduce((s, i) => s + i.qtd * i.pesoG, 0);
  return { bruto, desconto, liquido, cobrado, taxasIfood, taxaPagamento, custo, recebido, lucro, margem: cobrado ? lucro / cobrado : 0, maoDeObra, pesoG, potesExtra, custoPotesExtra, marketing };
}
export type Totais = ReturnType<typeof calcPedido>;

export const mensalidadeIfood = (vendasIfoodMes: number, p: Premissas) =>
  vendasIfoodMes > p.ifoodLimiteMensalidade.valor ? p.ifoodMensalidade.valor : 0;

// produtoId → unidades a baixar do estoque
export function baixaEstoque(itens: ItemPedido[]) {
  const out: Record<string, number> = {};
  for (const i of itens) if (i.categoria === "bebida" && i.qtd > 0) out[i.produtoId] = (out[i.produtoId] ?? 0) + i.qtd;
  return out;
}

export function itemDoProduto(produto: Produto, canal: Canal, qtd: number, custoKg: number, p: Premissas): ItemPedido {
  const c = custoPorcao(produto, custoKg, p.maoDeObraKg.valor);
  return {
    produtoId: produto.id,
    nome: produto.nome,
    categoria: produto.categoria,
    qtd,
    preco: ehApp(canal) ? produto.precoIfood : produto.precoWhatsapp,
    custo: c.total,
    maoDeObra: c.maoDeObra,
    embalagem: c.embalagem,
    pesoG: produto.pesoFeijoadaG,
  };
}

// Divisão das vendas da projeção (premissas em bp). Se não somar 100%, vale a proporção entre elas (a tela avisa).
export function partesVendas(p: Premissas) {
  const d = p.parteDiretoBp.valor, i = p.parteIfoodBp.valor, n = p.parte99Bp.valor;
  const soma = d + i + n;
  return { direto: soma ? d / soma : 1, ifood: soma ? i / soma : 0, food99: soma ? n / soma : 0, soma };
}

// Projeção do mês para um cenário de porções por dia (uma porção por pedido).
// Site e WhatsApp usam o preço do WhatsApp; iFood e 99Food, o do iFood.
export function projecao(porDia: Record<string, number>, produtos: Produto[], custoKg: number, p: Premissas) {
  const dias = p.diasVendaMes.valor;
  const parte = partesVendas(p);
  let porcoesDia = 0, gDia = 0, fatDireto = 0, fatIfood = 0, fat99 = 0, embalagens = 0;
  for (const prod of produtos) {
    const n = porDia[prod.id] ?? 0;
    if (!n) continue;
    const mes = n * dias;
    porcoesDia += n;
    gDia += n * prod.pesoFeijoadaG;
    fatDireto += Math.round(mes * parte.direto * prod.precoWhatsapp);
    fatIfood += Math.round(mes * parte.ifood * prod.precoIfood);
    fat99 += Math.round(mes * parte.food99 * prod.precoIfood);
    embalagens += mes * prod.embalagem;
  }
  const gMes = gDia * dias;
  const pedidos = porcoesDia * dias;
  const faturamento = fatDireto + fatIfood + fat99;
  const ingredientes = Math.round((gMes * custoKg) / 1000);
  const maoDeObra = Math.round((gMes * p.maoDeObraKg.valor) / 1000);
  const taxasIfood = pct(fatIfood, taxasIfoodBp(p));
  const taxas99 = pct(fat99, p.food99TaxaBp.valor);
  const mensalidade = mensalidadeIfood(fatIfood, p);
  const entregasRecebidas = pedidos * p.taxaEntrega.valor;
  const custoEntregas = pedidos * p.custoEntrega.valor;
  const fixos = p.das.valor + p.divulgacao.valor + p.outrosFixos.valor + mensalidade;
  const receita = faturamento + entregasRecebidas;
  const variaveis = ingredientes + embalagens + maoDeObra + taxasIfood + taxas99 + custoEntregas;
  const lucro = receita - variaveis - fixos;
  const lucroPorPedido = pedidos ? (receita - variaveis) / pedidos : 0;
  const pedidosEmpate = lucroPorPedido > 0 ? Math.ceil(fixos / lucroPorPedido) : Infinity;
  return {
    porcoesDia, gDia, gMes, producoes: p.rendimentoG.valor ? gMes / p.rendimentoG.valor : 0, pedidos,
    fatDireto, fatIfood, fat99, faturamento, ingredientes, embalagens, maoDeObra, taxasIfood, taxas99, mensalidade,
    entregasRecebidas, custoEntregas, das: p.das.valor, divulgacao: p.divulgacao.valor, outrosFixos: p.outrosFixos.valor,
    receita, lucro, margem: receita ? lucro / receita : 0, familia: lucro + maoDeObra,
    receita12: receita * 12, cabeMei: receita * 12 <= p.limiteMei.valor,
    pedidosEmpate, pedidosEmpateDia: pedidosEmpate / dias,
  };
}
