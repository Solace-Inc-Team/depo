import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/logo";
import { PainelTrabalhando } from "./painel-trabalhando";
import { LuzAgua } from "./luz-agua";
import { VidaDoPedido } from "./vida-do-pedido";
import { Fatos } from "./fatos";
import { Mosaico } from "./mosaico";
import { Fechamento, PrecoPerguntas } from "./fechamento";
import "./vitrine.css";

// A vitrine. Abertura com a luz atravessando a água (o método da Raycast, com água no lugar do vidro) e o
// Painel real trabalhando sozinho; depois os fatos curtos, um pedido real atravessando o dia, os detalhes,
// preço e perguntas, e o fechamento com a mesma luz do topo. Sempre escura.
export const metadata = {
  title: { absolute: "depo: gestão para revendas de água e gás" },
  description: "Pedido, entrega, vasilhames e acerto de caixa num lugar só, para revendas de água e gás.",
  // a vitrine abre em "/" para quem não está logado e em /inicio para quem está: os buscadores contam uma só
  alternates: { canonical: "/" },
};

const atraso = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export default function Inicio() {
  return (
    <div className="pagina-escura overflow-x-clip">
      <header className="site-header sticky top-0 z-20 border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/inicio" aria-label="depo, início" className="alvo">
            <Logo animar="entrada" />
          </Link>
          <Link href="/login" className="btn px-3 text-[13px] fino:h-8">Entrar</Link>
        </div>
      </header>

      <main>
        <section className="vitrine-topo relative isolate -mt-14 pt-14">
          <LuzAgua className="absolute inset-0 -z-10" />
          <div className="mx-auto max-w-6xl px-4 pt-20 sm:px-6 sm:pt-28">
            <h1 style={atraso(0)} className="vitrine-titulo hero-in">
              Saiba quanto cada entregador te deve.
            </h1>
            <p style={atraso(90)} className="hero-in mt-5 max-w-[34rem] text-[16px] leading-relaxed text-muted sm:text-[18px]">
              Pedido, entrega, vasilhame e acerto de caixa da sua revenda de água e gás, num lugar só.
            </p>
            <div style={atraso(160)} className="hero-in mt-8 flex flex-wrap gap-3">
              <Link href="/cadastro" className="btn btn-primary h-11 px-5 text-[15px]">
                Criar conta <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <a href="#como-funciona" className="btn h-11 px-5 text-[15px]">Ver como funciona</a>
            </div>
          </div>
          <div style={atraso(260)} className="hero-in mx-auto mt-16 max-w-6xl px-4 sm:mt-20 sm:px-6">
            <div data-luz-ancora className="vitrine-tela">
              <PainelTrabalhando />
            </div>
          </div>
        </section>
        <Fatos />
        <VidaDoPedido />
        <Mosaico />
        <PrecoPerguntas />
        <Fechamento />
      </main>
    </div>
  );
}
