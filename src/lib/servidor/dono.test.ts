import { describe, expect, it } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { conferirDono } from "./dono";

// Token no formato do login do Firebase, assinado com uma chave de teste.
async function cenario() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const chaves = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
  const token = async (claims: Record<string, unknown>, o: { projeto?: string; exp?: string } = {}) =>
    `Bearer ${await new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(`https://securetoken.google.com/${o.projeto ?? "cantinho"}`)
      .setAudience(o.projeto ?? "cantinho")
      .setSubject("antonio")
      .setIssuedAt()
      .setExpirationTime(o.exp ?? "1h")
      .sign(privateKey)}`;
  return { chaves, token };
}

describe("login do dono", () => {
  it("aceita o dono", async () => {
    const { chaves, token } = await cenario();
    await expect(conferirDono(await token({ dono: true }), "cantinho", chaves)).resolves.toBeUndefined();
  });

  it("recusa sem token, sem a marca, outro projeto, vencido e outra chave", async () => {
    const { chaves, token } = await cenario();
    await expect(conferirDono(null, "cantinho", chaves)).rejects.toMatchObject({ status: 401 });
    await expect(conferirDono(await token({}), "cantinho", chaves)).rejects.toMatchObject({ status: 403 });
    await expect(conferirDono(await token({ dono: "true" }), "cantinho", chaves)).rejects.toMatchObject({ status: 403 });
    await expect(conferirDono(await token({ dono: true }, { projeto: "outro" }), "cantinho", chaves)).rejects.toMatchObject({ status: 403 });
    await expect(conferirDono(await token({ dono: true }, { exp: "-1m" }), "cantinho", chaves)).rejects.toMatchObject({ status: 403 });
    const outra = await cenario();
    await expect(conferirDono(await outra.token({ dono: true }), "cantinho", chaves)).rejects.toMatchObject({ status: 403 });
  });
});
