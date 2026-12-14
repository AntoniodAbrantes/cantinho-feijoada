// Regras do pedido pelo site. As mesmas funções rodam no navegador (para avisar cedo) e na rota do pedido (que decide).
import { baixaEstoque } from "./calc";
import { fimDeSemana } from "./format";
import type { EntregaSite, Ponto } from "./entrega";
import type { Categoria, Endereco, FormaPagamento, Loja, Pedido, Produto, TempoEntrega } from "./types";

// shortcut: limites propostos no plano, ainda a confirmar com o Antonio.
export const LIMITE_ITEM = 10;
export const LIMITE_PEDIDO = 20;

export interface ItemSite {
  id: string;
  nome: string;
  categoria: Categoria;
  preco: number;
  pesoG: number;
  esgotado: boolean;
  livre?: number; // bebida: estoque menos o que está reservado em pedido "novo"
  descricao?: string;
}

// Estoque de um fim de semana (sexta = fds): cada um tem a sua panela e os seus pedidos.
export interface EstoqueFds {
  fds: string;
  itens: ItemSite[];
  restaG: number;
}

export interface DadosSite {
  itens: ItemSite[]; // vitrine: esgotado só se esgotou em todos os fins de semana que dá pra pedir
  restaG: number; // vitrine: o maior que sobra entre eles
  estoques: EstoqueFds[]; // de hoje (loja aberta) e de cada fim de semana com horário pra agendar
  taxaEntrega: number; // fixa, das premissas: vale quando entrega.ativo é false
  entrega: EntregaSite;
  loja: Loja;
  aberta: boolean;
  tempo: TempoEntrega; // o site acompanha ao vivo (config/tempo); este é o da hora em que a página foi feita
}

// Produtos marcados para o site, com o preço do WhatsApp (venda direta, sem comissão).
export function cardapioSite(produtos: Produto[], pedidosFds: Pedido[], restaG: number): ItemSite[] {
  const reservado: Record<string, number> = {};
  for (const p of pedidosFds)
    if (p.status === "novo") for (const [id, q] of Object.entries(baixaEstoque(p.itens))) reservado[id] = (reservado[id] ?? 0) + q;
  return produtos
    .filter((p) => p.ativoSite)
    .sort((a, b) => a.ordem - b.ordem)
    .map((p) => {
      const livre = p.categoria === "bebida" ? Math.max(0, (p.estoque ?? 0) - (reservado[p.id] ?? 0)) : undefined;
      const esgotado = !!p.esgotadoSite || (p.categoria === "feijoada" && restaG < p.pesoFeijoadaG) || livre === 0;
      return { id: p.id, nome: p.nome, categoria: p.categoria, preco: p.precoWhatsapp, pesoG: p.pesoFeijoadaG, esgotado, ...(livre !== undefined && { livre }), ...(p.descricao && { descricao: p.descricao }) };
    });
}

// Vitrine com vários fins de semana: o item aparece se algum deles ainda tem. Quem decide é o dia escolhido.
export function combinarEstoques(estoques: EstoqueFds[]): Pick<DadosSite, "itens" | "restaG"> {
  if (!estoques.length) return { itens: [], restaG: 0 };
  const itens = estoques[0].itens.map((i) => {
    const doItem = estoques.map((e) => e.itens.find((x) => x.id === i.id)).filter((x) => x !== undefined);
    const livres = doItem.map((x) => x.livre).filter((x) => x !== undefined);
    return { ...i, esgotado: doItem.every((x) => x.esgotado), ...(livres.length && { livre: Math.max(...livres) }) };
  });
  return { itens, restaG: Math.max(...estoques.map((e) => e.restaG)) };
}

// Estoque do fim de semana do dia (o da entrega). Sem esse fim de semana carregado, vale a vitrine.
export const estoqueDoDia = (d: Pick<DadosSite, "itens" | "restaG" | "estoques">, dia: string) => d.estoques.find((e) => e.fds === fimDeSemana(dia)) ?? d;

export type Carrinho = Record<string, number>; // produtoId → quantidade

// Primeiro problema do carrinho, ou null.
export function erroCarrinho(qtd: Carrinho, itens: ItemSite[], restaG: number): string | null {
  let n = 0;
  let g = 0;
  for (const [id, q] of Object.entries(qtd)) {
    if (q === 0) continue;
    const i = itens.find((x) => x.id === id);
    if (!i) return "Tem item que saiu do cardápio. Tira ele e tenta de novo.";
    if (!Number.isInteger(q) || q < 0) return "Quantidade inválida.";
    if (i.esgotado) return `${i.nome} esgotou.`;
    if (q > LIMITE_ITEM) return `No site dá pra pedir até ${LIMITE_ITEM} de cada item.`;
    if (i.livre !== undefined && q > i.livre) return `De ${i.nome} só restam ${i.livre}.`;
    n += q;
    g += q * i.pesoG;
  }
  if (!n) return "O carrinho tá vazio.";
  if (n > LIMITE_PEDIDO) return `No site dá pra pedir até ${LIMITE_PEDIDO} itens. Pra mais, chama no WhatsApp.`;
  if (g > restaG) return "Não tem feijoada pra tudo isso. Diminui um pouco.";
  return null;
}

export const subtotal = (qtd: Carrinho, itens: ItemSite[]) =>
  itens.reduce((s, i) => s + (qtd[i.id] ?? 0) * i.preco, 0);

export type PagamentoSite = Exclude<FormaPagamento, "ifood_online" | "food99_online">;
export const PAGAMENTOS: { v: PagamentoSite; t: string }[] = [
  { v: "pix", t: "Pix" },
  { v: "dinheiro", t: "Dinheiro" },
  { v: "debito", t: "Débito" },
  { v: "credito", t: "Crédito" },
];
export const NOME_PAGAMENTO = Object.fromEntries(PAGAMENTOS.map((p) => [p.v, p.t])) as Record<PagamentoSite, string>;
export interface DadosCliente {
  nome: string;
  telefone: string; // só dígitos, com DDD
  endereco: Endereco;
  local?: Ponto; // pino no mapa (quando a taxa é por distância)
  pagamento: PagamentoSite;
  trocoPara: number; // 0 = sem troco
  obs: string;
  agendado?: number; // começo da faixa agendada (epoch ms); sem = pra agora
  premio?: { escolhidoId: string }; // usar o presente do Selo do Cantinho neste pedido (a rota confere)
  cupom?: string; // código do cupom (a rota confere)
}
export type CampoCliente = "nome" | "telefone" | "rua" | "numero" | "bairro" | "complemento" | "referencia" | "cep" | "cidade" | "pagamento" | "trocoPara" | "obs";

const texto = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max;

// Erros por campo (vazio = tudo certo). total = itens + entrega, para conferir o troco.
export function errosCliente(d: DadosCliente, total: number): Partial<Record<CampoCliente, string>> {
  const e: Partial<Record<CampoCliente, string>> = {};
  const e2 = d.endereco ?? ({} as Endereco);
  if (!texto(d.nome, 60) || d.nome.trim().length < 2) e.nome = "Diz seu nome pra gente.";
  if (typeof d.telefone !== "string" || !/^[1-9]{2}9?\d{8}$/.test(d.telefone)) e.telefone = "Confere o WhatsApp com DDD.";
  if (!texto(e2.rua, 100) || !e2.rua.trim()) e.rua = "Falta a rua.";
  if (!texto(e2.numero, 10) || !e2.numero.trim()) e.numero = "Falta o número.";
  if (!texto(e2.bairro, 60) || !e2.bairro.trim()) e.bairro = "Falta o bairro.";
  if (!texto(e2.complemento, 60)) e.complemento = "Complemento muito longo.";
  if (!texto(e2.referencia, 100)) e.referencia = "Referência muito longa.";
  if (e2.cep !== undefined && e2.cep !== "" && !/^\d{8}$/.test(e2.cep)) e.cep = "CEP tem 8 números.";
  if (e2.cidade !== undefined && !texto(e2.cidade, 40)) e.cidade = "Cidade muito longa.";
  if (!["pix", "dinheiro", "debito", "credito"].includes(d.pagamento)) e.pagamento = "Escolhe como vai pagar.";
  if (d.pagamento === "dinheiro" && d.trocoPara && (!Number.isInteger(d.trocoPara) || d.trocoPara < total || d.trocoPara > 100000))
    e.trocoPara = "O troco tem que ser pra um valor maior que o total.";
  if (!texto(d.obs, 300)) e.obs = "Recado muito longo (até 300 letras).";
  return e;
}

// (83) 99824-4099 enquanto digita.
export function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  const r = d.slice(2);
  const corte = d.length === 11 ? 5 : 4;
  return `(${d.slice(0, 2)}) ${r.length > corte ? `${r.slice(0, corte)}-${r.slice(corte)}` : r}`;
}
