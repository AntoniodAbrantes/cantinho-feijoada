// Rendimento chutado: o custo do kg e o "esgotou" do site dependem do peso de verdade.
export function AvisoPesar() {
  return (
    <p role="status" className="rounded-[var(--radius-ctl)] border-2 border-milho px-4 py-3 font-semibold text-milho">
      Pese a panela pronta e põe o rendimento de verdade. O custo do kg e o estoque do site dependem dele.
    </p>
  );
}
