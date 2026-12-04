import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTVerifyGetKey } from "jose";
import { Recusa } from "./pedido";

// Login do Firebase feito à mão com jose, como o App Check: o verificador do firebase-admin quebra na Vercel.
const CHAVES = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));

// Só a conta com a marca "dono" (posta por `npm run usuario`) passa.
export async function conferirDono(authorization: string | null, projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!, chaves: JWTVerifyGetKey = CHAVES) {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new Recusa(401, "Entre de novo no sistema.");
  try {
    // Emulador assina sem chave: em dev só lê o token.
    const payload =
      process.env.NEXT_PUBLIC_EMULADOR === "1"
        ? decodeJwt(token)
        : (await jwtVerify(token, chaves, { algorithms: ["RS256"], issuer: `https://securetoken.google.com/${projectId}`, audience: projectId })).payload;
    if (payload.dono !== true) throw new Error("sem a marca de dono");
  } catch {
    throw new Recusa(403, "Só o dono lança nota.");
  }
}
