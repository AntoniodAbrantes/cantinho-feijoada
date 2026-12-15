"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CANAIS_FECHAMENTO, contasFds, idFechamento, itensDoPeriodo, linhasCsv, resumoTexto, usaEstimativa } from "@/lib/fechamento";
import { brl, dataBr, diaLocal, fimDeSemana, kg, nomeDia, pctFmt, somaDias } from "@/lib/format";
import { CATEGORIAS_COMPRA } from "@/lib/nota";
import { useStore } from "@/lib/store";
import { conta, type Fechamento } from "@/lib/types";
import { Botao, CANAL, Dinheiro, Estimativa, Linha, Painel, Rotulo, cx } from "@/components/ui";
import { Campo, estiloCampo } from "@/components/campos";
import { Exportar, Situacao, Topo, useFechar } from "./comum";

const STATUS = { fechado: "text-lucro", aberto: "text-milho", "sem venda": "text-creme-3" } as const;

export function AbaFds({ sexta }: { sexta: string }) {
  const { pedidos, fechamentos, carregarDesde, historico } = useStore();
  const router = useRouter();
  useEffect(() => carregarDesde(somaDias(sexta, -7)), [sexta, carregarDesde]); // o anterior entra na comparação
  const ultima = fimDeSemana(diaLocal());
  const sextas = new Set(Array.from({ length: 8 }, (_, i) => somaDias(ultima, -7 * i)));
  for (const p of pedidos) if (conta(p.status)) sextas.add(p.fimDeSemana);
  sextas.add(sexta);
  const salvo = fechamentos.find((f) => f.id === idFechamento("fds", sexta));
  return (
    <div className="flex flex-col gap-6">
      <Campo rotulo="Fim de semana">
        {(id) => (
          <select id={id} value={sexta} onChange={(e) => router.replace(`/admin/mais/fechamento?aba=fds&fds=${e.target.value}`)} className={estiloCampo}>
            {[...sextas].filter((s) => s <= ultima).sort().reverse().map((s) => (
              <option key={s} value={s}>
                {dataBr(s).slice(0, 5)} a {dataBr(somaDias(s, 2))}
                {fechamentos.some((f) => f.id === idFechamento("fds", s) && f.fechadoEm) ? " · fechado" : ""}
              </option>
            ))}
          </select>
        )}
      </Campo>
      {!historico.pronto ? <p className="text-creme-3">Buscando os pedidos desse fim de semana…</p> : <Conteudo key={`${sexta}-${salvo?.fechadoEm ?? "aberto"}`} sexta={sexta} salvo={salvo} />}
    </div>
  );
}

function Conteudo({ sexta, salvo }: { sexta: string; salvo?: Fechamento }) {
  const { pedidos, fechamentos, producoes, compras, premissas } = useStore();
  const ate = somaDias(sexta, 2);
  const c = contasFds(pedidos, fechamentos, producoes, compras, premissas, sexta);
  const anterior = contasFds(pedidos, fechamentos, producoes, compras, premissas, somaDias(sexta, -7)).resultado;
  const itens = { ...itensDoPeriodo(pedidos, [], sexta, ate, c.producao), ...itensDoPeriodo([], compras, somaDias(sexta, -4), ate) };
  const estimativa = usaEstimativa(c.pedidos, premissas) || !!c.producao?.estimativa;
  const { fechar, reabrir } = useFechar("fds", sexta, salvo);
  const fecharAgora = () => fechar({}, { dias: c.dias, producao: c.producao, canais: c.canais, compras: c.compras, resultado: c.resultado, anterior: { sexta: somaDias(sexta, -7), lucro: anterior.lucro } }, itens, estimativa);
  const fechado = !!salvo?.fechadoEm;
  const p = c.producao;
  const difAnterior = c.resultado.lucro - anterior.lucro;
  const nomeCat = (k: string) => CATEGORIAS_COMPRA.find((x) => x.v === k)?.t ?? k;
  const texto = resumoTexto("fds", sexta, c.resultado, [
    ...(p?.nova ? [`Produção: ${kg(p.rendimentoG)} · vendeu ${kg(p.vendidoG)} · sobrou ${kg(p.sobraG)}`] : []),
    `Fim de semana anterior: ${brl(anterior.lucro)} de lucro`,
  ]);

  return (
    <>
      <Topo r={c.resultado} rotulo="Lucro do fim de semana" estimativa={estimativa} />
      <Situacao salvo={salvo} itens={itens} agora={c.resultado} onFecharDeNovo={fecharAgora} onReabrir={reabrir} pedidos={pedidos} />

      <section className="flex flex-col gap-3">
        <Rotulo>Dias</Rotulo>
        <ul className="flex flex-col divide-y divide-linha overflow-hidden rounded-[var(--radius-card)] bg-brasa">
          {c.dias.map((d) => (
            <li key={d.dia}>
              <Link href={`/admin/mais/fechamento?aba=dia&dia=${d.dia}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 active:bg-tisna">
                <span className="capitalize">
                  {nomeDia(d.dia)}, {dataBr(d.dia).slice(0, 5)}
                  <span className={cx("block text-sm normal-case", STATUS[d.status])}>{d.status}</span>
                </span>
                <span className="num text-right">
                  {brl(d.faturado)}
                  <span className="block text-sm text-creme-3">{d.pedidos} {d.pedidos === 1 ? "pedido" : "pedidos"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Painel>
        <Rotulo className="mb-1">Produção</Rotulo>
        {!p ? (
          <p className="text-creme-3">Nenhuma produção lançada até {dataBr(ate)}.</p>
        ) : (
          <>
            {!p.nova && <p className="mb-2 text-sm text-milho">Sem produção nova: a panela de {dataBr(p.data)} já foi contada no fim de semana em que foi feita. Aqui vale o custo de cada pedido.</p>}
            <Linha rotulo={`Custo da produção de ${dataBr(p.data)}`}>
              <Dinheiro valor={p.custo} />
            </Linha>
            <Linha rotulo="Rendimento" nota={p.estimativa ? <Estimativa texto="peso a confirmar" /> : undefined}>{kg(p.rendimentoG)}</Linha>
            <Linha rotulo="Vendido">{kg(p.vendidoG)}</Linha>
            <Linha rotulo="Sobrou">
              <span className={p.sobraG ? "text-milho" : ""}>{kg(p.sobraG)}</span>
            </Linha>
            <Linha rotulo="Custo por kg"><Dinheiro valor={p.custoKg} /></Linha>
            {p.nova && (
              <p className="mt-2 text-sm text-creme-3">
                O lucro usa o custo da panela inteira ({brl(p.custo)}) no lugar da feijoada que os pedidos levaram ({brl(c.comidaNosPedidos)}): o que sobrou pesa no resultado.
              </p>
            )}
          </>
        )}
      </Painel>

      <Painel>
        <Rotulo className="mb-1">Vendas por canal</Rotulo>
        {CANAIS_FECHAMENTO.filter((k) => c.canais[k].pedidos > 0).map((k) => (
          <Linha key={k} rotulo={CANAL[k].nome} nota={`${c.canais[k].pedidos} ${c.canais[k].pedidos === 1 ? "pedido" : "pedidos"} · espera receber ${brl(c.canais[k].esperado)}`}>
            <Dinheiro valor={c.canais[k].liquido} />
          </Linha>
        ))}
        {c.resultado.pedidos === 0 && <p className="text-creme-3">Nenhuma venda.</p>}
      </Painel>

      <Painel>
        <Rotulo className="mb-1">Outros custos do período</Rotulo>
        <p className="mb-2 text-sm text-creme-3">Compras de {dataBr(somaDias(sexta, -4)).slice(0, 5)} a {dataBr(ate).slice(0, 5)}. Só pra ver: o custo da comida e das embalagens já está nos pedidos e na produção.</p>
        {Object.entries(c.compras).map(([k, v]) => (
          <Linha key={k} rotulo={nomeCat(k)}><Dinheiro valor={v} /></Linha>
        ))}
        {Object.keys(c.compras).length === 0 && <p className="text-creme-3">Nenhuma compra lançada.</p>}
      </Painel>

      <Painel>
        <Rotulo className="mb-1">Resultado</Rotulo>
        <Linha rotulo="Faturado"><Dinheiro valor={c.resultado.faturado} /></Linha>
        <Linha rotulo="Lucro"><Dinheiro valor={c.resultado.lucro} className="font-semibold" /></Linha>
        <Linha rotulo="Margem">{pctFmt(c.resultado.margemBp / 10000)}</Linha>
        <Linha rotulo="Ticket médio"><Dinheiro valor={c.resultado.ticket} /></Linha>
        <Linha rotulo="Fica com a família" nota="lucro + mão de obra"><Dinheiro valor={c.resultado.familia} className="text-lucro" /></Linha>
        <Linha rotulo="Fim de semana anterior" nota={`lucro de ${dataBr(somaDias(sexta, -7)).slice(0, 5)} a ${dataBr(somaDias(sexta, -5)).slice(0, 5)}`}>
          <Dinheiro valor={anterior.lucro} />
          <span className={cx("block text-right text-sm", difAnterior >= 0 ? "text-lucro" : "text-prejuizo")}>
            {difAnterior >= 0 ? "+" : "−"} {brl(Math.abs(difAnterior))}
          </span>
        </Linha>
      </Painel>

      {!fechado && (
        <div className="flex flex-col gap-2">
          <Botao variante="principal" onClick={fecharAgora} disabled={!c.podeFechar}>
            Fechar fim de semana
          </Botao>
          {!c.podeFechar && <p className="text-sm text-creme-3">Feche antes os dias que tiveram venda.</p>}
        </div>
      )}

      <Exportar
        nome={`fechamento-fds-${sexta}.csv`}
        texto={texto}
        linhas={linhasCsv([
          ["Fim de semana", `${dataBr(sexta)} a ${dataBr(ate)}`],
          ...c.dias.map((d): [string, number | string] => [`${nomeDia(d.dia)} (${d.status})`, d.faturado]),
          ...(p ? ([["Custo da produção", p.custo], ["Rendimento (kg)", (p.rendimentoG / 1000).toLocaleString("pt-BR")], ["Vendido (kg)", (p.vendidoG / 1000).toLocaleString("pt-BR")], ["Sobrou (kg)", (p.sobraG / 1000).toLocaleString("pt-BR")], ["Custo por kg", p.custoKg]] as [string, number | string][]) : []),
          ...CANAIS_FECHAMENTO.map((k): [string, number] => [`Vendas ${CANAL[k].nome}`, c.canais[k].liquido]),
          ...Object.entries(c.compras).map(([k, v]): [string, number] => [`Compras · ${nomeCat(k)}`, v]),
          ["Faturado", c.resultado.faturado],
          ["Lucro", c.resultado.lucro],
          ["Margem", pctFmt(c.resultado.margemBp / 10000, 1)],
          ["Ticket médio", c.resultado.ticket],
          ["Fica com a família", c.resultado.familia],
          ["Lucro do fim de semana anterior", anterior.lucro],
        ])}
      />
    </>
  );
}
