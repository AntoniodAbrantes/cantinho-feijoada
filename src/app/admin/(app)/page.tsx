"use client";
import Link from "next/link";
import { brl, dataBr, kg, nomeDia, pctFmt } from "@/lib/format";
import { porCanal, porProduto, porDia, resumo } from "@/lib/painel";
import { ajusteApps, comAjuste } from "@/lib/fechamento";
import { caixaVendas } from "@/lib/pagamento";
import { abaixoDoMinimo, nomeCurto, potesUsados } from "@/lib/estoque";
import { panela } from "@/lib/pedido";
import { useStore } from "@/lib/store";
import { Botao, CANAIS, CANAL, Dinheiro, Esqueleto, Estimativa, EtiquetaCanal, Linha, Painel, Rotulo, Selo, Vazio, cx } from "@/components/ui";
import { conta, ehSimples, type Pedido } from "@/lib/types";
import { FiltroPeriodo, NOME_PERIODO, usePeriodo } from "@/components/periodo";
import { IconSeta } from "@/components/icons";
import { ControleTempo } from "@/components/tempo-admin";

export default function PainelPage() {
  const { pedidos, compras, premissas, fechamentos, carregando } = useStore();
  const per = usePeriodo();
  const { hoje, periodo } = per;
  const lista = pedidos.filter((p) => per.dentro(p.dia));
  // Dia fechado com o painel do app: taxas e marketing reais no lugar dos estimados.
  const aj = ajusteApps(pedidos, fechamentos, per.dentro);
  const r = comAjuste(resumo(lista), { taxas: aj.ifood.taxas + aj.food99.taxas, marketing: aj.ifood.marketing + aj.food99.marketing });
  const est = porCanal(lista);
  const canais = { ...est, ifood: comAjuste(est.ifood, aj.ifood), food99: comAjuste(est.food99, aj.food99) };
  // Conferido: todo dia com venda do app no período tem o fechamento com os números do app.
  const conferido = (c: "ifood" | "food99") => est[c].pedidos > 0 && lista.filter((p) => p.canal === c).every((p) => aj[c].dias.has(p.dia));
  const fechouHoje = fechamentos.some((f) => f.id === hoje && f.fechado);
  const usaEstimativa = !carregando && (premissas.rendimentoG.estimativa || (canais.ifood.pedidos > 0 && premissas.ifoodComissaoBp.estimativa) || (canais.food99.pedidos > 0 && premissas.food99TaxaBp.estimativa));

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
      <header className="flex items-center gap-3 lg:col-span-2">
        <Selo tamanho={44} />
        <div>
          <p className="font-display text-lg uppercase leading-none tracking-wide">Cantinho da Feijoada</p>
          <p className="text-sm capitalize text-creme-3">
            {nomeDia(hoje)}, {dataBr(hoje)}
          </p>
        </div>
      </header>

      {!carregando && <ControleTempo />}

      <AlertaPotes />

      <Link href="/admin/mais/fechamento" className="flex min-h-12 items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-brasa px-4 font-semibold active:bg-tisna lg:col-span-2">
        <span className={fechouHoje ? "text-lucro" : "text-creme-2"}>{fechouHoje ? "Dia de hoje fechado" : "Fechar o dia"}</span>
        <span className="text-milho">{fechouHoje ? "Ver" : "Conferir"}</span>
      </Link>

      <div className="lg:col-span-2">
        <FiltroPeriodo p={per} />
      </div>

      {carregando ? (
        <Esqueletos />
      ) : r.pedidos === 0 ? (
        <Painel className="lg:col-span-2">
          <Vazio
            titulo={periodo === "hoje" ? "Nenhum pedido ainda hoje" : `Nenhum pedido ${NOME_PERIODO[periodo]}`}
            texto={periodo === "hoje" ? "Bora vender? O primeiro sai num toque." : "Escolhe outro período ou lança o primeiro."}
            acao={
              <Link href="/admin/novo">
                <Botao variante="principal">Lançar pedido</Botao>
              </Link>
            }
          />
        </Painel>
      ) : (
        <>
          <section aria-labelledby="lucro" className="lg:col-span-2">
            <Rotulo>
              <span id="lucro">Lucro {NOME_PERIODO[periodo]}</span>
            </Rotulo>
            <Dinheiro valor={r.lucro} className={cx("mt-1 font-display text-[64px] leading-none", r.lucro < 0 ? "text-prejuizo" : "text-milho")} />
            <p className="mt-2 text-lg text-creme-2">
              {brl(r.cobrado)} faturados · margem {pctFmt(r.margem)} · {r.pedidos} {r.pedidos === 1 ? "pedido" : "pedidos"}
            </p>
            {usaEstimativa && (
              <Link href="/admin/mais/premissas" className="mt-2 inline-block">
                <Estimativa texto="conta usa valores a confirmar" />
              </Link>
            )}
          </section>

          <Canais canais={canais} conferido={conferido} />
          <Producao pedidos={pedidos} hoje={hoje} />

          <Painel>
            <Rotulo className="mb-1">Os números</Rotulo>
            <Linha rotulo="Faturamento bruto (itens)">
              <Dinheiro valor={r.bruto} />
            </Linha>
            <Linha rotulo="Descontos dados" nota={`${pctFmt(r.pctDesconto, 1)} do bruto`}>
              <Dinheiro valor={-r.desconto} />
            </Linha>
            <Linha rotulo="Taxas de entrega">
              <Dinheiro valor={r.taxaEntrega} />
            </Linha>
            <Linha rotulo="Taxas dos apps">
              <Dinheiro valor={-r.taxasIfood} />
            </Linha>
            <Linha rotulo="Taxa da maquininha">
              <Dinheiro valor={-r.taxaPagamento} />
            </Linha>
            <Linha rotulo="Custo" nota="comida, embalagem, mão de obra, entrega e marketing dos apps">
              <Dinheiro valor={-r.custo} />
            </Linha>
            {r.parceiro > 0 && (
              <Linha rotulo="Entregador parceiro" nota="já no custo">
                <Dinheiro valor={-r.parceiro} />
              </Linha>
            )}
            {r.marketing > 0 && (
              <Linha rotulo="Marketing dos apps" nota="já no custo">
                <Dinheiro valor={-r.marketing} />
              </Linha>
            )}
            {r.potesExtra > 0 && (
              <Linha rotulo="Potes a mais" nota={`${r.potesExtra} ${r.potesExtra === 1 ? "pote" : "potes"} no período, já no custo`}>
                <Dinheiro valor={-r.custoPotesExtra} />
              </Linha>
            )}
            <Linha rotulo="Ticket médio">
              <Dinheiro valor={r.ticket} />
            </Linha>
            <Linha rotulo="Fica com a família" nota="lucro + mão de obra">
              <Dinheiro valor={r.lucro + r.maoDeObra} className="text-lucro" />
            </Linha>
          </Painel>

          <Potes pedidos={lista} hoje={hoje} />

          <Barras titulo="O que mais saiu" itens={porProduto(lista).map((p) => ({ id: p.id, rotulo: p.nome, valor: p.qtd, texto: `${p.qtd}` }))} />
          {periodo !== "hoje" && (
            <Barras
              titulo="Vendas por dia"
              itens={porDia(lista).map((d) => ({ id: d.dia, rotulo: `${nomeDia(d.dia).slice(0, 3)} ${dataBr(d.dia).slice(0, 5)}`, valor: d.cobrado, texto: brl(d.cobrado) }))}
            />
          )}
        </>
      )}

      {!carregando && <Caixa pedidos={pedidos} compras={compras} />}
    </div>
  );
}

function Canais({ canais, conferido }: { canais: ReturnType<typeof porCanal>; conferido: (c: "ifood" | "food99") => boolean }) {
  // 99Food e site só aparecem quando já venderam: no celular, muitas colunas apertam.
  const lista = CANAIS.filter((c) => (c !== "site" && c !== "food99") || canais[c].pedidos > 0);
  const total = lista.reduce((s, c) => s + canais[c].cobrado, 0) || 1;
  return (
    <Painel className="flex flex-col gap-4">
      <div className="flex h-2 overflow-hidden rounded-full bg-tisna" aria-hidden>
        {lista.map((c) => (
          <div key={c} className={cx(CANAL[c].fundo, "transition-[width] duration-200")} style={{ width: `${(canais[c].cobrado / total) * 100}%` }} />
        ))}
      </div>
      <div className={cx("grid divide-x divide-linha", ["grid-cols-2", "grid-cols-3", "grid-cols-4"][lista.length - 2])}>
        {lista.map((c, i) => {
          const x = canais[c];
          return (
            <div key={c} className={cx("flex min-w-0 flex-col gap-1", i > 0 && "pl-4", i < lista.length - 1 && "pr-4")}>
              <EtiquetaCanal canal={c} />
              {(c === "ifood" || c === "food99") && conferido(c) && <span className="self-start rounded-full border border-lucro px-2 text-xs font-bold uppercase tracking-wider text-lucro">conferido</span>}
              <Dinheiro valor={x.cobrado} className={cx("font-display leading-tight", ["text-[28px]", "text-[22px]", "text-[18px]"][lista.length - 2])} />
              <span className="text-creme-2">
                {x.pedidos} {x.pedidos === 1 ? "pedido" : "pedidos"}
              </span>
              <span className="text-creme-2">
                lucro <Dinheiro valor={x.lucro} sinal />
              </span>
              <span className="text-sm text-creme-3">{x.desconto ? `desconto ${brl(x.desconto)}` : "sem desconto"}</span>
            </div>
          );
        })}
      </div>
    </Painel>
  );
}

function Producao({ pedidos, hoje }: { pedidos: Pedido[]; hoje: string }) {
  const { producoes, produtos, premissas } = useStore();
  const prod = panela(producoes, pedidos, premissas, hoje);
  if (!prod) return null;
  const { vendido, total, resta } = prod;
  const uso = total ? vendido / total : 0;
  const perto = uso >= 0.8;
  const tamanhos = produtos.filter((p) => p.categoria === "feijoada" && !ehSimples(p));
  return (
    <Painel className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <Rotulo>Panela do fim de semana</Rotulo>
        {prod.producao.rendimentoEstimativa && <Estimativa texto="rendimento" />}
      </div>
      <p className="flex items-baseline gap-2">
        <span className="font-display text-[28px] leading-none">{kg(vendido)}</span>
        <span className="text-creme-2">vendidos de {kg(total)}</span>
      </p>
      <div className="h-3 overflow-hidden rounded-full bg-tisna" role="progressbar" aria-valuenow={Math.round(uso * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Feijoada vendida">
        <div className={cx("h-full rounded-full transition-[width] duration-200", perto ? "bg-prejuizo" : "bg-creme")} style={{ width: `${Math.min(100, uso * 100)}%` }} />
      </div>
      {prod.producao.rendimentoEstimativa && (
        <Link href={`/admin/mais/producoes/${prod.producao.id}`} className="font-semibold text-milho underline underline-offset-4">
          Pese a panela pronta e põe o rendimento
        </Link>
      )}
      {perto && <p className="font-semibold text-prejuizo">{resta ? "Tá acabando! Avisa no status que é por encomenda." : "Esgotou. Que fim de semana!"}</p>}
      <p className="text-creme-2">
        Ainda dá pra {tamanhos.map((p, i) => `${i ? (i === tamanhos.length - 1 ? " ou " : ", ") : ""}${porcoes(Math.floor(resta / p.pesoFeijoadaG), p.curto)}`).join("")}.
      </p>
      <p className="text-sm text-creme-3">
        Produção de {dataBr(prod.producao.data)} · {brl(Math.round(prod.custoKg))}/kg
      </p>
    </Painel>
  );
}

// Potes que os pedidos do período usaram (pedido marcado "Usou pote? Não" fica fora).
function Potes({ pedidos, hoje }: { pedidos: Pedido[]; hoje: string }) {
  const { produtos, embalagens, estoque } = useStore();
  if (!estoque) return null;
  const usados = potesUsados(pedidos, produtos, estoque, hoje);
  const total = Object.values(usados).reduce((s, q) => s + q, 0);
  const semPote = pedidos.filter((p) => p.semPote && conta(p.status)).length;
  const extra = pedidos.reduce((s, p) => s + (conta(p.status) && p.dia <= hoje ? (p.poteExtra?.qtd ?? 0) : 0), 0);
  return (
    <Painel>
      <Rotulo className="mb-1">Potes usados · {total}</Rotulo>
      {embalagens.filter((e) => usados[e.id]).map((e) => (
        <Linha key={e.id} rotulo={nomeCurto(e)}>
          <span className="num">{usados[e.id]}</span>
        </Linha>
      ))}
      {extra > 0 && <p className="mt-2 text-sm text-creme-3">Inclui {extra} {extra === 1 ? "pote" : "potes"} a mais</p>}
      {semPote > 0 && <p className="mt-2 text-sm text-creme-3">{semPote === 1 ? "1 pedido sem pote" : `${semPote} pedidos sem pote`}</p>}
    </Painel>
  );
}

// Pote abaixo do mínimo: aparece no topo até alguém registrar a compra.
function AlertaPotes() {
  const { embalagens, estoque } = useStore();
  const lista = estoque ? abaixoDoMinimo(embalagens) : [];
  if (!lista.length) return null;
  return (
    <Link href="/admin/mais/estoque" role="alert" className="flex items-center gap-3 rounded-[var(--radius-card)] border-2 border-prejuizo p-4 active:bg-brasa lg:col-span-2">
      <span className="flex-1">
        <span className="block font-semibold text-prejuizo">{lista.length === 1 ? "Pote abaixo do mínimo" : `${lista.length} potes abaixo do mínimo`}</span>
        <span className="num block text-creme-2">{lista.map((e) => `${nomeCurto(e)}: ${e.quantidade} (mín. ${e.minimo})`).join(" · ")}</span>
      </span>
      <IconSeta className="size-5 shrink-0 text-creme-3" />
    </Link>
  );
}

const porcoes = (n: number, curto: string) => (curto === "Individual" ? `${n} ${n === 1 ? "individual" : "individuais"}` : `${n} ${curto.toLowerCase()}`);

function Caixa({ pedidos, compras }: { pedidos: Pedido[]; compras: { valor: number }[] }) {
  const { historico } = useStore();
  const { entrou: recebido, aReceber, encomendas } = caixaVendas(pedidos);
  const gasto = compras.reduce((s, c) => s + c.valor, 0);
  const saldo = recebido - gasto;
  return (
    <>
    <Link href="/admin/caixa" className="block rounded-[var(--radius-card)] border border-linha p-4 active:bg-brasa">
      <Rotulo>Saldo do caixa · desde o começo</Rotulo>
      {/* O saldo precisa de todos os pedidos: aqui só aparece depois que o Caixa já carregou o histórico. */}
      {historico.completo ? (
        <>
          <Dinheiro valor={saldo} sinal className="mt-1 font-display text-[28px] leading-tight" />
          <p className="text-creme-2">
            {brl(recebido)} recebidos − {brl(gasto)} em compras
          </p>
          {saldo < 0 && <p className="mt-1 text-sm text-creme-3">Faltam {brl(-saldo)} pra pagar o que já saiu do bolso.</p>}
        </>
      ) : (
        <p className="mt-1 text-creme-2">Toca pra ver o saldo no Caixa.</p>
      )}
    </Link>
    {aReceber > 0 && (
      <Link href="/admin/pedidos" className="block rounded-[var(--radius-card)] border border-linha p-4 active:bg-brasa">
        <Rotulo>A receber de encomendas</Rotulo>
        <Dinheiro valor={aReceber} className="mt-1 font-display text-[28px] leading-tight text-milho" />
        <p className="text-creme-2">
          {encomendas} {encomendas === 1 ? "encomenda" : "encomendas"} com pagamento pendente · fora do saldo do caixa
        </p>
      </Link>
    )}
    </>
  );
}

function Barras({ titulo, itens }: { titulo: string; itens: { id: string; rotulo: string; valor: number; texto: string }[] }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <Painel>
      <Rotulo className="mb-3">{titulo}</Rotulo>
      <ul className="flex flex-col gap-3">
        {itens.map((i) => (
          <li key={i.id}>
            <div className="flex justify-between gap-3 text-creme-2">
              <span>{i.rotulo}</span>
              <span className="num font-semibold text-creme">{i.texto}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-tisna">
              <div className="h-full rounded-full bg-creme-2 transition-[width] duration-200" style={{ width: `${(i.valor / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Painel>
  );
}

function Esqueletos() {
  return (
    <div className="flex flex-col gap-6 lg:col-span-2" aria-busy aria-label="Carregando">
      <div className="flex flex-col gap-2">
        <Esqueleto className="h-4 w-32" />
        <Esqueleto className="h-16 w-56" />
        <Esqueleto className="h-5 w-64" />
      </div>
      <Esqueleto className="h-40" />
      <Esqueleto className="h-36" />
      <Esqueleto className="h-64" />
    </div>
  );
}

