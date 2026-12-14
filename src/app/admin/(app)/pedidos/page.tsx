"use client";
import Link from "next/link";
import { useState } from "react";
import { deleteField } from "firebase/firestore";
import { calcPedido } from "@/lib/calc";
import { baixarCsv } from "@/lib/csv";
import { brl, bpFmt, dataBr, diaLocal, horaLocal, nomeDia, pctFmt, reais } from "@/lib/format";
import { useStore } from "@/lib/store";
import { conta, ehApp, type Canal, type Pedido, type StatusPedido } from "@/lib/types";
import { Botao, CANAIS, CANAL, Chips, Dinheiro, Esqueleto, EtiquetaCanal, Linha, Painel, Rotulo, Vazio, cx } from "@/components/ui";
import { Confirmar, Folha } from "@/components/folha";
import { BotaoZap, Entrega, zapCliente } from "@/components/entrega";
import { useAlarme } from "@/components/alarme";
import { FiltroPeriodo, NOME_PERIODO, usePeriodo } from "@/components/periodo";
import { SelosDoPedido } from "@/components/selos-admin";
import { Valor } from "@/components/campos";
import { BotaoImprimir } from "@/components/imprimir";
import { NOME_STATUS_PAGAMENTO, pagamentoDe, type StatusPagamento } from "@/lib/pagamento";

const STATUS: Record<StatusPedido, string> = { novo: "Novo", feito: "Feito", saiu: "Saiu", entregue: "Entregue", cancelado: "Cancelado" };
const PAGAMENTO: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito", ifood_online: "Online iFood", food99_online: "Online 99Food" };
const resumoItens = (p: Pedido) => p.itens.map((i) => `${i.qtd}× ${i.nome}`).join(", ");
const SELO_PAGAMENTO: Record<StatusPagamento, { t: string; cor: string }> = {
  nao: { t: "Não pago", cor: "border-prejuizo text-prejuizo" },
  sinal: { t: "50%", cor: "border-milho text-milho" },
  pago: { t: "Pago", cor: "border-lucro text-lucro" },
};

export default function Pedidos() {
  const { pedidos, carregando } = useStore();
  const { ligado, ativar } = useAlarme();
  const per = usePeriodo("fds");
  const [canal, setCanal] = useState<"todos" | Canal>("todos");
  const [status, setStatus] = useState<"todos" | StatusPedido>("todos");
  const [aberto, setAberto] = useState<string | null>(null);

  const lista = pedidos.filter((p) => per.dentro(p.dia) && (canal === "todos" || p.canal === canal) && (status === "todos" || p.status === status));
  const validos = lista.filter((p) => conta(p.status));
  const total = validos.reduce((s, p) => s + calcPedido(p).cobrado, 0);
  const dias = [...new Set(lista.map((p) => p.dia))];
  const sel = pedidos.find((p) => p.id === aberto);
  const encomendas = pedidos.filter((p) => p.dia > per.hoje && p.status !== "cancelado").sort((a, b) => a.dia.localeCompare(b.dia));

  const exportar = () => {
    const linhas = lista.map((p) => {
      const t = calcPedido(p);
      return {
        data: dataBr(p.dia), hora: horaLocal(p.criadoEm), canal: CANAL[p.canal].nome, status: STATUS[p.status], cliente: p.cliente, bairro: p.bairro, itens: resumoItens(p),
        bruto: reais(t.bruto), desconto: reais(t.desconto), motivo_desconto: p.desconto.motivo, liquido: reais(t.liquido), taxa_entrega: reais(p.taxaEntrega),
        taxas_app: reais(t.taxasIfood), taxa_pagamento: reais(t.taxaPagamento), custo: reais(t.custo), lucro: reais(t.lucro), margem: pctFmt(t.margem, 1),
        pagamento: PAGAMENTO[p.pagamento], status_pagamento: NOME_STATUS_PAGAMENTO[pagamentoDe(p).status], recebido: reais(pagamentoDe(p).pago),
        entregador: p.entregador === "parceiro" ? "Parceiro" : "Loja", custo_entrega: reais(p.custoEntrega), pago_parceiro: reais(p.entregador === "parceiro" ? p.custoEntrega : 0), marketing_app: reais(p.marketingApp ?? 0),
        usou_pote: p.semPote ? "Não" : "Sim", pote_a_mais: p.poteExtra?.qtd ? `${p.poteExtra.qtd}× ${p.poteExtra.tipo}` : "", whatsapp: p.telefone ?? "",
        cupom: p.cupom ?? "", resgate_fidelidade: p.fidelidade ? "Sim" : "", premio_original: p.fidelidade?.premioNome ?? "", premio_escolhido: p.fidelidade?.escolhidoNome ?? "",
        valor_troca: p.fidelidade ? reais(p.fidelidade.troca) : "", custo_premio: reais(p.itens.filter((i) => i.brinde).reduce((s, i) => s + i.qtd * i.custo, 0)), obs: p.obs,
      };
    });
    // Última linha: total pago ao entregador parceiro nos pedidos que contam.
    const parceiro = validos.reduce((s, p) => s + (p.entregador === "parceiro" ? p.custoEntrega : 0), 0);
    baixarCsv(`pedidos-${per.hoje}.csv`, [...linhas, { data: "TOTAL", pago_parceiro: reais(parceiro) }]);
  };

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-3xl uppercase">Pedidos</h1>
      {!ligado && (
        <button onClick={ativar} className="min-h-12 rounded-[var(--radius-ctl)] bg-prejuizo px-4 text-left font-semibold text-carvao active:scale-[0.98]">
          Som do alarme desligado. Toca aqui pra ativar.
        </button>
      )}
      {encomendas.length > 0 && (
        <section className="flex flex-col gap-2">
          <Rotulo>Encomendas</Rotulo>
          <ul className="grid gap-2 lg:grid-cols-2">
            {encomendas.map((p) => (
              <li key={p.id} className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-semibold capitalize text-milho">
                  {nomeDia(p.dia)}, {dataBr(p.dia)}
                </span>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <Cartao p={p} onAbrir={() => setAberto(p.id)} />
                  </div>
                  <BotaoImprimir id={p.id} compacto />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <FiltroPeriodo p={per} />
      <Chips rotulo="Canal" valor={canal} onChange={setCanal} opcoes={[{ v: "todos", t: "Todos" }, ...CANAIS.map((v) => ({ v, t: CANAL[v].nome }))]} />
      <Chips rotulo="Status" valor={status} onChange={setStatus} opcoes={[{ v: "todos", t: "Todos" }, ...(Object.keys(STATUS) as StatusPedido[]).map((v) => ({ v, t: STATUS[v] }))]} />

      {carregando ? (
        <div className="flex flex-col gap-3" aria-busy aria-label="Carregando">
          {[1, 2, 3].map((i) => (
            <Esqueleto key={i} className="h-24" />
          ))}
        </div>
      ) : lista.length === 0 ? (
        <Vazio
          titulo={`Nenhum pedido ${NOME_PERIODO[per.periodo]}`}
          texto={canal !== "todos" || status !== "todos" ? "Tira um filtro pra ver mais." : "Bora vender? O primeiro sai num toque."}
          acao={<Link href="/admin/novo"><Botao variante="principal">Lançar pedido</Botao></Link>}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-creme-2">
              <span className="font-display text-2xl text-creme">{validos.length}</span> {validos.length === 1 ? "pedido" : "pedidos"} · {brl(total)}
            </p>
            <Botao variante="fantasma" onClick={exportar} className="text-base">
              Exportar CSV
            </Botao>
          </div>
          {dias.map((dia) => (
            <section key={dia} className="flex flex-col gap-2">
              <Rotulo>
                {nomeDia(dia)}, {dataBr(dia)}
              </Rotulo>
              <ul className="grid gap-2 lg:grid-cols-2">
                {lista.filter((p) => p.dia === dia).map((p) => (
                  <li key={p.id} className="min-w-0">
                    <div className="flex gap-2">
                      <div className="min-w-0 flex-1">
                        <Cartao p={p} onAbrir={() => setAberto(p.id)} />
                      </div>
                      <BotaoImprimir id={p.id} compacto />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <Detalhe p={sel} onFechar={() => setAberto(null)} />
    </div>
  );
}

function Cartao({ p, onAbrir }: { p: Pedido; onAbrir: () => void }) {
  const t = calcPedido(p);
  const cancelado = p.status === "cancelado";
  const pg = pagamentoDe(p);
  return (
    <button onClick={onAbrir} className={cx("flex w-full items-stretch gap-3 rounded-[var(--radius-card)] bg-brasa p-3 text-left transition-transform duration-150 active:scale-[0.98]", cancelado && "opacity-55")}>
      <span className={cx("w-1 shrink-0 rounded-full", CANAL[p.canal].fundo)} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm">
          <span className="num text-creme-3">{p.agendadoPara ? `entrega ${horaLocal(p.agendadoPara)}` : horaLocal(p.criadoEm)}</span>
          <EtiquetaCanal canal={p.canal} />
          {p.fidelidade && <span className="text-xs font-bold uppercase tracking-wider text-milho">· presente</span>}
          {p.semPote && <span className="text-xs font-bold uppercase tracking-wider text-creme-3">· sem pote</span>}
          {!!p.poteExtra?.qtd && <span className="text-xs font-bold uppercase tracking-wider text-creme-3">· +{p.poteExtra.qtd} {p.poteExtra.qtd === 1 ? "pote" : "potes"}</span>}
          {pg.controlado && !cancelado && <span className={cx("rounded-full border px-2 text-xs font-bold uppercase tracking-wider", SELO_PAGAMENTO[pg.status].cor)}>{SELO_PAGAMENTO[pg.status].t}</span>}
          {p.status !== "feito" && <span className={cx("text-xs font-bold uppercase tracking-wider", cancelado ? "text-prejuizo" : p.status === "novo" ? "text-milho" : "text-creme-3")}>· {STATUS[p.status]}</span>}
        </span>
        <span className="truncate">{p.cliente ? `${p.cliente} · ` : ""}{resumoItens(p)}</span>
        {p.desconto.informado > 0 && <span className="text-sm text-creme-3">desconto {brl(t.desconto)}{p.desconto.motivo && ` · ${p.desconto.motivo}`}</span>}
      </span>
      <span className="flex flex-col items-end justify-center">
        <span className={cx("num font-display text-xl", cancelado && "line-through")}>{brl(t.cobrado)}</span>
        {!cancelado && <span className="text-sm">lucro <Dinheiro valor={t.lucro} sinal /></span>}
      </span>
    </button>
  );
}

function Detalhe({ p, onFechar }: { p?: Pedido; onFechar: () => void }) {
  const { mudarStatus, removerPedido, avisar, lote } = useStore();
  const [confirmar, setConfirmar] = useState<"cancelar" | "apagar" | null>(null);
  if (!p) return <Folha aberta={false} onFechar={onFechar} titulo="Pedido">{null}</Folha>;
  const t = calcPedido(p);

  const status = (s: StatusPedido) => {
    const antes = p.status;
    onFechar(); // o aviso com "desfazer" fica atrás do modal
    mudarStatus(p, s);
    avisar(s === "cancelado" ? (conta(antes) ? "Pedido cancelado. Bebidas e potes voltaram pro estoque." : "Pedido recusado.") : s === "feito" && antes === "novo" ? "Pedido aceito." : `Marcado como ${STATUS[s].toLowerCase()}.`, () => mudarStatus({ ...p, status: s }, antes));
  };

  return (
    <>
      <Folha aberta={!confirmar} onFechar={onFechar} titulo={p.numero ? `Pedido nº ${p.numero} · ${horaLocal(p.criadoEm)}` : `Pedido das ${horaLocal(p.criadoEm)}`}>
        <div className="flex max-h-[60dvh] flex-col gap-4 overflow-y-auto">
          <p className="flex flex-wrap items-center gap-2 text-creme-2">
            <EtiquetaCanal canal={p.canal} /> · {nomeDia(p.dia)}, {dataBr(p.dia)} · {PAGAMENTO[p.pagamento]} · {STATUS[p.status]}
          </p>
          {p.canal === "site" ? (
            <>
              <Entrega p={p} />
              {p.telefone && <BotaoZap href={zapCliente(p)}>Chamar no WhatsApp</BotaoZap>}
            </>
          ) : (
            (p.cliente || p.bairro) && <p>{[p.cliente, p.bairro].filter(Boolean).join(" · ")}</p>
          )}
          <ul className="flex flex-col gap-1">
            {p.itens.map((i) => (
              <li key={`${i.produtoId}${i.brinde ? "-presente" : ""}`} className="flex justify-between gap-3">
                <span>{i.qtd}× {i.nome}</span>
                <span className="num text-creme-2">{brl(i.qtd * i.preco)}</span>
              </li>
            ))}
          </ul>
          {p.obs && <p className="rounded-[var(--radius-ctl)] bg-tisna p-3 text-creme-2">{p.obs}</p>}
          <SelosDoPedido p={p} />
          <div className="flex flex-col gap-2">
            <Chips
              rotulo="Entregador"
              valor={p.entregador ?? "loja"}
              onChange={(entregador) => {
                const antes = p.entregador ?? "loja";
                lote([{ caminho: `pedidos/${p.id}`, dados: { entregador } }]);
                avisar(entregador === "parceiro" ? "Entrega com parceiro." : "Entrega pela loja.", () => lote([{ caminho: `pedidos/${p.id}`, dados: { entregador: antes } }]));
              }}
              opcoes={[{ v: "loja", t: "Entregador da loja" }, { v: "parceiro", t: "Parceiro" }]}
            />
            {p.entregador === "parceiro" && <p className="text-sm text-creme-3">Pago ao parceiro: {brl(p.custoEntrega)}. Muda o valor em Editar pedido.</p>}
          </div>
          <Previsao p={p} />
          {p.status !== "cancelado" && <Recebimentos key={`${p.id}-${!!p.pagamentos?.sinal}`} p={p} />}
          <Painel className="bg-carvao">
            <Linha rotulo="Bruto dos itens"><Dinheiro valor={t.bruto} /></Linha>
            {t.desconto > 0 && (
              <>
                <Linha rotulo="Desconto" nota={p.desconto.motivo || undefined}><Dinheiro valor={-t.desconto} /></Linha>
                <Linha rotulo="Líquido dos itens"><Dinheiro valor={t.liquido} /></Linha>
              </>
            )}
            <Linha rotulo="Taxa de entrega"><Dinheiro valor={p.taxaEntrega} /></Linha>
            {ehApp(p.canal) && (
              <Linha rotulo={`Taxas do ${CANAL[p.canal].nome}`} nota={`comissão ${bpFmt(p.taxas.comissaoBp)} sobre o ${p.taxas.base}${p.pagamento === "ifood_online" ? ` + online ${bpFmt(p.taxas.onlineBp)}` : ""}`}>
                <Dinheiro valor={-t.taxasIfood} />
              </Linha>
            )}
            {t.marketing > 0 && <Linha rotulo="Desconto/marketing da plataforma"><Dinheiro valor={-t.marketing} /></Linha>}
            {t.taxaPagamento > 0 && <Linha rotulo="Taxa da maquininha" nota={bpFmt(p.taxas.pagamentoBp)}><Dinheiro valor={-t.taxaPagamento} /></Linha>}
            <Linha rotulo="Custo" nota={`itens + entrega${p.entregador === "parceiro" ? " (parceiro)" : ""}${t.marketing ? " + marketing do app" : ""}${t.potesExtra ? ` + ${t.potesExtra} ${t.potesExtra === 1 ? "pote" : "potes"} a mais (${p.poteExtra!.tipo})` : ""}`}><Dinheiro valor={-t.custo} /></Linha>
            <Linha rotulo="Lucro" nota={`margem ${pctFmt(t.margem, 1)}`}><Dinheiro valor={t.lucro} sinal className="font-display text-xl" /></Linha>
          </Painel>
        </div>
        <BotaoImprimir id={p.id} />
        {p.status !== "cancelado" && (
          <Link href={`/admin/novo?editar=${p.id}`} className="mt-4 flex min-h-12 items-center justify-center rounded-[var(--radius-ctl)] border border-linha text-lg font-semibold uppercase tracking-wide text-creme-2 active:bg-tisna">
            Editar pedido
          </Link>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          {p.status === "cancelado" ? (
            <Botao onClick={() => status("feito")}>Reabrir</Botao>
          ) : p.status === "novo" ? (
            <Botao variante="principal" onClick={() => status("feito")}>Aceitar</Botao>
          ) : p.status === "feito" ? (
            <Botao variante="principal" onClick={() => status("saiu")}>Saiu</Botao>
          ) : p.status === "saiu" ? (
            <Botao variante="principal" onClick={() => status("entregue")}>Entregue</Botao>
          ) : (
            <Botao onClick={() => status("feito")}>Voltar pra feito</Botao>
          )}
          {p.status !== "cancelado" ? (
            <Botao variante="perigo" onClick={() => setConfirmar("cancelar")}>{p.status === "novo" ? "Recusar" : "Cancelar"}</Botao>
          ) : (
            <Botao variante="perigo" onClick={() => setConfirmar("apagar")}>Apagar</Botao>
          )}
        </div>
      </Folha>
      <Confirmar
        aberta={confirmar === "cancelar"}
        titulo={p.status === "novo" ? "Recusar pedido?" : "Cancelar pedido?"}
        texto={p.status === "novo" ? "O pedido não entra nos totais. Avisa o cliente no WhatsApp. Dá pra reabrir depois." : `O pedido de ${brl(t.cobrado)} sai dos totais e as bebidas voltam pro estoque. Dá pra reabrir depois.`}
        acao={p.status === "novo" ? "Recusar pedido" : "Cancelar pedido"}
        onNao={() => setConfirmar(null)}
        onSim={() => {
          setConfirmar(null);
          status("cancelado");
        }}
      />
      <Confirmar
        aberta={confirmar === "apagar"}
        titulo="Apagar de vez?"
        texto="Some da lista e não volta. Se foi só engano de status, melhor deixar cancelado."
        acao="Apagar"
        onNao={() => setConfirmar(null)}
        onSim={() => {
          setConfirmar(null);
          onFechar();
          removerPedido(p.id);
          avisar("Pedido apagado.");
        }}
      />
    </>
  );
}

// Atraso num pedido só: empurra a hora prevista. O cliente vê na hora, na página de acompanhamento.
function Previsao({ p }: { p: Pedido }) {
  const { mudarStatus, avisar } = useStore();
  if (p.agendadoPara || !p.previsaoEm || (p.status !== "feito" && p.status !== "saiu")) return null;
  const somar = (min: number) => {
    const previsaoEm = Math.max(p.previsaoEm!, Date.now()) + min * 60_000;
    mudarStatus(p, p.status, { previsaoEm });
    avisar(`Previsão do pedido ${p.numero ? `nº ${p.numero} ` : ""}agora é ${horaLocal(previsaoEm)}.`, () => mudarStatus(p, p.status, { previsaoEm: p.previsaoEm }));
  };
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-ctl)] bg-tisna p-3">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-creme-2">Chega por volta de</span>
        <span className="num font-display text-2xl">{horaLocal(p.previsaoEm)}</span>
      </p>
      <div className="grid grid-cols-3 gap-2">
        {[10, 20, 30].map((m) => (
          <Botao key={m} onClick={() => somar(m)} className="min-h-12 px-2 text-base">
            +{m} min
          </Botao>
        ))}
      </div>
    </div>
  );
}

// Sinal e quitação. Só o que foi registrado aqui entra no saldo do caixa (pedido do dia sem registro conta como pago).
function Recebimentos({ p }: { p: Pedido }) {
  const { lote, avisar } = useStore();
  const pg = pagamentoDe(p);
  const sinal = p.pagamentos?.sinal;
  const quitacao = p.pagamentos?.quitacao;
  const sugerido = sinal ? pg.cobrado - sinal.valor : Math.round(pg.cobrado / 2);
  const [valor, setValor] = useState(sugerido);
  if (!pg.controlado) return null;

  const gravar = (campo: "sinal" | "quitacao", v: number | null, texto: string) => {
    lote([{ caminho: `pedidos/${p.id}`, dados: { pagamentos: { [campo]: v === null ? deleteField() : { valor: v, em: Date.now() } } } }]);
    const antes = p.pagamentos?.[campo];
    avisar(texto, () => lote([{ caminho: `pedidos/${p.id}`, dados: { pagamentos: { [campo]: antes ?? deleteField() } } }]));
  };
  const registro = (rotulo: string, r: { valor: number; em: number }, campo: "sinal" | "quitacao") => (
    <Linha rotulo={rotulo} nota={`${dataBr(diaLocal(r.em))} às ${horaLocal(r.em)}`}>
      <span className="flex items-center gap-3">
        <Dinheiro valor={r.valor} />
        <button onClick={() => gravar(campo, null, `${rotulo} desfeito.`)} className="text-sm text-creme-3 underline underline-offset-4">Desfazer</button>
      </span>
    </Linha>
  );

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-ctl)] bg-tisna p-3">
      <p className="flex items-center justify-between gap-3">
        <span className="font-semibold">Pagamento</span>
        <span className={cx("rounded-full border px-2 text-sm font-bold uppercase tracking-wider", SELO_PAGAMENTO[pg.status].cor)}>{NOME_STATUS_PAGAMENTO[pg.status]}</span>
      </p>
      {sinal && registro("Sinal", sinal, "sinal")}
      {quitacao && registro("Quitação", quitacao, "quitacao")}
      <p className="text-creme-2">
        Recebido {brl(pg.pago)} de {brl(pg.cobrado)}{pg.falta > 0 && ` · falta ${brl(pg.falta)}`}
      </p>
      {pg.status !== "pago" && (
        <>
          <Valor rotulo={sinal ? "Valor da quitação" : "Valor recebido"} valor={valor} onChange={setValor} />
          <div className="grid grid-cols-2 gap-2">
            {!sinal ? (
              <Botao onClick={() => gravar("sinal", valor, `Sinal de ${brl(valor)} registrado.`)} disabled={!valor} className="min-h-12 px-2 text-base">
                Recebeu 50%
              </Botao>
            ) : (
              <span />
            )}
            <Botao variante="principal" onClick={() => gravar("quitacao", sinal ? valor : pg.cobrado, "Pedido quitado.")} className="min-h-12 px-2 text-base">
              Quitar
            </Botao>
          </div>
          {!sinal && <p className="text-sm text-creme-3">Quitar sem sinal registra o total ({brl(pg.cobrado)}).</p>}
        </>
      )}
    </div>
  );
}
