"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { diaLocal, fimDeSemana } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { TipoFechamento } from "@/lib/types";
import { Chips, Esqueleto } from "@/components/ui";
import { Titulo } from "@/components/voltar";
import { AbaDia } from "./dia";
import { AbaFds } from "./fds";
import { AbaMes } from "./mes";

export default function Pagina() {
  return (
    <Suspense>
      <Fechamento />
    </Suspense>
  );
}

// ?aba=dia&dia=aaaa-mm-dd · ?aba=fds&fds=<sexta> · ?aba=mes&mes=aaaa-mm. Sem nada: o dia de hoje.
function Fechamento() {
  const { carregando } = useStore();
  const router = useRouter();
  const q = useSearchParams();
  const hoje = diaLocal();
  const aba = (q.get("aba") as TipoFechamento | null) ?? "dia";
  return (
    <div className="flex flex-col gap-6">
      <Titulo voltar="/admin/mais">Fechamento</Titulo>
      <Chips
        rotulo="Fechamento de"
        valor={aba}
        onChange={(a) => router.replace(`/admin/mais/fechamento?aba=${a}`)}
        opcoes={[{ v: "dia", t: "Dia" }, { v: "fds", t: "Fim de semana" }, { v: "mes", t: "Mês" }]}
      />
      {carregando ? (
        <Esqueleto className="h-96" />
      ) : aba === "fds" ? (
        <AbaFds sexta={fimDeSemana(q.get("fds") ?? hoje)} />
      ) : aba === "mes" ? (
        <AbaMes mes={q.get("mes") ?? hoje.slice(0, 7)} />
      ) : (
        <AbaDia dia={q.get("dia") ?? hoje} />
      )}
    </div>
  );
}
