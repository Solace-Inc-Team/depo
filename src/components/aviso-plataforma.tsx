"use client";

import { useState, useSyncExternalStore } from "react";
import { Info, X } from "lucide-react";
import { Aparece } from "./saida";

const CHAVE = "aviso-fechado";
const lerFechado = () => {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
};

/**
 * Aviso da Solace para todas as empresas, no topo do sistema. Quem leu fecha no X e não vê mais este aviso
 * neste aparelho; um aviso novo (outro id) aparece de novo. Fecha recolhendo, sem sumir seco.
 */
export function AvisoPlataforma({ id, texto }: { id: string; texto: string }) {
  // no servidor e na hidratação, aberto; depois vale o que este aparelho guardou
  const guardado = useSyncExternalStore(() => () => {}, lerFechado, () => null);
  const [fechou, setFechou] = useState(false);
  const aberto = !fechou && guardado !== id;
  return (
    <Aparece quando={aberto}>
      {/* uma linha fina, sem cartão: um aviso informativo não pesa mais que o título da tela, e no celular não
          empurra o trabalho para baixo. O X tem 44 px de toque sem aumentar a altura da linha (margem negativa) */}
      <div role="status" className="mb-4 flex items-center gap-2.5 border-b border-line/60 pb-2 text-corpo text-muted">
        <Info size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
        <p className="min-w-0 flex-1 leading-snug">{texto}</p>
        <button
          type="button"
          aria-label="Fechar aviso"
          onClick={() => {
            setFechou(true);
            try {
              localStorage.setItem(CHAVE, id);
            } catch {
              // sem armazenamento (aba privada): fecha só agora
            }
          }}
          className="-my-2.5 -mr-2.5 grid size-11 shrink-0 place-items-center rounded-md hover:bg-subtle hover:text-fg fino:-my-1.5 fino:-mr-1.5 fino:size-8"
        >
          <X size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </Aparece>
  );
}
