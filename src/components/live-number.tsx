"use client";

import { useEffect, useState } from "react";
import NumberFlow from "@number-flow/react";
import { formatBRL } from "@/lib/money";

const money = { style: "currency", currency: "BRL" } as const;

/**
 * Número que rola como contador quando muda com a tela aberta. Ao abrir, já chega com o valor certo: um caixa
 * que mostra R$ 0,00 por meio segundo está mostrando informação errada. `fromZero` conta a partir de zero só
 * onde o número é a apresentação (o preço da assinatura). Quem pediu menos movimento vê o número trocar direto.
 */
export function LiveNumber({
  value,
  cents = false,
  fromZero = false,
  className = "",
}: {
  value: number;
  cents?: boolean;
  fromZero?: boolean;
  className?: string;
}) {
  // espera a troca de tela terminar, senão as duas animações disputam o mesmo quadro em celular fraco
  const [ready, setReady] = useState(!fromZero);
  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => setReady(true), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 340);
    return () => clearTimeout(id);
  }, [ready]);
  const shown = ready ? value : 0;
  // mudança de valor numa tela de trabalho tem que ser rápida, senão passa por números errados no caminho
  const timing = { duration: fromZero && !ready ? 700 : 250, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
  // o leitor de tela lê dígito por dígito o que está rolando; ele recebe só o valor final, em texto comum
  return (
    <span className={`inline-block ${className}`}>
      <NumberFlow aria-hidden="true" transformTiming={timing} spinTiming={timing} value={cents ? shown / 100 : shown} locales="pt-BR" format={cents ? money : undefined} className="num" />
      <span className="sr-only">{cents ? formatBRL(value) : value.toLocaleString("pt-BR")}</span>
    </span>
  );
}
