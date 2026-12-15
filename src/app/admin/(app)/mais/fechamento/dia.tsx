"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { calcPedido } from "@/lib/calc";
import {
  CANAIS_FECHAMENTO, FONTES, NOME_FONTE, contasDia, diasFechaveis, idFechamento, infoDia, itensDoPeriodo, linhasCsv, resumoTexto, usaEstimativa,
  type Fonte,
} from "@/lib/fechamento";
import { brl, dataBr, diaLocal, horaLocal, nomeDia } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Fechamento, InformadoDia, Pedido } from "@/lib/types";
import { Botao, CANAL, Chips, Dinheiro, EtiquetaCanal, Linha, Painel, Rotulo } from "@/components/ui";
import { Campo, Valor, estiloCampo } from "@/components/campos";
import { Exportar, SeloBate, Situacao, Topo, ValorOpcional, useFechar, useInformado } from "./comum";

const ROTULO: Record<Fonte, string> = {
  ifood: "Valor que o app mostra",
  food99: "Valor que o app mostra",
  maquininha: "Valor que a maquininha mostra",
  pix: "Valor que entrou no Pix",
  dinheiro: "Valor em espécie",
};
const AJUDA: Record<Fonte, string> = {
  ifood: "Total de vendas do dia no app do iFood.",
  food99: "Total de vendas do dia no app da 99.",
  maquininha: "Débito + crédito do dia.",
  pix: "Total recebido no Pix.",
  dinheiro: "Quanto tem em espécie.",
};

export function AbaDia({ dia }: { dia: string }) {
  const { pedidos, fechamentos, compras, premissas, carregarDesde, historico } = useStore();
  const router = useRouter();
  useEffect(() => carregarDesde(dia), [dia, carregarDesde]);
  const dias = diasFechaveis(pedidos, diaLocal());
  if (!dias.includes(dia)) dias.unshift(dia);
  const salvo = fechamentos.find((f) => f.id === idFechamento("dia", dia));
  return (
    <div className="flex flex-col gap-6">
      <Campo rotulo="Dia">
        {(id) => (
          <select id={id} value={dia} onChange={(e) => router.replace(`/admin/mais/fechamento?aba=dia&dia=${e.target.value}`)} className={estiloCampo}>
            {dias.map((d) => (
              <option key={d} value={d}>
                {nomeDia(d)}, {dataBr(d)}
                {fechamentos.some((f) => f.id === idFechamento("dia", d) && f.fechadoEm) ? " · fechado" : ""}
              </option>
            ))}
          </select>
        )}
      </Campo>
      {!historico.pronto ? (
        <p className="text-creme-3">Buscando os pedidos desse dia…</p>
      ) : (
        // Outro dia, ou fechado/reaberto em outro aparelho: o formulário recomeça do que está salvo.
        <Formulario key={`${dia}-${salvo?.fechadoEm ?? "aberto"}`} dia={dia} salvo={salvo} pedidosTodos={pedidos} fechamentos={fechamentos} compras={compras} estimativaPrem={premissas} />
      )}
    </div>
  );
}

function Formulario({ dia, salvo, pedidosTodos, fechamentos, compras, estimativaPrem }: {
  dia: string; salvo?: Fechamento; pedidosTodos: Pedido[]; fechamentos: Fechamento[]; compras: ReturnType<typeof useStore>["compras"]; estimativaPrem: ReturnType<typeof useStore>["premissas"];
}) {
  const fechado = !!salvo?.fechadoEm;
  const [inf, mudar] = useInformado<InformadoDia>("dia", dia, infoDia(salvo), fechado);
  // As contas usam o marketing digitado agora (antes de ir pro Firestore).
  const fAgora: Fechamento = { ...(salvo ?? { id: idFechamento("dia", dia), tipo: "dia", de: dia, ate: dia, fechadoEm: null, fechadoPor: null, chave: null, itens: null, snapshot: null, estimativa: false }), informado: inf };
  const c = contasDia(pedidosTodos, [...fechamentos.filter((f) => f.id !== fAgora.id), fAgora], dia);
  const itens = itensDoPeriodo(pedidosTodos, compras, dia, dia);
  const estimativa = usaEstimativa(c.pedidos, estimativaPrem);
  const { fechar, reabrir } = useFechar("dia", dia, salvo);
  const fecharAgora = () => fechar(inf, { canais: c.canais, fontes: c.fontes, resultado: c.resultado }, itens, estimativa);
  const texto = resumoTexto("dia", dia, c.resultado, FONTES.filter((f) => c.fontes[f].bate === false).map((f) => `${NOME_FONTE[f]} não bateu: ${brl(c.fontes[f].dif!)}`));

  return (
    <>
      <Topo r={c.resultado} rotulo={`Lucro de ${nomeDia(dia)}`} estimativa={estimativa} />
      <Situacao salvo={salvo} itens={itens} agora={c.resultado} onFecharDeNovo={fecharAgora} onReabrir={reabrir} pedidos={pedidosTodos} />

      <section className="flex flex-col gap-3">
        <Rotulo>Por canal</Rotulo>
        {CANAIS_FECHAMENTO.filter((k) => c.canais[k].pedidos > 0).map((k) => {
          const x = c.canais[k];
          return (
            <Painel key={k}>
              <div className="mb-1 flex items-center justify-between gap-3">
                <EtiquetaCanal canal={k} />
                <span className="text-creme-3">
                  {x.pedidos} {x.pedidos === 1 ? "pedido" : "pedidos"}
                </span>
              </div>
              <Linha rotulo="Bruto"><Dinheiro valor={x.bruto} /></Linha>
              {x.desconto > 0 && <Linha rotulo="Descontos"><Dinheiro valor={-x.desconto} /></Linha>}
              <Linha rotulo="Líquido"><Dinheiro valor={x.liquido} /></Linha>
              {x.taxas > 0 && <Linha rotulo="Taxas do app"><Dinheiro valor={-x.taxas} /></Linha>}
              <Linha rotulo="Sistema espera receber"><Dinheiro valor={x.esperado} className="font-semibold" /></Linha>
            </Painel>
          );
        })}
        {c.resultado.pedidos === 0 && <p className="text-creme-3">Nenhum pedido que conta nesse dia.</p>}
      </section>

      <section className="flex flex-col gap-3">
        <Rotulo>Conferência</Rotulo>
        <fieldset disabled={fechado} className="flex flex-col gap-3 disabled:opacity-80">
          {FONTES.map((f) => {
            const x = c.fontes[f];
            return (
              <Painel key={f} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{NOME_FONTE[f]}</span>
                  <SeloBate dif={x.dif} bate={x.bate} />
                </div>
                <p className="text-sm text-creme-3">
                  {AJUDA[f]} Sistema: <span className="num">{brl(x.esperado)}</span>
                </p>
                <ValorOpcional rotulo={ROTULO[f]} valor={inf[f]} onChange={(v) => mudar({ [f]: v })} disabled={fechado} />
                {f === "food99" && (
                  <>
                    <ValorOpcional rotulo="Despesas com marketing" valor={inf.marketing99} onChange={(v) => mudar({ marketing99: v })} disabled={fechado} />
                    <p className="text-sm text-creme-3">Desconto que a 99 aplica e cobra da loja. Entra no lucro do dia, dividido pelos pedidos da 99 pelo valor de cada um.</p>
                  </>
                )}
              </Painel>
            );
          })}
        </fieldset>
      </section>

      <Entregas pedidos={c.pedidos} />

      <Painel>
        <Rotulo className="mb-1">Resultado do dia</Rotulo>
        <Linha rotulo="Faturado"><Dinheiro valor={c.resultado.faturado} /></Linha>
        <Linha rotulo="Taxas (apps e maquininha)"><Dinheiro valor={-c.resultado.taxas} /></Linha>
        <Linha rotulo="Custo" nota="comida, embalagem, mão de obra, entrega e marketing"><Dinheiro valor={-c.resultado.custo} /></Linha>
        <Linha rotulo="Lucro"><Dinheiro valor={c.resultado.lucro} className="font-semibold" /></Linha>
        <Linha rotulo="Fica com a família" nota="lucro + mão de obra"><Dinheiro valor={c.resultado.familia} className="text-lucro" /></Linha>
      </Painel>

      {!fechado && (
        <Botao variante="principal" onClick={fecharAgora}>
          Fechar dia
        </Botao>
      )}

      <Exportar
        nome={`fechamento-${dia}.csv`}
        texto={texto}
        linhas={linhasCsv([
          ["Dia", dataBr(dia)],
          ...CANAIS_FECHAMENTO.flatMap((k): [string, number | string][] => [
            [`${CANAL[k].nome} · pedidos`, String(c.canais[k].pedidos)],
            [`${CANAL[k].nome} · líquido`, c.canais[k].liquido],
            [`${CANAL[k].nome} · espera receber`, c.canais[k].esperado],
          ]),
          ...FONTES.flatMap((f): [string, number | string][] => [[`${NOME_FONTE[f]} · sistema`, c.fontes[f].esperado], [`${NOME_FONTE[f]} · informado`, c.fontes[f].informado ?? ""]]),
          ["Despesas com marketing 99", inf.marketing99 ?? ""],
          ["Faturado", c.resultado.faturado],
          ["Taxas", c.resultado.taxas],
          ["Custo", c.resultado.custo],
          ["Lucro", c.resultado.lucro],
          ["Fica com a família", c.resultado.familia],
        ])}
      />
    </>
  );
}

// Quem entregou cada pedido. Parceiro: o custo da entrega fica editável (padrão R$ 0).
function Entregas({ pedidos }: { pedidos: Pedido[] }) {
  const { lote, avisar, premissas } = useStore();
  if (!pedidos.length) return null;
  const mudar = (p: Pedido, m: Pick<Pedido, "entregador" | "custoEntrega">, msg: string) => {
    const antes = { entregador: p.entregador ?? "loja", custoEntrega: p.custoEntrega };
    lote([{ caminho: `pedidos/${p.id}`, dados: m }]);
    avisar(msg, () => lote([{ caminho: `pedidos/${p.id}`, dados: antes }]));
  };
  return (
    <section className="flex flex-col gap-3">
      <Rotulo>Entregas</Rotulo>
      <ul className="flex flex-col divide-y divide-linha overflow-hidden rounded-[var(--radius-card)] bg-brasa">
        {pedidos.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 px-4 py-3">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="num text-creme-3">{horaLocal(p.criadoEm)}</span> {p.numero ? `nº ${p.numero} · ` : ""}
                {p.cliente || p.bairro || CANAL[p.canal].nome}
              </span>
              <span className="num shrink-0">{brl(calcPedido(p).cobrado)}</span>
            </span>
            <Chips
              rotulo={`Entregador do pedido ${p.numero ?? p.id}`}
              valor={p.entregador ?? "loja"}
              onChange={(e) =>
                mudar(p, { entregador: e, custoEntrega: e === "parceiro" ? 0 : premissas.custoEntrega.valor }, e === "parceiro" ? "Entrega com parceiro." : "Entrega pela loja.")
              }
              opcoes={[{ v: "loja", t: "Da loja" }, { v: "parceiro", t: "Parceiro" }]}
            />
            {p.entregador === "parceiro" && (
              <Valor rotulo="Pago ao parceiro" valor={p.custoEntrega} onChange={(v) => lote([{ caminho: `pedidos/${p.id}`, dados: { custoEntrega: v } }])} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
