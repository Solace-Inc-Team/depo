import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { dashboard, listDrivers, primeirosPassos, programadosParaHoje, vaziosABuscar, vendidosPorProduto } from "@/domain/queries";
import { previsao, vaziosFaltando } from "@/lib/relatorios";
import { after } from "next/server";
import { cancelarPixVencidos } from "@/domain/pix";
import { contasVencendo } from "@/domain/contas";
import { dataISO, duracao, todayISO } from "@/lib/period";
import { LiveNumber } from "@/components/live-number";
import { SemanaBarras } from "@/components/semana-barras";
import { comparar } from "@/lib/comparativo";
import { DivisaoPagamento } from "@/components/divisao-pagamento";
import { FiltroPainel } from "./filtro-painel";
import { PrimeirosPassos } from "./primeiros-passos";
import { emTesteGratis } from "@/domain/assinatura";
import { Chegada } from "./chegada";
import { PergunteAoDepo } from "./pergunte-ao-depo";
import { assistenteLigado } from "@/domain/assistente";
import { sugestoesVivas } from "@/lib/assistente";
import { PLANO } from "@/lib/plano";
import { Money, SiteBadge, StatusBadge, Empty, fmtTime, paymentLabel } from "@/components/ui";

export const metadata = { title: "Painel" };

export default async function Painel({ searchParams }: PageProps<"/">) {
  const user = await requireUser("dono", "atendente", "caixa");
  const sp = await searchParams;
  const hojeISO = todayISO();
  // dia futuro ou malformado volta para hoje; entregador só vale se for da empresa
  const dia = dataISO(sp.dia) && sp.dia <= hojeISO ? sp.dia : hojeISO;
  // depois de a tela ir para o navegador: a conferência pergunta ao Mercado Pago (até 10 s cada) e pedido esperando
  // Pix não está na fila de entrega, então a tela não precisa esperar por ela
  after(() => cancelarPixVencidos(user.tenantId));
  const entregadores = await listDrivers(user.tenantId, user.branchId);
  const entregador = entregadores.find((e) => e.id === sp.entregador);
  // uma consulta não depende da outra: juntas, em vez de uma depois da outra
  const [d, passos, contas, programados, aBuscar] = await Promise.all([
    dashboard(user.tenantId, { day: dia, driverId: entregador?.id, branchId: user.branchId }),
    // os primeiros passos são tarefas do dono; os outros perfis não têm acesso a metade das telas
    user.role === "dono" ? primeirosPassos(user.tenantId) : null,
    // contas a pagar são de quem cuida do dinheiro: dono e caixa
    user.role === "dono" || user.role === "caixa" ? contasVencendo(user.tenantId, user.branchId) : null,
    programadosParaHoje(user.tenantId, user.branchId),
    vaziosABuscar(user.tenantId, user.branchId),
  ]);
  // conta nova no teste grátis: os primeiros passos já dizem até quando e quanto custa depois
  const testeAte = passos && user.pagoAte && (await emTesteGratis(user.tenantId)) ? user.pagoAte : null;
  const ehHoje = dia === hojeISO;
  const filtrado = !ehHoje || !!entregador;
  const hoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(
    new Date(`${dia}T12:00:00-03:00`),
  );
  const noDia = ehHoje ? "hoje" : `em ${dia.split("-").reverse().slice(0, 2).join("/")}`;
  const comparativo = comparar(d.revenue, d.previous, d.emAndamento ? "andamento" : "fechado");

  // grave: dinheiro ou cliente esperando agora; aviso: precisa de conferência; dica: configuração
  const alertas: Alerta[] = [];
  if (d.late > 0) alertas.push({ tom: "grave", texto: `${d.late} ${d.late === 1 ? "pedido atrasado" : "pedidos atrasados"}`, href: "/entregas", acao: "Ver entregas" });
  if (d.pendingDifferences > 0)
    alertas.push({
      tom: "grave",
      texto: `${d.pendingDifferences} ${d.pendingDifferences === 1 ? "acerto com diferença esperando" : "acertos com diferença esperando"} resolução`,
      href: "/caixa",
      acao: "Ver acertos",
    });
  if (d.returned > 0)
    alertas.push({ tom: "aviso", texto: `${d.returned} ${d.returned === 1 ? "pedido voltou" : "pedidos voltaram"} da rua sem entrega`, href: "/entregas", acao: "Resolver" });
  if (contas?.vencidas)
    alertas.push({ tom: "grave", texto: `${contas.vencidas} ${contas.vencidas === 1 ? "conta a pagar venceu" : "contas a pagar venceram"}`, href: "/despesas", acao: "Ver contas" });
  if (contas?.vencendo)
    alertas.push({ tom: "aviso", texto: `${contas.vencendo} ${contas.vencendo === 1 ? "conta vence" : "contas vencem"} hoje ou amanhã`, href: "/despesas", acao: "Ver contas" });
  if (programados.length)
    alertas.push({
      tom: "aviso",
      texto: `${programados.length} ${programados.length === 1 ? "entrega programada para hoje" : "entregas programadas para hoje"}`,
      href: "/entregas",
      acao: "Lançar",
    });
  // vazio que ficou com o cliente (ainda tinha gás ou água no dele): não pode ser esquecido lá
  const vazios = aBuscar.reduce((s, v) => s + v.quantidade, 0);
  if (vazios > 0)
    alertas.push({
      tom: "aviso",
      texto: `${vazios} ${vazios === 1 ? "vazio ficou" : "vazios ficaram"} com ${(() => {
        const n = new Set(aBuscar.map((v) => v.clienteId)).size;
        return n === 1 ? (aBuscar[0].cliente ?? "um cliente") : `${n} clientes`;
      })()}, a buscar`,
      href: "/entregas#vazios",
      acao: "Ver quais",
    });
  if (d.pixSite > 0)
    alertas.push({
      tom: "grave",
      texto: `${d.pixSite} ${d.pixSite === 1 ? "pedido do site espera" : "pedidos do site esperam"} o Pix ser conferido para sair`,
      href: "/entregas",
      acao: "Conferir",
    });
  if (d.pixToCheck > 0)
    alertas.push({
      tom: "aviso",
      texto: `${d.pixToCheck} Pix para conferir no extrato`,
      href: "/pedidos?status=entregue",
      acao: "Conferir",
    });
  // na hora de repor, avisa também se faltam vazios para a troca com o fornecedor (mesma conta da tela de Estoque)
  const vendidos = d.lowStock.length ? await vendidosPorProduto(user.tenantId, user.branchId, 28) : [];
  for (const p of d.lowStock) {
    const pr = previsao(p.fullStore, vendidos.find((v) => v.productId === p.id)?.n ?? 0);
    const faltam = p.returnable ? vaziosFaltando(p, pr?.pedirSemana) : 0;
    const vazios = faltam ? `, faltam ${faltam} ${faltam === 1 ? "vazio" : "vazios"} para trocar` : "";
    alertas.push({ tom: "aviso", texto: `${p.name}: ${p.fullStore} cheios na loja (mínimo ${p.minStock})${vazios}`, href: "/estoque", acao: "Ver estoque" });
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted first-letter:uppercase">{hoje}</p>
          <h1 className="h1">Painel do dia{entregador ? `: ${entregador.name}` : ""}</h1>
        </div>
        {/* filtro: as vendas mudam com o dia e o entregador; fila e dinheiro na rua são sempre de agora */}
        {/* "Novo pedido" fica só no menu, à vista em todas as telas */}
        <FiltroPainel ativo={filtrado}>
          <div>
            <label className="label" htmlFor="dia">Dia</label>
            <input id="dia" name="dia" type="date" max={hojeISO} defaultValue={dia} className="input" />
          </div>
          <div className="min-w-0 flex-1 sm:flex-none">
            <label className="label" htmlFor="entregador">Entregador</label>
            <select id="entregador" name="entregador" defaultValue={entregador?.id ?? ""} className="input">
              <option value="">Todos</option>
              {entregadores.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          {filtrado && <Link href="/" className="btn">Hoje, todos</Link>}
        </FiltroPainel>
      </div>

      {sp.chegada === "1" && user.role === "dono" && <Chegada nome={user.tenantName} dias={PLANO.diasGratis} />}
      {passos && <PrimeirosPassos feito={passos} testeAte={testeAte} />}

      {/* no celular os três números vêm primeiro, num bloco compacto (vendido em cima, rua e fila lado a lado),
          e logo depois o que pede atenção: a situação da loja cabe na primeira tela */}
      <div className="flex flex-col">
        <section className="panel mb-6 grid grid-cols-2 divide-line sm:grid-cols-3 sm:divide-x">
          <div className="col-span-2 flex flex-col p-5 max-sm:p-4 sm:col-span-1">
            <p className="text-muted">Vendido {noDia}</p>
            <LiveNumber value={d.revenue} cents fromZero="once" className="text-[2rem] leading-tight font-semibold tracking-[-0.03em]" />
            <p className="mt-1 text-sm text-muted">
              {d.deliveredCount} {d.deliveredCount === 1 ? "pedido entregue" : "pedidos entregues"}
              {comparativo && (
                <>
                  {" · "}
                  <span className={comparativo.tom === "sobe" ? "text-ok" : comparativo.tom === "desce" ? "text-danger" : ""}>{comparativo.texto}</span>
                </>
              )}
            </p>
            <SemanaBarras semana={d.week} />
          </div>
          <div className="flex flex-col border-t border-line p-5 max-sm:border-r max-sm:p-4 sm:border-t-0">
            <p className="text-muted max-sm:text-[13px]">Dinheiro na rua<span className="max-sm:hidden"> agora</span></p>
            <LiveNumber value={d.cashInStreet} cents fromZero="once" className="text-[2rem] leading-tight font-semibold tracking-[-0.03em] max-sm:text-[1.375rem]" />
            {/* a linha de apoio logo embaixo do número, na mesma altura nos três cartões */}
            <p className="mt-1 text-sm text-muted max-sm:text-[12px]">
              com {d.openShifts.length} {d.openShifts.length === 1 ? "entregador" : "entregadores"}
            </p>
            {/* com quem está o dinheiro: a mesma barra das formas de pagamento, um trecho por entregador */}
            <DivisaoPagamento className="mt-4 max-sm:hidden" partes={[...d.openShifts].sort((a, b) => b.expected - a.expected).map((s) => ({ rotulo: s.driverName, cents: s.expected }))} />
          </div>
          <div className="flex flex-col border-t border-line p-5 max-sm:p-4 sm:border-t-0">
            <p className="text-muted max-sm:text-[13px]">Fila agora</p>
            <p className="num text-[2rem] leading-tight font-semibold tracking-[-0.03em] max-sm:text-[1.375rem]">
              <LiveNumber value={d.pending} fromZero="once" /> <span className="text-xl font-medium text-muted max-sm:text-[15px]">aguardando</span>
            </p>
            {/* uma linha só: a barra com legenda repetia o número de cima ("Aguardando saída 11") */}
            <p className="mt-1 text-sm text-muted max-sm:text-[12px]">{d.inRoute} em rota</p>
            {/* a coluna ficava com meia altura vazia ao lado das outras duas: aqui cabe há quanto tempo a fila espera */}
            <p className="mt-4 flex items-center gap-2 text-sm text-muted max-sm:hidden">
              <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${d.oldestWaitingMin == null ? "bg-ok" : "bg-warn"}`} />
              {d.oldestWaitingMin == null
                ? "Fila em dia"
                : `O mais antigo espera há ${d.oldestWaitingMin < 1 ? "menos de 1 min" : duracao(d.oldestWaitingMin)}`}
            </p>
          </div>
        </section>

        {/* o assistente no lugar onde o dono já olha: perguntas tiradas do dia de hoje */}
        {user.role === "dono" && ehHoje && !entregador && assistenteLigado() && <PergunteAoDepo sugestoes={sugestoesVivas({ ...d, contas })} />}

        {alertas.length > 0 && (
          // um bloco só, do mais grave para o menos: a gravidade fica no ponto (o urgente com um halo),
          // o texto na cor normal; frase inteira em vermelho gritava, principalmente no escuro
          <section aria-labelledby="atencao" className="panel mb-6">
            <h2 id="atencao" className="h2 border-b border-line px-4 py-3">Precisa de atenção</h2>
            <ul>
              {alertas.map((a) => (
                <li key={a.texto} className="border-b border-line last:border-0">
                  <Link href={a.href} prefetch={false} className="group flex items-center gap-3 px-4 py-3 hover:bg-subtle">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tomPonto[a.tom]}`} />
                    <span className={`flex-1 ${a.tom === "grave" ? "font-medium" : ""}`}>
                      {a.texto}
                      <span className="sr-only">{tomLeitura[a.tom]}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-sm text-muted transition-colors group-hover:text-fg">
                      {a.acao}
                      <ChevronRight size={14} strokeWidth={2} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="h2">Pedidos {ehHoje ? "de hoje" : noDia}</h2>
            {/* mesmo jeito dos links dos alertas: cinza com a seta, ir para outra tela não é ação */}
            <Link href="/pedidos" className="alvo group flex items-center gap-1 text-sm text-muted transition-colors hover:text-fg">
              Ver todos
              <ChevronRight size={14} strokeWidth={2} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          {d.recent.length ? (
            <table className="table">
              <tbody>
                {/* links de linha sem carregamento antecipado: o Painel disparava uns 45, cada um rodando o layout no servidor */}
                {d.recent.map((o) => (
                  <tr key={o.id}>
                    <td className="num w-12 whitespace-nowrap text-muted">#{o.number}</td>
                    <td>
                      <Link href={`/pedidos/${o.id}`} prefetch={false} className="font-medium wrap-anywhere hover:text-accent">
                        {o.customerName ?? "Balcão"}
                      </Link>
                      {/* o mesmo selo de Pedidos e Entregas: o pedido que o cliente fez sozinho */}
                      {o.origin === "portal" && <SiteBadge />}
                      <p className="text-sm text-muted">
                        {fmtTime(o.createdAt)}
                        {o.driverName ? `, ${o.driverName}` : ""}
                      </p>
                      {/* no celular a situação desce para baixo do nome: a linha cabe sem rolar de lado */}
                      <span className="mt-1 inline-block sm:hidden"><StatusBadge status={o.status} /></span>
                    </td>
                    <td className="hidden sm:table-cell"><StatusBadge status={o.status} /></td>
                    <td className="text-right"><Money cents={o.totalCents} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            filtrado ? (
              <Empty>Nenhum pedido {noDia}{entregador ? ` com ${entregador.name}` : ""}.</Empty>
            ) : (
              // com fila de dias anteriores, "nenhum pedido" contradiria os números logo acima
              d.pending + d.inRoute > 0 ? (
                <Empty>
                  Nenhum lançado hoje; {d.pending + d.inRoute} em aberto de antes.{" "}
                  <Link href="/pedidos" className="text-accent underline">Ver pedidos</Link>
                </Empty>
              ) : (
                <Empty>Nenhum pedido hoje. <Link href="/pedidos/novo" className="text-accent underline">Lançar o primeiro</Link></Empty>
              )
            )
          )}
        </section>

        <div className="space-y-6">
          <section className="panel">
            <h2 className="h2 border-b border-line px-4 py-3">Entregadores em turno agora</h2>
            {d.openShifts.length ? (
              <ul>
                {d.openShifts.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-0">
                    <div>
                      <p className="font-medium">{s.driverName}</p>
                      <p className="text-sm text-muted">
                        {s.orderCount} {s.orderCount === 1 ? "pedido" : "pedidos"}, {s.inRoute} em rota
                      </p>
                    </div>
                    {/* fazer o acerto é ação: botão, como em Caixa e acertos */}
                    <div className="flex items-center gap-3">
                      <Money cents={s.expected} className="font-semibold" />
                      <Link href={`/caixa/${s.id}`} prefetch={false} className="btn btn-sm tap">Fazer acerto</Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nenhum turno aberto. <Link href="/caixa" className="text-accent underline">Abrir turno</Link></Empty>
            )}
          </section>

          <section className="panel p-4">
            <h2 className="h2 mb-3">Recebido {noDia}, por forma de pagamento</h2>
            {/* a mesma barra do acerto e dos relatórios; sem nada recebido, uma linha só em vez de quatro zeros */}
            {Object.values(d.byMethod).some((v) => v > 0) ? (
              <DivisaoPagamento
                partes={(Object.keys(paymentLabel) as (keyof typeof paymentLabel)[]).map((k) => ({ rotulo: paymentLabel[k], cents: d.byMethod[k] }))}
              />
            ) : (
              <p className="text-muted">Nada recebido {noDia}{ehHoje ? " ainda" : ""}.</p>
            )}
            {d.sold.length > 0 && (
              <>
                <h3 className="mt-5 mb-2 font-semibold">Saiu {noDia}</h3>
                <ul className="space-y-1">
                  {d.sold.map((s) => (
                    <li key={s.name} className="flex justify-between">
                      <span>{s.name}</span>
                      <span className="num font-semibold">{s.qty}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>

      {/* segurança da conta não é da operação do dia: fica num pé de página discreto, fora de "Precisa de atenção" */}
      {user.role === "dono" && !user.totpEnabled && (
        <p className="mt-8 text-[13px] text-muted">
          Verificação em duas etapas desligada.{" "}
          <Link href="/senha" className="alvo text-accent underline underline-offset-2">Ativar</Link>
        </p>
      )}
    </>
  );
}

type Alerta = { tom: "grave" | "aviso" | "dica"; texto: string; href: string; acao: string };
const tomPonto = { grave: "bg-danger ring-4 ring-danger/20", aviso: "bg-warn", dica: "bg-accent" };
// a cor do ponto não chega a quem usa leitor de tela
const tomLeitura = { grave: " (urgente)", aviso: " (conferir)", dica: "" };
