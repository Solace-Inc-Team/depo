import {
  pgTable,
  pgEnum,
  text,
  integer,
  boolean,
  timestamp,
  date,
  uuid,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const id = () => uuid("id").primaryKey().defaultRandom();
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("role", ["dono", "atendente", "caixa", "entregador"]);
export const orderStatusEnum = pgEnum("order_status", [
  // pedido do portal pago no Pix: fica fora da fila até o Pix ser confirmado
  "aguardando_pagamento",
  "aberto",
  "em_rota",
  "entregue",
  "cancelado",
  "estornado",
]);
export const paymentMethodEnum = pgEnum("payment_method", ["dinheiro", "pix", "cartao", "fiado"]);
export const shiftStatusEnum = pgEnum("shift_status", ["aberto", "fechado"]);
export const expenseMethodEnum = pgEnum("expense_method", ["dinheiro", "pix", "cartao", "boleto"]);
export const cashEntryKindEnum = pgEnum("cash_entry_kind", ["repasse", "saida"]);
export const containerStateEnum = pgEnum("container_state", ["cheio", "vazio", "avariado"]);

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  // dados da empresa que o cliente vê no portal de pedidos e no acompanhamento
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  // só os 8 números; vazio quando não informado
  cep: text("cep").notNull().default(""),
  active: boolean("active").notNull().default(true),
  // conta o prazo da política: dados de empresa cancelada saem em até 90 dias
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  // regras da casa, ajustadas pelo dono em Configurações
  staffDiscountPct: integer("staff_discount_pct").notNull().default(10),
  lateAfterMinutes: integer("late_after_minutes").notNull().default(60),
  // recebimento por Pix na chave da própria empresa
  pixKey: text("pix_key").notNull().default(""),
  pixName: text("pix_name").notNull().default(""),
  pixCity: text("pix_city").notNull().default(""),
  // conta do Mercado Pago da própria empresa: cada pedido no Pix vira uma cobrança com confirmação automática.
  // O token fica cifrado (lib/segredo); a conta é só para mostrar a qual conta está ligada.
  mpTokenEnc: text("mp_token_enc"),
  mpConta: text("mp_conta"),
  // conectado pelo botão (OAuth): chave de renovação cifrada e até quando o token vale; colado à mão fica vazio
  mpRefreshEnc: text("mp_refresh_enc"),
  mpExpiraEm: timestamp("mp_expira_em", { withTimezone: true }),
  // número do WhatsApp da empresa na Cloud API (Phone Number ID da Meta): a mensagem que chega nele vai para o robô desta empresa
  whatsappNumeroId: text("whatsapp_numero_id").unique(),
  // portal de pedidos: endereço público /pedir/<slug>
  slug: text("slug").notNull().unique(),
  portalEnabled: boolean("portal_enabled").notNull().default(false),
  // assinatura: o acesso vale até este dia (teste grátis ou mês pago). Vazio = sem cobrança (empresas da Solace e as criadas por ela)
  pagoAte: date("pago_ate", { mode: "string" }),
  // mensalidade no cartão (assinatura do Mercado Pago na conta da Solace) e quantas cobranças dela já viraram mês
  mpAssinaturaId: text("mp_assinatura_id"),
  mpAssinaturaCobradas: integer("mp_assinatura_cobradas").notNull().default(0),
  createdAt: createdAt(),
});

// filial: cada uma tem o próprio estoque, equipe, turnos e despesas. Clientes, produtos e preços são da empresa.
// Toda empresa nasce com a principal; com uma filial só, o sistema não mostra nada de filial.
export const branches = pgTable(
  "branches",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    // parte do link de pedido da filial: /pedir/<empresa>?filial=<slug>
    slug: text("slug").notNull(),
    main: boolean("main").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("branches_tenant_slug_uq").on(t.tenantId, t.slug),
    uniqueIndex("branches_tenant_name_uq").on(t.tenantId, sql`lower(${t.name})`),
    // uma principal por empresa
    uniqueIndex("branches_tenant_main_uq").on(t.tenantId).where(sql`${t.main}`),
  ],
);
const branchId = () =>
  uuid("branch_id")
    .notNull()
    .references(() => branches.id);

// prova de que a exclusão foi feita; fica fora da empresa apagada, por isso sem chave estrangeira
export const tenantDeletions = pgTable("tenant_deletions", {
  id: id(),
  tenantId: uuid("tenant_id").notNull(),
  tenantName: text("tenant_name").notNull(),
  deletedBy: text("deleted_by").notNull(),
  counts: jsonb("counts").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull(),
    // filial de quem não é dono; o dono fica sem e escolhe qual ver
    branchId: uuid("branch_id").references(() => branches.id),
    active: boolean("active").notNull().default(true),
    // equipe da Solace: acessa /admin
    platformAdmin: boolean("platform_admin").notNull().default(false),
    // segredo TOTP (base32); só vale depois que o usuário confirma um código
    totpSecret: text("totp_secret"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    // versão dos termos que o dono aceitou e quando (aceite eletrônico)
    termsVersion: text("terms_version"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email)],
);

export const sessions = pgTable("sessions", {
  // sha256 do token, o token puro só existe no cookie
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  // senha conferida, falta o código de 2FA: a sessão ainda não dá acesso
  mfaPending: boolean("mfa_pending").notNull().default(false),
});

// falhas de login e de código 2FA, para bloquear tentativa em massa
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: id(),
    key: text("key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("login_attempts_key_idx").on(t.key, t.createdAt)],
);

export const products = pgTable(
  "products",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull(),
    // botijão/galão: venda troca cheio por vazio
    returnable: boolean("returnable").notNull().default(true),
    minStock: integer("min_stock").notNull().default(0),
    // cobrado a mais quando o cliente não devolve um vazio e fica com o vasilhame
    containerPriceCents: integer("container_price_cents").notNull().default(0),
    // cadastrado sozinho na criação da conta, com preço de mercado: fica marcado até o dono salvar o produto
    precoSugerido: boolean("preco_sugerido").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("products_tenant_idx").on(t.tenantId), uniqueIndex("products_tenant_name_uq").on(t.tenantId, sql`lower(${t.name})`)],
);

export const customers = pgTable(
  "customers",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    address: text("address").notNull().default(""),
    cep: text("cep").notNull().default(""),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    // LGPD: dados pessoais apagados a pedido do cliente; os pedidos continuam nos relatórios
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("customers_tenant_idx").on(t.tenantId)],
);

export const shifts = pgTable(
  "shifts",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => users.id),
    status: shiftStatusEnum("status").notNull().default("aberto"),
    openingCashCents: integer("opening_cash_cents").notNull().default(0),
    expectedCashCents: integer("expected_cash_cents"),
    countedCashCents: integer("counted_cash_cents"),
    differenceCents: integer("difference_cents"),
    closingNotes: text("closing_notes").notNull().default(""),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    closedBy: uuid("closed_by").references(() => users.id),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // diferença no acerto fica pendente até o dono dizer o que foi feito dela
    resolution: text("resolution"),
    resolutionNotes: text("resolution_notes"),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("shifts_tenant_status_idx").on(t.tenantId, t.status)],
);

// dinheiro que sai da mão do entregador antes do acerto: repasse ao caixa ou gasto autorizado na rua.
// Nunca é editado nem apagado; o erro se corrige com estorno.
export const cashEntries = pgTable(
  "cash_entries",
  {
    id: id(),
    tenantId: tenantId(),
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => shifts.id),
    kind: cashEntryKindEnum("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    note: text("note").notNull().default(""),
    // saída autorizada também entra nas despesas da empresa
    expenseId: uuid("expense_id"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
    // repasse que fecha uma volta do entregador (acerto da viagem); sem ele, é um repasse avulso
    tripId: uuid("trip_id"),
  },
  (t) => [index("cash_entries_shift_idx").on(t.shiftId)],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    number: integer("number").notNull(),
    customerId: uuid("customer_id").references(() => customers.id),
    status: orderStatusEnum("status").notNull().default("aberto"),
    driverId: uuid("driver_id").references(() => users.id),
    shiftId: uuid("shift_id").references(() => shifts.id),
    // viagem: os pedidos que saíram juntos com o entregador e são acertados juntos quando ele volta
    tripId: uuid("trip_id"),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    // pagamento misto: parte em dinheiro de um pedido pago no Pix ou no cartão (passa pela mão do entregador)
    cashPartCents: integer("cash_part_cents").notNull().default(0),
    origin: text("origin").notNull().default("telefone"),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    discountReason: text("discount_reason"),
    totalCents: integer("total_cents").notNull(),
    // endereço de entrega quando não é o principal do cliente
    address: text("address"),
    reference: text("reference"),
    // última tentativa de entrega que não deu certo
    occurrence: text("occurrence"),
    occurrenceAt: timestamp("occurrence_at", { withTimezone: true }),
    // Pix só conta como recebido depois que alguém confere no extrato do banco
    pixConfirmedAt: timestamp("pix_confirmed_at", { withTimezone: true }),
    pixConfirmedBy: uuid("pix_confirmed_by").references(() => users.id),
    // Pix já pago que precisa voltar ao cliente (pedido cancelado ou entrega parcial depois do pagamento).
    // Zera quando a loja marca que devolveu; a devolução é feita fora do depo, pelo banco.
    pixDevolverCents: integer("pix_devolver_cents").notNull().default(0),
    // cobrança Pix no Mercado Pago: o código copia e cola dela e o valor que cobra. Se o total muda
    // (entrega parcial) ou ela vence, nasce outra.
    mpPaymentId: text("mp_payment_id"),
    mpPixCode: text("mp_pix_code"),
    mpAmountCents: integer("mp_amount_cents"),
    mpExpiresAt: timestamp("mp_expires_at", { withTimezone: true }),
    // o formulário de pedido manda uma chave por envio: o mesmo envio repetido (rede que reenvia) não vira dois pedidos
    chaveEnvio: text("chave_envio"),
    changeForCents: integer("change_for_cents"),
    notes: text("notes").notNull().default(""),
    cancelReason: text("cancel_reason"),
    refundReason: text("refund_reason"),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    // código secreto do link que o cliente usa para acompanhar o pedido (sem login); não dá para adivinhar
    trackingId: uuid("tracking_id").notNull().defaultRandom(),
  },
  (t) => [
    uniqueIndex("orders_tracking_uq").on(t.trackingId),
    index("orders_tenant_status_idx").on(t.tenantId, t.status),
    index("orders_branch_status_idx").on(t.branchId, t.status),
    // "entregues hoje" do Painel e dos relatórios: só o dia, e não todos os entregues da filial
    index("orders_branch_status_delivered_idx").on(t.branchId, t.status, t.deliveredAt),
    index("orders_trip_idx").on(t.tripId),
    index("orders_tenant_created_idx").on(t.tenantId, t.createdAt),
    // lista de clientes (último pedido) e ficha do cliente
    index("orders_tenant_customer_idx").on(t.tenantId, t.customerId, t.createdAt),
    uniqueIndex("orders_tenant_number_uq").on(t.tenantId, t.number),
    uniqueIndex("orders_tenant_chave_envio_uq").on(t.tenantId, t.chaveEnvio),
    // o aviso do Mercado Pago chega só com o id da cobrança
    index("orders_mp_payment_idx").on(t.mpPaymentId),
  ],
);

// pedido que se repete: o cliente que pede o mesmo a cada tantos dias. No dia, ele aparece em Entregas para a
// atendente lançar com um toque (o sistema não cria o pedido sozinho: cliente viajando viraria pedido fantasma).
// Os itens são os do pedido de origem; o preço é o do dia em que for lançado.
/** Onde parou a conversa do robô do WhatsApp com cada telefone (11 dígitos, com DDD). */
export const conversasWhatsapp = pgTable(
  "conversas_whatsapp",
  {
    id: id(),
    tenantId: tenantId(),
    telefone: text("telefone").notNull(),
    estado: jsonb("estado").$type<import("@/lib/robo").Estado>(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("conversas_whatsapp_tel_uq").on(t.tenantId, t.telefone)],
);

// Uma linha por pergunta ao assistente: conta o limite do dia e mostra quanto custou. O texto da pergunta não fica.
export const assistenteUso = pgTable(
  "assistente_uso",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // "rapido" (o modelo barato) ou "analise" (a pergunta subiu para o modelo maior)
    nivel: text("nivel").notNull(),
    tokensEntrada: integer("tokens_entrada").notNull(),
    tokensCache: integer("tokens_cache").notNull(),
    tokensSaida: integer("tokens_saida").notNull(),
    // em milionésimos de dólar (o preço por milhão de tokens vezes os tokens): a conta fica como era na hora
    custoMicro: integer("custo_micro").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("assistente_uso_dia_idx").on(t.tenantId, t.createdAt)],
);

export const pedidosProgramados = pgTable(
  "pedidos_programados",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    aCadaDias: integer("a_cada_dias").notNull(),
    proxima: date("proxima", { mode: "string" }).notNull(),
    itens: jsonb("itens").$type<{ productId: string; quantity: number; returnsEmpty: boolean }[]>().notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    // endereço do pedido de origem quando não era o principal do cliente
    address: text("address"),
    reference: text("reference").notNull().default(""),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    pausado: boolean("pausado").notNull().default(false),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("pedidos_programados_dia_idx").on(t.tenantId, t.proxima), index("pedidos_programados_cliente_idx").on(t.customerId)],
);

// celular que pediu para ser avisado do andamento de um pedido (web push). Vale só para aquele pedido:
// depois de entregue ou cancelado, a inscrição sai.
export const avisosPedido = pgTable(
  "avisos_pedido",
  {
    id: id(),
    tenantId: tenantId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("avisos_pedido_endpoint_uq").on(t.orderId, t.endpoint)],
);

export const orderItems = pgTable("order_items", {
  id: id(),
  tenantId: tenantId(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: integer("quantity").notNull(),
  // entrega parcial: quanto chegou de fato ao cliente (vazio = tudo)
  deliveredQuantity: integer("delivered_quantity"),
  unitPriceCents: integer("unit_price_cents").notNull(),
  // false = cliente levou o vasilhame junto
  returnsEmpty: boolean("returns_empty").notNull().default(true),
  // sem vazio para trocar, a loja empresta o vasilhame (comodato) em vez de vender: o cliente fica com o casco sem pagar
  loan: boolean("loan").notNull().default(false),
  // o cliente ficou com o vazio para usar o resto do gás (ou da água): marcado no acerto da volta, sai do estoque e
  // fica aqui até alguém buscar
  emptiesPending: integer("empties_pending").notNull().default(0),
},
// os itens são sempre lidos pelo pedido; o índice parcial serve à lista de vazios a buscar
(t) => [
  index("order_items_order_idx").on(t.orderId),
  index("order_items_vazio_pendente_idx").on(t.tenantId).where(sql`${t.emptiesPending} > 0`),
  check("order_items_vazio_pendente_ck", sql`${t.emptiesPending} >= 0`),
]);

/**
 * Comodato lançado à mão: o que já estava emprestado antes do sistema (sem mexer no estoque) e as
 * devoluções (o vazio volta para a loja). Quantidade e caução com sinal: + emprestou ou recebeu, - devolveu.
 * O que sai emprestado nos pedidos entregues é somado direto dos itens, sem linha aqui.
 */
export const containerLoans = pgTable(
  "container_loans",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    depositCents: integer("deposit_cents").notNull().default(0),
    depositMethod: paymentMethodEnum("deposit_method"),
    note: text("note").notNull().default(""),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("container_loans_tenant_customer_idx").on(t.tenantId, t.customerId)],
);

// baixa de fiado: o saldo do cliente é fiado entregue menos estes pagamentos
export const customerPayments = pgTable(
  "customer_payments",
  {
    id: id(),
    tenantId: tenantId(),
    // filial onde o pagamento foi recebido (entra no caixa dela); o saldo do cliente soma todas
    branchId: branchId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    amountCents: integer("amount_cents").notNull(),
    method: paymentMethodEnum("method").notNull(),
    note: text("note").notNull().default(""),
    receivedBy: uuid("received_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    // lançado por engano: fica no histórico, mas não abate a dívida
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
  },
  (t) => [index("customer_payments_tenant_customer_idx").on(t.tenantId, t.customerId)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    category: text("category").notNull(),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    method: expenseMethodEnum("method").notNull(),
    paidOn: date("paid_on", { mode: "string" }).notNull(),
    // preenchido quando a despesa é a devolução de um pedido estornado
    orderId: uuid("order_id").references(() => orders.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
  },
  (t) => [index("expenses_tenant_paid_idx").on(t.tenantId, t.paidOn)],
);

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    label: text("label").notNull(),
    address: text("address").notNull(),
    cep: text("cep").notNull().default(""),
    reference: text("reference").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("customer_addresses_customer_idx").on(t.customerId)],
);

// erros do servidor, agrupados por assinatura; é da plataforma (Solace), não de uma empresa
export const errorEvents = pgTable("error_events", {
  id: id(),
  fingerprint: text("fingerprint").notNull().unique(),
  message: text("message").notNull(),
  stack: text("stack").notNull().default(""),
  path: text("path").notNull().default(""),
  method: text("method").notNull().default(""),
  kind: text("kind").notNull().default(""),
  count: integer("count").notNull().default(1),
  firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
  lastAlertAt: timestamp("last_alert_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// aviso da Solace para todas as empresas (manutenção, novidade): uma faixa no topo do sistema. Vale o mais novo
// ainda em vigor; tirado pelo admin, ganha removido_em. Não é dado de empresa, então fica fora da RLS
export const avisosPlataforma = pgTable("avisos_plataforma", {
  id: id(),
  texto: text("texto").notNull(),
  ate: timestamp("ate", { withTimezone: true }),
  removidoEm: timestamp("removido_em", { withTimezone: true }),
  criadoPor: uuid("criado_por").references(() => users.id),
  createdAt: createdAt(),
});

// saldo = soma das movimentações; driver_id null = loja
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    state: containerStateEnum("state").notNull(),
    driverId: uuid("driver_id").references(() => users.id),
    quantity: integer("quantity").notNull(),
    reason: text("reason").notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    shiftId: uuid("shift_id").references(() => shifts.id),
    supplierId: uuid("supplier_id"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_tenant_product_idx").on(t.tenantId, t.productId),
    index("stock_branch_product_idx").on(t.branchId, t.productId),
    // tendência do estoque e últimos movimentos: por data, sem varrer o histórico inteiro
    index("stock_branch_created_idx").on(t.branchId, t.createdAt),
  ],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    notes: text("notes").notNull().default(""),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("suppliers_tenant_idx").on(t.tenantId)],
);

// conta a pagar (boleto de fornecedor, aluguel): nasce com o vencimento e só vira despesa quando é paga
export const contasPagar = pgTable(
  "contas_pagar",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: branchId(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    supplierId: uuid("supplier_id").references(() => suppliers.id),
    amountCents: integer("amount_cents").notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    // paga: a despesa que nasceu do pagamento (se ela for cancelada, a conta volta a ficar em aberto)
    paidAt: timestamp("paid_at", { withTimezone: true }),
    expenseId: uuid("expense_id").references(() => expenses.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
  },
  (t) => [index("contas_pagar_tenant_due_idx").on(t.tenantId, t.dueOn)],
);

// Pix da mensalidade, cobrado na conta da Solace. Pago = mais um mês no pago_ate da empresa.
export const assinaturaPagamentos = pgTable(
  "assinatura_pagamentos",
  {
    id: id(),
    tenantId: tenantId(),
    mpPaymentId: text("mp_payment_id").notNull(),
    codigo: text("codigo").notNull(),
    valorCents: integer("valor_cents").notNull(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    pagoEm: timestamp("pago_em", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("assinatura_pagamentos_tenant_idx").on(t.tenantId, t.createdAt), index("assinatura_pagamentos_mp_idx").on(t.mpPaymentId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  // o segundo serve ao histórico de um pedido
  (t) => [index("audit_tenant_created_idx").on(t.tenantId, t.createdAt), index("audit_tenant_entity_idx").on(t.tenantId, t.entity, t.entityId)],
);
