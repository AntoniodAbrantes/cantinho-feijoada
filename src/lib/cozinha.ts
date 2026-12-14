// Espelho do pedido pra TV da cozinha (cozinha/{pedidoId}): só o que a cozinha precisa ver.
// Sem cliente, telefone, endereço nem valores. Sem undefined: o Firestore recusa o documento inteiro.
import type { Pedido } from "./types";

export const CAMPOS_COZINHA = ["numero", "canal", "status", "itens", "obs", "criadoEm", "agendadoPara", "dia"] as const;

export type PedidoCozinha = Pick<Pedido, "canal" | "status" | "obs" | "criadoEm" | "dia" | "numero" | "agendadoPara"> & { itens: { nome: string; qtd: number }[] };

export const espelhoCozinha = (p: Pick<Pedido, "canal" | "status" | "itens" | "obs" | "criadoEm" | "dia" | "numero" | "agendadoPara">): PedidoCozinha => ({
  canal: p.canal,
  status: p.status,
  itens: p.itens.map((i) => ({ nome: i.nome, qtd: i.qtd })),
  obs: p.obs ?? "", // pedido antigo sem o campo: undefined derrubaria o lote do status
  criadoEm: p.criadoEm,
  dia: p.dia,
  ...(p.numero !== undefined && { numero: p.numero }),
  ...(p.agendadoPara !== undefined && { agendadoPara: p.agendadoPara }),
});
