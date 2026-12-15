// Passa os fechamentos antigos (fechamentos/{aaaa-mm-dd}, só do dia) pro formato novo (fechamentos/dia-aaaa-mm-dd).
// O que foi digitado vira o "informado"; o dia volta aberto, pra fechar de novo na tela (a foto das contas é feita lá).
// Pode rodar de novo: só mexe nos ids antigos. Uso: npm run fechamento:migrar   (produção)
import { db } from "./admin.mts";

type Antigo = {
  apps?: Partial<Record<"ifood" | "food99", { bruto: number; marketing: number }>>;
  diretos?: Partial<Record<"site" | "whatsapp", { pix: number; dinheiro: number; debito: number; credito: number }>>;
};

const antigos = (await db.collection("fechamentos").get()).docs.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.id));
for (const d of antigos) {
  const a = d.data() as Antigo;
  const diretos = Object.values(a.diretos ?? {});
  const soma = (k: "pix" | "dinheiro" | "debito" | "credito") => (diretos.length ? diretos.reduce((s, x) => s + (x[k] ?? 0), 0) : null);
  const maq = diretos.length ? (soma("debito") ?? 0) + (soma("credito") ?? 0) : null;
  const informado = {
    ifood: a.apps?.ifood?.bruto ?? null,
    food99: a.apps?.food99?.bruto ?? null,
    marketing99: null, // o marketing antigo era por pedido; continua o que foi lançado nos pedidos
    maquininha: maq,
    pix: soma("pix"),
    dinheiro: soma("dinheiro"),
  };
  const b = db.batch();
  b.set(db.doc(`fechamentos/dia-${d.id}`), { tipo: "dia", de: d.id, ate: d.id, informado, fechadoEm: null, fechadoPor: null, chave: null, itens: null, snapshot: null, estimativa: false });
  b.delete(d.ref);
  await b.commit();
  console.log(`${d.id} → dia-${d.id}`, JSON.stringify(informado));
}
console.log(`Fechamentos migrados: ${antigos.length}.`);
