// Precificação: a tabela de preços com as mesmas contas de Custo e preço, e o lucro real por produto.
import { calcPedido, custoPorcao, lucroCanal, precoMinimo } from "./calc";
import { conta, ehSimples, type Canal, type Pedido, type Premissas, type Produto } from "./types";

// WhatsApp e site usam o mesmo preço; iFood e 99Food também.
export const CANAIS_PRECO = ["whatsapp", "ifood", "food99"] as const;
export type CanalPreco = (typeof CANAIS_PRECO)[number];
export const canalDoPreco = (c: Canal): CanalPreco => (c === "site" ? "whatsapp" : c);
export const precoNoCanal = (p: Pick<Produto, "precoWhatsapp" | "precoIfood">, c: CanalPreco) => (c === "whatsapp" ? p.precoWhatsapp : p.precoIfood);
export const vendeNo = (p: Pick<Produto, "ativoWhatsapp" | "ativoIfood" | "ativoSite" | "precoIfood">, c: CanalPreco) =>
  c === "whatsapp" ? p.ativoWhatsapp || !!p.ativoSite : p.ativoIfood && p.precoIfood > 0;
export const ativo = (p: Produto) => CANAIS_PRECO.some((c) => vendeNo(p, c));

// Uma linha da tabela: custo da porção e, por canal, preço, taxas, lucro, margem e preço mínimo.
export function linhaPreco(p: Produto, custoKg: number, prem: Premissas) {
  const custo = custoPorcao(p, custoKg, prem.maoDeObraKg.valor);
  const canal = (c: CanalPreco) => {
    const preco = precoNoCanal(p, c);
    return { vende: vendeNo(p, c), preco, ...lucroCanal(preco, custo.total, c, prem), minimo: precoMinimo(custo.total, c, prem) };
  };
  return { custo, canais: { whatsapp: canal("whatsapp"), ifood: canal("ifood"), food99: canal("food99") } };
}
export type LinhaPreco = ReturnType<typeof linhaPreco>;

// Verde: margem ≥ desejada. Amarelo: até 5 pontos abaixo. Vermelho: mais abaixo, ou lucro negativo.
export type CorMargem = "ok" | "perto" | "abaixo";
export function corMargem(margem: number, lucro: number, desejadaBp: number): CorMargem {
  if (lucro < 0) return "abaixo";
  const bp = Math.round(margem * 10000);
  return bp >= desejadaBp ? "ok" : bp >= desejadaBp - 500 ? "perto" : "abaixo";
}

// Ordem da tabela: feijoadas completas, simples, petiscos, adicionais, bebidas.
const GRUPO = (p: Produto) => (p.categoria === "feijoada" ? (ehSimples(p) ? 1 : 0) : p.categoria === "petisco" ? 2 : p.categoria === "adicional" ? 3 : 4);
export const NOME_GRUPO = ["Feijoada completa", "Feijoada simples", "Petiscos", "Adicionais", "Bebidas"];
export const grupos = (produtos: Produto[]) =>
  NOME_GRUPO.map((nome, g) => ({ nome, produtos: produtos.filter((p) => ativo(p) && GRUPO(p) === g).sort((a, b) => a.ordem - b.ordem) })).filter((x) => x.produtos.length);

// Lucro de verdade por porção, por produto e canal, nos pedidos que contam. O desconto, as taxas (app e
// maquininha) e o marketing do app se dividem entre os itens pelo valor de cada um. A entrega fica de fora,
// como no previsto (que é por porção). Presente da fidelidade não entra.
export function realPorProduto(pedidos: Pedido[]) {
  const m = new Map<string, { qtd: number; lucro: number }>();
  for (const p of pedidos) {
    if (!conta(p.status)) continue;
    const t = calcPedido(p);
    if (!t.bruto) continue;
    const deduz = t.desconto + t.taxasIfood + t.taxaPagamento + t.marketing;
    for (const i of p.itens) {
      if (i.brinde || !i.qtd) continue;
      const receita = i.qtd * i.preco;
      const custo = i.qtd * (i.custo - (p.semPote ? (i.embalagem ?? 0) : 0));
      const k = `${i.produtoId}|${canalDoPreco(p.canal)}`;
      const x = m.get(k) ?? { qtd: 0, lucro: 0 };
      x.qtd += i.qtd;
      x.lucro += receita - (deduz * receita) / t.bruto - custo;
      m.set(k, x);
    }
  }
  return m;
}

// Diferença que merece destaque: mais de 10% do previsto.
export const difereMuito = (previsto: number, real: number) => Math.abs(real - previsto) > Math.abs(previsto) * 0.1;
