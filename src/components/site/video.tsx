"use client";
import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";

// Vídeo curto, mudo e em loop (public/videos/<nome>.webm|.mp4|.jpg). Sem fonte no HTML: até ligar, só o poster.
// Abertura (prioridade) liga logo; os outros, quando chegam perto da tela. Economia de dados ou menos movimento: só o poster.
export function VideoLoop({ nome, alt, prioridade }: { nome: string; alt: string; prioridade?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ligado, setLigado] = useState(false);
  const poster = `/videos/${nome}.jpg`;
  if (prioridade) preload(poster, { as: "image", fetchPriority: "high" }); // o poster da abertura é o maior elemento da tela (LCP)

  useEffect(() => {
    const v = ref.current;
    const economia = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!v || economia) return;
    if (prioridade) return setLigado(true);
    const o = new IntersectionObserver(([e]) => e.isIntersecting && (setLigado(true), o.disconnect()), { rootMargin: "300px" });
    o.observe(v);
    return () => o.disconnect();
  }, [prioridade]);

  // As <source> entram depois do HTML: o load() faz o navegador escolher uma.
  useEffect(() => {
    if (!ligado || !ref.current) return;
    ref.current.load();
    ref.current.play().catch(() => {}); // autoplay recusado: fica o poster
  }, [ligado]);

  return (
    <div className="relative aspect-[4/5] overflow-hidden rounded-[var(--radius-card)]">
      <video ref={ref} muted loop playsInline preload="metadata" poster={poster} aria-label={alt} className="size-full object-cover">
        {ligado && (
          <>
            <source src={`/videos/${nome}.webm`} type="video/webm" />
            <source src={`/videos/${nome}.mp4`} type="video/mp4" />
          </>
        )}
      </video>
    </div>
  );
}
