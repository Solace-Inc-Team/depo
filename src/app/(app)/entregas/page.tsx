import { cloneElement, ViewTransition } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withTenant } from "@/db";
import { getSettings, itemsForOrders, listDrivers, listOrders, listShifts, listViagens, programadosParaHoje, vaziosABuscar } from "@/domain/queries";
import { duracao, todayISO } from "@/lib/period";
import { ActionForm } from "@/components/action-form";
import { buscarVazioAction, confirmPixAction, dispatchAction, lancarProgramadoAction, pularProgramadoAction } from "@/app/actions";
import { after } from "next/server";
import { cancelarPixVencidos, PRAZO_PAGAR_MS } from "@/domain/pix";
import { Empty, Money, PageHeader, SiteBadge, fmtTime, paymentLabel } from "@/components/ui";
import { ResultadoRua } from "@/components/resultado-rua";
import { Check, ChevronDown, MessageCircle, PackageCheck, Printer } from "lucide-react";
import { siteUrl } from "@/lib/request";
import { linkWhatsApp, mensagemSaida } from "@/lib/whatsapp";
import { formatBRL } from "@/lib/money";
import { cashOf, expectedCash } from "@/lib/cash";
import { JanelaAcao } from "@/components/janela-acao";
import { Marcar } from "@/components/controles";
import { FORM_GRUPO, SaidaEmGrupo } from "./saida-grupo";
import { AcertoVolta } from "./acerto-volta";
import { sugerirEntregadores } from "@/lib/sugestao";
import { SaidaEntregador } from "./saida";
import { buscarTambem } from "@/lib/vazios";

export const metadata = { title: "Entregas" };

const minutesSince = (d: Date | null) => (d ? Math.floor((Date.now() - d.getTime()) / 60000) : 0);
// o cabeçalho de cada entregador e o rodapé do acerto deslizam junto com os cartões: sem isso, depois de um acerto
// o cabeçalho pulava na hora e os cartões de baixo desciam sozinhos, longe dele e por fora da borda do painel
const Desliza = ({ nome, children }: { nome: string; children: React.ReactElement }) => (
  <ViewTransition name={nome} update="move" enter="item-in" exit="item-out" default="none">
    {children}
  </ViewTransition>
);
// o mesmo nome na fila e na rua: quando o pedido sai, o cartão desliza de uma coluna para a outra
// data-vt: o cartão já entra pela própria transição; depois da primeira cascata da tela, a de linha não roda por cima (globals.css)
const Card = ({ id, children }: { id: string; children: React.ReactElement<{ "data-vt"?: boolean }> }) => (
  <ViewTransition name={`pedido-${id}`} share="morph" update="move" enter="item-in" exit="item-out" default="none">
    {cloneElement(children, { "data-vt": true })}
  </ViewTransition>
);

// na rua há mais de um dia não é atraso, é pedido esquecido: o aviso pede para conferir em vez de alarmar
const esquecido = (min: number) => min >= 1440;

// "há 0 min" parecia defeito: antes do primeiro minuto é "agora"
const ha = (min: number) => (min < 1 ? "agora" : `há ${duracao(min)}`);

export default async function Entregas() {
  const user = await requireUser("dono", "atendente", "caixa");
  const base = await siteUrl();
  // depois de a tela ir para o navegador: a conferência pergunta ao Mercado Pago (até 10 s cada) e pedido esperando
  // Pix não está na fila de entrega, então a tela não precisa esperar por ela
  after(() => cancelarPixVencidos(user.tenantId));
  const [aPagar, waiting, inRoute, drivers, open, settings, viagens, programados, aBuscar] = await withTenant(user.tenantId, () =>
    Promise.all([
      listOrders(user.tenantId, { status: "aguardando_pagamento", branchId: user.branchId }),
      listOrders(user.tenantId, { status: "aberto", branchId: user.branchId }),
      listOrders(user.tenantId, { status: "em_rota", branchId: user.branchId }),
      listDrivers(user.tenantId, user.branchId),
      listShifts(user.tenantId, user.branchId, "aberto"),
      getSettings(user.tenantId),
      listViagens(user.tenantId, user.branchId),
      programadosParaHoje(user.tenantId, user.branchId),
      vaziosABuscar(user.tenantId, user.branchId),
    ]),
  );
  // os vasilhames das entregas que esperam acerto: no acerto da volta marca-se o vazio que ficou com o cliente
  const vasilhames = (
    await withTenant(user.tenantId, () => itemsForOrders(user.tenantId, viagens.filter((o) => o.status === "entregue").map((o) => o.id)))
  ).filter((i) => i.returnsEmpty && (i.deliveredQuantity ?? i.quantity) - i.emptiesPending > 0);
  const onShift = drivers.filter((d) => open.some((s) => s.driverId === d.id));
  // mais antigo primeiro: é o próximo a sair
  const queue = [...waiting].reverse();
  // entregador sugerido para cada pedido da fila: quem já vai para o bairro, senão quem está mais livre
  const sugestoes = sugerirEntregadores(
    queue.map((o) => ({ id: o.id, endereco: o.customerAddress })),
    onShift.map((d) => {
      const turno = open.find((s) => s.driverId === d.id)!;
      return {
        id: d.id,
        nome: d.name,
        enderecosNaRua: inRoute.filter((o) => o.driverId === d.id).map((o) => o.customerAddress),
        entreguesNoTurno: turno.orderCount - turno.inRoute,
      };
    }),
  );
  const primeiroNome = (id: string) => onShift.find((d) => d.id === id)?.name.split(" ")[0] ?? "";
  const late = (o: { createdAt: Date }) => minutesSince(o.createdAt) > settings.lateAfterMinutes;
  const lateCount = [...waiting, ...inRoute].filter(late).length;
  // mais de um pedido na fila e alguém para levar: dá para marcar vários e mandar numa saída só
  const podeJuntar = onShift.length > 0 && queue.length > 1;
  // quem confere o dinheiro do entregador: o dono ou o caixa
  const confere = user.role !== "atendente";

  return (
    <>
      <PageHeader
        title="Entregas"
        description={
          lateCount
            ? `${lateCount} ${lateCount === 1 ? "pedido passou" : "pedidos passaram"} de ${duracao(settings.lateAfterMinutes)} desde que ${lateCount === 1 ? "foi lançado" : "foram lançados"}.`
            : undefined
        }
      />

      {/* pedidos do site no Pix que ainda não foram pagos: ficam fora da fila até o Pix cair */}
      {aPagar.length > 0 && (
        <section className="panel mb-6">
          <h2 className="h2 border-b border-line px-4 py-3">
            Esperando o Pix <span className="font-normal text-muted">({aPagar.length})</span>
          </h2>
          <ul>
            {[...aPagar].reverse().map((o, i) => (
              <Card key={o.id} id={o.id}>
                <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-0">
                  <div className="min-w-0 wrap-anywhere">
                    <Link href={`/pedidos/${o.id}`} className="font-medium hover:text-accent">
                      <span className="num text-muted">#{o.number}</span> {o.customerName ?? "Cliente"}
                    </Link>
                    <p className="text-sm text-muted">
                      <Money cents={o.totalCents} /> no Pix
                      {o.pixAutomatico
                        ? `, confirma sozinho; cancela às ${fmtTime(new Date(o.createdAt.getTime() + PRAZO_PAGAR_MS))} se não pagar`
                        : ", confira no extrato antes de liberar"}
                    </p>
                  </div>
                  {/* sem Mercado Pago, quem confirma é a loja: viu no extrato, o pedido entra na fila */}
                  {!o.pixAutomatico && user.role !== "atendente" && (
                    <ActionForm action={confirmPixAction} confirm={`Confirmar que o Pix de ${formatBRL(o.totalCents)} do pedido #${o.number} caiu no extrato? O pedido entra na fila de entrega.`}>
                      <input type="hidden" name="orderId" value={o.id} />
                      {/* botão cheio só no primeiro de cada lista: com um em cada linha, nenhum se destacava */}
                      <button className={`btn ${i === 0 ? "btn-primary" : ""}`}>Recebi o Pix</button>
                    </ActionForm>
                  )}
                </li>
              </Card>
            ))}
          </ul>
        </section>
      )}

      {/* entregas programadas do dia: a atendente lança com um toque (vai para a fila) ou pula para a próxima data */}
      {/* a seção entra e sai animada, e as colunas de baixo deslizam junto quando ela encolhe ou some */}
      {programados.length > 0 && (
        <Desliza nome="programados">
        <section className="panel mb-6">
          <h2 className="h2 border-b border-line px-4 py-3">
            Programados para hoje <span className="font-normal text-muted">({programados.length})</span>
          </h2>
          <ul>
            {programados.map((p, i) => {
              const atraso = Math.round((Date.parse(todayISO()) - Date.parse(p.proxima)) / 86400e3);
              return (
                <Desliza key={p.id} nome={`programado-${p.id}`}>
                  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-0">
                    <div className="min-w-0">
                      <Link href={`/clientes/${p.customerId}`} className="alvo font-semibold hover:text-accent">
                        {p.clienteNome}
                      </Link>
                      {atraso > 0 && (
                        <span className="ml-2 text-[13px] font-medium text-warn-fg">{atraso === 1 ? "era para ontem" : `atrasado ${atraso} dias`}</span>
                      )}
                      {/* como os cartões da fila: endereço, valor e pagamento; os itens embaixo */}
                      <p className="text-sm text-muted">
                        {p.endereco || "Sem endereço"}. <Money cents={p.totalCents} />, {paymentLabel[p.paymentMethod].toLowerCase()}
                      </p>
                      <p className="text-[13px] text-muted">{p.resumo}</p>
                    </div>
                    <div className="flex gap-2">
                      <ActionForm action={pularProgramadoAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="btn">Pular</button>
                      </ActionForm>
                      <ActionForm action={lancarProgramadoAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className={`btn ${i === 0 ? "btn-primary" : ""}`}>Lançar pedido</button>
                      </ActionForm>
                    </div>
                  </li>
                </Desliza>
              );
            })}
          </ul>
        </section>
        </Desliza>
      )}

      <Desliza nome="entregas-colunas">
      {/* cada coluna com a altura do que tem: vazia, a da esquerda esticava até o fim da dos entregadores */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section className="panel">
          <h2 className="h2 border-b border-line px-4 py-3">
            Aguardando saída <span className="font-normal text-muted">({queue.length})</span>
          </h2>
          {queue.length ? (
            <ul>
              {queue.map((o, i) => (
                <Card key={o.id} id={o.id}>
                  <li className={`border-b border-line px-4 py-3 last:border-0 ${minutesSince(o.createdAt) < 1 ? "row-new" : ""}`}>
                    {/* em 320 px o selo de atraso desce para a linha de baixo em vez de cortar o nome do cliente */}
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      {podeJuntar && (
                        // o rótulo em volta dá ao toque 44 px, sem aumentar a caixa nem afastar o título
                        <label className="-m-[13px] flex shrink-0 cursor-pointer self-center p-[13px]">
                          <Marcar form={FORM_GRUPO} name="orderId" value={o.id} aria-label={`Marcar o pedido #${o.number} para sair junto`} />
                        </label>
                      )}
                      <Link href={`/pedidos/${o.id}`} className="alvo mr-auto min-w-[9rem] truncate font-semibold hover:text-accent">
                        <span className="num text-muted">#{o.number}</span> {o.customerName ?? "Cliente"}
                        {o.origin === "portal" && <SiteBadge />}
                      </Link>
                      <span className={`shrink-0 whitespace-nowrap text-[13px] ${late(o) ? "font-semibold text-danger" : "text-muted"}`}>
                        {late(o) ? "Atrasado, " : ""}{ha(minutesSince(o.createdAt))}
                      </span>
                    </div>
                    <p className="text-sm text-muted wrap-anywhere">
                      {o.customerAddress || "Sem endereço"}. <Money cents={o.totalCents} />, {paymentLabel[o.paymentMethod].toLowerCase()}
                    </p>
                    {o.occurrence && <p className="mt-1 text-sm font-medium text-warn-fg">Voltou da rua: {o.occurrence}</p>}
                    {/* o mesmo cliente ficou com um vazio de outra entrega: o entregador aproveita a viagem */}
                    {buscarTambem(aBuscar, o.customerId, o.id) && (
                      <p className="mt-1 flex items-start gap-1.5 text-sm font-medium text-warn-fg">
                        <PackageCheck size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" /> {buscarTambem(aBuscar, o.customerId, o.id)}
                      </p>
                    )}
                    {/* flex-wrap: o aviso de "escolha o entregador" desce para a linha de baixo em vez de espremer a lista */}
                    {onShift.length > 0 && (
                      <ActionForm action={dispatchAction} className="saida-unica mt-2 flex flex-wrap gap-2">
                        <input type="hidden" name="orderId" value={o.id} />
                        <SaidaEntregador id={`d-${o.id}`} entregadores={onShift.map((d) => ({ id: d.id, name: d.name }))} sugerido={sugestoes.get(o.id)?.entregadorId ?? ""} primario={i === 0} />
                      </ActionForm>
                    )}
                    {/* o porquê da sugestão só quando não é óbvio: o entregador já vai para o mesmo bairro */}
                    {onShift.length > 1 && sugestoes.get(o.id)?.motivo === "bairro" && (
                      <p className="mt-1.5 text-[13px] text-muted">{primeiroNome(sugestoes.get(o.id)!.entregadorId)} já vai ao bairro {sugestoes.get(o.id)!.bairroEscrito}</p>
                    )}
                  </li>
                </Card>
              ))}
            </ul>
          ) : (
            <Empty>Nenhum pedido esperando.</Empty>
          )}
          {queue.length > 0 && onShift.length === 0 && (
            <p className="border-t border-line px-4 py-3 text-sm text-muted">
              Nenhum entregador com turno aberto. <Link href="/caixa" className="text-accent underline">Abrir turno</Link>
            </p>
          )}
        </section>

        <section className="panel lg:self-start">
          {/* a lista é de quem está em turno (livre ou na rua); o número é de pedidos que estão na rua */}
          <h2 className="h2 flex items-baseline justify-between gap-3 border-b border-line px-4 py-3">
            Entregadores em turno
            {inRoute.length > 0 && <span className="text-[13px] font-normal text-muted">{inRoute.length === 1 ? "1 pedido na rua" : `${inRoute.length} pedidos na rua`}</span>}
          </h2>
          {onShift.length ? (
            onShift.map((d) => {
              // a viagem dele: o que está na rua e o que já entregou e ainda não foi acertado
              const daViagem = viagens.filter((o) => o.driverId === d.id);
              const naRua = daViagem.filter((o) => o.status === "em_rota");
              const entregues = daViagem.filter((o) => o.status === "entregue");
              const tripId = (entregues[0] ?? daViagem[0])?.tripId;
              const daVolta = daViagem.filter((o) => o.tripId === tripId);
              const esperado = expectedCash(0, daVolta);
              return (
                <div key={d.id} className="border-b border-line last:border-0">
                  {/* com pedidos, o nome é cabeçalho do grupo; livre, é uma linha comum: está pronto para sair */}
                  <Desliza nome={`entregador-${d.id}`}>
                  <p className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 text-[13px] font-medium ${daViagem.length ? "bg-subtle py-2" : "py-3"}`}>
                    <span>{d.name}</span>
                    {daViagem.length ? (
                      <span className="flex items-center gap-3 text-muted">
                        {[naRua.length && `${naRua.length} na rua`, entregues.length && `${entregues.length} ${entregues.length === 1 ? "entregue" : "entregues"}`].filter(Boolean).join(", ")}
                        {/* para quem sai sem celular: a folha com tudo que ele precisa na rua */}
                        {naRua.length > 0 && (
                          <Link href={`/entregas/rota/${d.id}`} className="btn btn-sm tap gap-1.5 font-normal">
                            <Printer size={13} strokeWidth={1.75} aria-hidden="true" />
                            Folha da rota
                          </Link>
                        )}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-ok">
                        <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
                        livre
                      </span>
                    )}
                  </p>
                  </Desliza>
                  {daViagem.map((o) => (
                    <Card key={o.id} id={o.id}>
                      {o.status === "entregue" ? (
                        // entregue: fica aqui, apagado, até o acerto da volta
                        <div className="viagem-entregue flex flex-wrap items-center justify-between gap-x-3 border-b border-line/60 px-4 py-2.5 last:border-0">
                          <Link href={`/pedidos/${o.id}`} className="-my-3 flex min-w-0 items-center gap-1.5 py-3 hover:text-fg">
                            <Check size={14} strokeWidth={2} className="shrink-0 self-center text-ok" aria-hidden="true" />
                            <span className="min-w-0 wrap-anywhere">
                              <span className="num">#{o.number}</span> {o.customerName ?? "Cliente"}
                            </span>
                          </Link>
                          <span className="text-[13px]">
                            {cashOf(o) > 0 ? <><Money cents={cashOf(o)} /> em dinheiro</> : paymentLabel[o.paymentMethod]}
                            {o.deliveredAt && `, às ${fmtTime(o.deliveredAt)}`}
                          </span>
                        </div>
                      ) : (
                      <div className={`border-b border-line/60 px-4 py-2.5 last:border-0 ${minutesSince(o.dispatchedAt) < 1 ? "row-new" : ""}`}>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <Link href={`/pedidos/${o.id}`} className="min-w-0 wrap-anywhere hover:text-accent">
                            <span className="num text-muted">#{o.number}</span> {o.customerName ?? "Cliente"}
                            <span className="block text-sm text-muted">{o.customerAddress}</span>
                            {buscarTambem(aBuscar, o.customerId, o.id) && (
                              <span className="mt-0.5 flex items-start gap-1.5 text-sm font-medium text-warn-fg">
                                <PackageCheck size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" /> {buscarTambem(aBuscar, o.customerId, o.id)}
                              </span>
                            )}
                          </Link>
                          <span className={`text-[13px] ${esquecido(minutesSince(o.dispatchedAt)) ? "font-medium text-warn-fg" : late(o) ? "font-semibold text-danger" : "text-muted"}`}>
                            saiu {ha(minutesSince(o.dispatchedAt))}
                            {esquecido(minutesSince(o.dispatchedAt)) && ". Confira se foi entregue"}
                            {/* o atraso também em palavra: a cor sozinha não chega a quem não distingue vermelho */}
                            {!esquecido(minutesSince(o.dispatchedAt)) && late(o) && ", atrasado"}
                            {!late(o) && minutesSince(o.createdAt) >= 0.7 * Math.max(1, settings.lateAfterMinutes) && <span className="sr-only">, perto do limite</span>}
                          </span>
                        </div>
                        {/* quanto do tempo de atraso da loja já passou: o dono vê quem está perto do limite antes de ler o número.
                            Cinza até 70%, âmbar perto do limite, vermelho passado; esquecido há dias fica âmbar, como o texto */}
                        {(() => {
                          const parte = minutesSince(o.createdAt) / Math.max(1, settings.lateAfterMinutes);
                          const cor = esquecido(minutesSince(o.dispatchedAt)) ? "bg-warn" : parte >= 1 ? "bg-danger" : parte >= 0.7 ? "bg-warn" : "bg-muted/50";
                          return (
                            <div aria-hidden="true" className="mt-2 h-0.5 overflow-hidden rounded-full bg-line">
                              <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.min(100, Math.round(parte * 100))}%` }} />
                            </div>
                          );
                        })()}
                        {/* o entregador voltou ou ligou: a loja lança o que aconteceu */}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <ResultadoRua id={o.id} numero={o.number} totalCents={o.totalCents} pagamento={paymentLabel[o.paymentMethod]} />
                          {/* o cliente fica sabendo que saiu, com o link para acompanhar: menos ligação perguntando */}
                          {(() => {
                            const zap = o.customerName
                              ? linkWhatsApp(
                                  o.customerPhone,
                                  mensagemSaida({ cliente: o.customerName, loja: settings.name, numero: o.number, entregador: o.driverName, link: `${base}/pedir/${settings.slug}/acompanhar/${o.trackingId}` }),
                                )
                              : null;
                            return (
                              zap && (
                                <a href={zap} target="_blank" rel="noopener noreferrer" className="btn h-11 px-4 text-[13px] fino:h-8 fino:px-3">
                                  <MessageCircle size={14} strokeWidth={1.75} aria-hidden="true" /> Avisar cliente
                                </a>
                              )
                            );
                          })()}
                        </div>
                      </div>
                      )}
                    </Card>
                  ))}
                  {/* ele voltou à loja: confere o dinheiro das entregas desta viagem */}
                  {confere && entregues.length > 0 && tripId && (
                    <Desliza nome={`volta-${d.id}`}>
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/60 px-4 py-3">
                      <p className="text-[13px] text-muted">
                        {esperado > 0 ? <>Em dinheiro nesta volta: <Money cents={esperado} className="font-semibold text-fg" /></> : "Nada em dinheiro nesta volta"}
                      </p>
                      <JanelaAcao label="Acertar a volta" titulo={`Acerto da volta de ${d.name.split(" ")[0]}`} primario>
                        <AcertoVolta shiftId={daVolta[0].shiftId ?? ""} tripId={tripId} esperado={esperado}>
                          <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                            {daVolta.map((o) => (
                              <li key={o.id} className="flex items-baseline justify-between gap-3 px-3 py-2">
                                <span className="min-w-0 truncate">
                                  <span className="num text-muted">#{o.number}</span> {o.customerName ?? "Cliente"}
                                </span>
                                <span className="shrink-0 text-[13px] text-muted">
                                  {o.status === "em_rota" ? "continua com ele" : cashOf(o) > 0 ? <Money cents={cashOf(o)} className="text-fg" /> : paymentLabel[o.paymentMethod]}
                                </span>
                              </li>
                            ))}
                          </ul>
                          {/* o cliente ainda tinha gás (ou água) no dele e ficou com o vazio: é exceção, então fica recolhido
                              numa pergunta; marcado, o vazio entra em "Vazios a buscar" */}
                          {(() => {
                            const pedido = (id: string) => daVolta.find((o) => o.id === id);
                            const daqui = vasilhames.filter((i) => pedido(i.orderId)).sort((a, b) => (pedido(a.orderId)?.number ?? 0) - (pedido(b.orderId)?.number ?? 0));
                            if (!daqui.length) return null;
                            return (
                              <details>
                                <summary className="btn btn-sm tap cursor-pointer list-none">
                                  Algum vazio ficou com o cliente? <ChevronDown size={14} strokeWidth={1.75} className="nota-seta text-muted" aria-hidden="true" />
                                </summary>
                                <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
                                  {daqui.map((i) => {
                                    const q = (i.deliveredQuantity ?? i.quantity) - i.emptiesPending;
                                    const o = pedido(i.orderId);
                                    return (
                                      <li key={i.id}>
                                        {/* a linha inteira é o alvo do toque (44 px no celular); o controle numa coluna fixa alinha caixinha e seletor */}
                                        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 fino:min-h-9">
                                          <span className="flex w-16 shrink-0 items-center">
                                            {q === 1 ? (
                                              <Marcar name={`vazio:${i.id}`} value="1" />
                                            ) : (
                                              <select name={`vazio:${i.id}`} defaultValue="0" className="input h-11 w-16 px-2 fino:h-8" aria-label={`Vazios de ${i.name} que ficaram com o cliente do pedido #${o?.number}`}>
                                                {Array.from({ length: q + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                                              </select>
                                            )}
                                          </span>
                                          <span className="min-w-0">
                                            <span className="block truncate">
                                              <span className="num text-muted">#{o?.number}</span> {o?.customerName ?? "Cliente"}
                                            </span>
                                            <span className="block text-[13px] text-muted">{q === 1 ? `1 vazio de ${i.name}` : `de ${q} vazios de ${i.name}`}</span>
                                          </span>
                                        </label>
                                      </li>
                                    );
                                  })}
                                </ul>
                              </details>
                            );
                          })()}
                        </AcertoVolta>
                      </JanelaAcao>
                    </div>
                    </Desliza>
                  )}
                </div>
              );
            })
          ) : (
            <Empty>Nenhum entregador em turno.</Empty>
          )}
        </section>
      </div>
      </Desliza>

      {/* vazios que ficaram com o cliente (ainda tinha gás ou água no dele): a loja busca depois e dá baixa aqui */}
      {aBuscar.length > 0 && (
        <Desliza nome="vazios">
        <section id="vazios" className="panel mt-6 scroll-mt-20">
          <h2 className="h2 border-b border-line px-4 py-3">
            Vazios a buscar <span className="font-normal text-muted">({aBuscar.reduce((s, v) => s + v.quantidade, 0)})</span>
          </h2>
          <ul>
            {/* um cliente por linha, com os pedidos dele embaixo: o entregador busca tudo numa ida */}
            {[...Map.groupBy(aBuscar, (v) => v.clienteId ?? v.orderId)].map(([chave, itens]) => (
                <Desliza key={chave} nome={`vazio-${chave}`}>
                  <li className="border-b border-line/60 px-4 py-3 last:border-0">
                    {itens[0].clienteId ? (
                      <Link href={`/clientes/${itens[0].clienteId}`} className="alvo font-semibold hover:text-accent">{itens[0].cliente ?? "Cliente"}</Link>
                    ) : (
                      <p className="font-semibold">{itens[0].cliente ?? "Cliente sem cadastro"}</p>
                    )}
                    {itens[0].endereco && <p className="text-sm text-muted wrap-anywhere">{itens[0].endereco}</p>}
                    <ul className="mt-2 space-y-2">
                      {itens.map((v) => (
                        <Desliza key={v.itemId} nome={`vazio-item-${v.itemId}`}>
                          <li className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
                            <Link href={`/pedidos/${v.orderId}`} className="min-w-0 text-sm hover:text-accent">
                              <span className="num text-muted">#{v.numero}</span> {v.quantidade} {v.quantidade === 1 ? "vazio" : "vazios"} de {v.produto}
                              {v.entregueEm && <span className="text-muted">, entregue {ha(minutesSince(v.entregueEm))}</span>}
                            </Link>
                            <ActionForm action={buscarVazioAction} className="flex gap-2">
                              <input type="hidden" name="itemId" value={v.itemId} />
                              {/* buscou só parte: escolhe quantos voltaram; o resto continua na lista */}
                              {v.quantidade > 1 ? (
                                <select name="quantidade" defaultValue={v.quantidade} className="input h-11 w-16 px-2 fino:h-8" aria-label={`Quantos vazios do pedido #${v.numero} foram buscados`}>
                                  {Array.from({ length: v.quantidade }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}
                                </select>
                              ) : (
                                <input type="hidden" name="quantidade" value="1" />
                              )}
                              <button className="btn h-11 px-4 text-[13px] fino:h-8 fino:px-3">
                                <PackageCheck size={14} strokeWidth={1.75} aria-hidden="true" /> {v.quantidade === 1 ? "Buscamos o vazio" : "Buscamos"}
                              </button>
                            </ActionForm>
                          </li>
                        </Desliza>
                      ))}
                    </ul>
                  </li>
                </Desliza>
            ))}
          </ul>
        </section>
        </Desliza>
      )}
      {/* com um entregador só em turno, a barra já vem com ele */}
      {podeJuntar && <SaidaEmGrupo entregadores={onShift.map((d) => ({ id: d.id, name: d.name }))} sugerido={onShift.length === 1 ? onShift[0].id : ""} fila={queue.map((o) => o.id).join()} />}
    </>
  );
}
