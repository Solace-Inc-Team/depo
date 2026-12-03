"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useInView } from "@/components/in-view";
import { LiveNumber } from "@/components/live-number";

// O fim do mesmo dia do Painel lá em cima, como em Relatórios > Fechamento do dia: os três acertos que estavam na
// rua (R$ 455,00) fecham um a um sem diferença, e o saldo das diferenças fica zerado. É o fim do caminho que a
// abertura promete: o acerto do caixa batendo.
const acertos = [
  ["João Pereira", 27000],
  ["Carlos Mendes", 13500],
  ["Ana Souza", 5000],
] as const;

const hoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

const atraso = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export function FechoDia() {
  const ref = useRef<HTMLDivElement>(null);
  const visto = useInView(ref);
  // o saldo só aparece depois do último acerto bater
  const [zerado, setZerado] = useState(false);
  useEffect(() => {
    if (!visto) return;
    const id = setTimeout(() => setZerado(true), 1900);
    return () => clearTimeout(id);
  }, [visto]);
  return (
    <div ref={ref} data-inview={visto} className="fecho-dia w-full max-w-md justify-self-center text-[14px] lg:justify-self-end">
      <div className="flex items-baseline justify-between px-5 pt-4 pb-3">
        <div>
          <p className="font-medium">Fechamento do dia</p>
          <p className="mt-0.5 text-[12px] text-muted first-letter:uppercase" suppressHydrationWarning>{hoje.format(new Date())}</p>
        </div>
        <span className="num text-[12px] text-muted">22:14</span>
      </div>
      <ul className="border-t border-line px-5 py-2">
        {acertos.map(([nome, valor], i) => (
          <li key={nome} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 truncate">{nome}</span>
            <span className="num text-muted">
              <LiveNumber value={valor} cents />
            </span>
            {/* cada acerto bate na sua vez, depois de o bloco aparecer */}
            <span style={atraso(500 + i * 450)} className="fato inline-flex w-[7.5rem] items-center justify-end gap-1 text-[13px] font-medium text-ok">
              <Check size={13} strokeWidth={2.5} aria-hidden="true" /> sem diferença
            </span>
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-line px-5 pt-3 pb-4">
        <div className="flex items-baseline justify-between">
          <span className="text-muted">Vendas entregues</span>
          <span className="num">R$ 1.163,00</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="font-medium">Saldo das diferenças</span>
          <span key={zerado ? "z" : "n"} className={`pv-troca text-[15px] font-semibold ${zerado ? "text-ok" : "text-muted"}`}>{zerado ? "sem diferença" : "conferindo"}</span>
        </div>
      </div>
    </div>
  );
}
