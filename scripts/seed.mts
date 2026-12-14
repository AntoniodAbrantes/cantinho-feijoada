// Carrega os dados iniciais. Pode rodar de novo: só cria o que não existe, nunca sobrescreve.
// Uso: npm run seed            (produção, precisa de GOOGLE_APPLICATION_CREDENTIALS)
//      npm run seed:emulador   (emulador, com pedidos de exemplo)
import { FieldValue } from "firebase-admin/firestore";
import * as seed from "../src/data/seed";
import { exemplos } from "../src/data/exemplos";
import { baixaEstoque } from "../src/lib/calc";
import { conta } from "../src/lib/types";
import { espelhoCozinha } from "../src/lib/cozinha";
import { db, noEmulador } from "./admin.mts";

const comExemplos = process.argv.includes("--exemplos");
if (comExemplos && !noEmulador) throw new Error("Pedidos de exemplo só no emulador.");

let criados = 0;
let pulados = 0;
async function criar(caminho: string, dados: object) {
  try {
    await db.doc(caminho).create(dados);
    criados++;
  } catch (e) {
    if ((e as { code?: number }).code !== 6) throw e; // 6 = ALREADY_EXISTS
    pulados++;
  }
}
const semId = (x: { id: string }) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "id"));

await criar("config/premissas", seed.premissas);
await criar("config/loja", seed.loja);
for (const p of seed.produtos) await criar(`produtos/${p.id}`, semId(p));
// Produtos de antes do site: ganham "ativoSite" do seed, uma vez (não mexe se já foi definido).
for (const p of seed.produtos) {
  const ref = db.doc(`produtos/${p.id}`);
  if ((await ref.get()).get("ativoSite") === undefined) await ref.update({ ativoSite: p.ativoSite });
}
for (const p of seed.producoes) await criar(`producoes/${p.id}`, semId(p));
for (const c of seed.compras) await criar(`compras/${c.id}`, semId(c));
for (const c of seed.cenarios) await criar(`cenarios/${c.id}`, semId(c));

// Compra de 26/11: só lança se a soma dos itens bate com a nota e não existe compra com a mesma data e total.
{
  const c = seed.compra26nov;
  const dif = seed.diferencaNota(c);
  if (dif) {
    console.error(`Compra de ${c.data} não lançada: os itens somam R$ ${((c.valor - dif) / 100).toFixed(2)}, a nota dá R$ ${(c.valor / 100).toFixed(2)} (diferença de R$ ${(dif / 100).toFixed(2)}).`);
    process.exitCode = 1;
  } else if (!(await db.collection("compras").where("data", "==", c.data).where("valor", "==", c.valor).limit(1).get()).empty) {
    console.log(`Compra de ${c.data} (R$ ${(c.valor / 100).toFixed(2)}) já existe: não duplicou.`);
    pulados++;
  } else await criar(`compras/${c.id}`, semId(c));
}

if (comExemplos && (await db.collection("pedidos").limit(1).get()).empty) {
  for (const p of exemplos()) {
    const b = db.batch();
    b.create(db.doc(`pedidos/${p.id}`), semId(p));
    b.create(db.doc(`cozinha/${p.id}`), espelhoCozinha(p));
    if (conta(p.status)) for (const [id, q] of Object.entries(baixaEstoque(p.itens))) b.update(db.doc(`produtos/${id}`), { estoque: FieldValue.increment(-q) });
    await b.commit();
    criados++;
  }
}

console.log(`Pronto: ${criados} criados, ${pulados} já existiam.`);
