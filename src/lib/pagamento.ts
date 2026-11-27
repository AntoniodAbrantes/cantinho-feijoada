// Sinal e quitação: o saldo do caixa conta só o dinheiro que já entrou.
import { calcPedido } from "./calc";
import { diaLocal } from "./format";
import { conta, type Pedido } from "./types";

export type StatusPagamento = "nao" | "sinal" | "pago";
export const NOME_STATUS_PAGAMENTO: Record<StatusPagamento, string> = { nao: "Não pago", sinal: "Sinal pago (50%)", pago: "Pago (100%)" };

// Encomenda: lançada pra outro dia.
export const ehEncomenda = (p: Pick<Pedido, "dia" | "criadoEm">) => p.dia > diaLocal(p.criadoEm);

// Pedido do dia sem registro é pago na entrega, como sempre foi. Encomenda entregue sem registro
// (de antes do controle) também conta como paga, pra não mexer no caixa que já fechou.
export const controlaPagamento = (p: Pedido) => !!p.pagamentos || (ehEncomenda(p) && p.status !== "entregue");

export function pagamentoDe(p: Pedido) {
  const { cobrado, recebido } = calcPedido(p);
  const r = p.pagamentos;
  const controlado = controlaPagamento(p);
  const pago = controlado ? (r?.sinal?.valor ?? 0) + (r?.quitacao?.valor ?? 0) : cobrado;
  const status: StatusPagamento = !controlado || r?.quitacao ? "pago" : r?.sinal ? "sinal" : "nao";
  // No caixa entra o recebido (já sem taxas), na proporção do que foi pago; quitado entra inteiro.
  const caixa = status === "pago" ? recebido : cobrado ? Math.round((recebido * Math.min(pago, cobrado)) / cobrado) : 0;
  return { controlado, status, pago, caixa, falta: status === "pago" ? 0 : Math.max(0, cobrado - pago), cobrado };
}

// Saldo do caixa (lado das vendas) e o que ainda falta receber das encomendas.
export function caixaVendas(pedidos: Pedido[]) {
  let entrou = 0;
  let aReceber = 0;
  let encomendas = 0;
  for (const p of pedidos) {
    if (!conta(p.status)) continue;
    const x = pagamentoDe(p);
    entrou += x.caixa;
    if (x.falta) {
      aReceber += x.falta;
      encomendas++;
    }
  }
  return { entrou, aReceber, encomendas };
}
