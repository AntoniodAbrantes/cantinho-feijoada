// Leitura da nota pelo Claude: texto da página da SEFAZ, foto ou PDF → dados da nota.
// Só no servidor: a ANTHROPIC_API_KEY nunca vai pro celular.
import Anthropic from "@anthropic-ai/sdk";
import type { NotaLida } from "../nota";
import { Recusa } from "./pedido";

export const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type Arquivo = { tipo: (typeof TIPOS)[number]; base64: string };
// Nota comprida: até 3 fotos, em ordem.
export type Conteudo = { texto: string } | { arquivos: Arquivo[] };

const texto = (descricao: string) => ({ type: "string", description: descricao });
const talvez = (tipo: string, descricao: string) => ({ type: [tipo, "null"], description: descricao });
const centavos = (descricao: string) => ({ type: "integer", description: `${descricao}, em centavos (R$ 12,34 = 1234)` });
const objeto = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

const ESQUEMA = objeto({
  chave: talvez("string", "Chave de acesso de 44 dígitos, só números, se aparecer"),
  data: talvez("string", "Data de emissão, aaaa-mm-dd"),
  mercado: talvez("string", "Nome do estabelecimento"),
  cnpj: talvez("string", "CNPJ do estabelecimento, só números"),
  pagamento: talvez("string", "Forma de pagamento como escrita na nota"),
  total: talvez("integer", "Valor pago, já com descontos, em centavos (R$ 12,34 = 1234)"),
  desconto: centavos("Desconto da nota que não está em nenhum item; 0 se não houver ou se for só a soma dos descontos dos itens"),
  itens: {
    type: "array",
    items: objeto({
      nome: texto("Descrição do produto exatamente como na nota, com as abreviações"),
      qtd: { type: "number", description: "Quantidade; em itens por peso, o peso em kg com as casas decimais da nota" },
      unidade: { type: "string", enum: ["kg", "un"], description: "kg quando a unidade da nota é KG; un nos outros casos" },
      preco: centavos("Valor unitário (por kg nos itens por peso)"),
      valor: centavos("Valor total do item, antes do desconto do item"),
      desconto: centavos("Desconto do próprio item; 0 se não houver"),
    }),
  },
  legivel: { type: "boolean", description: "true só se todos os itens e o total foram lidos com certeza" },
  observacao: texto("O que não deu pra ler e por quê (linha cortada, borrada, dobra); vazio se nada"),
});

const SISTEMA = `Você transcreve notas fiscais de compra de mercado (NFC-e da Paraíba) para o controle de custos de uma pequena cozinha de feijoada. O custo da produção depende destes números, então copie exatamente o que está escrito na nota.

Nunca estime, complete, arredonde ou corrija um valor. Um campo que não aparece ou não dá pra ler com certeza fica null. Um item que não dá pra ler inteiro fica de fora da lista e é citado em observacao, com legivel = false. Uma nota faltando item é corrigida pelo dono; um valor inventado vira custo errado sem ninguém ver.

Cada linha de produto da nota é um item, na ordem da nota, mesmo que o mesmo produto apareça várias vezes (bandejas de carne com pesos diferentes são itens separados).`;

let cliente: Anthropic | null = null;

export async function lerNota(conteudo: Conteudo): Promise<NotaLida> {
  cliente ??= new Anthropic({ timeout: 120_000, maxRetries: 1 });
  const blocos: Anthropic.Beta.BetaContentBlockParam[] =
    "texto" in conteudo
      ? [{ type: "text", text: `Página da nota no portal da SEFAZ:\n\n${conteudo.texto}` }]
      : conteudo.arquivos.map((a) =>
          a.tipo === "application/pdf"
            ? { type: "document", source: { type: "base64", media_type: a.tipo, data: a.base64 } }
            : { type: "image", source: { type: "base64", media_type: a.tipo, data: a.base64 } },
        );
  const pedido = "arquivos" in conteudo && conteudo.arquivos.length > 1 ? "As fotos são partes da mesma nota, de cima pra baixo; a linha que aparece em duas fotos conta uma vez só. Transcreva esta nota." : "Transcreva esta nota.";
  const r = await cliente.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system: SISTEMA,
    // Se o modelo recusar por engano, a API tenta outro modelo na mesma chamada.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA } },
    messages: [{ role: "user", content: [...blocos, { type: "text", text: pedido }] }],
  });
  if (r.stop_reason === "refusal") throw new Recusa(422, "Não consegui ler essa nota. Tenta outra foto.");
  if (r.stop_reason === "max_tokens") throw new Recusa(422, "A nota é grande demais pra ler de uma vez.");
  const json = r.content.find((b) => b.type === "text")?.text;
  if (!json) throw new Error("leitura sem resposta");
  return JSON.parse(json) as NotaLida;
}
