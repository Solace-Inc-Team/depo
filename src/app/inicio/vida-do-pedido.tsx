"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe } from "lucide-react";
import { LiveNumber } from "@/components/live-number";
import { StatusBadge } from "@/components/ui";

// Um pedido real atravessando o dia (referências: Attio e Graphite, a lista de etapas à esquerda controlando o produto
// à direita; Harvey, a barra que mostra quanto falta para a próxima). O cartão é o pedido #63 como ele aparece no
// sistema; cada etapa muda o que mudaria de verdade: estoque, entregador, troco, vasilhame e o acerto de quem levou.
// Avança sozinho quando está na tela; clicar numa etapa vai direto para ela. Com menos movimento, não avança sozinho.

const ETAPAS = [
  { nome: "Pedido", texto: "Chega pelo balcão, pelo telefone ou pelo site, já com o cliente e o endereço. O estoque separa o cheio." },
  { nome: "Rota", texto: "O entregador sai sabendo o troco e o que recolher, e o cheio sai da loja." },
  { nome: "Entregue", texto: "Confirma no celular, mesmo sem internet. O vazio volta registrado." },
  { nome: "Acerto", texto: "Na volta, a conta já está pronta: o caixa só confere." },
] as const;

// as linhas do histórico do pedido no sistema; o acerto é do turno do entregador (Caixa e acertos), não entra aqui
const EVENTOS = [
  ["19:42", "Pedido feito pelo cliente no site"],
  ["19:45", "Saiu para entrega, por Rita"],
  ["20:03", "Entrega confirmada, por Carlos"],
] as const;

const PASSO_MS = 3400;

export function VidaDoPedido() {
  const caixa = useRef<HTMLDivElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [ativo, setAtivo] = useState(false);
  const [menos, setMenos] = useState(false);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    setMenos(mq.matches);
    let visto = false;
    const atualiza = () => setAtivo(visto && !document.hidden && !mq.matches);
    const io = new IntersectionObserver(([e]) => {
      visto = e.isIntersecting;
      atualiza();
    }, { threshold: 0.35 });
    io.observe(el);
    document.addEventListener("visibilitychange", atualiza);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", atualiza);
    };
  }, []);

  // um temporizador por etapa (e não um intervalo): clicar numa etapa recomeça a contagem dela
  useEffect(() => {
    if (!ativo) return;
    const id = setTimeout(() => setEtapa((e) => (e + 1) % ETAPAS.length), etapa === ETAPAS.length - 1 ? PASSO_MS + 1400 : PASSO_MS);
    return () => clearTimeout(id);
  }, [ativo, etapa]);

  const status = etapa >= 2 ? "entregue" : etapa === 1 ? "em_rota" : "aberto";
  const acerto = etapa === 2 ? 11500 : 0;

  return (
    <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-14 px-4 pt-28 pb-28 sm:px-6 sm:pt-36 sm:pb-32">
      <p className="text-[13px] font-medium text-accent">Do pedido ao caixa</p>
      <h2 className="mt-3 max-w-[22ch] text-[2rem] leading-[1.08] font-semibold tracking-[-0.04em] text-balance sm:text-[2.75rem]">
        Um pedido, do telefone até o dinheiro no caixa.
      </h2>

      <div ref={caixa} className="vp mt-14 grid gap-10 lg:mt-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <ol className="vp-etapas">
          {ETAPAS.map((e, i) => (
            <li key={e.nome}>
              <button
                type="button"
                onClick={() => setEtapa(i)}
                aria-current={i === etapa ? "step" : undefined}
                className={`vp-etapa ${i === etapa ? "vp-etapa-ativa" : ""}`}
              >
                <span className="num text-[12px] text-muted">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0">
                  <span className="block font-medium">{e.nome}</span>
                  <span className="vp-etapa-texto">
                    <span>{e.texto}</span>
                  </span>
                </span>
                {/* quanto falta para a próxima etapa */}
                {i === etapa && ativo && <span key={etapa} aria-hidden="true" className="vp-falta" style={{ "--passo": `${etapa === ETAPAS.length - 1 ? PASSO_MS + 1400 : PASSO_MS}ms` } as React.CSSProperties} />}
              </button>
            </li>
          ))}
        </ol>

        {/* o pedido, como no sistema */}
        <div className="vp-cartao" aria-live={menos ? "polite" : "off"}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.02em]">
                Pedido #63
                <span className="inline-flex items-center gap-1 rounded bg-accent-soft px-1.5 text-[11px] font-semibold text-accent">
                  <Globe size={11} strokeWidth={2.25} /> Site
                </span>
              </p>
              <p className="mt-0.5 text-[13px] text-muted">Bar do Zé · Rua das Acácias, 120<span className="max-sm:hidden"> · Centro</span></p>
            </div>
            <span key={status + (etapa === 3 ? "a" : "")} className="pv-troca shrink-0">
              <StatusBadge status={status} />
            </span>
          </div>

          <dl className="vp-campos">
            <Campo rotulo="Item">1× Gás P13 · R$ 115,00</Campo>
            {/* como na tela de Estoque: o pedido aberto separa o cheio, que só sai da loja com o entregador */}
            <Campo rotulo="Estoque de P13" muda={etapa === 1}>
              <LiveNumber value={etapa >= 1 ? 41 : 42} /> cheios
              {etapa === 0 && <span className="text-muted"> · 1 separado</span>}
            </Campo>
            <Campo rotulo="Pagamento">
              <span className="text-muted">Dinheiro · troco para R$ 200,00</span>
            </Campo>
            <Campo rotulo="Entregador" muda={etapa === 1}>
              {etapa >= 1 ? <span key="c" className="pv-troca">Carlos Mendes</span> : <span key="n" className="text-muted">Aguardando saída</span>}
            </Campo>
            <Campo rotulo="Vasilhame" muda={etapa === 2}>
              {etapa >= 2 ? (
                <span key="r" className="pv-troca inline-flex items-center gap-1 text-ok">
                  <Check size={13} strokeWidth={2.5} /> 1 vazio recolhido
                </span>
              ) : (
                <span key="a" className="text-muted">1 vazio a recolher</span>
              )}
            </Campo>
            <Campo rotulo="Acerto do Carlos" muda={etapa >= 2}>
              {etapa === 3 ? (
                <span key="ok" className="pv-troca inline-flex items-center gap-1 font-medium text-ok">
                  <Check size={13} strokeWidth={2.5} /> Acertado, sem diferença
                </span>
              ) : (
                <LiveNumber value={acerto} cents className="num font-medium" />
              )}
            </Campo>
          </dl>

          {/* histórico do pedido: cada etapa acrescenta uma linha, abrindo espaço com a mesma mola do Painel */}
          <div className="border-t border-line px-5 py-4 sm:px-6">
            <p className="text-[12px] text-muted">Histórico</p>
            <ol className="mt-2">
              {EVENTOS.map(([hora, texto], i) => (
                <li key={hora} className={`vp-evento ${i <= etapa ? "vp-evento-on" : ""}`}>
                  <div className="flex items-center gap-3 text-[13px] leading-[1.9]">
                    <span className="num w-10 text-muted">{hora}</span>
                    <span className={i === etapa ? "text-fg" : "text-muted"}>{texto}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

function Campo({ rotulo, muda = false, children }: { rotulo: string; muda?: boolean; children: React.ReactNode }) {
  return (
    <div className={`vp-campo ${muda ? "vp-campo-muda" : ""}`}>
      <dt className="text-muted">{rotulo}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
