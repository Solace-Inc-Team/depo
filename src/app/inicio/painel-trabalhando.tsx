"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe, HandCoins, LayoutGrid, Package, Plus, ReceiptText, Truck, Users, Wallet } from "lucide-react";
import { Logo } from "@/components/logo";
import { LiveNumber } from "@/components/live-number";
import { StatusBadge } from "@/components/ui";
import { formatBRL } from "@/lib/money";

// O Painel do dia trabalhando sozinho, na abertura da vitrine (referências: Evervault e Attio, o produto fazendo a tarefa).
// Um ciclo de quatro passos que conta o dia de uma revenda, e cada número muda por causa da linha que mudou ao lado:
//   1. chega um pedido pelo site: a linha entra com mola no alto e empurra a lista; um aviso aparece e some
//   2. o pedido mais antigo da fila sai para a rua com um entregador
//   3. uma entrega é confirmada: o vendido sobe e o entregador passa a dever aquele valor
//   4. o entregador com mais dinheiro volta e acerta: o valor dele rola até zero, aparece "Acertado" e o dinheiro na rua desce
// Fora da tela, com a aba escondida ou com menos movimento pedido, fica parado no primeiro quadro.

type Status = "aberto" | "em_rota" | "entregue";
type Pedido = { n: number; cliente: string; item: string; cents: number; status: Status; quem?: string; site?: boolean };
type Entregador = { nome: string; curto: string; cents: number; acertou: boolean };

const NOVOS: Omit<Pedido, "n" | "status">[] = [
  { cliente: "Padaria Pão Quente", item: "2× Galão 20L", cents: 2800 },
  { cliente: "Marta Ribeiro", item: "1× Gás P13", cents: 11500 },
  { cliente: "Escola Pequeno Saber", item: "6× Galão 20L", cents: 8400 },
  { cliente: "Bar do Zé", item: "1× Gás P13", cents: 11500 },
  { cliente: "Cláudia Martins", item: "3× Galão 20L", cents: 4200 },
];
const hoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

const INICIO: Pedido[] = [
  { n: 61, cliente: "Restaurante Sabor", item: "1× Gás P45", cents: 42000, status: "aberto" },
  { n: 60, cliente: "Diego Alves", item: "1× Gás P13", cents: 11500, status: "em_rota", quem: "Carlos" },
  { n: 59, cliente: "Fernanda Costa", item: "2× Galão 20L", cents: 2800, status: "em_rota", quem: "João" },
  { n: 58, cliente: "Ana Ribeiro", item: "1× Gás P13", cents: 11500, status: "entregue", quem: "Ana" },
  { n: 57, cliente: "Leonardo Kennedy", item: "1× Galão 20L", cents: 1400, status: "entregue", quem: "João" },
  { n: 56, cliente: "Mercado Bom Preço", item: "4× Galão 20L", cents: 5600, status: "entregue", quem: "Carlos" },
];
const EQUIPE: Entregador[] = [
  { nome: "João Pereira", curto: "João", cents: 27000, acertou: false },
  { nome: "Carlos Mendes", curto: "Carlos", cents: 13500, acertou: false },
  { nome: "Ana Souza", curto: "Ana", cents: 5000, acertou: false },
];

const nav = [
  [Plus, "Novo pedido"],
  [LayoutGrid, "Painel"],
  [ReceiptText, "Pedidos"],
  [Truck, "Entregas"],
  [Wallet, "Caixa e acertos"],
  [Package, "Estoque"],
  [Users, "Clientes"],
  [HandCoins, "Fiado"],
] as const;

export function PainelTrabalhando() {
  const caixa = useRef<HTMLDivElement>(null);
  const [pedidos, setPedidos] = useState(INICIO);
  const [equipe, setEquipe] = useState(EQUIPE);
  const [vendido, setVendido] = useState({ cents: 116300, entregues: 15 });
  const [mudou, setMudou] = useState<number | null>(null);
  const [novo, setNovo] = useState<number | null>(null);
  const [aviso, setAviso] = useState<{ n: number; texto: string; saindo: boolean } | null>(null);
  const [acertando, setAcertando] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(false);
  // o estado de verdade fica nas refs; o estado do React só redesenha (cada passo conta uma vez, mesmo em modo estrito)
  const lista = useRef(INICIO);
  const time = useRef(EQUIPE);

  useEffect(() => {
    const el = caixa.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visto = false;
    const atualiza = () => setAtivo(visto && !document.hidden);
    const io = new IntersectionObserver(([e]) => {
      visto = e.isIntersecting;
      atualiza();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", atualiza);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", atualiza);
    };
  }, []);

  useEffect(() => {
    if (!ativo) return;
    let passo = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const daqui = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    const salva = (l: Pedido[], t: Entregador[]) => {
      lista.current = l;
      time.current = t;
      setPedidos(l);
      setEquipe(t);
    };

    const ciclo = () => {
      const fase = passo++ % 4;
      const l = lista.current;
      const t = time.current;
      if (fase === 0) {
        // 1. pedido novo pelo site
        const n = l[0].n + 1;
        const p: Pedido = { n, ...NOVOS[n % NOVOS.length], status: "aberto", site: true };
        salva([p, ...l].slice(0, 8), t);
        setNovo(n);
        setMudou(n);
        setAviso({ n, texto: `Pedido #${n} pelo site · ${p.cliente}`, saindo: false });
        daqui(2000, () => setAviso((a) => (a && a.n === n ? { ...a, saindo: true } : a)));
        daqui(2400, () => setAviso((a) => (a && a.n === n ? null : a)));
      } else if (fase === 1) {
        // 2. o mais antigo da fila sai para a rua com quem acertou por último (ou com o primeiro livre)
        const alvo = [...l].reverse().find((p) => p.status === "aberto");
        if (!alvo) return;
        const livre = t.find((e) => e.acertou) ?? t[alvo.n % t.length];
        salva(
          l.map((p) => (p === alvo ? { ...p, status: "em_rota", quem: livre.curto } : p)),
          t.map((e) => (e === livre ? { ...e, acertou: false } : e)),
        );
        setMudou(alvo.n);
      } else if (fase === 2) {
        // 3. entrega confirmada: o vendido sobe e o entregador passa a dever o valor
        const alvo = [...l].reverse().find((p) => p.status === "em_rota");
        if (!alvo) return;
        salva(
          l.map((p) => (p === alvo ? { ...p, status: "entregue" } : p)),
          t.map((e) => (e.curto === alvo.quem ? { ...e, cents: e.cents + alvo.cents, acertou: false } : e)),
        );
        setMudou(alvo.n);
        setVendido((v) => ({ cents: v.cents + alvo.cents, entregues: v.entregues + 1 }));
      } else {
        // 4. quem tem mais dinheiro volta e acerta: o valor rola até zero e o "Acertado" entra no lugar
        const alvo = [...t].sort((a, b) => b.cents - a.cents)[0];
        if (!alvo || alvo.cents === 0) return;
        setAcertando(alvo.curto);
        salva(l, t.map((e) => (e === alvo ? { ...e, cents: 0 } : e)));
        daqui(1100, () => {
          salva(lista.current, time.current.map((e) => (e.curto === alvo.curto ? { ...e, acertou: true } : e)));
          setAcertando(null);
        });
      }
    };
    ciclo();
    const id = setInterval(ciclo, 2800);
    return () => {
      clearInterval(id);
      timers.forEach(clearTimeout);
    };
  }, [ativo]);

  const conta = (s: Status) => pedidos.filter((p) => p.status === s).length;
  const naRua = equipe.reduce((s, e) => s + e.cents, 0);
  const naRuaCom = equipe.filter((e) => e.cents > 0).length;

  return (
    <div ref={caixa} data-parado={ativo ? undefined : ""} className="pv relative flex text-left text-[13px]" aria-hidden="true">
      <aside className="hidden w-52 shrink-0 border-r border-line p-4 md:block">
        <Logo size={20} />
        <p className="mt-2 mb-5 truncate text-[12px] text-muted">Distribuidora Fonte Azul</p>
        <ul className="space-y-0.5">
          {nav.map(([Icone, rotulo]) => (
            <li key={rotulo} className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 ${rotulo === "Painel" ? "bg-subtle font-medium text-fg" : "text-muted"}`}>
              <Icone size={15} strokeWidth={1.75} />
              {rotulo}
            </li>
          ))}
        </ul>
      </aside>

      <div className="min-w-0 flex-1 p-5 sm:p-7">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[12px] text-muted first-letter:uppercase" suppressHydrationWarning>{hoje.format(new Date())}</p>
            <p className="text-[19px] font-semibold tracking-[-0.02em]">Painel do dia</p>
          </div>
          <span className="rounded-md bg-fg px-3 py-1.5 text-[12px] font-medium text-bg">Novo pedido</span>
        </div>

        {/* o aviso do pedido pelo site: entra com mola no canto e sai encolhendo, nunca some seco */}
        {aviso && (
          <div key={aviso.n} className={`pt-aviso hidden sm:flex ${aviso.saindo ? "pt-aviso-sai" : ""}`}>
            <Globe size={14} strokeWidth={2} className="text-accent" />
            {aviso.texto}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 divide-x divide-line rounded-xl border border-line bg-surface sm:grid-cols-3">
          <div className="p-4">
            <p className="text-[12px] text-muted">Vendido hoje</p>
            <LiveNumber value={vendido.cents} cents className="mt-1 text-[22px] font-semibold tracking-[-0.03em]" />
            <p className="mt-1 text-[12px] text-muted">
              <LiveNumber value={vendido.entregues} /> entregues · <span className="text-ok">+12% que ontem</span>
            </p>
          </div>
          {/* o divide-x põe borda no fim de quem não é o último; no celular o terceiro some e a borda sobrava */}
          <div className="p-4 max-sm:border-e-0">
            <p className="text-[12px] text-muted">Dinheiro na rua</p>
            <LiveNumber value={naRua} cents className="mt-1 text-[22px] font-semibold tracking-[-0.03em]" />
            <p className="mt-1 text-[12px] text-muted">
              com <LiveNumber value={naRuaCom} /> entregadores, a acertar
            </p>
          </div>
          {/* no celular cabem dois números inteiros; o terceiro cortado pela borda parecia defeito */}
          <div className="hidden p-4 sm:block">
            <p className="text-[12px] text-muted">Fila agora</p>
            <p className="mt-1 text-[22px] font-semibold tracking-[-0.03em]">
              <LiveNumber value={conta("aberto")} /> <span className="text-[14px] font-normal text-muted">aguardando</span>
            </p>
            <p className="mt-1 text-[12px] text-muted">
              <LiveNumber value={conta("em_rota")} /> em rota
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <p className="border-b border-line px-4 py-2.5 font-medium">Pedidos de hoje</p>
            <ul>
              {pedidos.map((p) => (
                // a linha nova abre espaço com mola (grid de 0fr para 1fr) e empurra as de baixo, em vez de aparecer por cima
                <li key={p.n} className={`pt-linha ${novo === p.n ? "pt-entra" : ""}`}>
                  <div className={`flex min-h-0 items-center gap-3 border-b border-line px-4 py-2.5 ${mudou === p.n ? "pv-mudou" : ""}`}>
                    <span className="num hidden w-8 text-muted sm:inline">#{p.n}</span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{p.cliente}</span>
                        {p.site && <span className="shrink-0 rounded bg-accent-soft px-1.5 text-[11px] font-semibold text-accent">Site</span>}
                      </span>
                      {/* quem levou vai junto do item: uma coluna só para o nome do entregador cortava o nome do cliente */}
                      <span className="mt-0.5 block truncate text-[12px] text-muted">
                        {p.item}
                        {p.quem && ` · ${p.quem}`}
                      </span>
                    </span>
                    <span key={p.status} className="pv-troca w-24">
                      <StatusBadge status={p.status} />
                    </span>
                    {/* no celular a situação fica e o valor sai: com os dois, o nome do cliente sobrava em quatro letras */}
                    <span className="num hidden w-20 text-right font-medium sm:inline">{formatBRL(p.cents)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden rounded-xl border border-line bg-surface lg:block">
            <p className="border-b border-line px-4 py-2.5 font-medium">Acertos de hoje</p>
            {equipe.map((e, i) => (
              <div key={e.nome} className={`flex items-center gap-2.5 border-b border-line px-4 py-2.5 last:border-0 ${acertando === e.curto ? "pt-acertando" : ""}`}>
                {/* na rua: ponto que pulsa, cada um no seu tempo para nada piscar junto (referência: Sierra) */}
                <span className={`pt-ponto ${e.acertou ? "pt-ponto-loja" : ""}`} style={{ "--t": `${2.1 + i * 0.35}s` } as React.CSSProperties} />
                <span className="min-w-0 flex-1 truncate">{e.nome}</span>
                {e.acertou ? (
                  <span key="ok" className="pv-troca inline-flex items-center gap-1 text-[12px] font-medium text-ok">
                    <Check size={13} strokeWidth={2.5} /> Acertado
                  </span>
                ) : (
                  <LiveNumber value={e.cents} cents className="num font-medium" />
                )}
              </div>
            ))}
            <p className="px-4 py-2.5 text-[12px] text-muted">Cada entrega soma no acerto de quem levou.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
