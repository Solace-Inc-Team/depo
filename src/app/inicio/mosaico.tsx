"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, CloudUpload, FileSpreadsheet, RotateCcw, WifiOff } from "lucide-react";
import { LiveNumber } from "@/components/live-number";
import { NivelVasilhame } from "@/components/nivel-vasilhame";
import { DemoPortal } from "./demo-portal";
import { Peca } from "./peca";

// Os detalhes (referência: Family, "Details that matter"): cada peça isola um momento real do depo e o repete em laço,
// com os mesmos dados do resto da página (o pedido #63, o Carlos, o Gás P13 com 41 cheios). Nada é desenho:
// é o pedaço da tela como ele é, mudando como muda no sistema.
// Cada laço só anda com a peça na tela e a aba à vista; com menos movimento, a peça fica parada no último passo
// (o resultado, que é o que importa). As peças seguem com o Spotlight Card: é uma grade, e a luz passando de uma
// peça para a vizinha convida a olhar de perto.

const MENOS = "(prefers-reduced-motion: reduce)";
const assinaMenos = (cb: () => void) => {
  const mq = matchMedia(MENOS);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Passo atual de um laço de `duracoes` (ms de cada passo), andando só quando o elemento está à vista. */
function useLaco(ref: RefObject<Element | null>, duracoes: number[]) {
  const [passo, setPasso] = useState(0);
  const [anda, setAnda] = useState(false);
  const menos = useSyncExternalStore(assinaMenos, () => matchMedia(MENOS).matches, () => false);
  useEffect(() => {
    const el = ref.current;
    if (!el || menos) return;
    let visto = false;
    const atualiza = () => setAnda(visto && !document.hidden);
    const io = new IntersectionObserver(([e]) => {
      visto = e.isIntersecting;
      atualiza();
    }, { threshold: 0.4 });
    io.observe(el);
    document.addEventListener("visibilitychange", atualiza);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", atualiza);
    };
  }, [ref, menos]);
  useEffect(() => {
    if (!anda) return;
    const id = setTimeout(() => setPasso((p) => (p + 1) % duracoes.length), duracoes[passo]);
    return () => clearTimeout(id);
  }, [anda, passo, duracoes]);
  // com menos movimento, parado no último passo: o resultado
  return menos ? duracoes.length - 1 : passo;
}

/** Peça do mosaico: título, uma linha e o pedaço da tela embaixo, sempre nessa ordem. */
function Detalhe({ titulo, texto, className = "", children }: { titulo: string; texto: string; className?: string; children: ReactNode }) {
  return (
    <Peca className={`bento flex flex-col ${className}`}>
      <h3 className="text-[17px] font-semibold tracking-tight">{titulo}</h3>
      <p className="mt-1.5 text-muted">{texto}</p>
      <div className="mt-auto pt-6">{children}</div>
    </Peca>
  );
}

// ---- estoque: saiu cheio, voltou vazio ----
const ESTOQUE_MS = [2200, 2200, 2400];
function Estoque() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, ESTOQUE_MS);
  // 0: antes · 1: saiu 1 cheio no #63 · 2: o Carlos voltou com o vazio
  const p13 = { cheios: p >= 1 ? 41 : 42, vazios: p >= 2 ? 11 : 10 };
  const evento = p === 1 ? { Icone: ArrowUpRight, texto: "Saiu 1 cheio · pedido #63" } : p === 2 ? { Icone: ArrowDownLeft, texto: "Voltou 1 vazio · Carlos" } : null;
  return (
    <div ref={ref} className="mz-estoque">
      <div className="grid grid-cols-3 gap-3 sm:flex sm:flex-wrap sm:items-end sm:gap-x-10 sm:gap-y-6">
        {[
          { nome: "Galão de água 20L", curto: "Galão 20L", cheios: 40, vazios: 19, baixo: false, vivo: false },
          { nome: "Gás P13", curto: "Gás P13", ...p13, baixo: false, vivo: true },
          { nome: "Gás P45", curto: "P45, baixo", cheios: 4, vazios: 9, baixo: true, vivo: false },
        ].map((v, i) => (
          <div key={v.nome} className={`flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:gap-3 ${v.vivo ? "" : "opacity-60"}`}>
            <NivelVasilhame nome={v.nome} cheios={v.cheios} vazios={v.vazios} baixo={v.baixo} ordem={i} />
            <div className="leading-tight">
              <p className="num text-[22px] font-semibold tracking-[-0.03em]">
                <LiveNumber value={v.cheios} />
                {/* no celular, os vazios descem para a linha de baixo, sem a barra */}
                <span className="block text-[12px] font-normal text-muted sm:ml-1.5 sm:inline sm:text-[13px]">
                  <span className="hidden sm:inline">/ </span>
                  <LiveNumber value={v.vazios} /> vazios
                </span>
              </p>
              <p className={`text-[12px] ${v.baixo ? "text-warn-fg" : "text-muted"}`}>
                <span className="sm:hidden">{v.curto}</span>
                <span className="hidden sm:inline">{v.baixo ? `${v.nome}, abaixo do mínimo` : `${v.nome}, cheios`}</span>
              </p>
            </div>
          </div>
        ))}
      </div>
      {/* o que acabou de mexer no estoque, no mesmo lugar, trocando */}
      <div className="mz-evento mt-5">
        {evento && (
          <span key={p} className="mz-chip pv-troca">
            <evento.Icone size={13} strokeWidth={2} className="text-accent" />
            {evento.texto}
          </span>
        )}
      </div>
    </div>
  );
}

// ---- sem internet: a entrega fica guardada e sobe sozinha ----
const SINAL_MS = [2200, 1600, 2600];
function SemInternet() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, SINAL_MS);
  return (
    <div ref={ref} className="mz-tela">
      <div className="flex items-center justify-between text-[12px] text-muted">
        <span>Entregas do Carlos</span>
        <span key={p} className={`pv-troca inline-flex items-center gap-1.5 ${p === 0 ? "text-warn-fg" : p === 1 ? "text-accent" : "text-ok"}`}>
          {p === 0 ? <WifiOff size={13} strokeWidth={2} /> : p === 1 ? <CloudUpload size={13} strokeWidth={2} /> : <Check size={13} strokeWidth={2.5} />}
          {p === 0 ? "Sem sinal" : p === 1 ? "Enviando" : "Enviado"}
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {[
          ["#63", "Bar do Zé"],
          ["#64", "Padaria Pão Quente"],
        ].map(([n, c], i) => (
          <li key={n} className="flex items-center gap-2.5">
            <span className="num w-7 text-muted">{n}</span>
            <span className="min-w-0 flex-1 truncate">{c}</span>
            {/* guardada no aparelho até o sinal voltar; depois, uma de cada vez, confirmada */}
            <span key={p + n} className={`pv-troca text-[12px] ${p === 2 ? "text-ok" : "text-muted"}`} style={{ animationDelay: p === 2 ? `${i * 160}ms` : "0ms" }}>
              {p === 2 ? "Entregue" : "Guardada"}
            </span>
          </li>
        ))}
      </ul>
      <div className="mz-barra mt-3" data-on={p >= 1} data-cheia={p === 2} />
    </div>
  );
}

// ---- troco: o valor que o cliente vai pagar muda e o troco acompanha ----
const TROCO_MS = [2200, 2200, 2200];
const PAGA = [20000, 15000, 12000];
function Troco() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, TROCO_MS);
  const paga = PAGA[p];
  return (
    <div ref={ref} className="mz-tela">
      <div className="flex items-baseline justify-between">
        <span className="text-muted">Pedido #63 · Gás P13</span>
        <span className="num">R$ 115,00</span>
      </div>
      <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
        <span className="text-muted">Paga com</span>
        <LiveNumber value={paga} cents className="num" />
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="font-medium">Levar de troco</span>
        <LiveNumber value={paga - 11500} cents className="num text-[20px] font-semibold tracking-[-0.03em] text-accent" />
      </div>
    </div>
  );
}

// ---- estorno: a senha de quem está logado e o registro no histórico ----
const ESTORNO_MS = [1700, 1100, 2800];
function Estorno() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, ESTORNO_MS);
  return (
    <div ref={ref} className="mz-tela">
      <div className="flex items-baseline justify-between">
        <span className="font-medium">Estornar pedido #58</span>
        <span className="num text-muted">R$ 115,00</span>
      </div>
      <p className="mt-3 text-[12px] text-muted">Sua senha, para confirmar</p>
      <div className="mz-campo mt-1" data-foco={p === 0}>
        {/* a senha vai sendo digitada ponto a ponto */}
        <span className="mz-senha" data-digita={p === 0} data-cheia={p >= 1}>
          ••••••••
        </span>
      </div>
      <div className="mz-surge mt-3" data-on={p === 2}>
        <div>
          <span className="mz-chip w-full">
            <RotateCcw size={13} strokeWidth={2} className="text-muted" />
            Estornado por Marina, 14:32 · fica no histórico
          </span>
        </div>
      </div>
    </div>
  );
}

// ---- acerto: o entregador apresenta e o caixa compara no centavo ----
const ACERTO_MS = [1600, 2600, 1600, 2600];
function Acerto() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, ACERTO_MS);
  // dois acertos seguidos: o do Carlos bate; o da Ana falta R$ 5,00
  const ana = p >= 2;
  const deve = ana ? 15500 : 32300;
  const contado = p === 0 || p === 2 ? 0 : ana ? 15000 : 32300;
  const pronto = p === 1 || p === 3;
  return (
    <div ref={ref} className="mz-tela">
      <div className="flex items-baseline justify-between">
        <span key={ana ? "a" : "c"} className="pv-troca font-medium">Acerto · {ana ? "Ana Souza" : "Carlos Mendes"}</span>
      </div>
      <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
        <span className="text-muted">Tem que apresentar</span>
        <LiveNumber value={deve} cents className="num" />
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-muted">Contado no caixa</span>
        <LiveNumber value={contado} cents className="num font-medium" />
      </div>
      <div className="mt-3 flex h-6 items-center justify-end">
        {pronto && (
          <span key={p} className={`pv-troca inline-flex items-center gap-1 text-[13px] font-medium ${ana ? "text-danger" : "text-ok"}`}>
            {ana ? "Falta R$ 5,00" : <><Check size={13} strokeWidth={2.5} /> Sem diferença</>}
          </span>
        )}
      </div>
    </div>
  );
}

// ---- exportar: um toque e sai tudo, arquivo por arquivo (são 18, os mesmos da exportação do depo) ----
const EXPORTA_MS = [1500, 1700, 2800];
const ARQUIVOS = ["pedidos.csv", "clientes.csv", "turnos_e_acertos.csv", "movimentacoes_de_estoque.csv"];
function Exportar() {
  const ref = useRef<HTMLDivElement>(null);
  const p = useLaco(ref, EXPORTA_MS);
  return (
    <div ref={ref} className="mz-tela">
      {/* no celular não cabe o nome do arquivo: os checks de cada planilha já dizem que terminou */}
      <div className="flex items-center justify-between gap-3">
        <span className="mz-botao shrink-0 whitespace-nowrap" data-apertado={p === 1}>
          Exportar todos os dados
          <span className="mz-progresso" data-on={p === 1} />
        </span>
        <span key={p === 2 ? "z" : "n"} className={`pv-troca hidden whitespace-nowrap text-[12px] sm:inline ${p === 2 ? "text-ok" : "text-muted"}`}>
          {p === 2 ? "fonte-azul-dados.zip" : "18 planilhas"}
        </span>
      </div>
      <ul className="mt-3 space-y-1.5 border-t border-line pt-3 text-[12px]">
        {ARQUIVOS.map((a, i) => (
          <li key={a} className="flex items-center gap-2">
            <FileSpreadsheet size={13} strokeWidth={1.75} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate text-muted">{a}</span>
            {/* cada arquivo confirma na sua vez enquanto a barra corre */}
            <Check size={13} strokeWidth={2.5} className="mz-ok shrink-0 text-ok" data-on={p >= 1} style={{ transitionDelay: p >= 1 ? `${250 + i * 320}ms` : "0ms" }} />
          </li>
        ))}
        <li className="pl-[21px] text-muted">e mais 14</li>
      </ul>
    </div>
  );
}

export function Mosaico() {
  return (
    <section
      style={{ "--luz": "color-mix(in srgb, var(--marca) 45%, var(--chama))" } as React.CSSProperties}
      className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 sm:pb-36"
    >
      <p className="text-[13px] font-medium text-accent">Os detalhes</p>
      <h2 className="mt-3 max-w-[22ch] text-[2rem] leading-[1.08] font-semibold tracking-[-0.04em] text-balance sm:text-[2.75rem]">
        Pensado para o dia corrido de uma revenda.
      </h2>
      <p className="mt-4 max-w-[34rem] text-[16px] leading-relaxed text-muted sm:text-[17px]">O que não aparece no dia bom e salva o dia ruim.</p>

      <div className="mz mt-14 grid gap-4 lg:grid-cols-3">
        <Detalhe titulo="Pedido pelo link, com Pix" texto="O cliente pede sozinho e já recebe o QR para pagar." className="lg:row-span-2">
          <div
            role="img"
            aria-label="No celular, o cliente põe um Gás P13, escolhe Pix e faz o pedido; aparece Pedido #62 recebido com o QR do Pix"
            className="fundo-sobe -mx-6 -mb-6"
          >
            <DemoPortal escuro />
          </div>
        </Detalhe>
        <Detalhe titulo="Estoque que fecha sozinho" texto="Saiu cheio, voltou vazio. Ninguém conta casco no fim do dia." className="lg:col-span-2">
          <Estoque />
        </Detalhe>
        {/* no celular e no tablet, as outras cinco deslizam de lado em vez de empilhar três telas de cards */}
        <div className="mz-trilho lg:contents">
        <Detalhe titulo="Funciona sem internet" texto="A entrega fica guardada no celular e sobe quando o sinal volta.">
          <SemInternet />
        </Detalhe>
        <Detalhe titulo="Troco certo na saída" texto="O entregador já sai sabendo quanto levar.">
          <Troco />
        </Detalhe>
        <Detalhe titulo="Tudo fica registrado" texto="Errou? Estorna com a senha de quem está no caixa, e o histórico guarda as duas coisas.">
          <Estorno />
        </Detalhe>
        <Detalhe titulo="Acerto sem conta de cabeça" texto="O depo soma o que cada entregador recebeu; o caixa só confere.">
          <Acerto />
        </Detalhe>
        <Detalhe titulo="Seus dados, quando quiser" texto="Tudo em planilha, num arquivo só. Se sair, os dados vão com você.">
          <Exportar />
        </Detalhe>
        </div>
      </div>
    </section>
  );
}
