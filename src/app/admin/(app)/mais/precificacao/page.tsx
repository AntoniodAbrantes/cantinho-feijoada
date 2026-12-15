"use client";
import { useEffect, useMemo, useState } from "react";
import { custoInsumo, custoPorKg, custoProducao } from "@/lib/calc";
import { brl, dataBr, diaLocal, fimDeSemana, igual, kg, pctFmt, somaDias } from "@/lib/format";
import { PREMISSAS, mostrar, type Tipo } from "@/lib/meta";
import { producaoDoDia } from "@/lib/pedido";
import { CANAIS_PRECO, corMargem, difereMuito, grupos, linhaPreco, realPorProduto, type CanalPreco, type CorMargem, type LinhaPreco } from "@/lib/precificacao";
import { opsProduto } from "@/lib/produto";
import { novoId, useStore, type Op } from "@/lib/store";
import type { Insumo, Premissa, Premissas, Producao, Produto } from "@/lib/types";
import { baixarXlsx, type Celula } from "@/lib/xlsx";
import { Botao, Esqueleto, Linha, Painel, Rotulo, Vazio, cx } from "@/components/ui";
import { Campo, CampoTipo, Interruptor, estiloCampo } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Titulo } from "@/components/voltar";
import { AvisoPesar } from "@/components/aviso-pesar";

// Planilha de preço: tudo que muda aqui é simulação local até tocar em "Salvar".
const RAPIDAS: (keyof Premissas)[] = ["rendimentoG", "maoDeObraKg", "temperos", "gasEnergia", "margemDesejadaBp", "ifoodComissaoBp", "ifoodOnlineBp", "food99TaxaBp", "maqDebitoBp", "maqCreditoBp", "custoEntrega"];
// Fora do grupo das Premissas, o rótulo precisa dizer de qual app ou maquininha é.
const NOMES: Partial<Record<keyof Premissas, string>> = {
  rendimentoG: "Rendimento padrão",
  ifoodComissaoBp: "Comissão do iFood",
  ifoodOnlineBp: "Taxa online do iFood",
  food99TaxaBp: "Taxa da 99Food",
  maqDebitoBp: "Maquininha débito",
  maqCreditoBp: "Maquininha crédito",
  custoEntrega: "Custo da entrega",
};
const META = Object.fromEntries(PREMISSAS.flatMap((g) => g.itens.map((i) => [i.chave, { ...i, rotulo: NOMES[i.chave] ?? i.rotulo }]))) as unknown as Record<keyof Premissas, { rotulo: string; tipo: Tipo }>;
const NOME_CANAL: Record<CanalPreco, string> = { whatsapp: "WhatsApp/Site", ifood: "iFood", food99: "99Food" };
const COR: Record<CorMargem, string> = { ok: "text-lucro", perto: "text-milho", abaixo: "text-prejuizo" };
const vazio: Insumo = { nome: "", precoPago: 0, pesoPacoteG: null, usadoG: null, custo: 0, obs: "" };
// Na planilha: reais e porcentagem como número.
const emReais = (c: number) => (Number.isFinite(c) ? c / 100 : null);
const emPct = (f: number) => Math.round(f * 1000) / 10;

type Precos = Record<string, { whatsapp?: number; ifood?: number }>;

export default function Precificacao() {
  const { produtos, producoes, premissas, carregando } = useStore();
  if (carregando) return <Esqueleto className="h-96" />;
  const padrao = producaoDoDia(producoes, diaLocal(), premissas)?.producao ?? producoes[0];
  if (!padrao) return <Vazio titulo="Falta a produção" texto="Lança a nota da produção pra montar a planilha de preço." />;
  return <Planilha produtos={produtos} producoes={producoes} premissas={premissas} padrao={padrao} />;
}

function Planilha({ produtos, producoes, premissas, padrao }: { produtos: Produto[]; producoes: Producao[]; premissas: Premissas; padrao: Producao }) {
  const { lote, avisar } = useStore();
  const [baseId, setBaseId] = useState(padrao.id);
  const base = producoes.find((p) => p.id === baseId) ?? padrao;
  const [prodSim, setProdSim] = useState<Producao | null>(null); // rascunho da produção de base
  const [premSim, setPremSim] = useState<Partial<Record<keyof Premissas, number>>>({});
  const [precoSim, setPrecoSim] = useState<Precos>({});
  const [detalhe, setDetalhe] = useState<Produto | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  // O que está valendo na simulação.
  const prem = useMemo(
    () => ({ ...premissas, ...Object.fromEntries(Object.entries(premSim).map(([k, v]) => [k, { ...premissas[k as keyof Premissas], valor: v }])) }) as Premissas,
    [premissas, premSim],
  );
  const producao = prodSim ?? base;
  const custo = custoProducao(producao, prem);
  const custoKg = custoPorKg(custo, producao.rendimentoG);
  const sim = useMemo(
    () => produtos.map((p) => (precoSim[p.id] ? { ...p, precoWhatsapp: precoSim[p.id].whatsapp ?? p.precoWhatsapp, precoIfood: precoSim[p.id].ifood ?? p.precoIfood } : p)),
    [produtos, precoSim],
  );
  const linhas = useMemo(() => new Map(sim.map((p) => [p.id, linhaPreco(p, custoKg, prem)])), [sim, custoKg, prem]);

  const mudancas = useMemo(() => listarMudancas({ produtos, sim, premissas, prem, premSim, base, prodSim }), [produtos, sim, premissas, prem, premSim, base, prodSim]);

  const mudarProducao = (p: Partial<Producao>) => setProdSim({ ...producao, ...p });
  const mudarInsumo = (n: number, i: Partial<Insumo>) =>
    mudarProducao({ insumos: producao.insumos.map((x, k) => (k === n ? { ...x, ...i, custo: custoInsumo(i.precoPago ?? x.precoPago, "pesoPacoteG" in i ? i.pesoPacoteG! : x.pesoPacoteG, "usadoG" in i ? i.usadoG! : x.usadoG) } : x)) });
  const desfazer = () => {
    setProdSim(null);
    setPremSim({});
    setPrecoSim({});
  };
  const trocarBase = (id: string) => {
    if (prodSim) avisar("Insumos da produção anterior voltaram ao que estava salvo.");
    setProdSim(null);
    setBaseId(id);
  };

  const salvar = () => {
    lote(mudancas.flatMap((m) => m.ops));
    avisar(`${mudancas.length} ${mudancas.length === 1 ? "mudança salva" : "mudanças salvas"}. Pedidos já lançados não mudam.`);
    setConfirmar(false);
    desfazer();
  };

  const exportar = () =>
    baixarXlsx(`precificacao-${diaLocal()}.xlsx`, [
      {
        nome: "Insumos",
        linhas: [
          [`Produção de ${dataBr(producao.data)}`],
          ["Item", "Preço pago (R$)", "Pacote (kg ou un)", "Usado (kg ou un)", "Custo (R$)"],
          ...producao.insumos.map((i): Celula[] => {
            const q = (v: number | null) => v && (i.unidade ? v : v / 1000);
            return [i.unidade ? `${i.nome} (un)` : i.nome, emReais(i.precoPago), q(i.pesoPacoteG), q(i.usadoG), emReais(i.custo)];
          }),
          [],
          ["Soma dos insumos", null, null, null, emReais(producao.insumos.reduce((s, i) => s + i.custo, 0))],
          ["Temperos", null, null, null, emReais(prem.temperos.valor)],
          ["Gás e energia", null, null, null, emReais(prem.gasEnergia.valor)],
          ["Custo da produção", null, null, null, emReais(custo)],
          ["Rendimento (kg)", null, null, null, producao.rendimentoG / 1000],
          ["Custo por kg", null, null, null, emReais(Math.round(custoKg))],
        ],
      },
      {
        nome: "Premissas",
        linhas: [["Premissa", "Valor", "Unidade"], ...RAPIDAS.map((k): Celula[] => [META[k].rotulo, ...valorPlanilha(META[k].tipo, prem[k].valor as number)])],
      },
      {
        nome: "Preços",
        linhas: [
          ["Categoria", "Produto", "Custo da porção (R$)", ...CANAIS_PRECO.flatMap((c) => [`Preço ${NOME_CANAL[c]}`, `Taxas ${NOME_CANAL[c]}`, `Lucro ${NOME_CANAL[c]}`, `Margem ${NOME_CANAL[c]} (%)`]), ...CANAIS_PRECO.map((c) => `Mínimo ${NOME_CANAL[c]}`)],
          ...grupos(sim).flatMap((g) =>
            g.produtos.map((p): Celula[] => {
              const l = linhas.get(p.id)!;
              return [
                g.nome,
                p.nome,
                emReais(l.custo.total),
                ...CANAIS_PRECO.flatMap((c) => (l.canais[c].vende ? [emReais(l.canais[c].preco), emReais(l.canais[c].taxas), emReais(l.canais[c].lucro), emPct(l.canais[c].margem)] : [null, null, null, null])),
                ...CANAIS_PRECO.map((c) => (l.canais[c].vende ? emReais(l.canais[c].minimo) : null)),
              ];
            }),
          ),
        ],
      },
    ]);

  return (
    <div className="flex flex-col gap-6 pb-24">
      <Titulo voltar="/admin/mais" acao={<Botao variante="fantasma" onClick={exportar} className="text-base">Exportar Excel</Botao>}>Precificação</Titulo>

      {/* Faixa da simulação: presa em cima da barra de baixo, como o "Salvar produção". */}
      {mudancas.length > 0 && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-lg animate-subir px-4 pb-3 lg:max-w-5xl lg:px-8">
          <div className="flex items-center gap-2 rounded-[var(--radius-card)] border-2 border-milho bg-carvao/95 p-2 pl-3 shadow-lg shadow-black/40 backdrop-blur">
            <span className="flex-1 font-semibold leading-tight text-milho">
              Simulando: {mudancas.length} {mudancas.length === 1 ? "mudança não salva" : "mudanças não salvas"}
            </span>
            <Botao variante="fantasma" onClick={desfazer} className="min-h-11 px-3 text-base">
              Desfazer simulação
            </Botao>
            <Botao variante="principal" onClick={() => setConfirmar(true)} className="min-h-11 px-4">
              Salvar
            </Botao>
          </div>
        </div>
      )}

      {/* 1) Insumos */}
      <section className="flex flex-col gap-3">
        <Rotulo>Insumos</Rotulo>
        <Campo rotulo="Produção de base">
          {(id) => (
            <select id={id} value={base.id} onChange={(e) => trocarBase(e.target.value)} className={estiloCampo}>
              {producoes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.tipo === "encomenda" ? "Encomenda" : "Produção"} de {dataBr(p.data)}
                  {p.id === padrao.id ? " (vale hoje)" : ""}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Grade>
          <thead>
            <tr>
              <Th fixa>Item</Th>
              <Th>Preço pago</Th>
              <Th>Pacote (kg/un)</Th>
              <Th>Usado (kg/un)</Th>
              <Th>Custo</Th>
              <Th>
                <span className="sr-only">Tirar</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {producao.insumos.map((i, n) => (
              <tr key={n} className="border-t border-linha">
                <Td fixa>
                  <input aria-label={`Nome do insumo ${n + 1}`} value={i.nome} onChange={(e) => mudarInsumo(n, { nome: e.target.value })} className={cx(campoCelula, "w-40")} />
                </Td>
                <Td>
                  <CelulaValor rotulo={`Preço pago de ${i.nome}`} valor={i.precoPago} onChange={(precoPago) => mudarInsumo(n, { precoPago })} />
                </Td>
                <Td>
                  <CelulaValor rotulo={`Peso do pacote de ${i.nome}`} valor={i.pesoPacoteG ?? 0} casas={i.unidade ? 0 : 3} onChange={(v) => mudarInsumo(n, { pesoPacoteG: v || null })} />
                </Td>
                <Td>
                  <CelulaValor rotulo={`Usado de ${i.nome}`} valor={i.usadoG ?? 0} casas={i.unidade ? 0 : 3} onChange={(v) => mudarInsumo(n, { usadoG: v || null })} />
                  {i.unidade && <span className="ml-1 text-sm text-creme-3">un</span>}
                </Td>
                <Td>
                  <span className="num">{brl(i.custo)}</span>
                </Td>
                <Td>
                  <button onClick={() => mudarProducao({ insumos: producao.insumos.filter((_, k) => k !== n) })} aria-label={`Tirar ${i.nome || "insumo"}`} className="grid size-10 place-items-center rounded-full text-creme-3 active:bg-tisna">
                    ×
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Grade>
        <Botao variante="fantasma" onClick={() => mudarProducao({ insumos: [...producao.insumos, vazio] })} className="self-start">
          Adicionar insumo
        </Botao>
        <Painel>
          <Linha rotulo="Soma dos insumos">{brl(producao.insumos.reduce((s, i) => s + i.custo, 0))}</Linha>
          <Linha rotulo="Temperos">{brl(prem.temperos.valor)}</Linha>
          <Linha rotulo="Gás e energia">{brl(prem.gasEnergia.valor)}</Linha>
          <Linha rotulo="Custo da produção">
            <span className="font-display text-xl">{brl(custo)}</span>
          </Linha>
          <div className="my-2 grid grid-cols-2 items-end gap-3">
            <Campo rotulo="Rendimento (kg)">{(id) => <CelulaValor id={id} rotulo="Rendimento" valor={producao.rendimentoG} casas={3} onChange={(rendimentoG) => mudarProducao({ rendimentoG })} largura="w-full" />}</Campo>
            <p className="text-right">
              <span className="block text-sm text-creme-3">Custo por kg</span>
              <span className="num font-display text-3xl text-milho">{brl(Math.round(custoKg))}</span>
            </p>
          </div>
          <Interruptor rotulo="Rendimento é estimativa" ligado={producao.rendimentoEstimativa} onChange={(rendimentoEstimativa) => mudarProducao({ rendimentoEstimativa })} destaque />
        </Painel>
        {producao.rendimentoEstimativa && <AvisoPesar />}
      </section>

      {/* 2) Premissas rápidas */}
      <section className="flex flex-col gap-3">
        <Rotulo>Premissas rápidas</Rotulo>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {RAPIDAS.map((k) => (
            <CampoTipo key={k} tipo={META[k].tipo} rotulo={META[k].rotulo} valor={prem[k].valor as number} onChange={(v) => setPremSim({ ...premSim, [k]: v as number })} />
          ))}
        </div>
      </section>

      {/* 3) Tabela de preços */}
      <section className="flex flex-col gap-3">
        <Rotulo>Preços</Rotulo>
        <p className="text-sm text-creme-3">
          Margem: <span className="text-lucro">verde</span> na meta ({mostrar("pct", prem.margemDesejadaBp.valor)} ou mais), <span className="text-milho">amarelo</span> até 5 pontos abaixo, <span className="text-prejuizo">vermelho</span> abaixo disso ou com prejuízo. A 99Food usa o preço do iFood. Toca no produto pra ver o detalhe.
        </p>
        <Grade>
          <thead>
            <tr className="text-center">
              <Th fixa />
              <Th />
              <Th span={3}>WhatsApp/Site</Th>
              <Th span={4}>iFood</Th>
              <Th span={4}>99Food</Th>
              <Th span={3}>Preço mínimo</Th>
            </tr>
            <tr>
              <Th fixa>Produto</Th>
              <Th>Custo</Th>
              <Th>Preço</Th>
              <Th>Lucro</Th>
              <Th>Margem</Th>
              <Th>Preço</Th>
              <Th>Taxas</Th>
              <Th>Lucro</Th>
              <Th>Margem</Th>
              <Th>Preço</Th>
              <Th>Taxas</Th>
              <Th>Lucro</Th>
              <Th>Margem</Th>
              <Th>Zap</Th>
              <Th>iFood</Th>
              <Th>99</Th>
            </tr>
          </thead>
          <tbody>
            {grupos(sim).map((g) => [
              <tr key={g.nome} className="border-t border-linha">
                <Td fixa>
                  <span className="text-sm font-semibold uppercase tracking-wider text-creme-3">{g.nome}</span>
                </Td>
                <td colSpan={15} />
              </tr>,
              ...g.produtos.map((p) => {
                const l = linhas.get(p.id)!;
                return (
                  <tr key={p.id} className="border-t border-linha">
                    <Td fixa>
                      <button onClick={() => setDetalhe(p)} className="w-32 text-left font-semibold leading-tight underline decoration-linha underline-offset-4">
                        {p.curto}
                      </button>
                    </Td>
                    <Td>
                      <span className="num">{brl(l.custo.total)}</span>
                    </Td>
                    {CANAIS_PRECO.map((c) => {
                      const x = l.canais[c];
                      const cor = COR[corMargem(x.margem, x.lucro, prem.margemDesejadaBp.valor)];
                      if (!x.vende) return <td key={c} colSpan={c === "whatsapp" ? 3 : 4} className="px-2 text-center text-creme-3">não vende</td>;
                      return [
                        <Td key={`${c}-p`}>
                          {c === "food99" ? (
                            <span className="num">{brl(x.preco)}</span>
                          ) : (
                            <CelulaValor rotulo={`Preço de ${p.nome} no ${NOME_CANAL[c]}`} valor={x.preco} onChange={(v) => setPrecoSim({ ...precoSim, [p.id]: { ...precoSim[p.id], [c]: v } })} />
                          )}
                        </Td>,
                        ...(c !== "whatsapp" ? [<Td key={`${c}-t`}><span className="num text-creme-2">{brl(x.taxas)}</span></Td>] : []),
                        <Td key={`${c}-l`}>
                          <span className={cx("num font-semibold", cor)}>{brl(x.lucro)}</span>
                        </Td>,
                        <Td key={`${c}-m`}>
                          <span className={cx("num font-semibold", cor)}>{pctFmt(x.margem, 1)}</span>
                        </Td>,
                      ];
                    })}
                    {CANAIS_PRECO.map((c) => (
                      <Td key={`min-${c}`}>
                        <span className={cx("num", l.canais[c].vende && l.canais[c].preco < l.canais[c].minimo ? "text-prejuizo" : "text-creme-2")}>
                          {l.canais[c].vende ? (Number.isFinite(l.canais[c].minimo) ? brl(l.canais[c].minimo) : "—") : ""}
                        </span>
                      </Td>
                    ))}
                  </tr>
                );
              }),
            ])}
          </tbody>
        </Grade>
      </section>

      {/* 4) Previsto × real */}
      <PrevistoReal produtos={sim} linhas={linhas} />

      {detalhe && <Detalhe p={detalhe} l={linhas.get(detalhe.id)!} prem={prem} onFechar={() => setDetalhe(null)} />}

      <Folha aberta={confirmar} onFechar={() => setConfirmar(false)} titulo="Salvar essas mudanças?">
        <ul className="mb-4 flex max-h-[50dvh] flex-col gap-1.5 overflow-y-auto text-creme-2">
          {mudancas.map((m, n) => (
            <li key={n} className="num">
              {m.texto}
            </li>
          ))}
        </ul>
        <p className="mb-4 text-sm text-creme-3">Vale pros próximos pedidos. Os já lançados ficam com o preço e o custo da época.</p>
        <div className="grid grid-cols-2 gap-3">
          <Botao onClick={() => setConfirmar(false)}>Voltar</Botao>
          <Botao variante="principal" onClick={salvar}>
            Salvar
          </Botao>
        </div>
      </Folha>
    </div>
  );
}

// Cada mudança vira uma linha da confirmação e as gravações dela. Só o que mudou.
function listarMudancas({ produtos, sim, premissas, prem, premSim, base, prodSim }: { produtos: Produto[]; sim: Produto[]; premissas: Premissas; prem: Premissas; premSim: Partial<Record<keyof Premissas, number>>; base: Producao; prodSim: Producao | null }) {
  const out: { texto: string; ops: Op[] }[] = [];
  for (const k of Object.keys(premSim) as (keyof Premissas)[]) {
    const antes = premissas[k] as Premissa;
    if (premSim[k] === antes.valor) continue;
    const depois = prem[k] as Premissa;
    out.push({
      texto: `${META[k].rotulo}: ${mostrar(META[k].tipo, antes.valor)} → ${mostrar(META[k].tipo, depois.valor)}`,
      ops: [
        { caminho: "config/premissas", dados: { [k]: depois } },
        { caminho: `premissasHistorico/${novoId("premissasHistorico")}`, dados: { chave: k, antes, depois, em: Date.now() } },
      ],
    });
  }
  for (const depois of sim) {
    const antes = produtos.find((p) => p.id === depois.id)!;
    if (antes.precoWhatsapp === depois.precoWhatsapp && antes.precoIfood === depois.precoIfood) continue;
    const partes = [
      antes.precoWhatsapp !== depois.precoWhatsapp && `WhatsApp/Site ${brl(antes.precoWhatsapp)} → ${brl(depois.precoWhatsapp)}`,
      antes.precoIfood !== depois.precoIfood && `iFood/99 ${brl(antes.precoIfood)} → ${brl(depois.precoIfood)}`,
    ].filter(Boolean);
    // Um produto, um lote de gravação (com o histórico); a contagem mostra cada preço que mudou.
    partes.forEach((t, n) => out.push({ texto: `${antes.curto} · ${t}`, ops: n ? [] : opsProduto(antes, depois) }));
  }
  if (prodSim && !igual(prodSim, base)) {
    const nome = `Produção de ${dataBr(base.data)}`;
    const textos: string[] = [];
    const n = Math.max(base.insumos.length, prodSim.insumos.length);
    for (let i = 0; i < n; i++) {
      const a = base.insumos[i];
      const d = prodSim.insumos[i];
      if (!a) textos.push(`${nome} · novo insumo: ${d.nome || "sem nome"} (${brl(d.custo)})`);
      else if (!d) textos.push(`${nome} · tirou ${a.nome}`);
      else if (!igual(a, d)) textos.push(`${nome} · ${d.nome || a.nome}: ${brl(a.custo)} → ${brl(d.custo)}`);
    }
    if (base.rendimentoG !== prodSim.rendimentoG) textos.push(`${nome} · rendimento ${kg(base.rendimentoG)} → ${kg(prodSim.rendimentoG)}`);
    if (base.rendimentoEstimativa !== prodSim.rendimentoEstimativa) textos.push(`${nome} · rendimento ${prodSim.rendimentoEstimativa ? "volta a ser estimativa" : "pesado"}`);
    const { id, ...dados } = prodSim;
    textos.forEach((t, i) => out.push({ texto: t, ops: i ? [] : [{ caminho: `producoes/${id}`, dados: { insumos: dados.insumos, rendimentoG: dados.rendimentoG, rendimentoEstimativa: dados.rendimentoEstimativa } }] }));
  }
  return out;
}

function valorPlanilha(tipo: Tipo, v: number): Celula[] {
  if (tipo === "dinheiro") return [v / 100, "R$"];
  if (tipo === "pct") return [v / 100, "%"];
  if (tipo === "peso") return [v / 1000, "kg"];
  return [v, ""];
}

function Detalhe({ p, l, prem, onFechar }: { p: Produto; l: LinhaPreco; prem: Premissas; onFechar: () => void }) {
  return (
    <Folha aberta onFechar={onFechar} titulo={p.nome}>
      <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto pb-1">
        <Painel className="bg-carvao">
          {p.pesoFeijoadaG > 0 ? (
            <>
              <Linha rotulo="Comida" nota={kg(p.pesoFeijoadaG)}>{brl(l.custo.comida)}</Linha>
              <Linha rotulo="Embalagem">{brl(l.custo.embalagem)}</Linha>
              <Linha rotulo="Mão de obra" nota={`${brl(prem.maoDeObraKg.valor)}/kg`}>{brl(l.custo.maoDeObra)}</Linha>
            </>
          ) : (
            <Linha rotulo={p.ficha ? "Ficha técnica" : "Custo do produto"} nota={p.ficha ? `${p.ficha.porPorcao} de ${p.ficha.rendimento} por receita, com embalagem` : undefined}>
              {brl(l.custo.total)}
            </Linha>
          )}
          <Linha rotulo="Custo da porção">
            <span className="font-display text-xl">{brl(l.custo.total)}</span>
          </Linha>
          <Linha rotulo="Entrega" nota="por pedido, fora do custo da porção">{brl(prem.custoEntrega.valor)}</Linha>
        </Painel>
        {CANAIS_PRECO.filter((c) => l.canais[c].vende).map((c) => {
          const x = l.canais[c];
          const bp = c === "ifood" ? `comissão ${mostrar("pct", prem.ifoodComissaoBp.valor)} + online ${mostrar("pct", prem.ifoodOnlineBp.valor)}` : c === "food99" ? mostrar("pct", prem.food99TaxaBp.valor) : "sem taxa do app";
          return (
            <Painel key={c} className="bg-carvao">
              <Rotulo className="mb-1">{NOME_CANAL[c]}</Rotulo>
              <Linha rotulo="Preço">{brl(x.preco)}</Linha>
              <Linha rotulo="Taxas" nota={bp}>{brl(-x.taxas)}</Linha>
              <Linha rotulo="Lucro" nota={`margem ${pctFmt(x.margem, 1)}`}>
                <span className={COR[corMargem(x.margem, x.lucro, prem.margemDesejadaBp.valor)]}>{brl(x.lucro)}</span>
              </Linha>
              <Linha rotulo="Preço mínimo" nota={`pra ${mostrar("pct", prem.margemDesejadaBp.valor)} de margem`}>{Number.isFinite(x.minimo) ? brl(x.minimo) : "—"}</Linha>
            </Painel>
          );
        })}
        <p className="text-sm text-creme-3">
          Maquininha (fora do lucro da tabela): débito {mostrar("pct", prem.maqDebitoBp.valor)}, crédito {mostrar("pct", prem.maqCreditoBp.valor)}.
        </p>
      </div>
    </Folha>
  );
}

// Lucro médio por porção: o da tabela (com a simulação) contra o dos pedidos do fim de semana.
function PrevistoReal({ produtos, linhas }: { produtos: Produto[]; linhas: Map<string, LinhaPreco> }) {
  const { pedidos, carregarDesde, historico } = useStore();
  const ultimo = fimDeSemana(diaLocal());
  const opcoes = Array.from({ length: 8 }, (_, i) => somaDias(ultimo, -7 * i));
  const [fds, setFds] = useState(ultimo);
  useEffect(() => carregarDesde(fds), [fds, carregarDesde]);
  const real = realPorProduto(pedidos.filter((p) => p.fimDeSemana === fds));
  const ordem = new Map(grupos(produtos).flatMap((g, gi) => g.produtos.map((p, i) => [p.id, gi * 1000 + i])));
  const linhasTabela = [...real]
    .map(([k, r]) => {
      const [id, canal] = k.split("|") as [string, CanalPreco];
      const p = produtos.find((x) => x.id === id);
      const previsto = p ? linhas.get(id)!.canais[canal].lucro : null;
      return { k, p, canal, qtd: r.qtd, real: Math.round(r.lucro / r.qtd), previsto };
    })
    .filter((x) => x.p)
    .sort((a, b) => (ordem.get(a.p!.id) ?? 9999) - (ordem.get(b.p!.id) ?? 9999) || CANAIS_PRECO.indexOf(a.canal) - CANAIS_PRECO.indexOf(b.canal));
  return (
    <section className="flex flex-col gap-3">
      <Rotulo>Previsto × real</Rotulo>
      <Campo rotulo="Fim de semana">
        {(id) => (
          <select id={id} value={fds} onChange={(e) => setFds(e.target.value)} className={estiloCampo}>
            {opcoes.map((d) => (
              <option key={d} value={d}>
                {dataBr(d).slice(0, 5)} a {dataBr(somaDias(d, 2)).slice(0, 5)}
                {d === ultimo ? " (o último)" : ""}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <p className="text-sm text-creme-3">Lucro médio por porção. Real: pedidos que contam, com desconto, taxas do app e da maquininha e marketing do app; sem a entrega. Em vermelho, diferença maior que 10%.</p>
      {!historico.pronto ? (
        <Esqueleto className="h-24" />
      ) : linhasTabela.length === 0 ? (
        <p className="text-creme-3">Nenhum pedido nesse fim de semana.</p>
      ) : (
        <Grade>
          <thead>
            <tr>
              <Th fixa>Produto</Th>
              <Th>Canal</Th>
              <Th>Porções</Th>
              <Th>Previsto</Th>
              <Th>Real</Th>
              <Th>Diferença</Th>
            </tr>
          </thead>
          <tbody>
            {linhasTabela.map((x) => {
              const dif = x.real - x.previsto!;
              const destaque = difereMuito(x.previsto!, x.real);
              return (
                <tr key={x.k} className="border-t border-linha">
                  <Td fixa>
                    <span className="block w-32 font-semibold leading-tight">{x.p!.curto}</span>
                  </Td>
                  <Td>{NOME_CANAL[x.canal]}</Td>
                  <Td>
                    <span className="num">{x.qtd}</span>
                  </Td>
                  <Td>
                    <span className="num">{brl(x.previsto!)}</span>
                  </Td>
                  <Td>
                    <span className="num">{brl(x.real)}</span>
                  </Td>
                  <Td>
                    <span className={cx("num font-semibold", destaque ? "text-prejuizo" : "text-creme-2")}>
                      {dif > 0 ? "+" : ""}
                      {brl(dif)}
                      {x.previsto ? ` (${dif > 0 ? "+" : ""}${pctFmt(dif / Math.abs(x.previsto))})` : ""}
                    </span>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Grade>
      )}
    </section>
  );
}

// Planilha: rola na horizontal no celular, com a primeira coluna presa.
function Grade({ children }: { children: React.ReactNode }) {
  return (
    // Sem padding no contêiner: a coluna presa encosta na borda e nada aparece à esquerda dela.
    <div className="-mx-4 overflow-x-auto lg:mx-0">
      <table className="w-max min-w-full border-separate border-spacing-0 bg-brasa text-sm lg:rounded-[var(--radius-card)]">{children}</table>
    </div>
  );
}
function Th({ children, fixa, span }: { children?: React.ReactNode; fixa?: boolean; span?: number }) {
  return (
    <th colSpan={span} className={cx("whitespace-nowrap px-2 py-2 text-left text-xs font-semibold uppercase tracking-wider text-creme-3", fixa && "sticky left-0 z-10 bg-brasa pl-4 lg:pl-2")}>
      {children}
    </th>
  );
}
function Td({ children, fixa }: { children: React.ReactNode; fixa?: boolean }) {
  return <td className={cx("whitespace-nowrap px-2 py-1.5", fixa && "sticky left-0 z-10 bg-brasa pl-4 shadow-[1px_0_0_var(--color-linha)] lg:pl-2")}>{children}</td>;
}

const campoCelula = "min-h-10 rounded-[var(--radius-ctl)] border border-linha bg-carvao px-2 text-base text-creme focus:border-milho focus:outline-none";

// Campo de valor compacto pra célula: a mesma máscara de caixa registradora do Valor, sem rótulo visível.
function CelulaValor({ id, rotulo, valor, onChange, casas = 2, largura = "w-24" }: { id?: string; rotulo: string; valor: number; onChange: (v: number) => void; casas?: number; largura?: string }) {
  const txt = (valor / 10 ** casas).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
  return (
    <input
      id={id}
      aria-label={rotulo}
      inputMode="numeric"
      value={txt}
      onChange={(e) => onChange(Math.min(99999999, Number(e.target.value.replace(/\D/g, "")) || 0))}
      onFocus={(e) => e.target.select()}
      className={cx(campoCelula, "num text-right", largura)}
    />
  );
}
