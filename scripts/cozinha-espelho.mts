// Preenche o espelho da TV (cozinha/{pedidoId}) com os pedidos que já existem. Pode rodar de novo:
// regrava todos e apaga espelho de pedido que não existe mais.
// Uso: npm run cozinha:espelho   (produção, precisa de GOOGLE_APPLICATION_CREDENTIALS)
import { espelhoCozinha } from "../src/lib/cozinha";
import type { Pedido } from "../src/lib/types";
import { db } from "./admin.mts";

const pedidos = (await db.collection("pedidos").get()).docs;
const ids = new Set(pedidos.map((d) => d.id));
const orfaos = (await db.collection("cozinha").get()).docs.filter((d) => !ids.has(d.id));

// Lote do Firestore: até 500 operações.
const ops = [
  ...pedidos.map((d) => (b: FirebaseFirestore.WriteBatch) => b.set(db.doc(`cozinha/${d.id}`), espelhoCozinha(d.data() as Pedido))),
  ...orfaos.map((d) => (b: FirebaseFirestore.WriteBatch) => b.delete(d.ref)),
];
for (let i = 0; i < ops.length; i += 400) {
  const b = db.batch();
  for (const op of ops.slice(i, i + 400)) op(b);
  await b.commit();
}
console.log(`Espelho da cozinha: ${pedidos.length} pedidos gravados, ${orfaos.length} órfãos apagados.`);
