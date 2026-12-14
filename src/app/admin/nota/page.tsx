"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDocFromServer } from "firebase/firestore";
import { fb } from "@/lib/firebase";
import { brl, dataBr, kgNum, somaDias } from "@/lib/format";
import { chaveDoVideo, prepararFoto, prepararPdf } from "@/lib/foto";
import { CATEGORIAS_COMPRA, chaveDoTexto, comprasDaFeijoada, conferirNota, dividir, idNota, insumosDaCompra, itemConfere, linhasDaNota, montarLancamento, ratear, type Leitura, type LinhaNota } from "@/lib/nota";
import { novoId, useStore } from "@/lib/store";
import type { CategoriaCompra, Compra, Producao } from "@/lib/types";
import { Botao, Chips, Dinheiro, Esqueleto, Painel, Rotulo, cx } from "@/components/ui";
import { Campo, Interruptor, Texto, Valor, estiloCampo } from "@/components/campos";
import { EntradaPotes } from "@/components/entrada-potes";
import { Confirmar, Folha } from "@/components/folha";
import { Titulo } from "@/components/voltar";

type Arquivo = Awaited<ReturnType<typeof prepararPdf>> | Awaited<ReturnType<typeof prepararFoto>>["arquivo"];
const NOME_CAT = Object.fromEntries(CATEGORIAS_COMPRA.map((c) => [c.v, c.t])) as Record<CategoriaCompra, string>;
const MAX_FOTOS = 3;

// Fora do layout com a barra inferior: a revisão tem o próprio rodapé, como o novo pedido.
export default function LancarNota() {
  const { carregando } = useStore();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  return (
    <main className="mx-auto max-w-lg px-4 pb-12 pt-[max(16px,env(safe-area-inset-top))]">
      {carregando ? <Esqueleto className="h-96" /> : leitura ? <Revisao leitura={leitura} onDescartar={() => setLeitura(null)} /> : <Envio onLida={setLeitura} />}
    </main>
  );
}

async function lerNaRota(corpo: { chave?: string; arquivos?: Arquivo[] }): Promise<Leitura> {
  const token = await fb().auth.currentUser?.getIdToken();
  let r: Response;
  try {
    r = await fetch("/api/nota", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(280_000), // um pouco antes do limite da rota (300 s)
    });
  } catch {
    throw new Error("A leitura demorou demais ou a internet caiu. Tenta de novo.");
  }
  const json = await r.json().catch(() => ({ erro: "Sem resposta. Confere a internet e tenta de novo." }));
  if (!r.ok) throw new Error(json.erro ?? "Não deu pra ler a nota.");
  return json;
}

function Segundos() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <p className="tabular-nums text-creme-2">{s} s</p>;
}

/* 1. Mandar a nota: QR ao vivo, foto (até 3 partes), PDF ou a chave digitada. */
function Envio({ onLida }: { onLida: (l: Leitura) => void }) {
  const [fotos, setFotos] = useState<{ arquivo: Arquivo; previa: string }[]>([]);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [camera, setCamera] = useState(false);
  const [digitada, setDigitada] = useState("");
  const tirar = useRef<HTMLInputElement>(null);
  const escolher = useRef<HTMLInputElement>(null);

  const ler = async (corpo: { chave?: string; arquivos?: Arquivo[] }) => {
    setLendo(true);
    setErro("");
    try {
      onLida(await lerNaRota(corpo));
    } catch (e) {
      setErro((e as Error).message);
      setLendo(false);
    }
  };

  const receber = async (lista: FileList | null) => {
    const arquivos = [...(lista ?? [])];
    if (!arquivos.length) return;
    setErro("");
    const pdf = arquivos.find((a) => a.type === "application/pdf");
    if (pdf) {
      if (pdf.size > 2_800_000) return setErro("PDF grande demais (até 2,8 MB). Manda uma foto da nota.");
      return ler({ arquivos: [await prepararPdf(pdf)] });
    }
    setLendo(true);
    try {
      const novas = await Promise.all(arquivos.slice(0, MAX_FOTOS - fotos.length).map(prepararFoto));
      const chave = novas.find((f) => f.chave)?.chave;
      const todas = [...fotos, ...novas];
      // Achou o QR: já manda (a foto vai junto caso a SEFAZ falhe).
      if (chave) return ler({ chave, arquivos: todas.map((f) => f.arquivo) });
      setFotos(todas);
      setLendo(false);
    } catch {
      setErro("Não deu pra abrir essa foto. Tenta outra.");
      setLendo(false);
    }
  };

  if (lendo)
    return (
      <div className="flex flex-col gap-6">
        <Titulo voltar="/admin/caixa">Lançar nota</Titulo>
        <Painel className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="font-display text-2xl uppercase">Lendo a nota…</p>
          <p className="text-creme-2">Pode levar até um minuto. Não feche a tela.</p>
          <Segundos />
          <Esqueleto className="h-2 w-40" />
        </Painel>
      </div>
    );

  if (camera) return <LeitorQr onChave={(chave) => { setCamera(false); ler({ chave }); }} onCancelar={() => setCamera(false)} />;

  return (
    <div className="flex flex-col gap-6 pb-20">
      <Titulo voltar="/admin/caixa">Lançar nota</Titulo>
      <input ref={tirar} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (receber(e.target.files), (e.target.value = ""))} />
      <input ref={escolher} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => (receber(e.target.files), (e.target.value = ""))} />

      {erro && <p className="rounded-[var(--radius-ctl)] bg-prejuizo/15 px-4 py-3 font-semibold text-prejuizo">{erro}</p>}

      {fotos.length === 0 ? (
        <div className="flex flex-col gap-3">
          <Botao variante="principal" className="min-h-16 text-xl" onClick={() => setCamera(true)}>
            Ler QR da nota
          </Botao>
          <Botao className="min-h-16" onClick={() => tirar.current?.click()}>
            Tirar foto
          </Botao>
          <Botao className="min-h-16" onClick={() => escolher.current?.click()}>
            Foto ou PDF do celular
          </Botao>
          <p className="text-sm text-creme-3">Com o QR, os valores vêm direto da SEFAZ. Na foto, enquadre só a nota, de perto e com luz.</p>
        </div>
      ) : (
        <section className="flex flex-col gap-3">
          <Rotulo>Fotos da nota, de cima pra baixo</Rotulo>
          <div className="grid grid-cols-3 gap-3">
            {fotos.map((f, i) => (
              <div key={f.previa} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
                <img src={f.previa} alt={`Parte ${i + 1} da nota`} className="aspect-[3/4] w-full rounded-xl bg-tisna object-cover" />
                <button onClick={() => setFotos(fotos.filter((x) => x !== f))} aria-label={`Tirar parte ${i + 1}`} className="absolute right-1 top-1 grid size-10 place-items-center rounded-full bg-carvao/80 text-xl">
                  ×
                </button>
              </div>
            ))}
          </div>
          <p className="text-sm text-creme-3">Não achei o QR nessa foto: vou ler a nota pela imagem. Nota comprida? Tira mais uma parte.</p>
          <Botao variante="principal" className="min-h-16 text-xl" onClick={() => ler({ arquivos: fotos.map((f) => f.arquivo) })}>
            Ler nota
          </Botao>
          {fotos.length < MAX_FOTOS && <Botao onClick={() => tirar.current?.click()}>Mais uma parte</Botao>}
        </section>
      )}

      <section className="flex flex-col gap-2 border-t border-linha pt-5">
        <Texto rotulo="Ou cole o link do QR ou a chave" valor={digitada} onChange={setDigitada} placeholder="44 números embaixo do QR" />
        {digitada && !chaveDoTexto(digitada) && <p className="text-sm text-creme-3">A chave tem 44 números e o último confere os outros.</p>}
        <Botao disabled={!chaveDoTexto(digitada)} onClick={() => ler({ chave: chaveDoTexto(digitada)! })}>
          Buscar na SEFAZ
        </Botao>
      </section>
    </div>
  );
}

/* QR ao vivo pela câmera de trás. */
function LeitorQr({ onChave, onCancelar }: { onChave: (chave: string) => void; onCancelar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState("");
  const [demorou, setDemorou] = useState(false);
  const fim = useRef(onChave);
  fim.current = onChave;

  useEffect(() => {
    let fluxo: MediaStream | null = null;
    let timer = 0;
    let vivo = true;
    const procurar = async () => {
      const v = video.current;
      if (!vivo || !v) return;
      const chave = v.videoWidth ? await chaveDoVideo(v) : null;
      if (!vivo) return;
      if (chave) return fim.current(chave);
      timer = window.setTimeout(procurar, 250);
    };
    const aviso = window.setTimeout(() => setDemorou(true), 15000);
    if (!navigator.mediaDevices) setErro("Esse navegador não abre a câmera aqui. Tira uma foto da nota.");
    else
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false })
        .then((s) => {
          if (!vivo) return s.getTracks().forEach((t) => t.stop());
          fluxo = s;
          video.current!.srcObject = s;
          procurar();
        })
        .catch(() => setErro("Sem acesso à câmera. Libera a câmera pro site ou tira uma foto da nota."));
    return () => {
      vivo = false;
      clearTimeout(timer);
      clearTimeout(aviso);
      fluxo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <Titulo voltar="/admin/caixa">Ler QR</Titulo>
      {erro ? (
        <p className="rounded-[var(--radius-ctl)] bg-prejuizo/15 px-4 py-3 font-semibold text-prejuizo">{erro}</p>
      ) : (
        <div className="relative overflow-hidden rounded-[var(--radius-card)] bg-black">
          <video ref={video} autoPlay playsInline muted className="aspect-square w-full object-cover" />
          <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-milho/80" aria-hidden />
        </div>
      )}
      <p className="text-creme-2">{demorou ? "Não achou? Chegue mais perto, com luz, ou volte e tire uma foto." : "Aponte para o QR da nota."}</p>
      <Botao onClick={onCancelar}>Voltar</Botao>
    </div>
  );
}

type Cabecalho = { data: string; mercado: string; cnpj: string; pagamento: string; total: number; desconto: number };

/* 2. Revisão: cada linha com nome e categoria; a soma tem que bater com o total. */
function Revisao({ leitura, onDescartar }: { leitura: Leitura; onDescartar: () => void }) {
  const { apelidos, estoque, lote, avisar } = useStore();
  const router = useRouter();
  const { nota } = leitura;
  const porNome = useMemo(() => Object.fromEntries(apelidos.map((a) => [a.id, a])), [apelidos]);
  const [linhas, setLinhas] = useState(() => linhasDaNota(nota.itens, porNome));
  const [cab, setCab] = useState<Cabecalho>({ data: nota.data ?? "", mercado: nota.mercado ?? "", cnpj: nota.cnpj ?? "", pagamento: nota.pagamento ?? "", total: nota.total ?? 0, desconto: nota.desconto });
  const [aberta, setAberta] = useState<number | null>(null);
  const [editarCab, setEditarCab] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [naoBate, setNaoBate] = useState(false);
  const [feijoada, setFeijoada] = useState<Compra | null>(null);
  const [potes, setPotes] = useState<Compra | null>(null); // compra de embalagens da nota: quais potes chegaram

  const { soma, diferenca } = conferirNota(linhas, cab.total, cab.desconto);
  const semCategoria = linhas.filter((l) => !l.ignorar && !l.categoria).length;
  // Já com o desconto da nota rateado, como vai ser gravado.
  const rateio = ratear(cab.desconto, linhas.map((l) => l.valor - (l.desconto ?? 0)));
  const custo = (i: number) => linhas[i].valor - (linhas[i].desconto ?? 0) - rateio[i];
  const somaDe = (f: (l: LinhaNota) => boolean) => linhas.reduce((s, l, i) => s + (f(l) ? custo(i) : 0), 0);
  const porCat = CATEGORIAS_COMPRA.map((c) => ({ ...c, valor: somaDe((l) => !l.ignorar && l.categoria === c.v) })).filter((c) => c.valor);
  const ignoradas = somaDe((l) => l.ignorar);
  const faltando = [!cab.data && "a data", !cab.mercado && "o mercado", !cab.total && "o total", semCategoria > 0 && `a categoria de ${semCategoria} ${semCategoria === 1 ? "item" : "itens"}`].filter(Boolean);

  const salvar = async () => {
    setNaoBate(false);
    setSalvando(true);
    setErro("");
    const dados = { chave: leitura.chave, data: cab.data, mercado: cab.mercado.trim(), cnpj: cab.cnpj, total: cab.total, desconto: cab.desconto, pagamento: cab.pagamento.trim(), origem: leitura.origem };
    // A regra do banco também barra a nota repetida; aqui é pra avisar antes, com o motivo.
    try {
      if ((await getDocFromServer(doc(fb().db, "notas", idNota(dados)))).exists()) {
        setErro("Essa nota já foi lançada. Pra lançar de novo, apague as compras dela no Caixa.");
        return setSalvando(false);
      }
    } catch {
      setErro("Sem internet pra conferir se a nota já foi lançada. Tenta de novo.");
      return setSalvando(false);
    }
    const r = montarLancamento(linhas, dados, Date.now());
    const { id: notaId, ...docNota } = r.nota;
    const caminhos = [`notas/${notaId}`, ...r.compras.map((c) => `compras/${c.id}`)];
    lote([
      { caminho: caminhos[0], dados: docNota },
      ...r.compras.map(({ id, ...d }) => ({ caminho: `compras/${id}`, dados: d })),
      ...r.apelidos.map(({ id, ...d }) => ({ caminho: `apelidos/${id}`, dados: d })),
    ]);
    avisar(`${r.compras.length === 1 ? "1 compra lançada" : `${r.compras.length} compras lançadas`}: ${r.compras.map((c) => brl(c.valor)).join(" + ")}.`, () =>
      lote(caminhos.map((caminho) => ({ caminho, apagar: true }))),
    );
    const daFeijoada = comprasDaFeijoada(r.compras)[0];
    const deEmbalagem = estoque ? r.compras.find((c) => c.categoria === "embalagens") : undefined;
    if (daFeijoada) setFeijoada(daFeijoada);
    if (deEmbalagem) setPotes(deEmbalagem);
    else if (!daFeijoada) router.push("/admin/caixa");
  };

  // Um item da nota por linha, com o valor pago; o dono escolhe o pote de cada um.
  if (potes)
    return (
      <EntradaPotes
        compra={potes}
        inicial={(potes.itens ?? []).map((i) => ({ embalagemId: "", qtd: i.unidade === "un" ? Math.round(i.qtd) : 0, valor: i.valor - (i.desconto ?? 0) }))}
        onFim={() => (setPotes(null), !feijoada && router.push("/admin/caixa"))}
      />
    );
  if (feijoada) return <UsarNaProducao compra={feijoada} />;

  const trocar = (i: number, nova: LinhaNota[]) => setLinhas([...linhas.slice(0, i), ...nova, ...linhas.slice(i + 1)]);

  return (
    <div className="flex flex-col gap-5 pb-28">
      <Titulo voltar="/admin/caixa">Revisar nota</Titulo>

      {leitura.origem === "foto" ? (
        <p className="rounded-[var(--radius-ctl)] bg-milho/15 px-4 py-3 font-semibold text-milho">
          Lido da foto: confira cada linha com a nota. {leitura.aviso}
        </p>
      ) : (
        <p className="text-sm text-creme-3">Valores da SEFAZ. Só falta dizer pra onde vai cada item.</p>
      )}
      {!nota.legivel && nota.observacao && <p className="rounded-[var(--radius-ctl)] bg-prejuizo/15 px-4 py-3 text-prejuizo">{nota.observacao}</p>}

      <button onClick={() => setEditarCab(true)} className="text-left">
        <Painel className="flex flex-col gap-1 active:bg-tisna">
          <span className="font-display text-2xl uppercase leading-tight">{cab.mercado || "Mercado?"}</span>
          <span className="text-creme-2">
            {cab.data ? dataBr(cab.data) : "Data?"} {cab.pagamento && `· ${cab.pagamento}`}
          </span>
        </Painel>
      </button>

      <Painel className="sticky top-2 z-10 flex flex-col gap-1 shadow-lg shadow-black/40">
        <div className="flex items-baseline justify-between">
          <span className="text-creme-2">Itens {cab.desconto > 0 && "menos desconto"}</span>
          <Dinheiro valor={soma} className="font-semibold" />
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-creme-2">Total da nota</span>
          <Dinheiro valor={cab.total} className="font-semibold" />
        </div>
        <p className={cx("pt-1 font-semibold", diferenca === 0 ? "text-lucro" : "text-prejuizo")}>
          {diferenca === 0 ? "Bate com a nota." : diferenca > 0 ? `Faltam ${brl(diferenca)}: algum item não foi lido?` : `Sobram ${brl(-diferenca)}: item repetido ou desconto faltando?`}
        </p>
      </Painel>

      {semCategoria > 1 && (
        <section className="flex flex-col gap-2">
          <Rotulo>Marcar os {semCategoria} sem categoria como</Rotulo>
          <Chips
            rotulo="Categoria em massa"
            valor={"" as CategoriaCompra} // ação, não escolha: depois de aplicar, a seção some
            onChange={(c) => setLinhas(linhas.map((l) => (l.ignorar || l.categoria ? l : { ...l, categoria: c })))}
            opcoes={CATEGORIAS_COMPRA.slice(0, 2)}
          />
        </section>
      )}

      <Painel className="p-0">
        <ul className="divide-y divide-linha">
          {linhas.map((l, i) => (
            <li key={i}>
              <button onClick={() => setAberta(i)} className={cx("flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-tisna", l.ignorar && "opacity-50")}>
                <span className="min-w-0 flex-1">
                  <span className={cx("block truncate font-semibold", l.ignorar && "line-through")}>{l.nome}</span>
                  {l.nome !== l.nomeNota && <span className="block truncate text-sm text-creme-3">{l.nomeNota}</span>}
                  <span className="block text-sm text-creme-2">
                    {l.unidade === "kg" ? `${kgNum(l.qtd * 1000)} kg × ${brl(l.preco)}/kg` : `${l.qtd} × ${brl(l.preco)}`}
                    {" · "}
                    {l.ignorar ? "fica de fora" : l.categoria ? <span>{NOME_CAT[l.categoria]}</span> : <span className="font-semibold text-milho">sem categoria</span>}
                  </span>
                  {!itemConfere(l) && <span className="block text-sm font-semibold text-prejuizo">Quantidade × preço não dá o valor</span>}
                </span>
                <span className="num shrink-0 text-right">
                  {brl(l.valor - (l.desconto ?? 0))}
                  {!!l.desconto && <span className="block text-sm text-creme-3">−{brl(l.desconto)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Painel>

      {(porCat.length > 0 || ignoradas > 0) && (
        <Painel>
          <Rotulo className="mb-1">Vai virar</Rotulo>
          {porCat.map((c) => (
            <div key={c.v} className="flex justify-between border-b border-linha/70 py-2 last:border-0">
              <span className="text-creme-2">{c.t}</span>
              <span className="num font-semibold">{brl(c.valor)}</span>
            </div>
          ))}
          {ignoradas > 0 && (
            <div className="flex justify-between py-2 text-creme-3">
              <span>Fica de fora</span>
              <span className="num">{brl(ignoradas)}</span>
            </div>
          )}
        </Painel>
      )}

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-carvao/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg flex-col gap-2">
          {erro && <p className="font-semibold text-prejuizo">{erro}</p>}
          {faltando.length > 0 && <p className="text-sm text-creme-3">Falta {faltando.join(", ")}.</p>}
          <div className="flex gap-3">
            <Botao variante="fantasma" onClick={onDescartar} disabled={salvando}>
              Descartar
            </Botao>
            <Botao variante="principal" className="flex-1" disabled={faltando.length > 0 || salvando} onClick={() => (diferenca ? setNaoBate(true) : salvar())}>
              {salvando ? "Salvando…" : "Salvar compras"}
            </Botao>
          </div>
        </div>
      </footer>

      {aberta !== null && (
        <EditorLinha
          key={aberta} // outra linha = editor novo (depois de dividir abre a outra parte)
          linha={linhas[aberta]}
          onSalvar={(l) => (trocar(aberta, [l]), setAberta(null))}
          onDividir={(partes) => (trocar(aberta, partes), setAberta(aberta + 1))}
          onFechar={() => setAberta(null)}
        />
      )}
      <Confirmar
        aberta={naoBate}
        titulo="A soma não bate"
        texto={`Os itens dão ${brl(soma)} e a nota diz ${brl(cab.total)}. As compras vão ficar com ${brl(soma)}. Salvar mesmo assim?`}
        acao="Salvar"
        onNao={() => setNaoBate(false)}
        onSim={salvar}
      />
      {editarCab && <EditorCabecalho inicial={cab} onSalvar={(c) => (setCab(c), setEditarCab(false))} onFechar={() => setEditarCab(false)} />}
    </div>
  );
}

function EditorLinha({ linha, onSalvar, onDividir, onFechar }: { linha: LinhaNota; onSalvar: (l: LinhaNota) => void; onDividir: (partes: [LinhaNota, LinhaNota]) => void; onFechar: () => void }) {
  const [l, setL] = useState(linha);
  const [parte, setParte] = useState(0); // na unidade da linha: gramas (kg) ou unidades
  const kg = l.unidade === "kg";
  const qtdParte = kg ? parte / 1000 : parte;
  const podeDividir = qtdParte > 0 && qtdParte < l.qtd;

  return (
    <Folha aberta onFechar={onFechar} titulo="Item da nota">
      <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto pb-2">
        <p className="text-sm text-creme-3">Na nota: {l.nomeNota}</p>
        <Texto rotulo="Nome na compra e na produção" valor={l.nome} onChange={(nome) => setL({ ...l, nome })} />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold uppercase tracking-wider text-creme-3">Categoria</span>
          <Chips rotulo="Categoria" valor={l.categoria ?? ("" as CategoriaCompra)} onChange={(categoria) => setL({ ...l, categoria })} opcoes={CATEGORIAS_COMPRA} />
        </div>
        <Interruptor rotulo="Deixar fora da compra" ligado={l.ignorar} onChange={(ignorar) => setL({ ...l, ignorar })} />

        <div className="grid grid-cols-2 gap-3">
          <Valor rotulo={kg ? "Peso" : "Quantidade"} valor={Math.round(l.qtd * (kg ? 1000 : 1))} onChange={(v) => setL({ ...l, qtd: kg ? v / 1000 : v })} prefixo="" sufixo={kg ? "kg" : "un"} casas={kg ? 3 : 0} />
          <Valor rotulo={kg ? "Preço do kg" : "Preço"} valor={l.preco} onChange={(preco) => setL({ ...l, preco })} />
          <Valor rotulo="Valor do item" valor={l.valor} onChange={(valor) => setL({ ...l, valor })} />
          <Valor rotulo="Desconto do item" valor={l.desconto ?? 0} onChange={(desconto) => setL({ ...l, desconto })} />
        </div>
        <Chips rotulo="Unidade" valor={l.unidade} onChange={(unidade) => setL({ ...l, unidade })} opcoes={[{ v: "kg", t: "Por kg" }, { v: "un", t: "Por unidade" }]} />
        {!itemConfere(l) && <p className="text-sm font-semibold text-prejuizo">Quantidade × preço = {brl(Math.round(l.qtd * l.preco))}, mas o valor é {brl(l.valor)}. Confira com a nota.</p>}

        <section className="flex flex-col gap-2 border-t border-linha pt-4">
          <Rotulo>Dividir entre duas categorias</Rotulo>
          <Valor rotulo={kg ? "Peso da outra parte" : "Unidades da outra parte"} valor={parte} onChange={setParte} prefixo="" sufixo={kg ? "kg" : "un"} casas={kg ? 3 : 0} />
          <Botao disabled={!podeDividir} onClick={() => onDividir(dividir(l, Math.round((l.qtd - qtdParte) * 1000) / 1000).map((p, i) => (i ? { ...p, categoria: null } : p)) as [LinhaNota, LinhaNota])}>
            Dividir
          </Botao>
          <p className="text-sm text-creme-3">O valor se divide na mesma proporção. Depois escolha a categoria da outra parte.</p>
        </section>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Botao onClick={onFechar}>Voltar</Botao>
        <Botao variante="principal" onClick={() => onSalvar(l)}>
          Pronto
        </Botao>
      </div>
    </Folha>
  );
}

function EditorCabecalho({ inicial, onSalvar, onFechar }: { inicial: Cabecalho; onSalvar: (c: Cabecalho) => void; onFechar: () => void }) {
  const [c, setC] = useState(inicial);
  return (
    <Folha aberta onFechar={onFechar} titulo="Dados da nota">
      <div className="flex flex-col gap-4">
        <Texto rotulo="Mercado" valor={c.mercado} onChange={(mercado) => setC({ ...c, mercado })} />
        <Campo rotulo="Data da compra">
          {(id) => <input id={id} type="date" value={c.data} onChange={(e) => setC({ ...c, data: e.target.value })} className={estiloCampo} />}
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Valor rotulo="Total pago" valor={c.total} onChange={(total) => setC({ ...c, total })} />
          <Valor rotulo="Desconto na nota" valor={c.desconto} onChange={(desconto) => setC({ ...c, desconto })} />
        </div>
        <Texto rotulo="Pagamento" valor={c.pagamento} onChange={(pagamento) => setC({ ...c, pagamento })} />
        <div className="grid grid-cols-2 gap-3">
          <Botao onClick={onFechar}>Voltar</Botao>
          <Botao variante="principal" onClick={() => onSalvar(c)}>
            Pronto
          </Botao>
        </div>
      </div>
    </Folha>
  );
}

/* 3. Depois de salvar: os ingredientes da feijoada já entram numa produção, nova ou de perto da data. */
function UsarNaProducao({ compra }: { compra: Compra }) {
  const { producoes, premissas, lote, avisar } = useStore();
  const router = useRouter();
  const todos = useMemo(() => insumosDaCompra(compra), [compra]);
  const [fora, setFora] = useState<Set<number>>(new Set());
  const insumos = todos.filter((_, i) => !fora.has(i));
  const valor = insumos.reduce((s, i) => s + i.custo, 0);
  // Compra de vários mercados pra mesma feijoada: junta na produção desses dias.
  const perto = producoes.filter((p) => p.data >= somaDias(compra.data, -3) && p.data <= somaDias(compra.data, 3));

  const abrir = (id: string, aviso: string) => {
    avisar(aviso);
    router.push(`/admin/mais/producoes/${id}`);
  };
  const juntar = ({ id, ...p }: Producao) => {
    lote([{ caminho: `producoes/${id}`, dados: { ...p, insumos: [...p.insumos.filter((i) => i.compraId !== compra.id), ...insumos] } }]);
    abrir(id, `Compras juntadas à produção de ${dataBr(p.data)}.`);
  };
  const nova = () => {
    const id = novoId("producoes");
    const base = producoes[0] ?? { rendimentoG: premissas.rendimentoG.valor, rendimentoEstimativa: premissas.rendimentoG.estimativa };
    lote([{ caminho: `producoes/${id}`, dados: { data: compra.data, rendimentoG: base.rendimentoG, rendimentoEstimativa: base.rendimentoEstimativa, insumos } }]);
    abrir(id, "Produção criada com as compras da nota. Confere o rendimento.");
  };

  return (
    <div className="flex flex-col gap-5">
      <Titulo voltar="/admin/caixa">Usar numa produção?</Titulo>
      <Painel className="flex flex-col gap-1">
        <p className="font-semibold">Entram na produção: {brl(valor)}</p>
        <p className="text-sm text-creme-3">Desmarque o que não é desta produção. Itens do bolinho já ficaram de fora.</p>
        <div className="mt-2 flex flex-col">
          {todos.map((i, n) => (
            <Interruptor
              key={n}
              rotulo={`${i.nome} · ${brl(i.custo)}`}
              ligado={!fora.has(n)}
              onChange={(v) => setFora((f) => (v ? new Set([...f].filter((x) => x !== n)) : new Set(f).add(n)))}
            />
          ))}
        </div>
      </Painel>
      {perto.map((p) => (
        <Botao key={p.id} variante="principal" disabled={!insumos.length} onClick={() => juntar(p)}>
          Juntar à produção de {dataBr(p.data)}
        </Botao>
      ))}
      <Botao variante={perto.length ? undefined : "principal"} disabled={!insumos.length} onClick={nova}>
        Nova produção de {dataBr(compra.data)}
      </Botao>
      <Botao variante="fantasma" onClick={() => router.push("/admin/caixa")}>
        Agora não
      </Botao>
    </div>
  );
}
