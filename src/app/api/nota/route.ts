import { chaveDoTexto, chaveValida, conferirNota, infoChave, type Leitura, type NotaLida } from "@/lib/nota";
import { conferirDono } from "@/lib/servidor/dono";
import { TIPOS, lerNota, type Arquivo } from "@/lib/servidor/leitor";
import { Recusa } from "@/lib/servidor/pedido";
import { SefazFora, buscarNota } from "@/lib/servidor/sefaz";

export const runtime = "nodejs";
export const maxDuration = 300;

// Lê a nota sem salvar nada: a tela de revisão confere e o dono salva.
// Com chave da Paraíba, os dados vêm da SEFAZ; sem chave ou com a SEFAZ fora, da foto.
// Foto que já bate com o total dispensa a SEFAZ; SEFAZ que não bate perde para a foto que bate.
export async function POST(req: Request) {
  const inicio = Date.now();
  const tempo = (etapa: string) => console.info(`nota ${etapa} ${Date.now() - inicio}ms`);
  try {
    await conferirDono(req.headers.get("authorization"));
    const texto = await req.text();
    if (texto.length > 4_000_000) throw new Recusa(413, "Arquivo grande demais. Tira a foto de novo.");
    const corpo = lerCorpo(texto);

    let chave = corpo.chave ? chaveDoTexto(corpo.chave) : null;
    if (corpo.chave && !chave) throw new Recusa(400, "Essa chave não confere. Confere os números ou manda a foto.");
    const arquivos = corpo.arquivos;
    let foto: NotaLida | null = null;
    if (!chave && arquivos) {
      foto = await lerNota({ arquivos });
      tempo(`foto lida (${foto.itens.length} itens)`);
      chave = foto.chave && chaveValida(foto.chave) ? foto.chave : null; // dígito lido errado não passa
    }

    let aviso = "";
    if (foto && bate(foto)) return Response.json({ origem: "foto", chave, nota: foto } satisfies Leitura);
    if (chave && infoChave(chave).uf === "25") {
      try {
        const pagina = await buscarNota(chave);
        tempo(pagina ? "sefaz achou" : "sefaz não tem");
        if (pagina) {
          const nota = await lerNota({ texto: pagina });
          tempo(`sefaz lida (${nota.itens.length} itens)`);
          if (bate(nota) || !arquivos) return Response.json({ origem: "sefaz", chave, nota } satisfies Leitura);
          if (!foto) {
            foto = await lerNota({ arquivos });
            tempo(`foto lida (${foto.itens.length} itens)`);
          }
          if (!bate(foto) && diferenca(nota) <= diferenca(foto)) return Response.json({ origem: "sefaz", chave, nota } satisfies Leitura);
          console.warn(`sefaz com ${nota.itens.length} itens não bate; ficou a foto com ${foto.itens.length}`);
          return Response.json({ origem: "foto", chave, nota: foto, aviso: "A SEFAZ veio incompleta." } satisfies Leitura);
        }
        aviso = "A SEFAZ ainda não tem essa nota.";
      } catch (e) {
        if (!(e instanceof SefazFora)) throw e;
        console.warn("sefaz", e.message);
        aviso = "A SEFAZ não respondeu.";
      }
    } else if (chave) aviso = "Nota de fora da Paraíba.";

    // QR achado na foto, mas a SEFAZ falhou: a foto veio junto, lê ela.
    if (!foto && arquivos) {
      foto = await lerNota({ arquivos });
      tempo(`foto lida (${foto.itens.length} itens)`);
    }
    if (!foto) throw new Recusa(404, `${aviso} Manda a foto da nota.`);
    return Response.json({ origem: "foto", chave, nota: foto, aviso } satisfies Leitura);
  } catch (e) {
    if (e instanceof Recusa) return Response.json({ erro: e.message }, { status: e.status });
    console.error(`leitura da nota falhou em ${Date.now() - inicio}ms`, e);
    return Response.json({ erro: "Não deu pra ler a nota agora. Tenta de novo." }, { status: 500 });
  }
}

// Distância entre a soma dos itens e o total da nota, em centavos (sem total, infinita).
const diferenca = (n: NotaLida) => (n.total === null ? Infinity : Math.abs(conferirNota(n.itens, n.total, n.desconto).diferenca));
const bate = (n: NotaLida) => diferenca(n) <= 1;

function lerCorpo(texto: string): { chave?: string; arquivos?: Arquivo[] } {
  let c: { chave?: unknown; arquivos?: unknown };
  try {
    c = JSON.parse(texto);
  } catch {
    throw new Recusa(400, "Envio em formato inválido.");
  }
  const chave = typeof c.chave === "string" && c.chave.length < 2000 ? c.chave : undefined;
  let arquivos: Arquivo[] | undefined;
  if (Array.isArray(c.arquivos) && c.arquivos.length >= 1 && c.arquivos.length <= 3) {
    const lidos = c.arquivos.map((a: { tipo?: unknown; base64?: unknown }) => {
      const tipo = TIPOS.find((t) => t === a?.tipo);
      return tipo && typeof a.base64 === "string" && a.base64.length > 0 ? { tipo, base64: a.base64 } : null;
    });
    if (lidos.every((a) => a !== null)) arquivos = lidos;
  }
  if (!chave && !arquivos) throw new Recusa(400, "Manda a chave, a foto ou o PDF da nota.");
  return { chave, arquivos };
}
