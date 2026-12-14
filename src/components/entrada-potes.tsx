"use client";
import { useState } from "react";
import { increment } from "firebase/firestore";
import { entradasValidas, nomeCurto, type LinhaEntrada } from "@/lib/estoque";
import { brl, diaLocal } from "@/lib/format";
import { novoId, useStore } from "@/lib/store";
import type { Compra } from "@/lib/types";
import { Botao, Chips } from "./ui";
import { Valor } from "./campos";
import { Folha } from "./folha";

// Compra de embalagens: quais potes chegaram e quantos. Entra no estoque e marca a compra (compra.potes),
// tudo no mesmo lote: a mesma compra nunca dá entrada duas vezes.
export function EntradaPotes({ compra, inicial, onFim }: { compra: Pick<Compra, "id" | "data" | "descricao" | "valor">; inicial?: LinhaEntrada[]; onFim: () => void }) {
  const { embalagens, lote, avisar } = useStore();
  const [linhas, setLinhas] = useState<LinhaEntrada[]>(() => inicial ?? [{ embalagemId: "", qtd: 0, valor: compra.valor }]);
  const validas = entradasValidas(linhas);
  const mudar = (n: number, l: Partial<LinhaEntrada>) => setLinhas(linhas.map((x, k) => (k === n ? { ...x, ...l } : x)));

  const dar = () => {
    const em = compra.data === diaLocal() ? Date.now() : Date.parse(`${compra.data}T12:00:00-03:00`);
    lote([
      ...validas.flatMap((l) => [
        { caminho: `embalagens/${l.embalagemId}`, dados: { quantidade: increment(l.qtd), ...(l.custo !== null && { custo: l.custo }) } },
        { caminho: `movimentacoes/${novoId("movimentacoes")}`, dados: { em, dia: compra.data, embalagemId: l.embalagemId, qtd: l.qtd, tipo: "compra", pedidoId: null, obs: `Compra: ${compra.descricao}` } },
      ]),
      { caminho: `compras/${compra.id}`, dados: { potes: validas.map(({ embalagemId, qtd }) => ({ embalagemId, qtd })) } },
    ]);
    avisar(`Estoque: ${validas.map((l) => `+${l.qtd} ${nomeCurto(embalagens.find((e) => e.id === l.embalagemId)!)}`).join(", ")}.`);
    onFim();
  };

  return (
    <Folha aberta onFechar={onFim} titulo="Entrou pote no estoque?">
      <div className="flex max-h-[65dvh] flex-col gap-4 overflow-y-auto pb-1">
        <p className="text-creme-2">
          {compra.descricao} · {brl(compra.valor)}
        </p>
        {linhas.map((l, n) => (
          <div key={n} className="flex flex-col gap-3 rounded-[var(--radius-ctl)] bg-tisna p-3">
            <Chips rotulo="Pote" valor={l.embalagemId} onChange={(embalagemId) => mudar(n, { embalagemId })} opcoes={embalagens.map((e) => ({ v: e.id, t: nomeCurto(e) }))} />
            <div className="grid grid-cols-2 gap-3">
              <Valor rotulo="Quantas unidades" valor={l.qtd} onChange={(qtd) => mudar(n, { qtd })} prefixo="" casas={0} />
              <Valor rotulo="Valor pago" valor={l.valor} onChange={(valor) => mudar(n, { valor })} />
            </div>
            {l.valor > 0 && l.qtd > 0 && <p className="num text-sm text-creme-3">Custo por unidade: {brl(Math.round(l.valor / l.qtd))}</p>}
          </div>
        ))}
        <Botao variante="fantasma" onClick={() => setLinhas([...linhas, { embalagemId: "", qtd: 0, valor: 0 }])} className="self-start">
          Mais um pote
        </Botao>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Botao onClick={onFim}>Não era pote</Botao>
        <Botao variante="principal" disabled={!validas.length} onClick={dar}>
          Dar entrada
        </Botao>
      </div>
    </Folha>
  );
}
