import { describe, expect, it } from "vitest";
import { SefazFora, buscarNota, paraTexto } from "./sefaz";

const CHAVE = "25150145543915032547650030000299991670048446";

// Portal falso: sessão por cookie, redireciona e no fim responde a nota ou a tela de erro.
function portal(fim: (cookie: string) => Response) {
  const chamadas: { url: string; cookie: string; metodo: string }[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    const cookie = (init.headers as Record<string, string>).cookie;
    chamadas.push({ url, cookie, metodo: init.method ?? "GET" });
    if (url.includes("AcessarFuncao")) return new Response("", { status: 302, headers: { location: "../fis/x.jsp", "set-cookie": "JSESSIONID=abc; Path=/atf" } });
    if (url.endsWith("/fis/x.jsp")) return new Response("ok");
    if (url.includes("ConsultarNFCE")) return new Response("form");
    return fim(cookie);
  }) as typeof fetch;
  return { buscar, chamadas };
}

describe("SEFAZ-PB", () => {
  it("guarda o cookie da sessão e devolve o texto da nota", async () => {
    const html = new TextEncoder().encode("<html><script>x()</script><table><tr><td>LING CALAB PERDIGAO</td><td>Qtde.: 0,514</td></tr></table></html>");
    const { buscar, chamadas } = portal((cookie) => new Response(cookie.includes("JSESSIONID=abc") ? html : "sem sessão"));
    expect(await buscarNota(CHAVE, buscar)).toBe("LING CALAB PERDIGAO | Qtde.: 0,514");
    const post = chamadas.at(-1)!;
    expect(post.metodo).toBe("POST");
    expect(post.cookie).toBe("JSESSIONID=abc");
  });

  it("chave que a SEFAZ não tem: null", async () => {
    const { buscar } = portal(() => new Response("", { status: 302, headers: { location: "../seg/TratamentoErro.jsp?codigo=13&jsp=/fis/x.jsp" } }));
    const comErro = (async (url: string, init: RequestInit) => (url.includes("TratamentoErro") ? new Response("erro") : buscar(url, init))) as typeof fetch;
    expect(await buscarNota(CHAVE, comErro)).toBeNull();
  });

  it("outro erro ou portal fora do ar: SefazFora", async () => {
    const { buscar } = portal(() => new Response("", { status: 302, headers: { location: "../seg/TratamentoErro.jsp?codigo=27" } }));
    const comErro = (async (url: string, init: RequestInit) => (url.includes("TratamentoErro") ? new Response("erro") : buscar(url, init))) as typeof fetch;
    await expect(buscarNota(CHAVE, comErro)).rejects.toBeInstanceOf(SefazFora);
    await expect(buscarNota(CHAVE, (() => Promise.reject(new Error("timeout"))) as typeof fetch)).rejects.toBeInstanceOf(SefazFora);
    const { buscar: b500 } = portal(() => new Response("", { status: 500 }));
    await expect(buscarNota(CHAVE, b500)).rejects.toThrow("500");
  });

  it("texto: sem script, uma linha por bloco, entidades decodificadas", () => {
    expect(paraTexto("<style>a{}</style><div>P&nbsp;&amp;&#231;</div><p>  b  </p>")).toBe("P &ç\nb");
  });
});
