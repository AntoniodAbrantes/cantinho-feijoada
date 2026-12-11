"use client";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { calcPedido } from "@/lib/calc";
import { WHATSAPP_TEXTO, INSTAGRAM } from "@/lib/contato";
import { brl, dataBr, horaLocal } from "@/lib/format";
import { textoHorario } from "@/lib/loja";
import { mascaraTelefone } from "@/lib/site";
import { useStore } from "@/lib/store";
import type { Pedido } from "@/lib/types";
import type { Via } from "@/components/imprimir";

const CANAL = { whatsapp: "WhatsApp", ifood: "iFood", food99: "99Food", site: "Site" } as const;
const PAGAMENTO: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito", ifood_online: "Online iFood", food99_online: "Online 99Food" };

// Bobina de 58 mm: o driver da POS-58 aceita página de até 48 mm de largura (mais larga cai no papel de 210 mm, encolhida e centralizada). Na impressão só o cupom aparece, em preto puro.
// O Chrome não aceita "size: … auto": cada via ganha a sua página com a altura medida (ver medirPaginas).
const CSS = `
@page { size: 48mm 200mm; margin: 0; }
.cupom { width: 44mm; padding: 2mm; box-sizing: content-box; background: #fff; color: #000; font: 12px/1.3 Arial, Helvetica, sans-serif; overflow-wrap: anywhere; }
.cupom * { color: #000; background: none; box-shadow: none; }
.cupom b, .cupom h1, .cupom h2 { font-weight: 700; }
.cupom .logo { display: block; width: 36mm; height: auto; margin: 0 auto 1mm; image-rendering: pixelated; filter: grayscale(100%) contrast(200%); }
.cupom h1 { font-size: 14px; text-align: center; margin: 0; }
.cupom h2 { font-size: 13px; margin: 0; }
.cupom .c { text-align: center; }
.cupom .tr { border-top: 1px dashed #000; margin: 2mm 0; }
.cupom .l { display: flex; align-items: flex-end; gap: 1mm; }
.cupom .l > :first-child { min-width: 0; }
.cupom .l > .pt { flex: 1; min-width: 2mm; border-bottom: 1px dotted #000; margin-bottom: 3px; }
.cupom .l > :last-child { white-space: nowrap; }
.cupom .p { font-size: 10px; }
.cupom .g { font-size: 22px; font-weight: 700; text-align: center; }
.cupom .total { font-size: 15px; font-weight: 700; }
.cupom .fim { height: 15mm; }
.cupom + .cupom { break-before: page; }
@media screen { .folhas { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 16px; } }
@media print {
  html, body { background: #fff !important; min-height: 0 !important; }
  /* Some tudo que não é o cupom (avisos flutuantes do sistema), sem tirar o cupom do fluxo: a quebra entre vias continua valendo. */
  body *:not(:has(.folhas)):not(.folhas):not(.folhas *) { display: none !important; }
}
`;

export default function Pagina() {
  return (
    <Suspense>
      <Cupons />
    </Suspense>
  );
}

function Cupons() {
  const { id } = useParams<{ id: string }>();
  const via = (useSearchParams().get("via") ?? "entrega") as Via;
  const { pedidos, carregando } = useStore();
  const p = pedidos.find((x) => x.id === id);
  const impresso = useRef(false);

  useEffect(() => {
    if (!p || impresso.current) return;
    impresso.current = true;
    const fechar = () => window.close();
    window.addEventListener("afterprint", fechar);
    // Sem esperar a logo, o cupom sai sem ela. Logo que falhou não trava a impressão.
    const logos = [...document.querySelectorAll<HTMLImageElement>(".cupom img")].map((i) => i.decode().catch(() => {}));
    Promise.all(logos).then(() =>
      requestAnimationFrame(() => {
        medirPaginas();
        window.print();
      }),
    );
    return () => window.removeEventListener("afterprint", fechar);
  }, [p]);

  if (!p) return <p className="p-4 text-creme-2">{carregando ? "Carregando pedido…" : "Pedido não encontrado."}</p>;
  return (
    <>
      <style>{CSS}</style>
      <div className="folhas">
        {via !== "entrega" && <Cupom p={p} cozinha />}
        {via !== "cozinha" && <Cupom p={p} />}
      </div>
    </>
  );
}

// Uma página do tamanho exato de cada via: a impressora corta no fim do cupom, sem papel em branco.
function medirPaginas() {
  const mm = (px: number) => Math.ceil((px * 25.4) / 96) + 1;
  const css = [...document.querySelectorAll<HTMLElement>(".cupom")].map((el, i) => {
    el.style.setProperty("page", `via${i}`);
    return `@page via${i} { size: 48mm ${mm(el.offsetHeight)}mm; margin: 0; }`;
  });
  const tag = document.getElementById("paginas") ?? document.body.appendChild(Object.assign(document.createElement("style"), { id: "paginas" }));
  tag.textContent = css.join("\n");
}

function Cupom({ p, cozinha }: { p: Pedido; cozinha?: boolean }) {
  const t = calcPedido(p);
  const e = p.endereco;
  const troco = p.pagamento === "dinheiro" && p.trocoPara ? p.trocoPara - t.cobrado : 0;
  return (
    <div className="cupom">
      {/* eslint-disable-next-line @next/next/no-img-element -- PNG 1 bit pra térmica, sem otimização */}
      <img src="/logo-cupom.png" alt="" width={300} height={300} className="logo" />
      <h1>CANTINHO DA FEIJOADA</h1>
      <p className="c">WhatsApp {WHATSAPP_TEXTO}</p>
      <div className="tr" />
      <p className="c p"><b>{cozinha ? "VIA DA COZINHA" : "VIA DE ENTREGA"}</b></p>
      <p className="g">Nº {p.numero ?? p.id.slice(-4).toUpperCase()}</p>
      <p className="c">{dataBr(p.dia)} · {horaLocal(p.criadoEm)}</p>
      <p className="c"><b>{CANAL[p.canal].toUpperCase()}</b></p>
      {p.agendadoPara && <p className="c"><b>Entrega: {textoHorario(p.agendadoPara)}</b></p>}
      {(p.cliente || p.bairro) && (
        <>
          <div className="tr" />
          {p.cliente && <p><b>{p.cliente}</b></p>}
          {!cozinha && (
            <>
              {p.telefone && <p>{mascaraTelefone(p.telefone)}</p>}
              {e ? (
                <>
                  <p>{e.rua}, {e.numero}{e.complemento && ` · ${e.complemento}`}</p>
                  <p>{e.bairro}{e.cidade && ` · ${e.cidade}`}{e.cep && ` · CEP ${e.cep.replace(/(\d{5})(\d{3})/, "$1-$2")}`}</p>
                  {e.referencia && <p>Ref.: {e.referencia}</p>}
                </>
              ) : (
                p.bairro && <p>{p.bairro}</p>
              )}
            </>
          )}
        </>
      )}
      <div className="tr" />
      {p.itens.map((i) => (
        <div key={`${i.produtoId}${i.brinde ? "-presente" : ""}`}>
          {cozinha ? (
            <p><b>{i.qtd}x {i.nome}</b></p>
          ) : (
            <p className="l">
              <span>{i.qtd}x {i.nome}</span>
              <span className="pt" />
              <span>{brl(i.qtd * i.preco)}</span>
            </p>
          )}
          {i.brinde && <p className="p">presente da fidelidade</p>}
        </div>
      ))}
      {!cozinha && (
        <>
          <div className="tr" />
          <Linha r="Subtotal" v={brl(t.bruto)} />
          <Linha r="Taxa de entrega" v={brl(p.taxaEntrega)} />
          {t.desconto > 0 && <Linha r="Desconto" v={`-${brl(t.desconto)}`} />}
          <p className="l total"><span>TOTAL</span><span className="pt" /><span>{brl(t.cobrado)}</span></p>
          <p>Pagamento: {PAGAMENTO[p.pagamento]}</p>
          {!!p.trocoPara && p.pagamento === "dinheiro" && <p>Troco para {brl(p.trocoPara)}{troco > 0 && ` · levar ${brl(troco)}`}</p>}
        </>
      )}
      {p.obs && (
        <>
          <div className="tr" />
          <p><b>Obs.:</b> {p.obs}</p>
        </>
      )}
      {!cozinha && (
        <>
          <div className="tr" />
          <p className="c">Obrigado pela preferência!</p>
          <p className="c">@{INSTAGRAM}</p>
        </>
      )}
      <div className="fim" />
    </div>
  );
}

const Linha = ({ r, v }: { r: string; v: string }) => (
  <p className="l"><span>{r}</span><span className="pt" /><span>{v}</span></p>
);
