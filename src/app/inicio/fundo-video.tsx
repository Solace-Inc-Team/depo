"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useSyncExternalStore } from "react";

// A abertura (a água e a gota) é um vídeo gravado da cena em WebGL de luz-agua.tsx, como a Resend faz com o
// cubo: calcular a gota ao vivo derrubava os quadros nos celulares médios, e tocar vídeo o aparelho faz quase
// de graça. A cena não responde a nada, então o vídeo é a mesma coisa. Para regravar, com o `npm run dev`
// no ar: qa/abertura/gravar.cjs (pc e cel, ele diz os números que vão aqui embaixo) e qa/abertura/montar.sh.

// A gravação de cada tamanho: largura da página em que foi gravada, altura gravada e, no computador, onde o
// Painel começava (a luz se apoia na borda dele; o vídeo é alinhado a ela na página de verdade).
const PC = { nome: "agua-pc", largura: 1440, altura: 841.5, painel: 569 };
const CEL = { nome: "agua-cel", largura: 390, altura: 380, painel: 0 };

// a cena ao vivo só existe no desenvolvimento, para gravar; no site ela nem é baixada
const LuzAgua = process.env.NODE_ENV === "development" ? dynamic(() => import("./luz-agua").then((m) => m.LuzAgua), { ssr: false }) : null;

const ESTREITO = "(max-width: 639px)";
const assina = (f: () => void) => {
  const mq = matchMedia(ESTREITO);
  mq.addEventListener("change", f);
  return () => mq.removeEventListener("change", f);
};
const naoAssina = () => () => {};

export function FundoVideo({ className = "" }: { className?: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  // no servidor não há largura: começa sem vídeo e escolhe o tamanho no navegador
  const estreito = useSyncExternalStore(assina, () => matchMedia(ESTREITO).matches, () => null);
  const gravar = useSyncExternalStore(naoAssina, () => !!LuzAgua && new URLSearchParams(location.search).has("gravar"), () => false);
  const v = estreito === null ? null : estreito ? CEL : PC;

  useEffect(() => {
    const el = caixa.current, vd = video.current;
    if (!el || !vd || !v) return;
    // escala: no celular, a largura da tela. No computador, a borda do Painel gravada cai na borda do Painel
    // da página (a luz se apoia nela) e o vídeo sempre começa no topo; quando a página é mais estreita que a
    // gravação o título quebra em mais linhas e o Painel desce, então o vídeo cresce e sobra dos lados
    const mede = () => {
      const largura = el.clientWidth;
      let s = largura / v.largura;
      if (v.painel) {
        // offsetTop ignora o transform da entrada (o Painel sobe 16 px): mede onde ele vai assentar
        const topoDe = (n: HTMLElement) => {
          let y = 0;
          for (let e: HTMLElement | null = n; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
          return y;
        };
        const ancora = el.parentElement?.querySelector<HTMLElement>("[data-luz-ancora]");
        s = ancora ? Math.max(Math.min(1, s), (topoDe(ancora) - topoDe(el)) / v.painel) : Math.min(1, s);
      }
      vd.style.width = `${v.largura * s}px`;
      vd.style.height = `${v.altura * s}px`;
      // maior que a tela: a gota fica a 3/4 da largura, como na gravação, e o que sobra sai pela esquerda,
      // onde só há água; menor (tela muito larga): centrado, com as laterais apagando no fundo
      const sobra = v.largura * s - largura;
      vd.style.left = `${sobra > 0 ? largura * 0.75 - v.largura * s * 0.75 : -sobra / 2}px`;
      vd.toggleAttribute("data-largo", sobra < 0);
    };
    const ro = new ResizeObserver(mede);
    ro.observe(el);
    // quem pede menos movimento fica com o primeiro quadro, parado
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const toca = () => {
      if (mq.matches) vd.pause();
      else vd.play().catch(() => {});
    };
    toca();
    mq.addEventListener("change", toca);
    // só aparece com o primeiro quadro na mão: o CSS faz ele subir do escuro
    const pronto = () => {
      void getComputedStyle(vd).opacity; // fixa o 0 antes, senão o vídeo já em cache pula a transição
      vd.setAttribute("data-pronto", "");
    };
    if (vd.readyState >= 2) pronto();
    else vd.addEventListener("loadeddata", pronto, { once: true });
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", toca);
      vd.removeEventListener("loadeddata", pronto);
    };
  }, [v]);

  if (gravar && LuzAgua) return <LuzAgua className={className} gravar />;

  return (
    <div ref={caixa} aria-hidden="true" className={`luz-agua ${className}`}>
      {v && (
        <video
          key={v.nome}
          ref={video}
          className="fundo-video"
          autoPlay
          muted
          loop
          playsInline
          disablePictureInPicture
          preload="auto"
          poster={`/inicio/${v.nome}.webp`}
        >
          {/* H.264 só: todo aparelho toca no chip de vídeo; AV1 sem chip cai no processador e perde quadros */}
          <source src={`/inicio/${v.nome}-h264.mp4`} type="video/mp4" />
        </video>
      )}
    </div>
  );
}
