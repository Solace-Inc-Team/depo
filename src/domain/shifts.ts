import { z } from "zod";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { tenantTransaction, type Tx } from "@/db";
import { shifts, users, orders, orderItems, products, stockMovements, cashEntries, expenses, auditLog } from "@/db/schema";
import { type Ctx, DomainError, assertRole } from "@/lib/ctx";
import { expectedCash, cashDifference } from "@/lib/cash";
import { formatBRL } from "@/lib/money";
import { todayISO } from "@/lib/period";
import { audit, move } from "./stock";
import { expenseCategories } from "./expenses";

// quem confere o dinheiro do entregador: o dono ou o caixa, nunca quem só atende
const CONFERENTE = ["dono", "caixa"] as const;

async function handedOver(tx: Tx, shiftId: string) {
  const [r] = await tx
    .select({ total: sql<number>`coalesce(sum(${cashEntries.amountCents}), 0)::int` })
    .from(cashEntries)
    .where(and(eq(cashEntries.shiftId, shiftId), isNull(cashEntries.voidedAt)));
  return r.total;
}

async function lockOpenShift(tx: Tx, ctx: Ctx, shiftId: string) {
  const [shift] = await tx
    .select()
    .from(shifts)
    .where(and(eq(shifts.id, shiftId), eq(shifts.tenantId, ctx.tenantId)))
    .for("update");
  // a equipe só confere turnos da própria filial
  if (!shift || (ctx.role !== "dono" && shift.branchId !== ctx.branchId)) throw new DomainError("Turno não encontrado.");
  if (shift.status !== "aberto") throw new DomainError("Turno já foi fechado.");
  return shift;
}

const shiftOrdersOf = (tx: Tx, shiftId: string) =>
  tx
    // cashPartCents junto: a parte em dinheiro de um pedido no Pix ou cartão também é dinheiro do entregador
    .select({ status: orders.status, paymentMethod: orders.paymentMethod, totalCents: orders.totalCents, cashPartCents: orders.cashPartCents })
    .from(orders)
    .where(eq(orders.shiftId, shiftId));

export const cashEntrySchema = z.object({
  shiftId: z.uuid(),
  kind: z.enum(["repasse", "saida"]),
  amountCents: z.int().min(1, "Informe o valor."),
  note: z.string().trim().max(160, "A observação pode ter até 160 letras."),
  category: z.string(),
});

/**
 * Repasse: o entregador deixa parte do dinheiro no caixa no meio do turno.
 * Saída: gasto autorizado pago com o dinheiro das entregas (combustível, por exemplo); vira despesa da empresa.
 * Os dois diminuem o que ele deve apresentar no acerto.
 */
export async function addCashEntry(ctx: Ctx, input: z.infer<typeof cashEntrySchema>) {
  assertRole(ctx, ...CONFERENTE);
  if (input.kind === "saida") {
    if (!(input.category in expenseCategories) || input.category === "estorno") throw new DomainError("Escolha o tipo do gasto.");
    if (input.note.length < 2) throw new DomainError("Descreva o gasto.");
  }
  return tenantTransaction(ctx, async (tx) => {
    const shift = await lockOpenShift(tx, ctx, input.shiftId);
    const inHand = expectedCash(shift.openingCashCents, await shiftOrdersOf(tx, shift.id), await handedOver(tx, shift.id));
    if (input.amountCents > inHand)
      throw new DomainError(`Pelo sistema o entregador tem ${formatBRL(inHand)} em dinheiro. Confira as entregas antes de lançar um valor maior.`);

    let expenseId: string | null = null;
    if (input.kind === "saida") {
      const [e] = await tx
        .insert(expenses)
        .values({
          tenantId: ctx.tenantId,
          branchId: shift.branchId,
          category: input.category,
          description: input.note,
          amountCents: input.amountCents,
          method: "dinheiro",
          paidOn: todayISO(),
          createdBy: ctx.userId,
        })
        .returning({ id: expenses.id });
      expenseId = e.id;
    }
    const [entry] = await tx
      .insert(cashEntries)
      .values({ tenantId: ctx.tenantId, shiftId: shift.id, kind: input.kind, amountCents: input.amountCents, note: input.note, expenseId, createdBy: ctx.userId })
      .returning();
    await audit(tx, ctx, `turno.${input.kind}`, "shift", shift.id, { entryId: entry.id, amountCents: input.amountCents });
    return entry;
  });
}

/**
 * Acerto da volta: o entregador chegou na loja e entrega o dinheiro das entregas desta viagem. Vira um
 * repasse ligado à viagem (o acerto do turno já desconta). Pedido que ainda não foi resolvido continua com
 * ele, numa viagem nova; a diferença fica registrada e aparece de novo no acerto do turno.
 */
export async function settleTrip(ctx: Ctx, shiftId: string, tripId: string, countedCashCents: number, notes: string, vaziosQueFicaram: Record<string, number> = {}) {
  assertRole(ctx, ...CONFERENTE);
  if (!Number.isInteger(countedCashCents) || countedCashCents < 0) throw new DomainError("Informe o valor contado.");
  return tenantTransaction(ctx, async (tx) => {
    const shift = await lockOpenShift(tx, ctx, shiftId);
    const [feito] = await tx
      .select({ id: cashEntries.id })
      .from(cashEntries)
      .where(and(eq(cashEntries.tripId, tripId), eq(cashEntries.shiftId, shift.id), isNull(cashEntries.voidedAt)));
    if (feito) throw new DomainError("Esta volta já foi acertada.");
    const daViagem = await tx
      .select({ id: orders.id, number: orders.number, status: orders.status, paymentMethod: orders.paymentMethod, totalCents: orders.totalCents, cashPartCents: orders.cashPartCents })
      .from(orders)
      .where(and(eq(orders.shiftId, shift.id), eq(orders.tripId, tripId)));
    if (!daViagem.length) throw new DomainError("Volta não encontrada.");
    const esperado = expectedCash(0, daViagem);
    const diff = cashDifference(esperado, countedCashCents);
    if (diff !== 0 && notes.trim().length < 3)
      throw new DomainError(`${diff < 0 ? "Faltam" : "Sobram"} ${formatBRL(Math.abs(diff))}: explique na observação (ao menos 3 letras).`);
    const inHand = expectedCash(shift.openingCashCents, await shiftOrdersOf(tx, shift.id), await handedOver(tx, shift.id));
    if (countedCashCents > inHand)
      throw new DomainError(`Pelo sistema o entregador tem ${formatBRL(inHand)} em dinheiro. Confira as entregas antes de lançar um valor maior.`);

    const entregues = daViagem.filter((o) => o.status === "entregue").length;
    const [entry] = await tx
      .insert(cashEntries)
      .values({
        tenantId: ctx.tenantId,
        shiftId: shift.id,
        kind: "repasse",
        amountCents: countedCashCents,
        // "1 entrega. Faltou troco": a observação começa com maiúscula depois do ponto
        note: [`${entregues} ${entregues === 1 ? "entrega" : "entregas"}`, notes.trim().replace(/^./, (c) => c.toUpperCase())].filter(Boolean).join(". "),
        tripId,
        createdBy: ctx.userId,
      })
      .returning();
    // o cliente ficou com o vazio (ainda tinha gás ou água no dele): o vazio não voltou com o entregador, sai do
    // estoque e fica no pedido como vazio a buscar
    const ficaram = Object.entries(vaziosQueFicaram).filter(([, n]) => n !== 0);
    const pedidos = new Set<number>();
    if (ficaram.length) {
      // trava os pedidos antes dos itens, na mesma ordem do estorno e da busca do vazio
      await travaPedidos(tx, daViagem.map((o) => o.id));
      const itens = await tx
        .select({ id: orderItems.id, orderId: orderItems.orderId, productId: orderItems.productId, quantity: orderItems.quantity, entregue: orderItems.deliveredQuantity, returnsEmpty: orderItems.returnsEmpty, pendente: orderItems.emptiesPending, name: products.name })
        .from(orderItems)
        .innerJoin(products, eq(products.id, orderItems.productId))
        .where(and(eq(orderItems.tenantId, ctx.tenantId), inArray(orderItems.id, ficaram.map(([id]) => id))))
        .for("update", { of: orderItems });
      const c: Ctx = { ...ctx, branchId: shift.branchId };
      for (const [id, n] of ficaram) {
        const i = itens.find((x) => x.id === id);
        const o = i && daViagem.find((o) => o.id === i.orderId && o.status === "entregue");
        if (!i || !o || !i.returnsEmpty) throw new DomainError("Esse vasilhame não é de uma entrega desta volta.");
        if (!Number.isInteger(n) || n < 0 || n > (i.entregue ?? i.quantity) - i.pendente) throw new DomainError(`Quantidade de vazios de ${i.name} inválida.`);
        await tx.update(orderItems).set({ emptiesPending: i.pendente + n }).where(eq(orderItems.id, i.id));
        await move(tx, c, { productId: i.productId, state: "vazio", quantity: -n, driverId: shift.driverId, shiftId: shift.id, orderId: o.id, reason: `vazio ficou com o cliente, pedido #${o.number}` }, i.name);
        if (n) {
          pedidos.add(o.number);
          // no histórico do pedido também, não só no do turno
          await audit(tx, ctx, "pedido.vazio_ficou", "order", o.id, { itemId: i.id, quantidade: n, produto: i.name });
        }
      }
    }
    // o que ainda está na rua continua com ele: fica fora desta volta e entra na próxima
    const naRua = daViagem.filter((o) => o.status === "em_rota").map((o) => o.id);
    // uma viagem nova só para todos eles
    if (naRua.length) await tx.update(orders).set({ tripId: crypto.randomUUID() }).where(inArray(orders.id, naRua));
    await audit(tx, ctx, "turno.acerto_volta", "shift", shift.id, { tripId, esperado, countedCashCents, diff, entryId: entry.id, vaziosQueFicaram: ficaram.length ? Object.fromEntries(ficaram) : undefined, pedidos: pedidos.size ? [...pedidos] : undefined });
    return { esperado, diff };
  });
}

// FOR UPDATE em ordem de id: quem trava mais de um pedido não cruza com quem trava os mesmos
async function travaPedidos(tx: Tx, ids: string[]) {
  if (ids.length) await tx.select({ id: orders.id }).from(orders).where(inArray(orders.id, ids)).orderBy(orders.id).for("update");
}

/** Os vazios marcados como "ficou com o cliente" no acerto (o do lançamento entryId) voltam a estar com o entregador. */
async function desfazVazios(tx: Tx, ctx: Ctx, shift: { id: string; driverId: string; branchId: string }, entryId: string) {
  const [a] = await tx
    .select({ data: auditLog.data })
    .from(auditLog)
    .where(and(eq(auditLog.tenantId, ctx.tenantId), eq(auditLog.action, "turno.acerto_volta"), eq(auditLog.entity, "shift"), eq(auditLog.entityId, shift.id), sql`${auditLog.data}->>'entryId' = ${entryId}`));
  const marcados = Object.entries((a?.data as { vaziosQueFicaram?: Record<string, number> } | null)?.vaziosQueFicaram ?? {}).filter(([, n]) => n > 0);
  if (!marcados.length) return undefined;
  const ids = marcados.map(([id]) => id);
  const doPedido = await tx.select({ orderId: orderItems.orderId }).from(orderItems).where(and(eq(orderItems.tenantId, ctx.tenantId), inArray(orderItems.id, ids)));
  await travaPedidos(tx, [...new Set(doPedido.map((i) => i.orderId))]);
  const itens = await tx
    .select({ id: orderItems.id, productId: orderItems.productId, pendente: orderItems.emptiesPending, orderId: orders.id, number: orders.number, status: orders.status })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.tenantId, ctx.tenantId), inArray(orderItems.id, ids)))
    .for("update", { of: orderItems });
  const c: Ctx = { ...ctx, branchId: shift.branchId };
  for (const [id, n] of marcados) {
    const i = itens.find((x) => x.id === id);
    if (!i) continue;
    // já buscado ou pedido estornado: o vazio não está mais "com o cliente" para voltar ao entregador
    if (i.pendente < n)
      throw new DomainError(`O vazio do pedido #${i.number} já foi buscado${i.status === "estornado" ? " ou o pedido foi estornado" : ""}. Este acerto não pode mais ser estornado.`);
    await tx.update(orderItems).set({ emptiesPending: i.pendente - n }).where(eq(orderItems.id, i.id));
    await move(tx, c, { productId: i.productId, state: "vazio", quantity: n, driverId: shift.driverId, shiftId: shift.id, orderId: i.orderId, reason: `estorno do acerto: vazio do pedido #${i.number} voltou ao entregador` });
    await audit(tx, ctx, "pedido.vazio_desfeito", "order", i.orderId, { itemId: i.id, quantidade: n });
  }
  return Object.fromEntries(marcados);
}

export async function voidCashEntry(ctx: Ctx, entryId: string, reason: string) {
  assertRole(ctx, "dono");
  if (reason.trim().length < 3) throw new DomainError("Informe o motivo do estorno.");
  await tenantTransaction(ctx, async (tx) => {
    const [e] = await tx
      .select()
      .from(cashEntries)
      .where(and(eq(cashEntries.id, entryId), eq(cashEntries.tenantId, ctx.tenantId)));
    if (!e) throw new DomainError("Lançamento não encontrado.");
    // trava o turno antes de mexer: o acerto não pode fechar com a conta mudando
    const [open] = await tx
      .select({ id: shifts.id, driverId: shifts.driverId, branchId: shifts.branchId })
      .from(shifts)
      .where(and(eq(shifts.id, e.shiftId), eq(shifts.status, "aberto")))
      .for("update");
    if (!open) throw new DomainError("O acerto deste turno já foi fechado. O lançamento não pode mais ser estornado.");
    const voided = { voidedAt: new Date(), voidedBy: ctx.userId, voidReason: reason.trim() };
    const [done] = await tx
      .update(cashEntries)
      .set(voided)
      .where(and(eq(cashEntries.id, e.id), isNull(cashEntries.voidedAt)))
      .returning({ id: cashEntries.id });
    if (!done) throw new DomainError("Lançamento já estornado.");
    if (e.expenseId) await tx.update(expenses).set(voided).where(eq(expenses.id, e.expenseId));
    // estornar o acerto da volta desfaz os vazios marcados nele: voltam a estar com o entregador, e o novo acerto marca de novo
    const vazios = e.tripId ? await desfazVazios(tx, ctx, open, e.id) : undefined;
    await audit(tx, ctx, "turno.estornar_lancamento", "shift", e.shiftId, { entryId: e.id, reason, vaziosDesfeitos: vazios });
  });
}

export const resolutions = {
  recebido: "Entregador pagou a diferença",
  descontado: "Será descontado do entregador",
  erro_contagem: "Erro de contagem ou de lançamento",
  assumido: "A empresa assume a diferença",
  sobra: "Sobra recolhida ao caixa",
} as const;

/** O dono encerra a pendência dizendo o que foi feito da diferença. O acerto em si não muda. */
export async function resolveDifference(ctx: Ctx, shiftId: string, resolution: string, notes: string) {
  assertRole(ctx, "dono");
  if (!(resolution in resolutions)) throw new DomainError("Escolha o que foi feito da diferença.");
  if (notes.trim().length < 3) throw new DomainError("Explique em poucas palavras como a diferença foi resolvida.");
  await tenantTransaction(ctx, async (tx) => {
    const [s] = await tx
      .update(shifts)
      .set({ resolution, resolutionNotes: notes.trim(), resolvedBy: ctx.userId, resolvedAt: new Date() })
      .where(
        and(
          eq(shifts.id, shiftId),
          eq(shifts.tenantId, ctx.tenantId),
          eq(shifts.status, "fechado"),
          sql`${shifts.differenceCents} <> 0`,
          isNull(shifts.resolvedAt),
        ),
      )
      .returning({ id: shifts.id });
    if (!s) throw new DomainError("Este acerto não tem diferença pendente.");
    await audit(tx, ctx, "turno.resolver_diferenca", "shift", s.id, { resolution, notes });
  });
}

export async function openShift(ctx: Ctx, driverId: string, openingCashCents: number) {
  assertRole(ctx, "dono", "atendente", "caixa");
  return tenantTransaction(ctx, async (tx) => {
    const [driver] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, driverId), eq(users.tenantId, ctx.tenantId), eq(users.role, "entregador"), eq(users.active, true)))
      .for("update"); // dois cliques em "Abrir turno" não abrem dois turnos
    if (!driver) throw new DomainError("Entregador não encontrado.");
    // o turno é da filial do entregador; a equipe de uma filial não abre turno na outra
    const branchId = driver.branchId ?? ctx.branchId;
    if (ctx.role !== "dono" && branchId !== ctx.branchId) throw new DomainError("Entregador de outra filial.");
    const [open] = await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.tenantId, ctx.tenantId), eq(shifts.driverId, driverId), eq(shifts.status, "aberto")));
    if (open) throw new DomainError(`${driver.name} já tem um turno aberto.`);
    const [shift] = await tx
      .insert(shifts)
      .values({ tenantId: ctx.tenantId, branchId, driverId, openingCashCents, openedBy: ctx.userId })
      .returning();
    await audit(tx, ctx, "turno.abrir", "shift", shift.id, { driverId, openingCashCents });
    return shift;
  });
}

export async function closeShift(ctx: Ctx, shiftId: string, countedCashCents: number, notes: string) {
  assertRole(ctx, ...CONFERENTE);
  return tenantTransaction(ctx, async (tx) => {
    const shift = await lockOpenShift(tx, ctx, shiftId);
    const c: Ctx = { ...ctx, branchId: shift.branchId };
    const shiftOrders = await shiftOrdersOf(tx, shift.id);
    if (shiftOrders.some((o) => o.status === "em_rota"))
      throw new DomainError("Há pedidos em rota neste turno. Conclua ou cancele antes do acerto.");

    const expected = expectedCash(shift.openingCashCents, shiftOrders, await handedOver(tx, shift.id));
    const diff = cashDifference(expected, countedCashCents);
    if (diff !== 0 && notes.trim().length < 3)
      throw new DomainError("Há diferença no caixa: explique na observação (ao menos 3 letras).");

    // o que ficou com o entregador volta pra loja
    const held = await tx
      .select({
        productId: stockMovements.productId,
        state: stockMovements.state,
        qty: sql<number>`sum(${stockMovements.quantity})::int`,
      })
      .from(stockMovements)
      .where(and(eq(stockMovements.tenantId, ctx.tenantId), eq(stockMovements.branchId, shift.branchId), eq(stockMovements.driverId, shift.driverId)))
      .groupBy(stockMovements.productId, stockMovements.state);
    for (const h of held.filter((h) => h.qty > 0)) {
      const base = { productId: h.productId, state: h.state, shiftId: shift.id, reason: "devolução no acerto" };
      await move(tx, c, { ...base, driverId: shift.driverId, quantity: -h.qty });
      await move(tx, c, { ...base, driverId: null, quantity: h.qty });
    }

    const [closed] = await tx
      .update(shifts)
      .set({
        status: "fechado",
        expectedCashCents: expected,
        countedCashCents,
        differenceCents: diff,
        closingNotes: notes.trim(),
        closedBy: ctx.userId,
        closedAt: new Date(),
      })
      .where(eq(shifts.id, shift.id))
      .returning();
    await audit(tx, ctx, "turno.acerto", "shift", shift.id, { expected, countedCashCents, diff, returned: held });
    return closed;
  });
}
