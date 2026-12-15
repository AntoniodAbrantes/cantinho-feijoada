// Roda com o emulador: npm run test:regras
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

let env: RulesTestEnvironment;
const pedido = { canal: "whatsapp", status: "feito", itens: [] };
const espelho = { canal: "site", status: "novo", numero: 3, itens: [{ nome: "Feijoada individual", qtd: 1 }], obs: "", criadoEm: 1, dia: "2026-12-12" };

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cantinho", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
afterAll(() => env.cleanup());

const dono = () => env.authenticatedContext("antonio", { dono: true }).firestore();
const outro = () => env.authenticatedContext("intruso", { email: "x@y.com" }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();
const cozinha = () => env.authenticatedContext("cozinha", { cozinha: true }).firestore();

describe("regras", () => {
  it("dono lê e escreve", async () => {
    await assertSucceeds(setDoc(doc(dono(), "produtos/x"), { nome: "x" }));
    await assertSucceeds(getDoc(doc(dono(), "produtos/x")));
    await assertSucceeds(setDoc(doc(dono(), "pedidos/p1"), pedido));
    await assertSucceeds(deleteDoc(doc(dono(), "pedidos/p1")));
  });

  it("sem login não lê nem escreve", async () => {
    await assertFails(getDoc(doc(anonimo(), "produtos/x")));
    await assertFails(setDoc(doc(anonimo(), "compras/c"), { valor: 1 }));
  });

  it("outra conta logada não lê nem escreve", async () => {
    await assertFails(getDoc(doc(outro(), "config/premissas")));
    await assertFails(setDoc(doc(outro(), "pedidos/p2"), pedido));
  });

  it("aceita canal site e os status novos", async () => {
    await assertSucceeds(setDoc(doc(dono(), "pedidos/s1"), { ...pedido, canal: "site", status: "novo" }));
    await assertSucceeds(setDoc(doc(dono(), "pedidos/s1"), { ...pedido, canal: "site", status: "saiu" }));
  });

  it("rastreio: qualquer um lê pelo token, ninguém lista nem escreve sem ser dono", async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), "rastreio/tokenlongo"), { status: "novo" }));
    await assertSucceeds(getDoc(doc(anonimo(), "rastreio/tokenlongo")));
    await assertFails(getDocs(collection(anonimo(), "rastreio")));
    await assertFails(setDoc(doc(anonimo(), "rastreio/tokenlongo"), { status: "entregue" }));
    await assertFails(setDoc(doc(outro(), "rastreio/outro"), { status: "novo" }));
    await assertSucceeds(setDoc(doc(dono(), "rastreio/tokenlongo"), { status: "feito" }, { merge: true }));
  });

  it("site público não escreve pedido nem lê limites e contador", async () => {
    await assertFails(setDoc(doc(anonimo(), "pedidos/falso"), { ...pedido, canal: "site", status: "novo" }));
    await assertFails(getDoc(doc(anonimo(), "pedidos/s1")));
    await assertFails(getDoc(doc(anonimo(), "limites/ip-x")));
    await assertFails(getDoc(doc(anonimo(), "config/contador")));
  });

  it("cozinha só lê o espelho, nunca os pedidos", async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), "pedidos/k1"), { ...pedido, dia: "2026-12-12", telefone: "83900000000" });
      await setDoc(doc(c.firestore(), "cozinha/k1"), espelho);
    });
    await assertFails(getDocs(collection(cozinha(), "pedidos")));
    await assertFails(getDoc(doc(cozinha(), "pedidos/k1")));
    await assertSucceeds(getDocs(query(collection(cozinha(), "cozinha"), where("dia", "==", "2026-12-12"))));
    await assertSucceeds(getDoc(doc(cozinha(), "cozinha/k1")));
    await assertFails(setDoc(doc(cozinha(), "cozinha/k1"), { ...espelho, status: "saiu" }));
    await assertFails(deleteDoc(doc(cozinha(), "cozinha/k1")));
    await assertFails(setDoc(doc(cozinha(), "pedidos/k1"), { ...pedido, status: "saiu" }));
    await assertFails(getDoc(doc(cozinha(), "config/premissas")));
    await assertFails(getDoc(doc(cozinha(), "produtos/x")));
  });

  it("espelho da cozinha: dono grava só os campos da cozinha; ninguém de fora lê", async () => {
    await assertSucceeds(setDoc(doc(dono(), "cozinha/k2"), espelho));
    await assertSucceeds(getDoc(doc(dono(), "cozinha/k2")));
    await assertFails(setDoc(doc(dono(), "cozinha/k3"), { ...espelho, telefone: "83900000000" }));
    await assertFails(setDoc(doc(dono(), "cozinha/k3"), { ...espelho, cliente: "Fulano" }));
    await assertFails(getDoc(doc(anonimo(), "cozinha/k2")));
    await assertFails(getDoc(doc(outro(), "cozinha/k2")));
    await assertFails(setDoc(doc(outro(), "cozinha/k4"), espelho));
    await assertSucceeds(deleteDoc(doc(dono(), "cozinha/k2")));
  });

  it("mcp_logs: só o servidor grava; o dono só lê", async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), "mcp_logs/l1"), { ferramenta: "atualizar_preco" }));
    await assertSucceeds(getDoc(doc(dono(), "mcp_logs/l1")));
    await assertFails(setDoc(doc(dono(), "mcp_logs/l1"), { ferramenta: "apagado" }));
    await assertFails(updateDoc(doc(dono(), "mcp_logs/l1"), { ferramenta: "apagado" }));
    await assertFails(deleteDoc(doc(dono(), "mcp_logs/l1")));
    await assertFails(setDoc(doc(dono(), "mcp_logs/l2"), { ferramenta: "falso" }));
    await assertFails(getDoc(doc(anonimo(), "mcp_logs/l1")));
    await assertFails(getDoc(doc(cozinha(), "mcp_logs/l1")));
  });

  it("fechamentos: só o dono lê e escreve", async () => {
    const f = { tipo: "dia", de: "2026-12-12", ate: "2026-12-12", informado: { pix: 1000 }, fechadoEm: null };
    await assertSucceeds(setDoc(doc(dono(), "fechamentos/dia-2026-12-12"), f));
    await assertSucceeds(getDoc(doc(dono(), "fechamentos/dia-2026-12-12")));
    await assertSucceeds(deleteDoc(doc(dono(), "fechamentos/dia-2026-12-12")));
    await assertFails(getDoc(doc(cozinha(), "fechamentos/dia-2026-12-12")));
    await assertFails(setDoc(doc(cozinha(), "fechamentos/dia-2026-12-13"), f));
    await assertFails(getDoc(doc(anonimo(), "fechamentos/dia-2026-12-12")));
    await assertFails(setDoc(doc(outro(), "fechamentos/dia-2026-12-13"), f));
  });

  it("pedido inválido é recusado", async () => {
    await assertFails(setDoc(doc(dono(), "pedidos/p3"), { ...pedido, canal: "balcao" }));
    await assertFails(setDoc(doc(dono(), "pedidos/p4"), { ...pedido, status: "sumiu" }));
  });

  it("nota só cria: a mesma nota não entra duas vezes", async () => {
    await assertSucceeds(setDoc(doc(dono(), "notas/chave1"), { total: 100 }));
    await assertFails(setDoc(doc(dono(), "notas/chave1"), { total: 100 }));
    await assertFails(setDoc(doc(anonimo(), "notas/chave2"), { total: 100 }));
    await assertSucceeds(deleteDoc(doc(dono(), "notas/chave1")));
    await assertSucceeds(setDoc(doc(dono(), "notas/chave1"), { total: 100 }));
  });
});
