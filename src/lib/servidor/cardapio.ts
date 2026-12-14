import { adminDb } from "./admin";
import { entregaSite } from "./entrega";
import { diaLocal, fimDeSemana } from "../format";
import { horariosAgenda, lojaAberta } from "../loja";
import { panela } from "../pedido";
import { cardapioSite, combinarEstoques, type DadosSite, type EstoqueFds } from "../site";
import { TEMPO_PADRAO } from "../tempo";
import type { Loja, Pedido, Premissas, Producao, Produto, TempoEntrega } from "../types";

const FECHADA: Loja = { modo: "fechada", horarios: {} };
const lista = <T>(s: FirebaseFirestore.QuerySnapshot) => s.docs.map((d) => ({ ...d.data(), id: d.id }) as T);

// Tudo o que o site precisa para mostrar o cardápio e conferir o pedido, lido direto do sistema.
export async function carregarSite(agora = Date.now()): Promise<DadosSite> {
  const db = adminDb();
  const hoje = diaLocal(agora);
  const loja = await db.doc("config/loja").get().then((s) => (s.data() as Loja | undefined) ?? FECHADA);
  const aberta = lojaAberta(loja, agora);
  // Cada fim de semana que dá pra pedir (hoje, se aberta, e os dias com horário pra agendar) tem o seu estoque.
  const dias = [...(aberta ? [hoje] : []), ...horariosAgenda(loja, agora).map((h) => h.dia)];
  const fdss = [...new Set((dias.length ? dias : [hoje]).map(fimDeSemana))];
  const [produtos, premissas, producoes, porFds, tempo] = await Promise.all([
    db.collection("produtos").get().then((s) => lista<Produto>(s)),
    db.doc("config/premissas").get().then((s) => s.data() as Premissas),
    db.collection("producoes").orderBy("data", "desc").limit(10).get().then((s) => lista<Producao>(s)),
    Promise.all(fdss.map((fds) => db.collection("pedidos").where("fimDeSemana", "==", fds).get().then((s) => lista<Pedido>(s)))),
    db.doc("config/tempo").get().then((s) => (s.data() as TempoEntrega | undefined) ?? TEMPO_PADRAO),
  ]);
  // Pedido novo, ainda não aceito, já reserva feijoada: não dá pra vender a mesma panela duas vezes.
  const estoques: EstoqueFds[] = fdss.map((fds, i) => {
    const ativos = porFds[i].filter((p) => p.status !== "cancelado");
    const restaG = panela(producoes, ativos, premissas, fds, () => true)?.resta ?? 0;
    return { fds, itens: cardapioSite(produtos, ativos, restaG), restaG };
  });
  return {
    ...combinarEstoques(estoques),
    estoques,
    taxaEntrega: premissas.taxaEntrega.valor,
    entrega: entregaSite(),
    loja,
    aberta,
    tempo,
  };
}
