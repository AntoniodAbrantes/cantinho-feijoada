// Fechar o dia: o que o sistema tem por canal, contra o que os apps e o caixa mostram. Contas puras.
import { calcPedido } from "./calc";
import type { Resumo } from "./painel";
import { conta, type Canal, type Fechamento, type FechamentoApp, type FechamentoDireto, type Pedido } from "./types";

export const TOLERANCIA = 50; // centavos: até R$ 0,50 de diferença ainda bate
export type CanalApp = "ifood" | "food99";
export type CanalDireto = "site" | "whatsapp";
export const CANAIS_FECHAMENTO: Canal[] = ["site", "whatsapp", "ifood", "food99"];
export const ehCanalApp = (c: Canal): c is CanalApp => c === "ifood" || c === "food99";

export const APP_VAZIO: FechamentoApp = { pedidos: 0, bruto: 0, marketing: 0, taxas: 0, liquido: null };
export const DIRETO_VAZIO: FechamentoDireto = { pix: 0, dinheiro: 0, debito: 0, credito: 0 };
export const fechamentoVazio = (dia: string): Fechamento => ({ id: dia, apps: {}, diretos: {}, fechado: false, fechadoEm: null, fechadoPor: null });

// Pedidos que contam no dia e canal (novo e cancelado ficam de fora, como no painel).
export const pedidosDoDia = (pedidos: Pedido[], dia: string, canal: Canal) => pedidos.filter((p) => p.dia === dia && p.canal === canal && conta(p.status));

export function sistemaDoCanal(pedidos: Pedido[]) {
  const s = { pedidos: pedidos.length, bruto: 0, desconto: 0, total: 0, taxas: 0, marketing: 0, porForma: {} as Record<string, number> };
  for (const p of pedidos) {
    const t = calcPedido(p);
    s.bruto += t.bruto;
    s.desconto += t.desconto;
    s.total += t.cobrado;
    s.taxas += t.taxasIfood;
    s.marketing += t.marketing;
    s.porForma[p.pagamento] = (s.porForma[p.pagamento] ?? 0) + t.cobrado;
  }
  return s;
}
export type Sistema = ReturnType<typeof sistemaDoCanal>;

export const liquidoCalculado = (a: FechamentoApp) => a.bruto - a.marketing - a.taxas;
export const liquidoApp = (a: FechamentoApp) => a.liquido ?? liquidoCalculado(a);
export const recebidoDireto = (d: FechamentoDireto) => d.pix + d.dinheiro + d.debito + d.credito;

// Apps: o bruto e o nº de pedidos do painel do app contra o sistema. Site e WhatsApp: o recebido contra o total.
// null = nada digitado pra esse canal.
export function conferir(canal: Canal, s: Sistema, f: Fechamento | undefined) {
  const informado = ehCanalApp(canal) ? f?.apps[canal] : f?.diretos[canal as CanalDireto];
  if (!informado) return null;
  const difValor = ehCanalApp(canal) ? (informado as FechamentoApp).bruto - s.bruto : recebidoDireto(informado as FechamentoDireto) - s.total;
  const difPedidos = ehCanalApp(canal) ? (informado as FechamentoApp).pedidos - s.pedidos : 0;
  return { difValor, difPedidos, bate: Math.abs(difValor) <= TOLERANCIA && difPedidos === 0 };
}

// Dia com o app conferido: as taxas e o marketing de verdade substituem os estimados nos pedidos.
// Devolve, por app, quanto somar (real − estimado) e os dias conferidos.
export function ajusteApps(pedidos: Pedido[], fechamentos: Fechamento[], dentro: (dia: string) => boolean) {
  const out: Record<CanalApp, { taxas: number; marketing: number; dias: Set<string> }> = {
    ifood: { taxas: 0, marketing: 0, dias: new Set() },
    food99: { taxas: 0, marketing: 0, dias: new Set() },
  };
  for (const f of fechamentos) {
    if (!dentro(f.id)) continue;
    for (const c of ["ifood", "food99"] as const) {
      const a = f.apps[c];
      if (!a) continue;
      const s = sistemaDoCanal(pedidosDoDia(pedidos, f.id, c));
      out[c].taxas += a.taxas - s.taxas;
      out[c].marketing += a.marketing - s.marketing;
      out[c].dias.add(f.id);
    }
  }
  return out;
}

// Resumo com as taxas e o marketing reais no lugar dos estimados.
export function comAjuste(r: Resumo, a: { taxas: number; marketing: number }): Resumo {
  if (!a.taxas && !a.marketing) return r;
  const lucro = r.lucro - a.taxas - a.marketing;
  return {
    ...r,
    taxasIfood: r.taxasIfood + a.taxas,
    marketing: r.marketing + a.marketing,
    custo: r.custo + a.marketing,
    recebido: r.recebido - a.taxas,
    lucro,
    margem: r.cobrado ? lucro / r.cobrado : 0,
  };
}
