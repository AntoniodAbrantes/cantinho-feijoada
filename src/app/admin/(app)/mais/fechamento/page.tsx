"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { calcPedido } from "@/lib/calc";
import { fb } from "@/lib/firebase";
import { brl, dataBr, diaLocal, horaLocal, nomeDia } from "@/lib/format";
import {
  APP_VAZIO, CANAIS_FECHAMENTO, DIRETO_VAZIO, conferir, ehCanalApp, fechamentoVazio, liquidoApp, liquidoCalculado, pedidosDoDia, sistemaDoCanal,
  type CanalApp, type CanalDireto,
} from "@/lib/fechamento";
import { useStore } from "@/lib/store";
import type { Canal, Fechamento, FechamentoApp, FechamentoDireto, Pedido } from "@/lib/types";
import { Botao, CANAL, Esqueleto, EtiquetaCanal, Painel, Rotulo, cx } from "@/components/ui";
import { Campo, Valor, estiloCampo } from "@/components/campos";
import { Confirmar } from "@/components/folha";
import { FiltroPeriodo, usePeriodo } from "@/components/periodo";
import { Titulo } from "@/components/voltar";

export default function Pagina() {
  return (
    <Suspense>
      <FecharDia />
    </Suspense>
  );
}

// ?dia=aaaa-mm-dd abre outro dia (o histórico leva pra cá); sem, hoje.
function FecharDia() {
  const { fechamentos, carregando, carregarDesde } = useStore();
  const router = useRouter();
  const hoje = diaLocal();
  const dia = useSearchParams().get("dia") ?? hoje;
  useEffect(() => carregarDesde(dia), [dia, carregarDesde]);
  if (carregando) return <Esqueleto className="h-96" />;
  const salvo = fechamentos.find((f) => f.id === dia);
  return (
    <div className="flex flex-col gap-6">
      <Titulo voltar="/admin">Fechar o dia</Titulo>
      <Campo rotulo="Dia">
        {(id) => <input id={id} type="date" value={dia} max={hoje} onChange={(e) => e.target.value && router.replace(`/admin/mais/fechamento?dia=${e.target.value}`)} className={estiloCampo} />}
      </Campo>
      <p className="-mt-4 capitalize text-creme-3">{nomeDia(dia)}, {dataBr(dia)}</p>
      {/* Outro dia, ou o mesmo dia fechado/reaberto em outro aparelho: o formulário recomeça do que está salvo. */}
      <Formulario key={`${dia}-${salvo?.fechado}-${salvo?.fechadoEm}`} dia={dia} salvo={salvo} />
      <Historico />
    </div>
  );
}

function Formulario({ dia, salvo }: { dia: string; salvo?: Fechamento }) {
  const { pedidos, lote, avisar } = useStore();
  const [f, setF] = useState<Fechamento>(() => salvo ?? fechamentoVazio(dia));
  const [reabrir, setReabrir] = useState(false);
  const fechado = !!salvo?.fechado;
  const mudou = JSON.stringify(f) !== JSON.stringify(salvo ?? fechamentoVazio(dia));

  const gravar = (fechar: boolean) => {
    const { id, ...dados } = f;
    const email = fb().auth.currentUser?.email ?? "";
    lote([{ caminho: `fechamentos/${id}`, dados: { ...dados, fechado: fechar, fechadoEm: fechar ? Date.now() : null, fechadoPor: fechar ? email : null } }]);
    avisar(fechar ? `Dia ${dataBr(dia)} fechado.` : "Conferência salva.");
  };
  const mudarApp = (c: CanalApp, a: Partial<FechamentoApp>) => setF({ ...f, apps: { ...f.apps, [c]: { ...APP_VAZIO, ...f.apps[c], ...a } } });
  const mudarDireto = (c: CanalDireto, d: Partial<FechamentoDireto>) => setF({ ...f, diretos: { ...f.diretos, [c]: { ...DIRETO_VAZIO, ...f.diretos[c], ...d } } });

  return (
    <>
      {fechado && (
        <p className="rounded-[var(--radius-ctl)] border-2 border-lucro px-4 py-3 font-semibold text-lucro">
          Dia fechado{salvo?.fechadoPor ? ` por ${salvo.fechadoPor}` : ""}
          {salvo?.fechadoEm ? ` em ${dataBr(diaLocal(salvo.fechadoEm))} às ${horaLocal(salvo.fechadoEm)}` : ""}.
        </p>
      )}
      <div className="flex flex-col gap-4">
        {CANAIS_FECHAMENTO.map((c) => (
          <CartaoCanal key={c} canal={c} dia={dia} pedidos={pedidosDoDia(pedidos, dia, c)} f={f} travado={fechado} onApp={mudarApp} onDireto={mudarDireto} />
        ))}
      </div>
      {fechado ? (
        <Botao onClick={() => setReabrir(true)}>Reabrir o dia</Botao>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Botao onClick={() => gravar(false)} disabled={!mudou}>
            Salvar
          </Botao>
          <Botao variante="principal" onClick={() => gravar(true)}>
            Fechar dia
          </Botao>
        </div>
      )}
      <Confirmar
        aberta={reabrir}
        titulo={`Reabrir ${dataBr(dia)}?`}
        texto="Os valores continuam; dá pra corrigir e fechar de novo."
        acao="Reabrir"
        onNao={() => setReabrir(false)}
        onSim={() => {
          setReabrir(false);
          lote([{ caminho: `fechamentos/${dia}`, dados: { fechado: false, fechadoEm: null, fechadoPor: null } }]);
          avisar(`Dia ${dataBr(dia)} reaberto.`);
        }}
      />
    </>
  );
}

const PAGAMENTO: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito", ifood_online: "Online", food99_online: "Online" };

function CartaoCanal({ canal, dia, pedidos, f, travado, onApp, onDireto }: { canal: Canal; dia: string; pedidos: Pedido[]; f: Fechamento; travado: boolean; onApp: (c: CanalApp, a: Partial<FechamentoApp>) => void; onDireto: (c: CanalDireto, d: Partial<FechamentoDireto>) => void }) {
  const [aberto, setAberto] = useState(false);
  const s = sistemaDoCanal(pedidos);
  const r = conferir(canal, s, f);
  return (
    <Painel className="flex flex-col gap-4">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex flex-col gap-1 text-left">
        <span className="flex items-center justify-between gap-3">
          <EtiquetaCanal canal={canal} />
          <Selo r={r} />
        </span>
        <span className="text-creme-2">
          Sistema: {s.pedidos} {s.pedidos === 1 ? "pedido" : "pedidos"} · bruto {brl(s.bruto)}
          {s.desconto > 0 && ` · descontos ${brl(s.desconto)}`} · total {brl(s.total)}
        </span>
        <span className="text-sm text-milho underline underline-offset-4">{aberto ? "Esconder pedidos" : "Ver pedidos do dia"}</span>
      </button>

      {aberto && (
        <ul className="flex flex-col divide-y divide-linha rounded-[var(--radius-ctl)] bg-carvao">
          {pedidos.length === 0 && <li className="px-3 py-2 text-creme-3">Nenhum pedido de {CANAL[canal].nome} em {dataBr(dia)}.</li>}
          {pedidos.map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="num text-creme-3">{horaLocal(p.criadoEm)}</span> {p.numero ? `nº ${p.numero} · ` : ""}
                {p.cliente || p.itens.map((i) => `${i.qtd}× ${i.nome}`).join(", ")}
              </span>
              <span className="num shrink-0">
                {brl(calcPedido(p).cobrado)} <span className="text-sm text-creme-3">{PAGAMENTO[p.pagamento]}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Dia fechado: os valores ficam só leitura até reabrir. */}
      <fieldset disabled={travado} className="disabled:opacity-80">
        {ehCanalApp(canal) ? <CamposApp a={f.apps[canal] ?? APP_VAZIO} s={s} onChange={(a) => onApp(canal, a)} /> : <CamposDireto d={f.diretos[canal as CanalDireto] ?? DIRETO_VAZIO} s={s} onChange={(d) => onDireto(canal as CanalDireto, d)} />}
      </fieldset>
    </Painel>
  );
}

// Verde: bate. Vermelho: a diferença em R$ e em pedidos. Cinza: nada digitado.
function Selo({ r }: { r: ReturnType<typeof conferir> }) {
  if (!r) return <span className="text-sm font-semibold uppercase tracking-wider text-creme-3">a conferir</span>;
  if (r.bate) return <span className="rounded-full border border-lucro px-2 text-sm font-bold uppercase tracking-wider text-lucro">bate</span>;
  const partes = [r.difValor && `${r.difValor > 0 ? "+" : "−"} ${brl(Math.abs(r.difValor))}`, r.difPedidos && `${r.difPedidos > 0 ? "+" : "−"}${Math.abs(r.difPedidos)} ${Math.abs(r.difPedidos) === 1 ? "pedido" : "pedidos"}`].filter(Boolean);
  return <span className="num rounded-full border border-prejuizo px-2 text-sm font-bold text-prejuizo">{partes.join(" · ")}</span>;
}

function CamposApp({ a, s, onChange }: { a: FechamentoApp; s: ReturnType<typeof sistemaDoCanal>; onChange: (a: Partial<FechamentoApp>) => void }) {
  const calculado = liquidoCalculado(a);
  return (
    <div className="flex flex-col gap-3 border-t border-linha pt-3">
      <p className="text-sm text-creme-3">O que o painel do app mostra pro dia.</p>
      <div className="grid grid-cols-2 gap-3">
        <Valor rotulo="Pedidos" valor={a.pedidos} onChange={(pedidos) => onChange({ pedidos })} prefixo="" casas={0} />
        <Valor rotulo="Total bruto" valor={a.bruto} onChange={(bruto) => onChange({ bruto })} />
        <Valor rotulo="Descontos/marketing" valor={a.marketing} onChange={(marketing) => onChange({ marketing })} />
        <Valor rotulo="Taxas/comissões" valor={a.taxas} onChange={(taxas) => onChange({ taxas })} />
      </div>
      <Valor rotulo="Líquido a receber" valor={liquidoApp(a)} onChange={(liquido) => onChange({ liquido })} />
      {a.liquido !== null && a.liquido !== calculado && (
        <button type="button" onClick={() => onChange({ liquido: null })} className="self-start text-sm text-creme-3 underline underline-offset-4">
          Usar o calculado ({brl(calculado)})
        </button>
      )}
      <p className="text-sm text-creme-3">
        Estimado no sistema: taxas {brl(s.taxas)}{s.marketing ? ` · marketing ${brl(s.marketing)}` : ""}. Os valores daqui entram no lucro do dia.
      </p>
    </div>
  );
}

function CamposDireto({ d, s, onChange }: { d: FechamentoDireto; s: ReturnType<typeof sistemaDoCanal>; onChange: (d: Partial<FechamentoDireto>) => void }) {
  const formas = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["debito", "Débito"], ["credito", "Crédito"]] as const;
  return (
    <div className="flex flex-col gap-3 border-t border-linha pt-3">
      <p className="text-sm text-creme-3">Quanto entrou de verdade.</p>
      <div className="grid grid-cols-2 gap-3">
        {formas.map(([k, t]) => (
          <div key={k} className="flex flex-col gap-1">
            <Valor rotulo={t} valor={d[k]} onChange={(v) => onChange({ [k]: v })} />
            <span className="num text-sm text-creme-3">sistema {brl(s.porForma[k] ?? 0)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Historico() {
  const { fechamentos, pedidos } = useStore();
  const per = usePeriodo("mes");
  const lista = fechamentos.filter((f) => per.dentro(f.id)).sort((a, b) => b.id.localeCompare(a.id));
  return (
    <section className="flex flex-col gap-3">
      <Rotulo>Histórico</Rotulo>
      <FiltroPeriodo p={per} />
      {lista.length === 0 && <p className="text-creme-3">Nenhum dia conferido nesse período.</p>}
      <ul className="flex flex-col divide-y divide-linha overflow-hidden rounded-[var(--radius-card)] bg-brasa">
        {lista.map((f) => {
          const rs = CANAIS_FECHAMENTO.map((c) => conferir(c, sistemaDoCanal(pedidosDoDia(pedidos, f.id, c)), f)).filter((r) => r !== null);
          const erros = rs.filter((r) => !r.bate).length;
          return (
            <li key={f.id}>
              <Link href={`/admin/mais/fechamento?dia=${f.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 active:bg-tisna">
                <span className="capitalize">
                  {nomeDia(f.id)}, {dataBr(f.id)}
                  <span className={cx("block text-sm normal-case", f.fechado ? "text-lucro" : "text-milho")}>{f.fechado ? "fechado" : "aberto"}</span>
                </span>
                <span className={cx("text-sm font-semibold", erros ? "text-prejuizo" : "text-lucro")}>
                  {rs.length === 0 ? "nada conferido" : erros ? `${erros} ${erros === 1 ? "diferença" : "diferenças"}` : "tudo bate"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
