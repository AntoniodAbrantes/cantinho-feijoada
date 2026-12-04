// Consulta pública da NFC-e no portal da SEFAZ-PB: a mesma que o QR abre no celular, sem captcha.
// O portal guarda a consulta na sessão: precisa do cookie entre os três passos.
const BASE = "https://www4.sefaz.pb.gov.br/atf";
const NAO_ACHOU = "13"; // "Nenhum registro satisfaz a pesquisa."

export class SefazFora extends Error {}

type Buscar = typeof fetch;

// fetch seguindo redirecionamento à mão, para guardar o cookie de cada resposta.
async function pedir(buscar: Buscar, cookies: Map<string, string>, url: string, init: RequestInit = {}) {
  for (let i = 0; i < 6; i++) {
    const r = await buscar(url, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { ...init.headers, "user-agent": "Mozilla/5.0", cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
    });
    for (const c of r.headers.getSetCookie()) {
      const [par] = c.split(";");
      const i = par.indexOf("=");
      cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
    const destino = r.headers.get("location");
    if (r.status < 300 || r.status >= 400 || !destino) return { url, r };
    url = new URL(destino, url).toString();
    init = { headers: init.headers }; // depois do redirecionamento é GET
  }
  throw new SefazFora("SEFAZ redirecionou demais.");
}

// Texto da página da nota, ou null se a SEFAZ não tem essa chave.
export async function buscarNota(chave: string, buscar: Buscar = fetch): Promise<string | null> {
  const cookies = new Map<string, string>();
  const p = encodeURIComponent(`${chave}|2|1|1|`);
  try {
    await pedir(buscar, cookies, `${BASE}/seg/SEGf_AcessarFuncao.jsp?cdFuncao=FIS_1410&p=${p}`);
    await pedir(buscar, cookies, `${BASE}/fis/FISf_ConsultarNFCE.do?limparSessao=true&p=${p}`);
    const { url, r } = await pedir(buscar, cookies, `${BASE}/fis/FISf_ExibirNFCE.do`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", referer: `${BASE}/fis/FISf_ConsultarNFCE.do` },
      body: new URLSearchParams({ edtID: chave, hidAcao: "consultar", hidHistorico: "-1" }).toString(),
    });
    if (!r.ok) throw new SefazFora(`SEFAZ respondeu ${r.status}.`);
    const erro = new URL(url).pathname.endsWith("TratamentoErro.jsp") ? new URL(url).searchParams.get("codigo") : null;
    if (erro === NAO_ACHOU) return null;
    if (erro) throw new SefazFora(`SEFAZ deu o erro ${erro}.`);
    return paraTexto(new TextDecoder("latin1").decode(await r.arrayBuffer()));
  } catch (e) {
    if (e instanceof SefazFora) throw e;
    const causa = (e as Error).cause as { code?: string } | undefined;
    throw new SefazFora(`SEFAZ fora do ar: ${(e as Error).message}${causa?.code ? ` (${causa.code})` : ""}`);
  }
}

// HTML → texto com uma linha por bloco: menos tokens pra leitura e nada de script.
export function paraTexto(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(tr|div|p|li|h\d|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").replace(/^[\s|]+|[\s|]+$/g, ""))
    .filter(Boolean)
    .join("\n")
    .slice(0, 60_000);
}
