"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { contasMes, idFechamento, itensDoPeriodo, linhasCsv, periodo, resumoTexto, usaEstimativa } from "@/lib/fechamento";
import { brl, dataBr, diaLocal, pctFmt, somaDias } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Fechamento, InformadoMes } from "@/lib/types";
import { Botao, Chips, Dinheiro, Linha, Painel, Rotulo, cx } from "@/components/ui";
import { Campo, Valor, estiloCampo } from "@/components/campos";
import { Exportar, SeloBate, Situacao, Topo, ValorOpcional, useFechar, useInformado } from "./comum";

const NOME_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => `${NOME_MES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
const maiuscula = (s: string) => s[0].toUpperCase() + s.slice(1);

export function AbaMes({ mes }: { mes: string }) {
  const { fechamentos, carregarDesde, historico } = useStore();
  const router = useRouter();
  useEffect(() => carregarDesde(`${mes.slice(0, 4)}-01-01`), [mes, carregarDesde]); // o MEI soma o ano todo
  const atual = diaLocal().slice(0, 7);
  const meses = Array.from({ length: 12 }, (_, i) => {
    const n = Number(atual.slice(0, 4)) * 12 + Number(atual.slice(5)) - 1 - i;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  });
  if (!meses.includes(mes)) meses.push(mes);
  const salvo = fechamentos.find((f) => f.id === idFechamento("mes", mes));
  return (
    <div className="flex flex-col gap-6">
      <Campo rotulo="Mês">
        {(id) => (
          <select id={id} value={mes} onChange={(e) => router.replace(`/admin/mais/fechamento?aba=mes&mes=${e.target.value}`)} className={estiloCampo}>
            {meses.map((m) => (
              <option key={m} value={m}>
                {maiuscula(nomeMes(m))}
                {fechamentos.some((f) => f.id === idFechamento("mes", m) && f.fechadoEm) ? " · fechado" : ""}
              </option>
            ))}
          </select>
        )}
      </Campo>
      {!historico.pronto ? <p className="text-creme-3">Buscando os pedidos do ano…</p> : <Conteudo key={`${mes}-${salvo?.fechadoEm ?? "aberto"}`} mes={mes} salvo={salvo} />}
    </div>
  );
}

function Conteudo({ mes, salvo }: { mes: string; salvo?: Fechamento }) {
  const { pedidos, fechamentos, producoes, compras, premissas, produtos, cenarios } = useStore();
  const hoje = diaLocal();
  const fechado = !!salvo?.fechadoEm;
  const conta_ = (fs: Fechamento[]) => contasMes(pedidos, fs, producoes, compras, premissas, produtos, cenarios, mes, hoje);
  const [inf, mudar] = useInformado<InformadoMes>("mes", mes, conta_(fechamentos).informado, fechado);
  const { de, ate } = periodo("mes", mes);
  const fAgora: Fechamento = { ...(salvo ?? { id: idFechamento("mes", mes), tipo: "mes", de, ate, fechadoEm: null, fechadoPor: null, chave: null, itens: null, snapshot: null, estimativa: false }), informado: inf };
  const c = conta_([...fechamentos.filter((f) => f.id !== fAgora.id), fAgora]);
  const itens = itensDoPeriodo(pedidos, compras, de, ate);
  const estimativa = usaEstimativa(c.pedidos, premissas) || [premissas.das, premissas.divulgacao, premissas.outrosFixos].some((x) => x.estimativa);
  const { fechar, reabrir } = useFechar("mes", mes, salvo);
  const fecharAgora = () => fechar(inf, { fds: c.fds, fixos: c.fixos, repasses: c.repasses, resultado: c.resultado, projecao: c.projecao, mei: c.mei }, itens, estimativa);
  const ifoodMes = c.pedidos.filter((p) => p.canal === "ifood").length > 0;
  const texto = resumoTexto("mes", mes, c.resultado, [
    `Fins de semana fechados: ${c.fds.filter((x) => x.fechado).length} de ${c.fds.filter((x) => x.teveVenda).length}`,
    ...(c.projecao ? [`Projeção (${c.projecao.cenario}): ${brl(c.projecao.lucro)} de lucro`] : []),
    `MEI no ano: ${brl(c.mei.ano)} (faltam ${brl(c.mei.falta)})`,
  ]);

  return (
    <>
      <Topo r={c.resultado} rotulo={`Sobrou em ${nomeMes(mes).split(" ")[0]}`} estimativa={estimativa} />
      <Situacao salvo={salvo} itens={itens} agora={c.resultado} onFecharDeNovo={fecharAgora} onReabrir={reabrir} pedidos={pedidos} />

      <section className="flex flex-col gap-3">
        <Rotulo>Fins de semana</Rotulo>
        <ul className="flex flex-col divide-y divide-linha overflow-hidden rounded-[var(--radius-card)] bg-brasa">
          {c.fds.map((x) => (
            <li key={x.sexta}>
              <Link href={`/admin/mais/fechamento?aba=fds&fds=${x.sexta}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 active:bg-tisna">
                <span>
                  {dataBr(x.sexta).slice(0, 5)} a {dataBr(somaDias(x.sexta, 2)).slice(0, 5)}
                  <span className={cx("block text-sm", x.fechado ? "text-lucro" : x.teveVenda ? "text-milho" : "text-creme-3")}>{x.fechado ? "fechado" : x.teveVenda ? "aberto" : "sem venda"}</span>
                </span>
                <Dinheiro valor={x.lucro} className={x.lucro < 0 ? "text-prejuizo" : ""} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Painel className="flex flex-col gap-3">
        <Rotulo>Fixos do mês</Rotulo>
        <p className="text-sm text-creme-3">Vêm das premissas. Mudar aqui vale só pra este mês e fica gravado no fechamento.</p>
        <fieldset disabled={fechado} className="grid grid-cols-2 gap-3 disabled:opacity-80">
          <Valor rotulo="DAS" valor={inf.das} onChange={(das) => mudar({ das })} />
          <Valor rotulo="Mensalidade iFood" valor={inf.mensalidadeIfood} onChange={(mensalidadeIfood) => mudar({ mensalidadeIfood })} />
          <Valor rotulo="Divulgação" valor={inf.divulgacao} onChange={(divulgacao) => mudar({ divulgacao })} />
          <Valor rotulo="Outros fixos" valor={inf.outrosFixos} onChange={(outrosFixos) => mudar({ outrosFixos })} />
        </fieldset>
        {ifoodMes && (
          <p className="text-sm text-creme-3">
            A mensalidade do iFood entra quando a venda no iFood passa de {brl(premissas.ifoodLimiteMensalidade.valor)} no mês.
          </p>
        )}
        <Linha rotulo="Total de fixos"><Dinheiro valor={c.fixos} className="font-semibold" /></Linha>
      </Painel>

      <section className="flex flex-col gap-3">
        <Rotulo>Repasses</Rotulo>
        <fieldset disabled={fechado} className="flex flex-col gap-3 disabled:opacity-80">
          {(["ifood", "food99"] as const).map((k) => {
            const r = c.repasses[k];
            const campo = k === "ifood" ? "recebidoIfood" : "recebido99";
            return (
              <Painel key={k} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{k === "ifood" ? "iFood" : "99Food"}</span>
                  <SeloBate dif={r.dif} bate={r.dif === null ? null : Math.abs(r.dif) <= 10} />
                </div>
                <p className="text-sm text-creme-3">
                  Sistema espera <span className="num">{brl(r.esperado)}</span> (líquido − taxas − marketing).
                </p>
                <ValorOpcional rotulo={`Recebido ${k === "ifood" ? "do iFood" : "da 99"} no mês`} valor={inf[campo]} onChange={(v) => mudar({ [campo]: v })} disabled={fechado} />
              </Painel>
            );
          })}
        </fieldset>
      </section>

      <Painel>
        <Rotulo className="mb-1">Resultado do mês</Rotulo>
        <Linha rotulo="Lucro dos pedidos"><Dinheiro valor={c.resultado.lucroPedidos} /></Linha>
        <Linha rotulo="Fixos"><Dinheiro valor={-c.fixos} /></Linha>
        <Linha rotulo="Sobrou"><Dinheiro valor={c.resultado.lucro} className="font-semibold" /></Linha>
        <Linha rotulo="Fica com a família" nota="sobra + mão de obra"><Dinheiro valor={c.resultado.familia} className="text-lucro" /></Linha>
      </Painel>

      {cenarios.length > 0 && c.projecao && (
        <Painel className="flex flex-col gap-3">
          <Rotulo>Realizado × projeção</Rotulo>
          {cenarios.length > 1 && (
            <Chips rotulo="Cenário" valor={c.projecao.cenarioId} onChange={(cenarioId) => mudar({ cenarioId })} opcoes={[...cenarios].sort((a, b) => a.ordem - b.ordem).map((x) => ({ v: x.id, t: x.nome }))} />
          )}
          <div>
            <Linha rotulo="Faturado" nota={`projeção ${brl(c.projecao.receita)}`}><Dinheiro valor={c.resultado.faturado} /></Linha>
            <Linha rotulo="Lucro" nota={`projeção ${brl(c.projecao.lucro)}`}>
              <Dinheiro valor={c.resultado.lucro} className={c.resultado.lucro >= c.projecao.lucro ? "text-lucro" : "text-prejuizo"} />
            </Linha>
          </div>
        </Painel>
      )}

      <Painel>
        <Rotulo className="mb-1">MEI em {mes.slice(0, 4)}</Rotulo>
        <Linha rotulo="Faturado no ano"><Dinheiro valor={c.mei.ano} /></Linha>
        <Linha rotulo="Falta pro limite" nota={`limite ${brl(c.mei.limite)}`}>
          <Dinheiro valor={c.mei.falta} className={c.mei.falta < 0 ? "text-prejuizo" : ""} />
        </Linha>
        <Linha rotulo="No ritmo atual, em 12 meses" nota={`${pctFmt(c.mei.limite ? c.mei.ritmo12 / c.mei.limite : 0)} do limite`}>
          <Dinheiro valor={c.mei.ritmo12} className={c.mei.ritmo12 > c.mei.limite ? "text-prejuizo" : ""} />
        </Linha>
      </Painel>

      {!fechado && (
        <div className="flex flex-col gap-2">
          <Botao variante="principal" onClick={fecharAgora} disabled={!c.podeFechar}>
            Fechar mês
          </Botao>
          {!c.podeFechar && <p className="text-sm text-creme-3">Feche antes os fins de semana do mês que tiveram venda.</p>}
        </div>
      )}

      <Exportar
        nome={`fechamento-${mes}.csv`}
        texto={texto}
        linhas={linhasCsv([
          ["Mês", nomeMes(mes)],
          ...c.fds.map((x): [string, number | string] => [`Fim de semana ${dataBr(x.sexta).slice(0, 5)} (${x.fechado ? "fechado" : x.teveVenda ? "aberto" : "sem venda"})`, x.lucro]),
          ["DAS", inf.das],
          ["Mensalidade iFood", inf.mensalidadeIfood],
          ["Divulgação", inf.divulgacao],
          ["Outros fixos", inf.outrosFixos],
          ["Repasse iFood esperado", c.repasses.ifood.esperado],
          ["Repasse iFood recebido", inf.recebidoIfood ?? ""],
          ["Repasse 99 esperado", c.repasses.food99.esperado],
          ["Repasse 99 recebido", inf.recebido99 ?? ""],
          ["Faturado", c.resultado.faturado],
          ["Lucro dos pedidos", c.resultado.lucroPedidos],
          ["Fixos", c.fixos],
          ["Sobrou", c.resultado.lucro],
          ["Fica com a família", c.resultado.familia],
          ...(c.projecao ? ([[`Projeção ${c.projecao.cenario} · lucro`, c.projecao.lucro]] as [string, number][]) : []),
          ["MEI · faturado no ano", c.mei.ano],
          ["MEI · ritmo 12 meses", c.mei.ritmo12],
        ])}
      />
    </>
  );
}
