import { timingSafeEqual } from "node:crypto";
import { importPKCS8, SignJWT, UnsecuredJWT } from "jose";

// Tela da cozinha na TV: sem login, só com a chave na URL (/cozinha?k=…), guardada em COZINHA_TOKEN.
export function chaveConfere(k: unknown, certa = process.env.COZINHA_TOKEN) {
  if (!certa || typeof k !== "string") return false;
  const a = Buffer.from(k);
  const b = Buffer.from(certa);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Login próprio da TV com a marca "cozinha": as regras só deixam ela ler pedidos, nada mais.
// Token feito à mão com jose: o firebase-admin/auth quebra todas as rotas na Vercel (require de ESM no jwks-rsa).
const AUD = "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";
export async function tokenCozinha() {
  const corpo = { uid: "cozinha", claims: { cozinha: true } };
  if (process.env.NEXT_PUBLIC_EMULADOR === "1") return new UnsecuredJWT(corpo).setAudience(AUD).setIssuedAt().setExpirationTime("1h").encode();
  const conta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT!) as { client_email: string; private_key: string };
  return new SignJWT(corpo)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(conta.client_email)
    .setSubject(conta.client_email)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(conta.private_key, "RS256"));
}
