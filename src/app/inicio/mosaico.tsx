import { InView } from "@/components/in-view";
import { NivelVasilhame } from "@/components/nivel-vasilhame";
import { DemoPortal } from "./demo-portal";
import { MiniEstorno, MiniExportar, MiniSoSua } from "./detalhes";
import { Peca } from "./peca";

// Os detalhes em peças menores, cada uma com a sua prova. É o mosaico da página atual, com o Spotlight Card
// (a luz que segue o cursor e passa para a peça vizinha): aqui o hover faz sentido porque é uma grade de peças
// paradas; no Painel e no pedido, que já se mexem sozinhos, ficou de fora.
export function Mosaico() {
  return (
    <section
      style={{ "--luz": "color-mix(in srgb, var(--marca) 45%, var(--chama))" } as React.CSSProperties}
      className="mx-auto max-w-6xl px-4 pb-28 sm:px-6 sm:pb-36"
    >
      <p className="text-[13px] font-medium text-accent">Os detalhes</p>
      <h2 className="mt-3 max-w-[22ch] text-[2rem] leading-[1.08] font-semibold tracking-[-0.04em] text-balance sm:text-[2.75rem]">
        Feito em cima do que dá errado numa revenda.
      </h2>
      <p className="mt-4 max-w-[34rem] text-[16px] leading-relaxed text-muted sm:text-[17px]">O que não aparece no dia bom e salva o dia ruim.</p>

      <InView className="mt-14 grid gap-4 lg:grid-cols-3">
        <Peca className="bento lg:row-span-2">
          <h3 className="text-[17px] font-semibold tracking-tight">Pedido pelo link, com Pix</h3>
          <p className="mt-1.5 text-muted">O cliente pede sozinho e já recebe o QR para pagar.</p>
          <div
            role="img"
            aria-label="No celular, o cliente põe um Gás P13, escolhe Pix e faz o pedido; aparece Pedido #62 recebido com o QR do Pix"
            className="fundo-sobe -mx-6 -mb-6 mt-6"
          >
            <DemoPortal escuro />
          </div>
        </Peca>

        <Peca className="bento lg:col-span-2">
          <h3 className="text-[17px] font-semibold tracking-tight">Estoque que fecha sozinho</h3>
          <p className="mt-1.5 text-muted">Saiu cheio, voltou vazio. Cliente sem vazio para trocar paga o vasilhame; o amassado sai como avariado.</p>
          <div className="estoque-mosaico mt-8 flex flex-wrap items-end gap-x-12 gap-y-6">
            {[
              { nome: "Galão de água 20L", cheios: 40, vazios: 19, baixo: false },
              { nome: "Gás P13", cheios: 41, vazios: 11, baixo: false },
              { nome: "Gás P45", cheios: 4, vazios: 9, baixo: true },
            ].map((p, i) => (
              <div key={p.nome} className="flex items-end gap-3">
                <NivelVasilhame nome={p.nome} cheios={p.cheios} vazios={p.vazios} baixo={p.baixo} ordem={i} />
                <div className="leading-tight">
                  <p className="num text-[22px] font-semibold tracking-[-0.03em]">{p.cheios}</p>
                  <p className={`text-[12px] ${p.baixo ? "text-warn-fg" : "text-muted"}`}>{p.baixo ? `${p.nome}, abaixo do mínimo` : `${p.nome}, cheios`}</p>
                </div>
              </div>
            ))}
          </div>
        </Peca>

        <Peca className="bento">
          <h3 className="text-[17px] font-semibold tracking-tight">Ninguém apaga nada</h3>
          <p className="mt-1.5 text-muted">Erro se corrige com estorno, com a senha de quem está logado, e fica no histórico.</p>
          <MiniEstorno />
        </Peca>

        <Peca className="bento">
          <h3 className="text-[17px] font-semibold tracking-tight">O que é seu, só você vê</h3>
          <p className="mt-1.5 text-muted">Cada revenda separada das outras, até no banco de dados.</p>
          <MiniSoSua />
        </Peca>

        <Peca className="bento grid items-center gap-6 lg:col-span-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div>
            <h3 className="text-[17px] font-semibold tracking-tight">Seus dados, quando quiser</h3>
            <p className="mt-1.5 text-muted">Relatórios por dia, entregador e produto, e tudo em planilha para baixar. Se um dia quiser sair, os dados vão com você.</p>
          </div>
          <MiniExportar />
        </Peca>
      </InView>
    </section>
  );
}
