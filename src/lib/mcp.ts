// Contas puras do servidor MCP (sem Firestore): período, canal e conferência da compra.
import { fimDeSemana, somaDias } from "./format";
import type { Canal, CategoriaCompra, Compra, ItemCompra } from "./types";

// Data de verdade no formato aaaa-mm-dd (31/02 não passa).
export const diaValido = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && somaDias(d, 0) === d;

// "hoje", "ontem", "fim_de_semana", "fim_de_semana_passado", "mes", "mes_passado",
// "aaaa-mm" (mês inteiro), "aaaa-mm-dd" (um dia) ou "aaaa-mm-dd:aaaa-mm-dd".
export function intervalo(periodo: string, hoje: string): [string, string] {
  const p = periodo.trim().toLowerCase();
  const mes = (m: string): [string, string] => {
    const fim = somaDias(`${m}-28`, 4).slice(0, 7); // 28 + 4 cai sempre no mês seguinte
    return [`${m}-01`, somaDias(`${fim}-01`, -1)];
  };
  if (p === "hoje") return [hoje, hoje];
  if (p === "ontem") return [somaDias(hoje, -1), somaDias(hoje, -1)];
  if (p === "fim_de_semana" || p === "fim_de_semana_passado") {
    const sexta = somaDias(fimDeSemana(hoje), p === "fim_de_semana" ? 0 : -7);
    return [sexta, somaDias(sexta, 2)];
  }
  if (p === "mes") return [`${hoje.slice(0, 7)}-01`, hoje];
  if (p === "mes_passado") return mes(somaDias(`${hoje.slice(0, 7)}-01`, -1).slice(0, 7));
  if (/^\d{4}-\d{2}$/.test(p) && diaValido(`${p}-01`)) return mes(p);
  if (diaValido(p)) return [p, p];
  const [a, b] = p.split(":");
  if (a && b && diaValido(a) && diaValido(b) && a <= b) return [a, b];
  throw new Error(`Período "${periodo}" não entendido. Use hoje, ontem, fim_de_semana, fim_de_semana_passado, mes, mes_passado, aaaa-mm, aaaa-mm-dd ou aaaa-mm-dd:aaaa-mm-dd.`);
}

// Nome que o dono fala → canal do sistema. Site e WhatsApp têm o mesmo preço; iFood e 99 também.
export const CANAIS = { site: "site", whatsapp: "whatsapp", ifood: "ifood", "99": "food99" } as const satisfies Record<string, Canal>;
export type CanalMcp = keyof typeof CANAIS;
export const NOME_CANAL: Record<Canal, string> = { site: "Site", whatsapp: "WhatsApp", ifood: "iFood", food99: "99" };
export const campoPreco = (c: Canal) => (c === "site" || c === "whatsapp" ? "precoWhatsapp" : "precoIfood");

export const centavos = (reais: number) => Math.round(reais * 100);
export const reais = (centavos: number) => centavos / 100;

// Busca sem acento e sem caixa.
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export interface ItemEntrada {
  nome: string;
  qtd: number;
  unidade: "kg" | "un";
  valor: number; // reais, total do item
  para?: string;
}

// Itens em reais → itens da compra em centavos. A soma tem que bater com o total (1 centavo de folga).
export function itensDaCompra(itens: ItemEntrada[], total: number): ItemCompra[] {
  const saida = itens.map((i) => ({ nome: i.nome.trim(), qtd: i.qtd, unidade: i.unidade, valor: centavos(i.valor), preco: Math.round(centavos(i.valor) / i.qtd), para: i.para?.trim() ?? "" }));
  const soma = saida.reduce((s, i) => s + i.valor, 0);
  if (Math.abs(soma - centavos(total)) > 1)
    throw new Error(`Os itens somam R$ ${reais(soma).toFixed(2)}, mas o total informado é R$ ${total.toFixed(2)}. Confere os valores antes de lançar.`);
  return saida;
}

// Mesma data + total + categoria lançada nas últimas 24 h. Compra das telas não tem hora de lançamento:
// conta sempre, por segurança (o Claude não deve relançar o que o dono já lançou).
export const JANELA_DUPLICATA = 24 * 3_600_000;
export const compraDuplicada = (compras: Pick<Compra, "data" | "valor" | "categoria" | "criadoEm">[], data: string, valor: number, categoria: CategoriaCompra, agora: number) =>
  compras.some((c) => c.data === data && c.valor === valor && c.categoria === categoria && (c.criadoEm === undefined || agora - c.criadoEm < JANELA_DUPLICATA));

// Página de uma lista (1 em diante).
export function paginar<T>(itens: T[], pagina: number, porPagina: number) {
  const paginas = Math.max(1, Math.ceil(itens.length / porPagina));
  return { total: itens.length, pagina, paginas, itens: itens.slice((pagina - 1) * porPagina, pagina * porPagina) };
}
