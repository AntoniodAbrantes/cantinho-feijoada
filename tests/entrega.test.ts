// Rota da taxa de entrega contra o emulador: npm run test:regras
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

process.env.NEXT_PUBLIC_EMULADOR = "1";
const host = process.env.FIRESTORE_EMULATOR_HOST;
let POST: (r: Request) => Promise<Response>;
let LIMITE: number;

const pedir = (corpo: string, ip: string) => POST(new Request("http://localhost/api/entrega", { method: "POST", headers: { "x-forwarded-for": ip }, body: corpo }));
const pino = JSON.stringify({ lat: -7.12, lng: -34.85 });

beforeAll(async () => {
  if (!host) throw new Error("Rode com o emulador: npm run test:regras");
  ({ POST } = await import("@/app/api/entrega/route"));
  ({ LIMITE_ENTREGA_HORA: LIMITE } = await import("@/lib/servidor/entrega"));
});

beforeEach(async () => {
  await fetch(`http://${host}/emulator/v1/projects/demo-cantinho/databases/(default)/documents`, { method: "DELETE" });
});

describe("taxa de entrega", () => {
  it("corpo grande ou inválido é recusado sem contar no limite", async () => {
    expect((await pedir(JSON.stringify({ lat: -7.12, lng: -34.85, x: "a".repeat(200) }), "10.1.0.1")).status).toBe(413);
    expect((await pedir("nada", "10.1.0.1")).status).toBe(400);
    expect((await pedir(JSON.stringify({ lat: "x", lng: 1 }), "10.1.0.1")).status).toBe(400);
  });

  it(`passa de ${60} consultas por hora no mesmo IP: 429; outro IP segue`, async () => {
    // Sem ENTREGA_ORIGEM no teste, a rota responde 503 depois de contar: é o que interessa aqui.
    for (let i = 0; i < LIMITE; i++) expect((await pedir(pino, "10.1.0.2")).status).toBe(503);
    expect((await pedir(pino, "10.1.0.2")).status).toBe(429);
    expect((await pedir(pino, "10.1.0.3")).status).toBe(503);
  });
});
