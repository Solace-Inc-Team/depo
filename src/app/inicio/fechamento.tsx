import Link from "next/link";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { Logo } from "@/components/logo";
import { StatusSistema } from "@/components/status-sistema";
import { DIAS_GRATIS, INCLUSO, PRECO, WHATSAPP, linkWhatsApp } from "./contato";
import { Peca } from "./peca";
import { FechoDia } from "./fecho-dia";

// Preço, perguntas e o fechamento da vitrine. O fechamento termina o mesmo dia do Painel da abertura:
// a frase e os botões de um lado, o fechamento do caixa do outro, com o dinheiro na rua indo a zero.

const perguntas = [
  ["Precisa instalar alguma coisa?", "Não. O depo abre no navegador do computador e do celular. No celular do entregador dá para pôr um ícone na tela inicial, como um aplicativo."],
  ["Emite nota fiscal?", "Ainda não. O depo cuida da operação: pedido, entrega, estoque e caixa. A nota continua no emissor que você já usa."],
  ["E se o entregador não tiver celular?", "Funciona igual. Ele sai com a folha da rota impressa, com endereço, troco e o QR do Pix de cada pedido, e na volta a loja marca o que foi entregue."],
  ["E se o celular do entregador ficar sem internet?", "Ele confirma a entrega mesmo assim. A confirmação fica guardada no aparelho e é enviada sozinha quando o sinal volta, sem duplicar."],
  ["O cliente consegue pedir sozinho?", "Sim. Cada loja tem um link de pedido. O pedido cai na fila com o selo do site e, se for Pix, o cliente já recebe o QR para pagar."],
  ["Quem trabalha comigo vê tudo?", "Não. São quatro perfis, dono, caixa, atendente e entregador, e cada um vê só o que é seu."],
  ["Se eu quiser sair, levo meus dados?", "Sim. O dono baixa todos os dados da empresa em planilhas, num arquivo só, quando quiser."],
];

const zap = WHATSAPP ? linkWhatsApp("Olá! Quero conhecer o depo para a minha revenda.") : "";

export function PrecoPerguntas() {
  return (
    <section className="mx-auto grid max-w-6xl gap-16 px-4 pb-12 sm:px-6 sm:pb-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
      {/* parado ao lado das perguntas: grudado na rolagem ele subia e descia sozinho por uma faixa curta, e parecia solto */}
      <div id="preco" className="w-full max-w-md scroll-mt-24 lg:max-w-none lg:self-start">
        <Peca className="bento">
          <p className="text-[13px] font-medium text-accent">Preço</p>
          <h2 className="mt-3 text-[2rem] leading-[1.08] font-semibold tracking-[-0.04em] sm:text-[2.25rem]">
            {PRECO}
            <span className="text-[1.125rem] font-medium tracking-normal text-muted"> por mês</span>
          </h2>
          <p className="mt-3 text-muted">Com tudo o que está nesta página, para a equipe inteira. Os primeiros {DIAS_GRATIS} dias são grátis.</p>
          <ul className="mt-6 space-y-2.5 border-t border-line pt-6 text-[15px]">
            {INCLUSO.map((x) => (
              <li key={x} className="flex items-center gap-3">
                <Check size={15} strokeWidth={2.25} className="shrink-0 text-accent" aria-hidden="true" />
                {x}
              </li>
            ))}
          </ul>
          <Link href="/cadastro" className="btn btn-primary mt-8 h-11 w-full justify-center px-5 text-[15px]">
            Criar conta <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Peca>
      </div>

      {/* ao lado do preço, o rótulo desce o recuo do cartão para os dois começarem na mesma linha, e o título
          fica menor que o preço, que é quem manda aqui */}
      <div id="perguntas" className="scroll-mt-24 lg:pt-[25px]">
        <p className="text-[13px] font-medium text-accent">Perguntas</p>
        <h2 className="mt-3 text-[2rem] leading-[1.08] font-semibold tracking-[-0.04em] sm:text-[2.25rem] lg:text-[1.75rem]">O que todo dono pergunta.</h2>
        <div className="mt-6 border-t border-line">
          {perguntas.map(([q, a]) => (
            <details key={q} name="perguntas" className="pergunta border-b border-line">
              <summary className="flex cursor-pointer items-center justify-between gap-4 py-4 text-[16px] font-medium">
                {q}
                <span aria-hidden="true" className="pergunta-sinal" />
              </summary>
              <p className="pb-5 text-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Fechamento() {
  return (
    <>
      <section className="relative isolate overflow-hidden">
        <div aria-hidden="true" className="fecho-brilho absolute inset-0 -z-10" />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-24 sm:px-6 sm:py-32 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className="max-w-[14ch] text-[2.5rem] leading-[1.02] font-semibold tracking-[-0.045em] text-balance sm:text-[3.5rem]">
              Feche o dia com tudo batendo.
            </h2>
            <p className="mt-5 max-w-[30rem] text-[16px] text-muted sm:text-[18px]">Do primeiro pedido da manhã ao acerto da noite.</p>
            <div className="mt-8 grid gap-3 sm:flex">
              <Link href="/cadastro" className="btn btn-primary h-11 justify-center px-5 text-[15px]">
                Criar conta <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              {zap && (
                <a href={zap} target="_blank" rel="noopener noreferrer" className="btn h-11 justify-center px-5 text-[15px]">
                  <MessageCircle className="size-4" aria-hidden="true" /> Conversar no WhatsApp
                </a>
              )}
            </div>
          </div>
          <FechoDia />
        </div>
      </section>

      <footer className="linha-suave">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-[13px] text-muted sm:px-6">
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Logo size={18} />
            <span>Um produto Solace.</span>
            <StatusSistema />
          </span>
          <nav aria-label="Rodapé" className="flex gap-5">
            <Link href="/termos" className="alvo hover:text-fg">Termos de uso</Link>
            <Link href="/privacidade" className="alvo hover:text-fg">Privacidade</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
