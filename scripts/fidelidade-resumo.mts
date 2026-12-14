// Monta o resumo do cartão de selos (fidelidade/{telefone}.selos, nome e bairro) a partir de todos os pedidos.
// Rodar uma vez antes de publicar a versão que lê o resumo; pode rodar de novo (refaz do zero, mantém os ajustes).
// Uso: npm run fidelidade:resumo   (produção, precisa de GOOGLE_APPLICATION_CREDENTIALS)
import { resumoDosPedidos } from "../src/lib/fidelidade";
import type { Pedido } from "../src/lib/types";
import { db } from "./admin.mts";

const pedidos = (await db.collection("pedidos").get()).docs.map((d) => ({ ...(d.data() as Pedido), id: d.id }));
const resumo = resumoDosPedidos(pedidos);
// Telefone que tinha resumo e não tem mais pedido que conte: zera os selos (os ajustes ficam).
const antigos = (await db.collection("fidelidade").get()).docs.filter((d) => d.get("selos") && !resumo.has(d.id)).map((d) => d.id);

const ops = [
  ...[...resumo].map(([tel, r]) => (b: FirebaseFirestore.WriteBatch) => b.set(db.doc(`fidelidade/${tel}`), { selos: r.selos, nome: r.nome, bairro: r.bairro }, { mergeFields: ["selos", "nome", "bairro"] })),
  ...antigos.map((tel) => (b: FirebaseFirestore.WriteBatch) => b.set(db.doc(`fidelidade/${tel}`), { selos: {} }, { mergeFields: ["selos"] })),
];
for (let i = 0; i < ops.length; i += 400) {
  const b = db.batch();
  for (const op of ops.slice(i, i + 400)) op(b);
  await b.commit();
}
console.log(`Resumo de selos: ${resumo.size} clientes a partir de ${pedidos.length} pedidos; ${antigos.length} zerados.`);
