import { createMcpHandler } from "mcp-handler";
import { nivelDoToken, registrarFerramentas, type Quem } from "@/lib/servidor/mcp";

export const runtime = "nodejs";

// Servidor MCP pro Claude. Token no header (Authorization: Bearer …) ou na URL (/api/mcp/<token>),
// porque o conector personalizado do Claude só aceita URL. MCP_TOKEN só lê; MCP_TOKEN_ESCRITA lê e escreve.
async function handler(req: Request, { params }: { params: Promise<{ token?: string[] }> }) {
  const doHeader = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const daUrl = (await params).token;
  const token = doHeader ?? (daUrl?.length === 1 ? daUrl[0] : undefined);
  const nivel = nivelDoToken(token);
  if (!nivel) return Response.json({ erro: "Token inválido." }, { status: 401 });

  const quem: Quem = {
    via: doHeader ? "header" : "url",
    ip: req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "",
    agente: req.headers.get("user-agent")?.slice(0, 200) ?? "",
  };
  return createMcpHandler((server) => registrarFerramentas(server, quem, nivel), {
    serverInfo: { name: "cantinho", version: "1.0.0" },
    instructions: `Dados do Cantinho da Feijoada. Valores em reais, datas aaaa-mm-dd no fuso de Fortaleza.${nivel === "escrita" ? " Antes de qualquer escrita, confirme com o dono." : " Este acesso é só de leitura."}`,
  })(req);
}

export { handler as GET, handler as POST, handler as DELETE };
