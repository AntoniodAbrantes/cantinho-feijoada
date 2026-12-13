import { timingSafeEqual } from "node:crypto";
import { adminAuth } from "./admin";

// Tela da cozinha na TV: sem login, só com a chave na URL (/cozinha?k=…), guardada em COZINHA_TOKEN.
export function chaveConfere(k: unknown, certa = process.env.COZINHA_TOKEN) {
  if (!certa || typeof k !== "string") return false;
  const a = Buffer.from(k);
  const b = Buffer.from(certa);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Login próprio da TV com a marca "cozinha": as regras só deixam ela ler pedidos, nada mais.
export const tokenCozinha = () => adminAuth().createCustomToken("cozinha", { cozinha: true });
