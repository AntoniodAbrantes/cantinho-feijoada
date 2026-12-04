// Foto da nota no navegador: reduz antes de enviar e procura o QR na própria foto.
import jsQR from "jsqr";
import { chaveDoTexto } from "./nota";

// 2576 px no lado maior é o máximo que a leitura aproveita; acima disso só pesa no 4G.
const LADO = 2576;

function desenhar(fonte: CanvasImageSource, w: number, h: number, lado: number) {
  const k = Math.min(1, lado / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(fonte, 0, 0, c.width, c.height);
  return { c, ctx };
}

// Chave do QR na imagem, ou null. Tenta reduzida (rápido) e grande (QR pequeno na foto).
export function chaveDoQr(fonte: CanvasImageSource, w: number, h: number, lados = [1200, 2400]) {
  for (const lado of lados) {
    const { c, ctx } = desenhar(fonte, w, h, lado);
    const qr = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
    const chave = qr && chaveDoTexto(qr.data);
    if (chave) return chave;
  }
  return null;
}

type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> };
const Nativo = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
let nativo: Detector | null | undefined;

// Chave do QR no vídeo da câmera. Leitor nativo (Android) quando tem; senão jsQR só no quadrado
// do meio, onde fica a moldura, em resolução cheia: o QR da NFC-e é denso e some se reduzir o quadro todo.
export async function chaveDoVideo(v: HTMLVideoElement) {
  if (nativo === undefined) nativo = Nativo ? new Nativo({ formats: ["qr_code"] }) : null;
  if (nativo) {
    try {
      for (const qr of await nativo.detect(v)) {
        const chave = chaveDoTexto(qr.rawValue);
        if (chave) return chave;
      }
      return null;
    } catch {
      nativo = null; // detector que falha uma vez não ajuda; segue no jsQR
    }
  }
  const lado = Math.min(v.videoWidth, v.videoHeight);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(lado, 1080);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, c.width, c.height);
  const qr = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
  return qr && chaveDoTexto(qr.data);
}

const base64 = (blob: Blob) =>
  new Promise<string>((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok((r.result as string).split(",")[1]);
    r.onerror = () => falha(r.error);
    r.readAsDataURL(blob);
  });

// Foto → chave do QR (se achar) e a imagem reduzida em JPEG, pronta pra enviar.
export async function prepararFoto(arquivo: File) {
  const img = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  try {
    const chave = chaveDoQr(img, img.width, img.height);
    const { c } = desenhar(img, img.width, img.height, LADO);
    const blob = await new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error("foto"))), "image/jpeg", 0.85));
    return { chave, arquivo: { tipo: "image/jpeg" as const, base64: await base64(blob) }, previa: URL.createObjectURL(blob) };
  } finally {
    img.close();
  }
}

export const prepararPdf = async (arquivo: File) => ({ tipo: "application/pdf" as const, base64: await base64(arquivo) });
