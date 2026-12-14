"use client";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithCustomToken } from "firebase/auth";
import { collection, connectFirestoreEmulator, getFirestore, onSnapshot, query, where } from "firebase/firestore";
import { config, emulador } from "@/lib/firebase-config";
import { diaLocal, horaLocal } from "@/lib/format";
import type { PedidoCozinha } from "@/lib/cozinha";
import type { Canal, StatusPedido } from "@/lib/types";

type Pedido = PedidoCozinha & { id: string };

// TV da cozinha: só leitura, pedidos do dia ao vivo (espelho em cozinha/{id}, sem dados do cliente). Fica ligada o dia todo, sem ninguém mexer.
const COLUNAS: { titulo: string; status: StatusPedido; recentesPrimeiro?: boolean }[] = [
  { titulo: "Novo", status: "novo" },
  { titulo: "Preparando", status: "feito" },
  { titulo: "Pronto / Saiu", status: "saiu", recentesPrimeiro: true },
];
const CANAL: Record<Canal, { t: string; cor: string }> = {
  site: { t: "Site", cor: "bg-site" },
  whatsapp: { t: "WhatsApp", cor: "bg-zap" },
  ifood: { t: "iFood", cor: "bg-ifood" },
  food99: { t: "99", cor: "bg-food99" },
};
const AMARELO_MIN = 20;
const VERMELHO_MIN = 35;
// A mais alta do alarme do sistema. Criada no primeiro uso (só no navegador).
let audio: HTMLAudioElement | null = null;
const sirene = () => (audio ??= new Audio("/sons/sirene.wav"));

// App próprio: o login da TV não se mistura com o do dono se abrir no mesmo navegador. Sem cache offline.
function app() {
  const existente = getApps().find((a) => a.name === "cozinha");
  if (existente) return { db: getFirestore(existente), auth: getAuth(existente) };
  const a = initializeApp(config, "cozinha");
  const db = getFirestore(a);
  const auth = getAuth(a);
  if (emulador) {
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  }
  return { db, auth };
}

// Encomenda conta a partir do horário marcado; o resto, de quando chegou.
const referencia = (p: Pedido) => p.agendadoPara ?? p.criadoEm;

export function Cozinha({ token }: { token: string }) {
  const [logado, setLogado] = useState(false);
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [conectado, setConectado] = useState<boolean | null>(null); // null = ainda não falou com o servidor
  const [online, setOnline] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());
  const [piscando, setPiscando] = useState<string[]>([]);
  const [som, setSom] = useState(false);
  const vistos = useRef<Set<string> | null>(null); // null = primeira leitura: o que já estava lá não toca
  const hoje = diaLocal(agora);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 5_000);
    const rede = () => setOnline(navigator.onLine);
    rede();
    window.addEventListener("online", rede);
    window.addEventListener("offline", rede);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", rede);
      window.removeEventListener("offline", rede);
    };
  }, []);

  // Login falhou (rede caiu bem na hora): recarrega a página, que traz um token novo.
  useEffect(() => {
    signInWithCustomToken(app().auth, token).then(
      () => setLogado(true),
      () => setTimeout(() => location.reload(), 30_000),
    );
  }, [token]);

  // Rede caída não derruba a consulta (o Firebase reconecta sozinho); erro derruba, então assina de novo.
  useEffect(() => {
    if (!logado) return;
    let espera: ReturnType<typeof setTimeout>;
    const parar = onSnapshot(
      query(collection(app().db, "cozinha"), where("dia", "==", hoje)),
      { includeMetadataChanges: true },
      (s) => {
        setConectado((c) => (s.metadata.fromCache ? (c === null ? null : false) : true));
        const lista = s.docs.map((d) => ({ ...(d.data() as Omit<Pedido, "id">), id: d.id }));
        setPedidos(lista);
        const antes = vistos.current;
        vistos.current = new Set([...(antes ?? []), ...lista.map((p) => p.id)]);
        const chegaram = antes ? lista.filter((p) => !antes.has(p.id)).map((p) => p.id) : [];
        if (chegaram.length) {
          const a = sirene();
          a.currentTime = 0;
          a.play().catch(() => setSom(false));
          setPiscando((x) => [...x, ...chegaram]);
          setTimeout(() => setPiscando((x) => x.filter((id) => !chegaram.includes(id))), 6_000);
        }
      },
      () => {
        setConectado(false);
        espera = setTimeout(() => setTentativa((n) => n + 1), 10_000);
      },
    );
    return () => {
      parar();
      clearTimeout(espera);
    };
  }, [logado, hoje, tentativa]);

  // Tela sempre acesa (o navegador solta a trava quando a aba some; pede de novo ao voltar e no toque que liga o som).
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let trava: WakeLockSentinel | null = null;
    let vivo = true;
    const pedir = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (t) => {
          if (vivo) trava = t;
          else t.release();
        },
        () => {},
      );
    };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", pedir);
      trava?.release();
    };
  }, [som]);

  // O navegador só deixa tocar depois de um toque: qualquer clique ou tecla (controle da TV) libera.
  useEffect(() => {
    if (som) return;
    const ativar = () => {
      const a = sirene();
      a.muted = true;
      a.play().then(
        () => {
          a.pause();
          a.currentTime = 0;
          a.muted = false;
          setSom(true);
        },
        () => {},
      );
    };
    document.addEventListener("click", ativar);
    document.addEventListener("keydown", ativar);
    return () => {
      document.removeEventListener("click", ativar);
      document.removeEventListener("keydown", ativar);
    };
  }, [som]);

  const semConexao = conectado === false || (conectado !== null && !online);

  return (
    <main className="flex h-dvh flex-col gap-6 overflow-hidden p-8">
      <header className="flex items-center gap-6">
        <Image src="/marca/cantinho-selo.svg" alt="Cantinho da Feijoada" width={112} height={112} priority className="size-28" />
        <h1 className="font-display text-6xl uppercase">Cozinha</h1>
        {semConexao && (
          <p role="alert" className="animate-brilho rounded-[var(--radius-card)] bg-prejuizo px-6 py-3 font-display text-4xl uppercase text-carvao">
            Sem conexão
          </p>
        )}
        {!som && (
          <button className="rounded-[var(--radius-ctl)] border-2 border-linha px-5 py-3 text-2xl font-semibold text-creme-3">Ativar som</button>
        )}
        <p className="num ml-auto font-display text-[9rem] leading-none text-milho">{horaLocal(agora)}</p>
      </header>

      {pedidos === null ? (
        <p className="m-auto text-4xl text-creme-3">Carregando pedidos…</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-3 gap-6">
          {COLUNAS.map((c) => (
            <Coluna
              key={c.status}
              titulo={c.titulo}
              lista={pedidos.filter((p) => p.status === c.status).sort((a, b) => (c.recentesPrimeiro ? referencia(b) - referencia(a) : referencia(a) - referencia(b)))}
              agora={agora}
              piscando={piscando}
            />
          ))}
        </div>
      )}
    </main>
  );
}

// Coluna cheia vira compacta: mede antes de pintar a tela, então ninguém vê o card cortado piscar.
function Coluna({ titulo, lista, agora, piscando }: { titulo: string; lista: Pedido[]; agora: number; piscando: string[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const [compacto, setCompacto] = useState(false);
  const conteudo = lista.map((p) => `${p.id}${p.itens.length}${p.obs}${p.agendadoPara}`).join();
  useLayoutEffect(() => setCompacto(false), [conteudo]); // mudou o que está na coluna: mede de novo do tamanho normal
  useLayoutEffect(() => {
    const ul = ref.current;
    if (ul && !compacto && ul.scrollHeight > ul.clientHeight) setCompacto(true);
  }, [compacto, conteudo]);
  return (
    <section className="flex min-h-0 flex-col gap-4">
      <h2 className="flex items-baseline justify-between border-b-4 border-linha pb-2 font-display text-5xl uppercase">
        {titulo}
        <span className="num text-milho">{lista.length}</span>
      </h2>
      <ul ref={ref} className={`flex min-h-0 flex-col overflow-hidden ${compacto ? "gap-2" : "gap-4"}`}>
        {lista.map((p) => (
          <li key={p.id}>
            <Cartao p={p} agora={agora} pisca={piscando.includes(p.id)} compacto={compacto} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cartao({ p, agora, pisca, compacto }: { p: Pedido; agora: number; pisca: boolean; compacto: boolean }) {
  const min = Math.floor((agora - referencia(p)) / 60_000);
  // Encomenda só conta depois do horário; pedido recém-chegado pode dar −1 com o relógio da TV atrasado.
  const correndo = p.status !== "saiu" && (min >= 0 || !p.agendadoPara);
  const cor = !correndo || min < AMARELO_MIN ? "bg-brasa" : min < VERMELHO_MIN ? "bg-milho text-carvao" : "bg-prejuizo text-carvao";
  const canal = CANAL[p.canal];
  const t = compacto
    ? { card: "gap-1.5 p-3", num: "text-4xl", canal: "px-3 text-lg", min: "text-3xl", encomenda: "px-3 py-1 text-2xl", itens: "text-2xl", obs: "px-3 py-1 text-xl" }
    : { card: "gap-3 p-5", num: "text-6xl", canal: "px-4 py-1 text-2xl", min: "text-5xl", encomenda: "px-4 py-2 text-4xl", itens: "text-4xl", obs: "px-4 py-2 text-3xl" };
  return (
    <article className={`flex flex-col rounded-[var(--radius-card)] ${t.card} ${cor} ${pisca ? "animate-alerta" : ""}`}>
      <header className="flex items-center gap-4">
        <span className={`font-display leading-none ${t.num}`}>Nº {p.numero ?? p.id.slice(-4).toUpperCase()}</span>
        <span className={`rounded-full font-bold text-carvao ${t.canal} ${canal.cor}`}>{canal.t}</span>
        {correndo && <span className={`num ml-auto font-display leading-none ${t.min}`}>{Math.max(0, min)} min</span>}
      </header>
      {p.agendadoPara && (
        <p className={`rounded-[var(--radius-ctl)] bg-carvao font-display uppercase text-milho ${t.encomenda}`}>Encomenda · {horaLocal(p.agendadoPara)}</p>
      )}
      <ul className={`flex flex-col font-semibold leading-tight ${t.itens}`}>
        {p.itens.map((i, n) => (
          <li key={n}>
            {i.qtd}× {i.nome}
          </li>
        ))}
      </ul>
      {p.obs && <p className={`rounded-[var(--radius-ctl)] bg-carvao text-creme ${t.obs}`}>Obs.: {p.obs}</p>}
      {!compacto && <p className="text-2xl opacity-75">chegou {horaLocal(p.criadoEm)}</p>}
    </article>
  );
}
