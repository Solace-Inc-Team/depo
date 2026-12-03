"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LiveNumber } from "./live-number";
import { avisoDoSite } from "./action-form";

// o que a última conferida viu: fica fora do componente, que remonta a cada tela, para não avisar duas vezes nem
// perder o ponto de partida ao trocar de tela
const conferida = { desde: "", versao: null as string | null, avisados: new Set<string>() };

// o número vivo é um só para os dois selos: o do menu lateral (que confere) e o da barra de baixo do celular
let viva: { base: number; n: number } | null = null;
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => (ouvintes.add(f), () => void ouvintes.delete(f));
function guardar(v: { base: number; n: number }) {
  viva = v;
  ouvintes.forEach((f) => f());
}
/** A fila de saída de agora: a do servidor, ou a mais nova que o selo conferiu desde a última tela. */
export function useFilaViva(doServidor: number) {
  const v = useSyncExternalStore(assinar, () => viva, () => null);
  return v && v.base === doServidor ? v.n : doServidor;
}

/**
 * Selo de quantos pedidos esperam saída, no item Entregas do menu. Entra como o "Notification badge" do
 * transitions.dev: desliza na diagonal (260ms) e cresce com uma mola leve (500ms); sai encolhendo em 180ms.
 * Enquanto está à vista, o número rola quando muda. O leitor de tela ouve "3 esperando saída" junto do item.
 */
export function SeloMenu({ n: doServidor }: { n: number }) {
  // o servidor manda o número a cada tela; entre uma tela e outra o selo pergunta sozinho, para um pedido que
  // chegou pelo site aparecer em quem está parado em outra tela
  const n = useFilaViva(doServidor);
  const router = useRouter();
  const caminho = usePathname();
  // as telas que mostram o dia andando: o Painel e a fila de Entregas
  const vivas = caminho === "/" || caminho === "/entregas";

  useEffect(() => {
    let parado = false;
    const conferir = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/entregas/fila${conferida.desde ? `?desde=${encodeURIComponent(conferida.desde)}` : ""}`, { cache: "no-store" });
        if (r.ok && !parado) {
          const { n: novo, agora, versao, site } = (await r.json()) as { n: number; agora: string; versao: string; site: { id: string; number: number; cliente: string | null }[] };
          guardar({ base: doServidor, n: novo });
          // pedido do site que entrou na fila: aviso no canto, em qualquer tela (cada um uma vez só, mesmo que
          // apareça em duas conferidas seguidas); vários de uma vez viram um aviso só, que leva à fila
          const novos = site.filter((p) => !conferida.avisados.has(p.id));
          novos.forEach((p) => conferida.avisados.add(p.id));
          if (novos.length === 1) avisoDoSite(`Pedido #${novos[0].number} pelo site${novos[0].cliente ? ` · ${novos[0].cliente}` : ""}`, `/pedidos/${novos[0].id}`);
          else if (novos.length > 1) avisoDoSite(`${novos.length} pedidos novos pelo site`, "/entregas");
          // algo mudou na empresa (pedido, saída, entrega, acerto): o Painel e a fila buscam de novo e os números
          // rolam para os novos. Não com alguém mexendo num campo: a troca tirava o foco e engolia o clique; fica
          // para a próxima conferida. A primeira conferida só marca o ponto de partida
          const mudou = conferida.versao !== null && versao !== conferida.versao;
          const mexendo = document.activeElement?.matches("main input, main select, main textarea");
          if (vivas && mudou && !mexendo) router.refresh();
          if (!mexendo || !vivas) conferida.versao = versao;
          conferida.desde = agora;
        }
      } catch {
        // sem sinal: fica o último número até a próxima conferida
      }
    };
    // a primeira já na montagem: marca de onde contar os pedidos do site e a versão da tela que acabou de chegar
    if (!conferida.desde) void conferir();
    const id = setInterval(conferir, 15000);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      parado = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [doServidor, vivas, router]);

  // guarda o último número para o selo sair mostrando o que tinha, em vez de virar 0 antes de sumir
  const [mostrado, setMostrado] = useState(n);
  useEffect(() => {
    if (n > 0) {
      const t = setTimeout(() => setMostrado(n), 0);
      return () => clearTimeout(t);
    }
  }, [n]);
  return (
    <span className="selo-menu ml-auto" data-aberto={n > 0 || undefined}>
      <span className="selo-menu-num num">
        {/* mesmo limite da barra do celular */}
        {mostrado > 99 ? "99+" : <LiveNumber value={mostrado} />}
      </span>
      {n > 0 && <span className="sr-only"> esperando saída</span>}
    </span>
  );
}
