// Nota fiscal do mercado (NFC-e): chave de acesso, nomes da nota e conferência dos valores.
// Valores sempre os da nota: aqui só confere e divide, nunca estima.
import { dataBr } from "./format";
import type { Apelido, CategoriaCompra, Compra, Insumo, ItemCompra, Nota, Producao } from "./types";

// Categorias de compra, na ordem das telas (Caixa e nota).
export const CATEGORIAS_COMPRA: { v: CategoriaCompra; t: string }[] = [
  { v: "ingredientes", t: "Ingredientes da feijoada" },
  { v: "ingredientes_bolinho", t: "Ingredientes do bolinho" },
  { v: "embalagens", t: "Embalagens" },
  { v: "bebidas", t: "Bebidas" },
  { v: "divulgacao", t: "Divulgação" },
  { v: "mimo", t: "Mimo ao cliente" },
  { v: "outros", t: "Outros" },
];

// O que a leitura devolve: centavos e quilos como estão na nota; null quando não dá pra ler.
export interface NotaLida {
  chave: string | null;
  data: string | null;
  mercado: string | null;
  cnpj: string | null;
  pagamento: string | null;
  total: number | null;
  desconto: number;
  itens: { nome: string; qtd: number; unidade: "kg" | "un"; preco: number; valor: number; desconto: number }[];
  legivel: boolean;
  observacao: string;
}

// Resposta da rota /api/nota.
export type Leitura = { origem: "sefaz" | "foto"; chave: string | null; nota: NotaLida; aviso?: string };

// Linha da tela de revisão: item da nota + para onde vai.
export interface LinhaNota extends ItemCompra {
  categoria: CategoriaCompra | null;
  ignorar: boolean;
}

// Dígito verificador da chave: módulo 11, pesos 2 a 9 da direita pra esquerda.
export function chaveValida(chave: string) {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(chave[i]) * peso;
  const resto = soma % 11;
  return Number(chave[43]) === (resto < 2 ? 0 : 11 - resto);
}

// Chave a partir do link do QR (p=CHAVE|...) ou do texto impresso (44 dígitos, com ou sem espaços).
export function chaveDoTexto(texto: string) {
  const candidatos = [...texto.matchAll(/\d[\d\s.]{42,}\d/g)].map((m) => m[0].replace(/\D/g, ""));
  for (const c of candidatos) {
    for (let i = 0; i + 44 <= c.length; i++) if (chaveValida(c.slice(i, i + 44))) return c.slice(i, i + 44);
  }
  return null;
}

// Partes fixas da chave: UF 25 = Paraíba, modelo 65 = NFC-e.
export const infoChave = (chave: string) => ({
  uf: chave.slice(0, 2),
  mes: `20${chave.slice(2, 4)}-${chave.slice(4, 6)}`,
  cnpj: chave.slice(6, 20),
  modelo: chave.slice(20, 22),
  numero: Number(chave.slice(25, 34)),
});

// "Ling. Calab. PERDIGÃO" e "LING CALAB PERDIGAO" viram o mesmo apelido.
export const normalizarNome = (nome: string) =>
  nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

// Sem chave, a mesma compra é a mesma data + mercado + total.
export const idNota = (n: { chave: string | null; data: string; mercado: string; total: number }) =>
  n.chave ?? `${n.data}-${normalizarNome(n.mercado).replace(/ /g, "-").toLowerCase()}-${n.total}`;

// Consulta pública da nota no portal (a mesma do QR).
export const linkSefaz = (chave: string) => `https://www4.sefaz.pb.gov.br/atf/seg/SEGf_AcessarFuncao.jsp?cdFuncao=FIS_1410&p=${chave}|2|1|1|`;

export const sugestao = (nomeNota: string, apelidos: Record<string, Apelido>): Apelido | null => apelidos[normalizarNome(nomeNota)] ?? null;

// Peso × preço bate com o valor do item? A nota arredonda por item, então tolera 1 centavo.
export const itemConfere = (i: Pick<ItemCompra, "qtd" | "preco" | "valor">) => Math.abs(Math.round(i.qtd * i.preco) - i.valor) <= 1;

// Soma de todas as linhas lidas (ignorar não tira da conta: o item estava na nota) contra o total pago.
export function conferirNota(linhas: Pick<ItemCompra, "valor" | "desconto">[], total: number, descontoNota: number) {
  const soma = linhas.reduce((s, l) => s + l.valor - (l.desconto ?? 0), 0) - descontoNota;
  return { soma, diferenca: total - soma };
}

// Divide uma linha em duas, com `qtdParte` na primeira. Valor e desconto saem na proporção e a soma fica igual à da nota.
export function dividir<T extends ItemCompra>(item: T, qtdParte: number): [T, T] {
  if (!(qtdParte > 0 && qtdParte < item.qtd)) throw new Error("A parte tem que ser maior que zero e menor que o item.");
  const fracao = qtdParte / item.qtd;
  const valor = Math.round(item.valor * fracao);
  const desconto = item.desconto ? Math.round(item.desconto * fracao) : undefined;
  const resto = Math.round((item.qtd - qtdParte) * 1000) / 1000;
  return [
    { ...item, qtd: qtdParte, valor, ...(desconto !== undefined && { desconto }) },
    { ...item, qtd: resto, valor: item.valor - valor, ...(desconto !== undefined && { desconto: item.desconto! - desconto }) },
  ];
}

// Itens lidos → linhas da revisão, já com o nome e a categoria que o dono usou da última vez.
export const linhasDaNota = (itens: NotaLida["itens"], apelidos: Record<string, Apelido>): LinhaNota[] =>
  itens.map((i) => {
    const a = sugestao(i.nome, apelidos);
    return { nome: a?.nome ?? i.nome, nomeNota: i.nome, qtd: i.qtd, unidade: i.unidade, preco: i.preco, valor: i.valor, desconto: i.desconto, para: "", categoria: a?.categoria ?? null, ignorar: false };
  });

// Linhas que entram, agrupadas por categoria (uma compra por categoria). Linha sem categoria barra o lançamento.
export function porCategoria<T extends LinhaNota>(linhas: T[]) {
  const grupos: Partial<Record<CategoriaCompra, T[]>> = {};
  for (const l of linhas) {
    if (l.ignorar) continue;
    if (!l.categoria) throw new Error(`Falta a categoria de ${l.nomeNota ?? l.nome}.`);
    (grupos[l.categoria] ??= []).push(l);
  }
  return grupos;
}

// Divide um valor em partes proporcionais aos pesos; a soma das partes é exatamente o valor (maior resto).
export function ratear(valor: number, pesos: number[]) {
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (!valor || soma <= 0) return pesos.map(() => 0);
  const exatas = pesos.map((p) => (valor * p) / soma);
  const partes = exatas.map(Math.floor);
  const ordem = exatas.map((e, i) => [e - partes[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0, falta = valor - partes.reduce((s, p) => s + p, 0); k < falta; k++) partes[ordem[k][1]]++;
  return partes;
}

const PARA: Partial<Record<CategoriaCompra, string>> = { ingredientes: "Feijoada", ingredientes_bolinho: "Bolinho" };
const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS_COMPRA.map((c) => [c.v, c.t])) as Record<CategoriaCompra, string>;

export type DadosNota = Omit<Nota, "id" | "criadaEm">;

// Nota revisada → documento da nota, uma compra por categoria e os apelidos aprendidos.
// O desconto da nota inteira se divide entre os itens pelo valor de cada um (os de fora levam a parte deles).
export function montarLancamento(linhas: LinhaNota[], nota: DadosNota, criadaEm: number) {
  const id = idNota(nota);
  const rateio = ratear(nota.desconto, linhas.map((l) => l.valor - (l.desconto ?? 0)));
  const comRateio = linhas.map((l, i) => ({ ...l, desconto: (l.desconto ?? 0) + rateio[i] }));
  const compras: Compra[] = Object.entries(porCategoria(comRateio)).map(([cat, ls]) => {
    const categoria = cat as CategoriaCompra;
    // Sem undefined: o Firestore recusa o documento inteiro.
    const itens: ItemCompra[] = ls!.map((l) => ({ nome: l.nome.trim(), nomeNota: l.nomeNota ?? l.nome, qtd: l.qtd, unidade: l.unidade, preco: l.preco, valor: l.valor, desconto: l.desconto, para: PARA[categoria] ?? "" }));
    return {
      id: `${id}-${categoria}`,
      data: nota.data,
      descricao: `${nota.mercado}: ${NOME_CATEGORIA[categoria].toLowerCase()}`,
      categoria,
      valor: itens.reduce((s, i) => s + i.valor - (i.desconto ?? 0), 0),
      obs: nota.pagamento,
      itens,
      notaId: id,
    };
  });
  const apelidos = new Map<string, Apelido>();
  for (const l of linhas) {
    const chave = normalizarNome(l.nomeNota ?? "");
    if (!l.ignorar && l.categoria && chave) apelidos.set(chave, { id: chave, nome: l.nome.trim(), categoria: l.categoria });
  }
  return { nota: { id, ...nota, criadaEm } satisfies Nota, compras, apelidos: [...apelidos.values()] };
}

// Compras de ingredientes da feijoada com itens: as que a produção pode puxar.
// Item marcado pro bolinho fica de fora (compra antiga juntava os dois).
// Lançada à mão (sem itens) também conta: vira um insumo só, pelo valor total.
export const comprasDaFeijoada = (compras: Compra[]) => compras.filter((c) => c.categoria === "ingredientes" && (!c.itens?.length || c.itens.some((i) => i.para !== "Bolinho")));

// As que entram por padrão: feitas depois da produção anterior até o dia desta.
export function comprasDoPeriodo(compras: Compra[], producoes: Producao[], p: Producao) {
  const anterior = producoes.filter((x) => x.id !== p.id && x.data < p.data).reduce((m, x) => (x.data > m ? x.data : m), "");
  return comprasDaFeijoada(compras).filter((c) => c.data > anterior && c.data <= p.data);
}

// Itens da compra → insumos da produção, pelo que foi pago (já sem desconto).
// Bandejas do mesmo produto viram um insumo só, com peso e valor somados.
export function insumosDaCompra(c: Compra): Insumo[] {
  if (!c.itens?.length) return [{ nome: c.descricao || "Compra", precoPago: c.valor, pesoPacoteG: null, usadoG: null, custo: c.valor, obs: `${c.semNota ? "sem nota" : "lançada à mão"} em ${dataBr(c.data)}`, compraId: c.id }];
  const porNome = new Map<string, Insumo>();
  for (const i of c.itens ?? []) {
    if (i.para === "Bolinho") continue;
    const pago = i.valor - (i.desconto ?? 0);
    const g = i.unidade === "kg" ? Math.round(i.qtd * 1000) : null;
    const chave = `${normalizarNome(i.nome)}|${i.unidade}`;
    const x = porNome.get(chave);
    if (x) {
      x.precoPago += pago;
      x.custo += pago;
      x.pesoPacoteG = x.pesoPacoteG !== null && g !== null ? x.pesoPacoteG + g : null;
    } else porNome.set(chave, { nome: i.nome, precoPago: pago, pesoPacoteG: g, usadoG: null, custo: pago, obs: `nota de ${dataBr(c.data)}`, compraId: c.id });
  }
  return [...porNome.values()];
}

