import { LIMITE_ENTREGA_HORA, calcularEntrega } from "@/lib/servidor/entrega";
import { Recusa, hash, limitarPorHora } from "@/lib/servidor/pedido";

export const runtime = "nodejs";

// Taxa pro pino do cliente, pra mostrar no checkout. Na hora do pedido, /api/pedido calcula de novo.
// Só a taxa: a distância ajudaria a descobrir onde fica a cozinha.
export async function POST(req: Request) {
  try {
    const texto = await req.text();
    if (texto.length > 200) throw new Recusa(413, "Posição grande demais.");
    let b: { lat?: unknown; lng?: unknown } | null = null;
    try {
      b = JSON.parse(texto);
    } catch {}
    if (!b || typeof b.lat !== "number" || typeof b.lng !== "number") throw new Recusa(400, "Posição inválida.");
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "desconhecido";
    await limitarPorHora(`entrega-${hash(ip)}`, LIMITE_ENTREGA_HORA, "Muita consulta de entrega daqui. Tenta de novo daqui a pouco.");
    const c = await calcularEntrega({ lat: b.lat, lng: b.lng });
    if (!c) throw new Recusa(503, "A taxa por distância não está ligada.");
    return Response.json({ taxa: c.taxa });
  } catch (e) {
    if (e instanceof Recusa) return Response.json({ erro: e.message }, { status: e.status });
    console.error("entrega falhou", e);
    return Response.json({ erro: "Deu um erro do nosso lado." }, { status: 500 });
  }
}
