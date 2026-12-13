import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chaveConfere, tokenCozinha } from "@/lib/servidor/cozinha";
import { Cozinha } from "./cozinha";

export const metadata: Metadata = { title: "Cozinha · Cantinho", robots: { index: false, follow: false } };

// Sem a chave certa, a rota nem existe.
export default async function Pagina({ searchParams }: { searchParams: Promise<{ k?: string | string[] }> }) {
  const { k } = await searchParams;
  if (!chaveConfere(k)) notFound();
  return <Cozinha token={await tokenCozinha()} />;
}
