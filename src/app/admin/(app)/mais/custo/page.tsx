"use client";
import Link from "next/link";
import { useState } from "react";
import { custoPorcao, lucroCanal, precoMinimo } from "@/lib/calc";
import { bpFmt, brl, dataBr, diaLocal, kg, pctFmt } from "@/lib/format";
import { producaoDoDia } from "@/lib/pedido";
import { opsProduto } from "@/lib/produto";
import { useStore } from "@/lib/store";
import type { Premissas, Produto } from "@/lib/types";
import { Botao, Dinheiro, Esqueleto, Estimativa, EtiquetaCanal, Painel, Rotulo, Vazio, cx } from "@/components/ui";
import { Valor } from "@/components/campos";
import { Titulo } from "@/components/voltar";

export default function CustoPreco() {
  const { produtos, producoes, premissas, carregando } = useStore();
  if (carregando) return <Esqueleto className="h-96" />;
  const prod = producaoDoDia(producoes, diaLocal(), premissas);
  if (!prod) return <Vazio titulo="Falta a produção" texto="Lança a nota da produção pra calcular o custo do kg." acao={<Link href="/admin/mais/producoes"><Botao variante="principal">Lançar produção</Botao></Link>} />;

  const tamanhos = produtos.filter((p) => p.categoria === "feijoada" && (p.ativoWhatsapp || p.ativoIfood));
  return (
    <div className="flex flex-col gap-6">
      <Titulo acao={<Link href="/admin/mais/precificacao" className="font-semibold text-milho underline underline-offset-4">Planilha</Link>}>Custo e preço</Titulo>
      <section>
        <Rotulo>Custo do kg de feijoada</Rotulo>
        <Dinheiro valor={Math.round(prod.custoKg)} className="font-display text-[56px] leading-none text-milho" />
        <p className="mt-1 text-creme-2">
          Produção de {dataBr(prod.producao.data)}: {brl(prod.custo)} ÷ {kg(prod.producao.rendimentoG)} {prod.producao.rendimentoEstimativa && <Estimativa texto="rendimento" />}
        </p>
        <p className="mt-1 text-sm text-creme-3">
          Margem desejada {bpFmt(premissas.margemDesejadaBp.valor)} · iFood {bpFmt(premissas.ifoodComissaoBp.valor)} + {bpFmt(premissas.ifoodOnlineBp.valor)} · mão de obra {brl(premissas.maoDeObraKg.valor)}/kg
          {premissas.maoDeObraKg.estimativa && " (estimativa)"}
        </p>
      </section>
      {tamanhos.map((p) => (
        <Tamanho key={p.id} p={p} custoKg={prod.custoKg} premissas={premissas} />
      ))}
    </div>
  );
}

function Tamanho({ p, custoKg, premissas }: { p: Produto; custoKg: number; premissas: Premissas }) {
  const { lote, avisar } = useStore();
  const [sim, setSim] = useState({ whatsapp: p.precoWhatsapp, ifood: p.precoIfood });
  const c = custoPorcao(p, custoKg, premissas.maoDeObraKg.valor);
  const mudou = sim.whatsapp !== p.precoWhatsapp || sim.ifood !== p.precoIfood;
  // 99Food usa o preço do iFood: aparece junto, sem campo próprio.
  const canais = (["whatsapp", "ifood", "food99"] as const).filter((k) => (k === "whatsapp" ? p.ativoWhatsapp : p.ativoIfood));
  const n = canais.length;

  const salvar = () => {
    lote(opsProduto(p, { ...p, precoWhatsapp: sim.whatsapp, precoIfood: sim.ifood }));
    avisar(`Preço de ${p.nome} salvo. Vale pros próximos pedidos.`, () => lote(opsProduto({ ...p, precoWhatsapp: sim.whatsapp, precoIfood: sim.ifood }, p)));
  };

  return (
    <Painel className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-2xl uppercase">{p.curto}</h2>
        <p className="text-creme-2">
          Custa <span className="font-semibold text-creme">{brl(c.total)}</span>: {brl(c.comida)} de comida ({kg(p.pesoFeijoadaG)}) + {brl(c.embalagem)} de embalagem + {brl(c.maoDeObra)} de mão de obra
        </p>
        {p.estimativas.includes("embalagem") && (
          <span className="mt-1 inline-block">
            <Estimativa texto="embalagem" />
          </span>
        )}
      </div>
      {/* Preços numa linha só: a 99Food usa o do iFood, então são dois campos pra três canais. */}
      <div className={cx("grid gap-3", p.ativoWhatsapp && p.ativoIfood && "grid-cols-2")}>
        {p.ativoWhatsapp && <Valor rotulo="Preço WhatsApp e site" valor={sim.whatsapp} onChange={(whatsapp) => setSim({ ...sim, whatsapp })} />}
        {p.ativoIfood && <Valor rotulo="Preço iFood e 99" valor={sim.ifood} onChange={(ifood) => setSim({ ...sim, ifood })} />}
      </div>
      <div className={cx("grid gap-4", n > 1 && "divide-x divide-linha", n === 2 && "grid-cols-2", n === 3 && "grid-cols-3 gap-3")}>
        {canais.map((k, i) => {
          const preco = k === "food99" ? sim.ifood : sim[k];
          const r = lucroCanal(preco, c.total, k, premissas);
          const min = precoMinimo(c.total, k, premissas);
          return (
            <div key={k} className={cx("flex min-w-0 flex-col gap-2", n > 1 && i > 0 && (n === 3 ? "pl-3" : "pl-4"), n > 1 && i < n - 1 && (n === 3 ? "pr-3" : "pr-4"))}>
              <EtiquetaCanal canal={k} curta={n === 3} />
              {k !== "whatsapp" && <Item rotulo="Taxas">{brl(r.taxas)}</Item>}
              <Item rotulo="Lucro">
                <Dinheiro valor={r.lucro} sinal className={cx("font-display", n === 3 ? "text-xl" : "text-2xl")} />
              </Item>
              <Item rotulo="Margem">{pctFmt(r.margem, 1)}</Item>
              <Item rotulo="Fica com a família">{brl(r.lucro + c.maoDeObra)}</Item>
              <Item rotulo="Preço mínimo">
                <span className={preco < min ? "text-prejuizo" : ""}>{brl(min)}</span>
              </Item>
            </div>
          );
        })}
      </div>
      {mudou && (
        <div className="flex gap-3">
          <Botao variante="fantasma" onClick={() => setSim({ whatsapp: p.precoWhatsapp, ifood: p.precoIfood })}>
            Voltar
          </Botao>
          <Botao variante="principal" onClick={salvar} className="flex-1">
            Salvar preço
          </Botao>
        </div>
      )}
    </Painel>
  );
}

const Item = ({ rotulo, children }: { rotulo: string; children: React.ReactNode }) => (
  <div>
    <span className="block text-sm text-creme-3">{rotulo}</span>
    <span className="num font-semibold">{children}</span>
  </div>
);
