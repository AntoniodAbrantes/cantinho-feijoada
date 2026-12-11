"use client";
import { useState } from "react";
import { Folha } from "./folha";
import { IconImprimir } from "./icons";
import { Botao } from "./ui";

export type Via = "entrega" | "cozinha" | "ambas";

// Abre o cupom numa aba nova: ela chama a impressão sozinha e fecha depois.
export function BotaoImprimir({ id, compacto }: { id: string; compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const imprimir = (via: Via) => {
    setAberto(false);
    window.open(`/admin/pedidos/${id}/cupom?via=${via}`, "_blank");
  };
  return (
    <>
      {compacto ? (
        <button onClick={() => setAberto(true)} aria-label="Imprimir pedido" className="grid w-14 shrink-0 place-items-center rounded-[var(--radius-card)] bg-brasa text-creme-2 active:scale-[0.97]">
          <IconImprimir />
        </button>
      ) : (
        <Botao onClick={() => setAberto(true)} className="mt-3 w-full">
          <IconImprimir /> Imprimir pedido
        </Botao>
      )}
      {aberto && (
        <Folha aberta onFechar={() => setAberto(false)} titulo="Imprimir pedido">
          <div className="flex flex-col gap-3">
            <Botao variante="principal" onClick={() => imprimir("entrega")}>Via de entrega</Botao>
            <Botao onClick={() => imprimir("cozinha")}>Via da cozinha</Botao>
            <Botao onClick={() => imprimir("ambas")}>As duas vias</Botao>
            <p className="text-sm text-creme-3">A via da cozinha sai só com itens e observações, sem valores.</p>
          </div>
        </Folha>
      )}
    </>
  );
}
