import { describe, expect, it } from "vitest";
import { nivelDoToken } from "./mcp";

describe("token do MCP", () => {
  it("leitura e escrita são tokens diferentes", () => {
    expect(nivelDoToken("ler", "ler", "escrever")).toBe("leitura");
    expect(nivelDoToken("escrever", "ler", "escrever")).toBe("escrita");
    expect(nivelDoToken("outro", "ler", "escrever")).toBeNull();
    expect(nivelDoToken(undefined, "ler", "escrever")).toBeNull();
  });
  it("sem token de escrita, ou igual ao de leitura, ninguém escreve", () => {
    expect(nivelDoToken("ler", "ler", undefined)).toBe("leitura");
    expect(nivelDoToken("ler", "ler", "ler")).toBe("leitura");
    expect(nivelDoToken("qualquer", undefined, undefined)).toBeNull();
  });
});
