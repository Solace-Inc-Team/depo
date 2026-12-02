"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export const PROGRESS_EVENT = "deposito:progresso";

/** Avisa a barra do topo que algo começou (`true`) ou terminou (`false`) sem trocar de endereço. */
export const progress = (on: boolean) => window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: on }));

/**
 * Barra fina no topo que responde ao clique na hora: sobe devagar enquanto a próxima tela não chega e
 * completa quando o endereço muda. No desenvolvimento o Next não pré-carrega as telas, então sem ela o
 * clique parece não ter feito nada por quase um segundo.
 */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const started = useRef(false);
  const atual = useRef("");
  const posicoes = useRef(new Map<string, number>());
  const voltou = useRef(false);
  const estado = useRef<unknown>(null);

  useEffect(() => {
    const start = () => {
      started.current = true;
      setState("loading");
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      // só âncora na mesma página (#como-funciona) não é navegação
      if (url.pathname === location.pathname && url.search === location.search) {
        posicoes.current.set(location.href, scrollY);
        if (history.state) estado.current = history.state;
        return;
      }
      posicoes.current.set(location.href, scrollY);
      start();
    };
    // Voltar e avançar com # no endereço (/inicio#como-funciona): o Next troca o endereço mas não rola a
    // tela. Volta para onde a pessoa estava naquele endereço, ou para a seção, ou para o topo.
    atual.current = location.href;
    const onPop = () => {
      const antes = new URL(atual.current);
      atual.current = location.href;
      posicoes.current.set(antes.href, scrollY);
      // outra tela: rola quando ela chegar, no efeito do endereço abaixo
      if (antes.pathname !== location.pathname || antes.search !== location.search) voltou.current = true;
      else if (antes.hash !== location.hash) requestAnimationFrame(() => rolar(true));
    };
    // O # do navegador cria a entrada no histórico sem o estado do Next, e o Next ignora o voltar até ela:
    // o endereço mudava e a tela ficava na anterior. A entrada nova recebe o estado da mesma tela.
    const onHash = () => {
      atual.current = location.href;
      if (!history.state && estado.current) history.replaceState(estado.current, "", location.href);
    };
    const onProgress = (e: Event) => {
      if ((e as CustomEvent<boolean>).detail) start();
      else if (started.current) setState("done");
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener(PROGRESS_EVENT, onProgress);
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onHash);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(PROGRESS_EVENT, onProgress);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  /** Leva a tela ao lugar guardado deste endereço ou à seção do #; `topo` quando não há nenhum dos dois. */
  function rolar(topo: boolean) {
    const salva = posicoes.current.get(location.href);
    const alvo = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (salva !== undefined) scrollTo({ top: salva, behavior: "instant" });
    else if (alvo) alvo.scrollIntoView({ behavior: "instant" });
    else if (topo && !location.hash) scrollTo({ top: 0, behavior: "instant" });
  }

  // endereço novo: a tela chegou
  useEffect(() => {
    atual.current = location.href;
    estado.current = history.state;
    if (voltou.current) {
      voltou.current = false;
      requestAnimationFrame(() => rolar(false));
    }
    if (!started.current) return;
    const id = requestAnimationFrame(() => setState("done"));
    return () => cancelAnimationFrame(id);
  }, [path, search]);

  useEffect(() => {
    if (state === "done") {
      started.current = false;
      const id = setTimeout(() => setState("idle"), 400);
      return () => clearTimeout(id);
    }
    // nada responde em 15 s (servidor fora do ar): some em vez de ficar parada
    if (state === "loading") {
      const id = setTimeout(() => setState("done"), 15000);
      return () => clearTimeout(id);
    }
  }, [state]);

  return <div aria-hidden="true" data-progress={state === "idle" ? undefined : state === "loading" ? "on" : "done"} className="nav-progress" />;
}
