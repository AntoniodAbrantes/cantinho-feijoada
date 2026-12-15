"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { custoInsumo, custoPorKg, custoProducao } from "@/lib/calc";
import { brl, dataBr, igual, kg, somaDias } from "@/lib/format";
import { comprasDaFeijoada, comprasDoPeriodo, insumosDaCompra } from "@/lib/nota";
import { useStore } from "@/lib/store";
import type { Insumo, Producao } from "@/lib/types";
import { Botao, Chips, Dinheiro, Esqueleto, Estimativa, Linha, Painel, Rotulo, Vazio } from "@/components/ui";
import { Campo, Interruptor, Texto, Valor } from "@/components/campos";
import { Confirmar, Folha } from "@/components/folha";
import { Titulo } from "@/components/voltar";
import { AvisoPesar } from "@/components/aviso-pesar";

export default function Pagina() {
  const { id } = useParams<{ id: string }>();
  const { producoes, carregando } = useStore();
  const p = producoes.find((x) => x.id === id);
  if (carregando) return <Esqueleto className="h-64" />;
  if (!p) return <Vazio titulo="Produção não encontrada" texto="Pode ter sido apagada. Volta pra lista." />;
  return <Editor key={p.id} inicial={p} />;
}

const qtd = (i: Insumo, v: number) => (i.unidade ? `${v} un` : kg(v));
const vazio: Insumo = { nome: "", precoPago: 0, pesoPacoteG: null, usadoG: null, custo: 0, obs: "" };
const campoData = "min-h-12 w-full rounded-[var(--radius-ctl)] border border-linha bg-carvao px-3 text-lg text-creme focus:border-milho focus:outline-none";

function Editor({ inicial }: { inicial: Producao }) {
  const { premissas, lote, avisar } = useStore();
  const router = useRouter();
  const [p, setP] = useState(inicial);
  const [aberto, setAberto] = useState<number | null>(null); // índice; -1 = novo
  const [apagar, setApagar] = useState(false);
  const [puxar, setPuxar] = useState(false);
  const total = custoProducao(p, premissas);
  const extras = premissas.temperos.valor + premissas.gasEnergia.valor;
  const mudou = !igual(p, inicial);

  const salvar = () => {
    const { id, ...dados } = p;
    lote([{ caminho: `producoes/${id}`, dados }]);
    avisar("Produção salva. O custo do kg já vale pros próximos pedidos.");
  };

  // Insumo grava na hora (só a lista de insumos): antes ficava esperando o "Salvar produção" e se perdia ao sair.
  const gravarInsumos = (insumos: Insumo[], msg: string) => {
    setP({ ...p, insumos });
    lote([{ caminho: `producoes/${p.id}`, dados: { insumos } }]);
    avisar(msg);
  };

  const gravarInsumo = (i: Insumo) => {
    const insumos = [...p.insumos];
    if (aberto === -1) insumos.push(i);
    else insumos[aberto!] = i;
    gravarInsumos(insumos, "Insumo salvo.");
    setAberto(null);
  };

  return (
    <div className="flex flex-col gap-6 pb-20">
      <Titulo voltar="/admin/mais/producoes">Produção</Titulo>

      <section>
        <Rotulo>Custo por kg</Rotulo>
        <Dinheiro valor={Math.round(custoPorKg(total, p.rendimentoG))} className="font-display text-[56px] leading-none text-milho" />
        <p className="mt-1 text-creme-2">
          {brl(total)} ÷ {kg(p.rendimentoG)} {p.rendimentoEstimativa && <Estimativa texto="rendimento" />}
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Data">{(id) => <input id={id} type="date" value={p.data} onChange={(e) => setP({ ...p, data: e.target.value })} className={campoData} />}</Campo>
        <Valor rotulo="Rendimento" valor={p.rendimentoG} onChange={(rendimentoG) => setP({ ...p, rendimentoG })} prefixo="" sufixo="kg" casas={3} />
      </div>
      <Interruptor rotulo="Rendimento é estimativa" ligado={p.rendimentoEstimativa} onChange={(rendimentoEstimativa) => setP({ ...p, rendimentoEstimativa })} destaque />
      {p.rendimentoEstimativa && <AvisoPesar />}

      <div className="flex flex-col gap-2">
        <Rotulo>Panela</Rotulo>
        <Chips rotulo="Tipo de produção" valor={p.tipo ?? "fim_de_semana"} onChange={(tipo) => setP({ ...p, tipo })} opcoes={[{ v: "fim_de_semana", t: "Fim de semana" }, { v: "encomenda", t: "Encomenda" }]} />
        <p className="text-sm text-creme-3">
          {p.tipo === "encomenda" ? "Panela separada: só vale pras encomendas que escolherem ela. Não entra no estoque do site." : "Vale pros pedidos do fim de semana e pro estoque do site."}
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <Rotulo>Insumos (o que foi pago)</Rotulo>
        <ul className="divide-y divide-linha overflow-hidden rounded-[var(--radius-card)] bg-brasa">
          {p.insumos.map((i, n) => (
            <li key={n}>
              <button onClick={() => setAberto(n)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-tisna">
                <span className="flex-1">
                  <span className="block">{i.nome || "Sem nome"}</span>
                  <span className="block text-sm text-creme-3">
                    {i.pesoPacoteG && i.usadoG ? i.unidade ? `${i.usadoG} un (${i.pesoPacoteG} por ${brl(i.precoPago)})` : `${kg(i.usadoG)} de pacote ${kg(i.pesoPacoteG)} a ${brl(i.precoPago)}` : [i.pesoPacoteG && qtd(i, i.pesoPacoteG), i.obs].filter(Boolean).join(" · ") || "valor inteiro"}
                  </span>
                </span>
                <span className={i.custo ? "num font-semibold" : "num text-milho"}>{i.custo ? brl(i.custo) : "a preencher"}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <Botao onClick={() => setPuxar(true)}>Puxar compras</Botao>
          <Botao onClick={() => setAberto(-1)}>Adicionar insumo</Botao>
        </div>
      </section>

      <Painel>
        <Linha rotulo="Soma da nota">{brl(total - extras)}</Linha>
        <Linha rotulo="Temperos e gás (premissas)">{brl(extras)}</Linha>
        <Linha rotulo="Custo da produção">
          <span className="font-display text-xl">{brl(total)}</span>
        </Linha>
      </Painel>

      <Botao variante="perigo" onClick={() => setApagar(true)} className="self-start">
        Apagar produção
      </Botao>

      {mudou && (
        <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-lg animate-subir px-4 pb-3">
          <Botao variante="principal" onClick={salvar} className="w-full shadow-lg shadow-black/40">
            Salvar produção
          </Botao>
        </div>
      )}

      {aberto !== null && <EditorInsumo inicial={aberto === -1 ? vazio : p.insumos[aberto]} onSalvar={gravarInsumo} onTirar={aberto === -1 ? undefined : () => { gravarInsumos(p.insumos.filter((_, n) => n !== aberto), "Insumo tirado."); setAberto(null); }} onFechar={() => setAberto(null)} />}
      {puxar && (
        <PuxarCompras
          p={p}
          onPuxar={(novos) => {
            gravarInsumos([...p.insumos, ...novos], novos.length > 1 ? `${novos.length} insumos salvos.` : "Insumo salvo.");
            setPuxar(false);
          }}
          onFechar={() => setPuxar(false)}
        />
      )}
      <Confirmar
        aberta={apagar}
        titulo="Apagar produção?"
        texto={`A produção de ${dataBr(p.data)} some. Pedidos já lançados não mudam: o custo deles ficou guardado.`}
        acao="Apagar"
        onNao={() => setApagar(false)}
        onSim={() => {
          lote([{ caminho: `producoes/${p.id}`, apagar: true }]);
          avisar("Produção apagada.");
          router.replace("/admin/mais/producoes");
        }}
      />
    </div>
  );
}

function EditorInsumo({ inicial, onSalvar, onTirar, onFechar }: { inicial: Insumo; onSalvar: (i: Insumo) => void; onTirar?: () => void; onFechar: () => void }) {
  const [i, setI] = useState(inicial);
  const custo = custoInsumo(i.precoPago, i.pesoPacoteG, i.usadoG);
  return (
    <Folha aberta onFechar={onFechar} titulo={inicial.nome || "Novo insumo"}>
      <div className="flex flex-col gap-4">
        <Texto rotulo="O que foi comprado" valor={i.nome} onChange={(nome) => setI({ ...i, nome })} />
        <Chips
          rotulo="Comprado por"
          valor={i.unidade ?? "kg"}
          onChange={(u) => {
            const novo: Insumo = { ...i, pesoPacoteG: null, usadoG: null }; // trocou kg ↔ unidade: as quantidades antigas não valem mais
            if (u === "un") novo.unidade = "un";
            else delete novo.unidade; // sem undefined: o Firestore recusa
            setI(novo);
          }}
          opcoes={[{ v: "kg", t: "Peso (kg)" }, { v: "un", t: "Unidade" }]}
        />
        <Valor rotulo={i.unidade ? "Preço pago (pelo lote)" : "Preço pago (do pacote)"} valor={i.precoPago} onChange={(precoPago) => setI({ ...i, precoPago })} />
        <div className="grid grid-cols-2 gap-3">
          {i.unidade ? (
            <>
              <Valor rotulo="Quantas vieram" valor={i.pesoPacoteG ?? 0} onChange={(v) => setI({ ...i, pesoPacoteG: v || null })} prefixo="" sufixo="un" casas={0} />
              <Valor rotulo="Usadas" valor={i.usadoG ?? 0} onChange={(v) => setI({ ...i, usadoG: v || null })} prefixo="" sufixo="un" casas={0} />
            </>
          ) : (
            <>
              <Valor rotulo="Peso do pacote" valor={i.pesoPacoteG ?? 0} onChange={(v) => setI({ ...i, pesoPacoteG: v || null })} prefixo="" sufixo="kg" casas={3} />
              <Valor rotulo="Usado" valor={i.usadoG ?? 0} onChange={(v) => setI({ ...i, usadoG: v || null })} prefixo="" sufixo="kg" casas={3} />
            </>
          )}
        </div>
        <p className="text-creme-2">
          Custo na produção: <span className="font-display text-xl text-creme">{brl(custo)}</span>
          <span className="block text-sm text-creme-3">{i.unidade ? "Ex.: 3 por R$ 10,00 e usou 6: conta R$ 20,00. Sem quantidade, conta o preço inteiro." : "Sem peso, conta o preço inteiro."}</span>
        </p>
        <Texto rotulo="Observação" valor={i.obs} onChange={(obs) => setI({ ...i, obs })} />
        <div className="grid grid-cols-2 gap-3">
          {onTirar ? <Botao variante="perigo" onClick={onTirar}>Tirar</Botao> : <span />}
          <Botao variante="principal" onClick={() => onSalvar({ ...i, nome: i.nome.trim(), custo })} disabled={!i.nome.trim()}>
            Pronto
          </Botao>
        </div>
      </div>
    </Folha>
  );
}

// Compras de ingredientes (pela nota ou à mão) → insumos. Já vêm marcadas as do período desta produção.
function PuxarCompras({ p, onPuxar, onFechar }: { p: Producao; onPuxar: (i: Insumo[]) => void; onFechar: () => void }) {
  const { compras, producoes } = useStore();
  const jaTem = new Set(p.insumos.map((i) => i.compraId));
  const perto = comprasDaFeijoada(compras).filter((c) => c.data >= somaDias(p.data, -30) && c.data <= somaDias(p.data, 3));
  const [marcadas, setMarcadas] = useState(() => new Set(comprasDoPeriodo(compras, producoes, p).filter((c) => !jaTem.has(c.id)).map((c) => c.id)));
  const escolhidas = perto.filter((c) => marcadas.has(c.id));
  const valor = (c: (typeof perto)[number]) => insumosDaCompra(c).reduce((s, i) => s + i.custo, 0);
  return (
    <Folha aberta onFechar={onFechar} titulo="Puxar das compras">
      <div className="flex max-h-[60dvh] flex-col gap-1 overflow-y-auto">
        {perto.length === 0 ? (
          <p className="text-creme-2">Nenhuma compra de ingredientes da feijoada lançada perto de {dataBr(p.data)}.</p>
        ) : (
          perto.map((c) =>
            jaTem.has(c.id) ? (
              <p key={c.id} className="flex min-h-12 items-center text-creme-3">
                {dataBr(c.data)} · {brl(valor(c))} · já está na produção
              </p>
            ) : (
              <Interruptor
                key={c.id}
                rotulo={`${dataBr(c.data)} · ${c.descricao} · ${brl(valor(c))}`}
                ligado={marcadas.has(c.id)}
                onChange={(v) => setMarcadas((m) => (v ? new Set(m).add(c.id) : new Set([...m].filter((x) => x !== c.id))))}
              />
            ),
          )
        )}
      </div>
      <p className="mt-3 text-sm text-creme-3">Cada item entra com o que foi pago. Se usou só parte de um pacote, ajuste o &quot;Usado&quot; no insumo.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Botao onClick={onFechar}>Voltar</Botao>
        <Botao variante="principal" disabled={!escolhidas.length} onClick={() => onPuxar(escolhidas.flatMap(insumosDaCompra))}>
          Puxar {escolhidas.length > 1 ? escolhidas.length : ""}
        </Botao>
      </div>
    </Folha>
  );
}

