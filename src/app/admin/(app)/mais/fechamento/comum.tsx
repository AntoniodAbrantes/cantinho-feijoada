"use client";
import { useEffect, useRef, useState } from "react";
import { baixarCsv } from "@/lib/csv";
import { chaveDe, diferenca, idFechamento, periodo, type Resultado } from "@/lib/fechamento";
import { fb } from "@/lib/firebase";
import { brl, dataBr, diaLocal, horaLocal, pctFmt } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Fechamento, Pedido, TipoFechamento } from "@/lib/types";
import { Botao, Dinheiro, Estimativa, Linha, Painel, Rotulo, cx } from "@/components/ui";
import { Campo, estiloCampo } from "@/components/campos";
import { Confirmar, Folha } from "@/components/folha";

// Valor em reais que pode ficar vazio (null = não digitado).
export function ValorOpcional({ rotulo, valor, onChange, disabled }: { rotulo: string; valor: number | null; onChange: (v: number | null) => void; disabled?: boolean }) {
  const txt = valor === null ? "" : (valor / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <Campo rotulo={rotulo}>
      {(id) => (
        <div className={cx(estiloCampo, "flex items-center gap-2 focus-within:border-milho")}>
          <span className="text-creme-3">R$</span>
          <input
            id={id}
            inputMode="numeric"
            value={txt}
            placeholder="—"
            disabled={disabled}
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, "");
              onChange(d ? Math.min(99999999, Number(d)) : null);
            }}
            onFocus={(e) => e.target.select()}
            className="num w-full min-w-0 bg-transparent text-right placeholder:text-creme-3 focus:outline-none"
          />
        </div>
      )}
    </Campo>
  );
}

const vazioDoc = (tipo: TipoFechamento, ref: string) => ({ tipo, ...periodo(tipo, ref), fechadoEm: null, fechadoPor: null, chave: null, itens: null, snapshot: null, estimativa: false });

// O que foi digitado: fica na tela na hora e vai pro Firestore um instante depois (rascunho, funciona offline).
export function useInformado<T extends object>(tipo: TipoFechamento, ref: string, salvo: T, fechado: boolean) {
  const { lote } = useStore();
  const [inf, setInf] = useState(salvo);
  const pendente = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (pendente.current && clearTimeout(pendente.current)), []);
  const mudar = (m: Partial<T>) => {
    if (fechado) return;
    const novo = { ...inf, ...m };
    setInf(novo);
    if (pendente.current) clearTimeout(pendente.current);
    pendente.current = setTimeout(() => lote([{ caminho: `fechamentos/${idFechamento(tipo, ref)}`, dados: { ...vazioDoc(tipo, ref), informado: novo } }]), 700);
  };
  return [inf, mudar] as const;
}

// Fechar, fechar de novo e reabrir, com Desfazer. Fechar regrava o documento inteiro (sem sobra de snapshot antigo).
export function useFechar(tipo: TipoFechamento, ref: string, salvo: Fechamento | undefined) {
  const { lote, avisar } = useStore();
  const caminho = `fechamentos/${idFechamento(tipo, ref)}`;
  const voltar = () => {
    if (!salvo) return lote([{ caminho, apagar: true }]);
    const antes: Partial<Fechamento> = { ...salvo };
    delete antes.id;
    lote([{ caminho, apagar: true }, { caminho, dados: antes }]);
  };
  const nome = tipo === "dia" ? `Dia ${dataBr(ref)}` : tipo === "fds" ? "Fim de semana" : "Mês";
  return {
    fechar: (informado: object, snapshot: Record<string, unknown>, itens: Record<string, string>, estimativa: boolean) => {
      const doc = { ...vazioDoc(tipo, ref), informado, snapshot, itens, chave: chaveDe(itens), estimativa, fechadoEm: Date.now(), fechadoPor: fb().auth.currentUser?.email ?? "" };
      lote([{ caminho, apagar: true }, { caminho, dados: doc }]);
      avisar(`${nome} fechado.`, voltar);
    },
    reabrir: () => {
      lote([{ caminho, apagar: true }]);
      avisar(`${nome} reaberto.`, voltar);
    },
  };
}

// Selo de fechado e, se algo do período mudou depois, a faixa amarela com Ver diferença e Fechar de novo.
export function Situacao({ salvo, itens, agora, onFecharDeNovo, onReabrir, pedidos }: {
  salvo: Fechamento | undefined; itens: Record<string, string>; agora: Resultado; onFecharDeNovo: () => void; onReabrir: () => void; pedidos: Pedido[];
}) {
  const [ver, setVer] = useState(false);
  const [reabrir, setReabrir] = useState(false);
  if (!salvo?.fechadoEm) return null;
  const mudou = salvo.chave !== chaveDe(itens);
  const dif = diferenca(salvo.itens ?? {}, itens);
  const antes = (salvo.snapshot?.resultado ?? {}) as Partial<Resultado>;
  const nomeItem = (k: string) => {
    const p = pedidos.find((x) => `p:${x.id}` === k);
    return p ? `Pedido ${p.numero ? `nº ${p.numero}` : horaLocal(p.criadoEm)}${p.cliente ? ` · ${p.cliente}` : ""}` : k.startsWith("c:") ? "Compra" : k.startsWith("x:") ? "Produção" : "Pedido";
  };
  return (
    <>
      <div className={cx("flex flex-col gap-3 rounded-[var(--radius-ctl)] border-2 px-4 py-3", mudou ? "border-milho" : "border-lucro")}>
        <p className={cx("font-semibold", mudou ? "text-milho" : "text-lucro")}>
          {mudou ? "Mudou algo depois do fechamento" : "Fechado"}
          <span className="block text-sm font-normal text-creme-3">
            {salvo.fechadoPor ? `Por ${salvo.fechadoPor} · ` : ""}
            {dataBr(diaLocal(salvo.fechadoEm))} às {horaLocal(salvo.fechadoEm)}
          </span>
        </p>
        <div className="grid grid-cols-2 gap-3">
          {mudou ? (
            <>
              <Botao onClick={() => setVer(true)}>Ver diferença</Botao>
              <Botao variante="principal" onClick={onFecharDeNovo}>
                Fechar de novo
              </Botao>
            </>
          ) : (
            <Botao onClick={() => setReabrir(true)} className="col-span-2">
              Reabrir
            </Botao>
          )}
        </div>
      </div>
      <Folha aberta={ver} onFechar={() => setVer(false)} titulo="O que mudou">
        <div className="flex flex-col gap-4">
          <Painel>
            {(["faturado", "lucro", "familia"] as const).map((k) => (
              <Linha key={k} rotulo={k === "familia" ? "Fica com a família" : k === "lucro" ? "Lucro" : "Faturado"} nota={`no fechamento: ${brl(antes[k] ?? 0)}`}>
                <Dinheiro valor={agora[k]} />
              </Linha>
            ))}
          </Painel>
          <ul className="flex flex-col gap-1 text-creme-2">
            {dif.novos.map((k) => <li key={k}>+ {nomeItem(k)} (novo)</li>)}
            {dif.alterados.map((k) => <li key={k}>~ {nomeItem(k)} (mudou)</li>)}
            {dif.removidos.map((k) => <li key={k}>− {nomeItem(k)} (saiu)</li>)}
          </ul>
          <Botao onClick={() => setVer(false)}>Voltar</Botao>
        </div>
      </Folha>
      <Confirmar
        aberta={reabrir}
        titulo="Reabrir?"
        texto="O fechamento e o que foi digitado nele saem. Dá pra desfazer logo depois."
        acao="Reabrir"
        onNao={() => setReabrir(false)}
        onSim={() => {
          setReabrir(false);
          onReabrir();
        }}
      />
    </>
  );
}

// Números grandes do topo: lucro, faturado, margem, família e o selo de estimativa.
export function Topo({ r, rotulo, estimativa }: { r: Resultado; rotulo: string; estimativa: boolean }) {
  return (
    <section>
      <Rotulo>{rotulo}</Rotulo>
      <Dinheiro valor={r.lucro} className={cx("mt-1 block font-display text-[56px] leading-none", r.lucro < 0 ? "text-prejuizo" : "text-milho")} />
      <p className="mt-2 text-lg text-creme-2">
        {brl(r.faturado)} faturados · margem {pctFmt(r.margemBp / 10000)} · {r.pedidos} {r.pedidos === 1 ? "pedido" : "pedidos"}
      </p>
      <p className="text-lg">
        Fica com a família: <Dinheiro valor={r.familia} className="font-semibold text-lucro" />
      </p>
      {estimativa && (
        <span className="mt-2 inline-block">
          <Estimativa texto="conta usa valores a confirmar" />
        </span>
      )}
    </section>
  );
}

// Selo de conferência: verde bate, vermelho com a diferença, cinza sem valor.
export function SeloBate({ dif, bate }: { dif: number | null; bate: boolean | null }) {
  if (bate === null || dif === null) return <span className="text-sm font-semibold uppercase tracking-wider text-creme-3">a conferir</span>;
  if (bate) return <span className="rounded-full border border-lucro px-2 text-sm font-bold uppercase tracking-wider text-lucro">bate</span>;
  return <span className="num rounded-full border border-prejuizo px-2 text-sm font-bold text-prejuizo">{`${dif > 0 ? "+" : "−"} ${brl(Math.abs(dif))}`}</span>;
}

export function Exportar({ nome, linhas, texto }: { nome: string; linhas: Record<string, string | number>[]; texto: string }) {
  const { avisar } = useStore();
  return (
    <div className="grid grid-cols-2 gap-3">
      <Botao onClick={() => baixarCsv(nome, linhas)}>CSV</Botao>
      <Botao
        onClick={() =>
          navigator.clipboard.writeText(texto).then(
            () => avisar("Resumo copiado. É só colar no WhatsApp."),
            () => avisar("Não consegui copiar.", undefined, true),
          )
        }
      >
        Copiar resumo
      </Botao>
    </div>
  );
}
