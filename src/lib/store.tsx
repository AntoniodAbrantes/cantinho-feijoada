"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { collection, deleteField, doc, increment, onSnapshot, orderBy, query, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { baixaEstoque, calcPedido } from "./calc";
import { chave, consumo, diferenca, faltando, nomeCurto } from "./estoque";
import { espelhoCozinha } from "./cozinha";
import { diaLocal, somaDias } from "./format";
import { sincronizarPotes } from "./potes";
import { fb } from "./firebase";
import { FIDELIDADE_PADRAO, mudancasSelo } from "./fidelidade";
import { TEMPO_PADRAO } from "./tempo";
import { premissasComPadrao } from "./meta";
import { conta, type Apelido, type Cupom, type ClienteFidelidade, type ConfigFidelidade, type TempoEntrega, type Baixa, type ConfigEstoque, type Embalagem, type Fechamento, type Loja, type Cenario, type Compra, type Pedido, type Premissas, type Producao, type Produto, type StatusPedido } from "./types";

// set faz merge; delete apaga. Tudo num lote só: atômico e funciona offline.
export type Op = { caminho: string; dados?: object; apagar?: boolean };
export const novoId = (colecao: string) => doc(collection(fb().db, colecao)).id;

// Recusa com motivo e taxa de entrega ajustada no aceite (pedido do site mais longe que 4 km).
export type Extra = Partial<Pick<Pedido, "taxaEntrega" | "motivoRecusa" | "previsaoEm">>;

// O que dá pra mudar num pedido já lançado (data, canal, status e dados do site ficam).
export type Edicao = Pick<Pedido, "itens" | "desconto" | "taxaEntrega" | "custoEntrega" | "pagamento" | "taxas" | "cliente" | "bairro" | "obs" | "semPote" | "telefone" | "poteExtra" | "entregador" | "marketingApp"> &
  Partial<Pick<Pedido, "dia" | "fimDeSemana" | "producaoId" | "agendadoPara" | "lembreteEm" | "lembreteVistoEm">>; // data nova

type Aviso = { id: number; texto: string; desfazer?: () => void; erro?: boolean };
type Alerta = { id: number; texto: string };

interface Dados {
  produtos: Produto[];
  premissas: Premissas | null;
  producoes: Producao[];
  pedidos: Pedido[];
  compras: Compra[];
  apelidos: Apelido[]; // nome da nota → nome e categoria que o dono escolheu
  cenarios: Cenario[];
  embalagens: Embalagem[];
  baixas: Baixa[];
  estoque: ConfigEstoque | null; // null = estoque de potes ainda não começou
  fidelidade: ClienteFidelidade[]; // só quem teve ajuste manual de selo
  cupons: Cupom[];
  fechamentos: Fechamento[]; // conferência de cada dia (fechamentos/{dia})
  cfgFidelidade: ConfigFidelidade;
  tempo: TempoEntrega;
}

interface Store extends Omit<Dados, "premissas"> {
  premissas: Premissas;
  carregando: boolean;
  erro: string | null;
  salvarPedido: (p: Omit<Pedido, "id">) => string;
  removerPedido: (id: string) => void;
  mudarStatus: (p: Pedido, status: StatusPedido, extra?: Extra) => void;
  editarPedido: (antes: Pedido, mudancas: Edicao) => void;
  lote: (ops: Op[]) => void;
  aviso: Aviso | null;
  avisar: (texto: string, desfazer?: () => void, erro?: boolean) => void;
  alerta: Alerta | null; // falta de pote: aparece junto do aviso, sem tomar o lugar dele
  fecharAlerta: () => void;
  carregarDesde: (dia: string) => void; // tela que precisa de pedidos antes da janela ("" = desde o começo)
  historico: { desde: string; pronto: boolean; completo: boolean }; // completo = todos os pedidos carregados
}

const Ctx = createContext<Store | null>(null);
const vazio: Dados = { produtos: [], premissas: null, producoes: [], pedidos: [], compras: [], apelidos: [], cenarios: [], embalagens: [], baixas: [], estoque: null, fidelidade: [], cupons: [], fechamentos: [], cfgFidelidade: FIDELIDADE_PADRAO, tempo: TEMPO_PADRAO };
const COLECOES = 15;

// Pedidos sempre carregados (e ao vivo): os de dia dos últimos 90 dias em diante, incluindo encomendas.
// Período mais antigo só quando uma tela pede (filtro de período, caixa, cupons…).
export const JANELA_DIAS = 90;

// Cartão de selos do cliente (fidelidade/{tel}.selos) no mesmo lote do pedido.
function selosNoLote(b: WriteBatch, id: string, antes: Pedido | Omit<Pedido, "id"> | null, depois: Pedido | Omit<Pedido, "id"> | null) {
  for (const m of mudancasSelo(antes, depois))
    b.set(doc(fb().db, "fidelidade", m.tel), { selos: { [id]: m.selo ?? deleteField() }, ...(m.nome && { nome: m.nome, bairro: m.bairro ?? "" }) }, { merge: true });
}

// Mexe no estoque das bebidas do pedido dentro do mesmo lote (atômico e funciona offline).
function estoqueNoLote(b: WriteBatch, itens: Pedido["itens"], sinal: 1 | -1) {
  for (const [id, q] of Object.entries(baixaEstoque(itens))) b.update(doc(fb().db, "produtos", id), { estoque: increment(sinal * q) });
}

export function StoreProvider({ usuario, children }: { usuario: User; children: React.ReactNode }) {
  const [dados, setDados] = useState<Dados>(vazio);
  const [prontas, setProntas] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [alerta, setAlerta] = useState<Alerta | null>(null);
  const [pendentes, setPendentes] = useState(false); // pedido salvo aqui que o servidor ainda não confirmou
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const timerAlerta = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dadosRef = useRef(dados);
  dadosRef.current = dados;
  const [corte] = useState(() => somaDias(diaLocal(), -JANELA_DIAS));
  const [desde, setDesde] = useState<string | null>(null); // null = só a janela
  const [antigos, setAntigos] = useState<Pedido[]>([]);
  const [historicoPronto, setHistoricoPronto] = useState(true);
  const pedidos = useMemo(() => (antigos.length ? [...dados.pedidos, ...antigos].sort((a, b) => b.criadoEm - a.criadoEm) : dados.pedidos), [dados.pedidos, antigos]);
  const pedidosRef = useRef(pedidos); // o "desfazer" roda depois do render que tinha a lista antiga
  pedidosRef.current = pedidos;

  const avisar = useCallback((texto: string, desfazer?: () => void, erro?: boolean) => {
    clearTimeout(timer.current);
    setAviso({ id: Date.now(), texto, desfazer, erro });
    timer.current = setTimeout(() => setAviso(null), erro ? 8000 : 5000);
  }, []);

  const fecharAlerta = useCallback(() => setAlerta(null), []);

  // Avisa na hora se o pedido vai deixar algum pote negativo. Não bloqueia: a baixa acontece igual.
  const conferirPotes = useCallback((depois: Pick<Pedido, "itens" | "status" | "dia"> | null, id: string) => {
    const d = dadosRef.current;
    if (!d.estoque || !depois || depois.dia < d.estoque.desde) return;
    const antes = d.baixas.find((b) => b.id === id)?.potes ?? {};
    const falta = faltando(diferenca(antes, consumo(depois, d.produtos, d.estoque, diaLocal())), d.embalagens);
    if (!falta.length) return;
    clearTimeout(timerAlerta.current);
    setAlerta({ id: Date.now(), texto: `Faltou pote: ${falta.map((f) => `${nomeCurto(f.e)} fica em ${f.fica}`).join(", ")}. O pedido vale igual; dá entrada quando comprar.` });
    timerAlerta.current = setTimeout(() => setAlerta(null), 10000);
  }, []);

  useEffect(() => {
    const { db } = fb();
    const vistas = new Set<string>();
    const pronto = (k: string) => {
      if (!vistas.has(k)) {
        vistas.add(k);
        setProntas(vistas.size);
      }
    };
    const falhou = (e: Error) => setErro(e.message);
    const lista = <K extends keyof Dados>(k: K, q: ReturnType<typeof query>) =>
      onSnapshot(
        q,
        (s) => {
          setDados((d) => ({ ...d, [k]: s.docs.map((x) => ({ ...(x.data() as object), id: x.id })) }));
          pronto(k);
        },
        falhou,
      );
    const c = (n: string) => collection(db, n);
    const subs = [
      lista("produtos", query(c("produtos"), orderBy("ordem"))),
      lista("embalagens", query(c("embalagens"), orderBy("ordem"))),
      lista("baixas", query(c("baixas"), where("em", ">=", Date.parse(`${corte}T00:00:00-03:00`)))), // baixa nasce no dia do pedido ou depois
      lista("producoes", query(c("producoes"), orderBy("data", "desc"))),
      // Com metadados: a baixa de potes espera o servidor confirmar o pedido.
      onSnapshot(
        query(c("pedidos"), where("dia", ">=", corte)),
        { includeMetadataChanges: true },
        (s) => {
          setPendentes(s.metadata.hasPendingWrites);
          if (s.docChanges().length || !vistas.has("pedidos")) setDados((d) => ({ ...d, pedidos: s.docs.map((x) => ({ ...(x.data() as Pedido), id: x.id })).sort((a, b) => b.criadoEm - a.criadoEm) }));
          pronto("pedidos");
        },
        falhou,
      ),
      lista("compras", query(c("compras"), orderBy("data", "desc"))),
      lista("apelidos", query(c("apelidos"))),
      lista("cenarios", query(c("cenarios"), orderBy("ordem"))),
      lista("fidelidade", query(c("fidelidade"))),
      lista("cupons", query(c("cupons"))),
      lista("fechamentos", query(c("fechamentos"))),
      ...(["cfgFidelidade", "tempo"] as const).map((k) =>
        onSnapshot(
          doc(db, "config", k === "tempo" ? "tempo" : "fidelidade"),
          (s) => {
            setDados((d) => ({ ...d, [k]: s.data() ?? vazio[k] }));
            pronto(k);
          },
          falhou,
        ),
      ),
      onSnapshot(
        doc(db, "config", "estoque"),
        (s) => {
          setDados((d) => ({ ...d, estoque: (s.data() as ConfigEstoque) ?? null }));
          pronto("estoque");
        },
        falhou,
      ),
      onSnapshot(
        doc(db, "config", "premissas"),
        (s) => {
          setDados((d) => ({ ...d, premissas: s.exists() ? premissasComPadrao(s.data() as Premissas) : null }));
          pronto("premissas");
        },
        falhou,
      ),
    ];
    return () => subs.forEach((u) => u());
  }, [usuario.uid, corte]);

  // Pedidos de antes da janela, do dia pedido até o corte. Ao vivo também, pra edição aparecer na hora.
  useEffect(() => {
    if (desde === null) return;
    setHistoricoPronto(false);
    const c = collection(fb().db, "pedidos");
    const q = desde ? query(c, where("dia", ">=", desde), where("dia", "<", corte)) : query(c, where("dia", "<", corte));
    return onSnapshot(
      q,
      (s) => {
        setAntigos(s.docs.map((x) => ({ ...(x.data() as Pedido), id: x.id })));
        setHistoricoPronto(true);
      },
      (e) => setErro(e.message),
    );
  }, [desde, corte, usuario.uid]);
  const carregarDesde = useCallback((dia: string) => {
    if (dia < corte) setDesde((d) => (d === null || dia < d ? dia : d));
  }, [corte]);
  const historico = useMemo(() => ({ desde: desde ?? corte, pronto: desde === null || historicoPronto, completo: desde === "" && historicoPronto }), [desde, corte, historicoPronto]);

  // Baixa de potes de um pedido (transação; a mesma chave não baixa de novo). Um por vez por pedido.
  const andando = useRef(new Set<string>());
  const sincronizar = useCallback((id: string) => {
    const d = dadosRef.current;
    if (!d.estoque || andando.current.has(id)) return;
    andando.current.add(id);
    sincronizarPotes(fb().db, id, d.produtos, d.estoque, diaLocal())
      .catch((e: Error) => console.warn("potes", id, e.message))
      .finally(() => andando.current.delete(id));
  }, []);

  const commit = useCallback(
    (b: WriteBatch) =>
      b.commit().catch((e: Error) => avisar(`Não consegui salvar: ${e.message}. Tenta de novo.`, undefined, true)),
    [avisar],
  );

  // Sem await: offline o commit só resolve quando a rede volta, mas a tela já mostra o pedido.
  const salvarPedido = useCallback(
    (p: Omit<Pedido, "id">) => {
      const { db } = fb();
      const ref = doc(collection(db, "pedidos"));
      const b = writeBatch(db);
      b.set(ref, p);
      b.set(doc(db, "cozinha", ref.id), espelhoCozinha(p));
      selosNoLote(b, ref.id, null, p);
      estoqueNoLote(b, p.itens, -1);
      commit(b);
      conferirPotes(p, ref.id);
      return ref.id;
    },
    [commit, conferirPotes],
  );

  const removerPedido = useCallback(
    (id: string) => {
      const { db } = fb();
      const alvo = pedidosRef.current.find((p) => p.id === id);
      const b = writeBatch(db);
      b.delete(doc(db, "pedidos", id));
      b.delete(doc(db, "cozinha", id));
      if (alvo && conta(alvo.status)) estoqueNoLote(b, alvo.itens, 1);
      if (alvo?.rastreio) b.delete(doc(db, "rastreio", alvo.rastreio));
      if (alvo) selosNoLote(b, id, alvo, null);
      // Pedido apagado devolve os potes: a baixa roda depois que o servidor confirmou a exclusão.
      commit(b).then(() => sincronizar(id));
    },
    [commit, sincronizar],
  );

  // Bebida baixa quando o pedido passa a contar (aceite, reabrir) e volta quando deixa (cancelar).
  // O cliente do site acompanha pelo rastreio: muda junto, no mesmo lote.
  const mudarStatus = useCallback(
    (p: Pedido, status: StatusPedido, extra: Extra = {}) => {
      const { db } = fb();
      const b = writeBatch(db);
      b.update(doc(db, "pedidos", p.id), { status, ...extra, ...(p.status === "novo" && status === "feito" && { aceitoEm: Date.now() }) });
      // Espelho inteiro (set sem merge): pedido antigo sem espelho também passa a aparecer na TV.
      b.set(doc(db, "cozinha", p.id), espelhoCozinha({ ...p, status }));
      const taxa = extra.taxaEntrega !== undefined && { taxaEntrega: extra.taxaEntrega, total: calcPedido({ ...p, ...extra }).cobrado };
      if (p.rastreio) b.update(doc(db, "rastreio", p.rastreio), { status, ...(extra.motivoRecusa !== undefined && { motivoRecusa: extra.motivoRecusa }), ...(extra.previsaoEm !== undefined && { previsaoEm: extra.previsaoEm }), ...taxa });
      if (conta(p.status) && !conta(status)) estoqueNoLote(b, p.itens, 1);
      if (!conta(p.status) && conta(status)) estoqueNoLote(b, p.itens, -1);
      selosNoLote(b, p.id, p, { ...p, status, ...extra });
      // Também pra pedido de antes da janela, que a baixa automática abaixo não vê.
      commit(b).then(() => sincronizar(p.id));
      conferirPotes({ ...p, status }, p.id);
    },
    [commit, conferirPotes, sincronizar],
  );

  // Bebida: só a diferença entre antes e depois, e só se o pedido conta.
  const editarPedido = useCallback(
    (antes: Pedido, m: Edicao) => {
      const { db } = fb();
      const b = writeBatch(db);
      b.update(doc(db, "pedidos", antes.id), m);
      b.set(doc(db, "cozinha", antes.id), espelhoCozinha({ ...antes, ...m }));
      selosNoLote(b, antes.id, antes, { ...antes, ...m });
      if (conta(antes.status)) {
        const de = baixaEstoque(antes.itens);
        const para = baixaEstoque(m.itens);
        for (const id of new Set([...Object.keys(de), ...Object.keys(para)])) {
          const d = (para[id] ?? 0) - (de[id] ?? 0);
          if (d) b.update(doc(db, "produtos", id), { estoque: increment(-d) });
        }
      }
      if (antes.rastreio)
        b.update(doc(db, "rastreio", antes.rastreio), {
          itens: m.itens.map((i) => ({ nome: i.nome, qtd: i.qtd, preco: i.preco })),
          taxaEntrega: m.taxaEntrega,
          total: calcPedido({ ...antes, ...m }).cobrado,
          pagamento: m.pagamento,
          ...(m.agendadoPara !== undefined && { agendadoPara: m.agendadoPara }), // cliente vê o horário novo
        });
      commit(b).then(() => sincronizar(antes.id));
      conferirPotes({ ...antes, ...m }, antes.id);
    },
    [commit, conferirPotes, sincronizar],
  );

  const lote = useCallback(
    (ops: Op[]) => {
      const { db } = fb();
      const b = writeBatch(db);
      for (const o of ops) {
        if (o.apagar) b.delete(doc(db, o.caminho));
        else b.set(doc(db, o.caminho), o.dados!, { merge: true });
      }
      commit(b);
    },
    [commit],
  );

  const carregando = prontas < COLECOES || !dados.premissas;

  // Baixa de potes: todo pedido da janela cuja chave mudou (novo, aceito, editado, cancelado, encomenda que chegou
  // no dia) vai pra transação. Pega também o que foi lançado offline ou em outro aparelho. Pedido apagado e
  // pedido de antes da janela: quem mexe nele chama a baixa depois de salvar (removerPedido, mudarStatus, editarPedido).
  useEffect(() => {
    const { estoque, pedidos, baixas } = dados;
    if (carregando || pendentes || !estoque || !navigator.onLine) return;
    const hoje = diaLocal();
    const feitas = new Map(baixas.map((b) => [b.id, b.chave]));
    for (const p of pedidos) if (p.dia >= estoque.desde && (feitas.get(p.id) ?? "") !== chave(p, hoje)) sincronizar(p.id);
  }, [dados, carregando, pendentes, sincronizar]);
  const valor = useMemo<Store>(
    () => ({ ...dados, pedidos, premissas: dados.premissas!, carregando, erro, salvarPedido, removerPedido, mudarStatus, editarPedido, lote, aviso, avisar, alerta, fecharAlerta, carregarDesde, historico }),
    [dados, pedidos, carregando, erro, salvarPedido, removerPedido, mudarStatus, editarPedido, lote, aviso, avisar, alerta, fecharAlerta, carregarDesde, historico],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx)!;

// config/loja ao vivo (só as telas que mexem com o site usam). Sem documento = fechada.
export function useLoja() {
  const [loja, setLoja] = useState<Loja | null>(null);
  useEffect(() => onSnapshot(doc(fb().db, "config", "loja"), (s) => setLoja((s.data() as Loja | undefined) ?? { modo: "fechada", horarios: {} })), []);
  return loja;
}

export function useUsuario() {
  const [u, setU] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(fb().auth, setU), []);
  return u; // undefined = ainda verificando
}
