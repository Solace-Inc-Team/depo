import { formatBRL } from "./money.ts";

// Texto de cada registro da auditoria, para o dono ler sem saber o nome técnico da ação.
// `nomes` traz o nome de quem/o quê aparece só como id no registro (entregador, produto, cliente).

export type Linha = { titulo: string; detalhes: string[]; mudancas: [campo: string, antes: string, depois: string][] };
type Dados = Record<string, unknown> | null | undefined;

export const areas = {
  pedido: "Pedidos",
  turno: "Caixa e acertos",
  estoque: "Estoque",
  produto: "Produtos e preços",
  fiado: "Fiado",
  despesa: "Despesas",
  conta: "Contas a pagar",
  cliente: "Clientes",
  usuario: "Equipe e acessos",
  empresa: "Empresa e configurações",
  fornecedor: "Fornecedores",
  programado: "Entregas programadas",
  termos: "Termos",
} as const;
export type Area = keyof typeof areas;

const estados: Record<string, string> = { cheio: "cheios", vazio: "vazios", avariado: "avariados" };
// "1 vazio", "3 vazios"
const qtd = (n: unknown, estado: string) => (typeof n === "number" ? `${n} ${n === 1 ? estado : (estados[estado] ?? estado)}` : "-");
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const metodos: Record<string, string> = { dinheiro: "dinheiro", pix: "Pix", cartao: "cartão", fiado: "fiado", boleto: "boleto" };
const resolucoes: Record<string, string> = {
  recebido: "entregador pagou a diferença",
  descontado: "será descontado do entregador",
  erro_contagem: "erro de contagem ou de lançamento",
  assumido: "a empresa assume a diferença",
  sobra: "sobra recolhida ao caixa",
};

const din = (v: unknown) => (typeof v === "number" ? formatBRL(v) : "-");
const num = (v: unknown) => (typeof v === "number" ? String(v) : "-");
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");
const diaMes = (v: unknown) => (typeof v === "string" ? v.split("-").reverse().slice(0, 2).join("/") : "-");
const sinal = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

const camposProduto: [chave: string, rotulo: string, f: (v: unknown) => string][] = [
  ["name", "Nome", (v) => txt(v) || "-"],
  ["priceCents", "Preço", din],
  ["containerPriceCents", "Preço do vasilhame", din],
  ["minStock", "Estoque mínimo", num],
  ["returnable", "Retornável", (v) => (v ? "sim" : "não")],
  ["active", "À venda", (v) => (v ? "sim" : "não")],
];
const camposRegras: [chave: string, rotulo: string, f: (v: unknown) => string][] = [
  ["staffDiscountPct", "Desconto máximo da equipe", (v) => (typeof v === "number" ? `${v}%` : "-")],
  ["lateAfterMinutes", "Pedido atrasado depois de", (v) => (typeof v === "number" ? `${v} min` : "-")],
  ["pixKey", "Chave Pix", (v) => txt(v) || "(vazia)"],
  ["pixName", "Recebedor do Pix", (v) => txt(v) || "(vazio)"],
  ["pixCity", "Cidade do Pix", (v) => txt(v) || "(vazia)"],
  ["portalEnabled", "Pedido pelo site", (v) => (v ? "ligado" : "desligado")],
];

export function descrever(action: string, dados: Dados, nomes: Record<string, string> = {}, alvo = ""): Linha {
  const d = (dados ?? {}) as Record<string, unknown>;
  const nome = (id: unknown) => (typeof id === "string" && nomes[id]) || "alguém";
  const l: Linha = { titulo: action, detalhes: [], mudancas: [] };
  const det = (s: string) => s && l.detalhes.push(s);

  switch (action) {
    case "pedido.criar":
      l.titulo = `Lançou o pedido ${alvo}`;
      det(`Total ${din(d.total)}${d.mode === "balcao" ? ", venda no balcão" : ""}`);
      if (typeof d.discount === "number") det(`Desconto de ${din(d.discount)}`);
      break;
    case "pedido.saida":
      l.titulo = `Despachou o pedido ${alvo}`;
      det(`Com ${nome(d.driverId)}`);
      break;
    case "pedido.trocar_entregador":
      l.titulo = `Trocou o entregador do pedido ${alvo}`;
      l.mudancas.push(["Entregador", nome(d.from), nome(d.to)]);
      break;
    case "pedido.ocorrencia":
      l.titulo = `Devolveu à fila o pedido ${alvo}`;
      det(txt(d.kind).replaceAll("_", " "));
      det(txt(d.note));
      break;
    case "pedido.entregue":
      l.titulo = `Confirmou a entrega do pedido ${alvo}`;
      break;
    case "pedido.entrega_parcial":
      l.titulo = `Registrou entrega parcial do pedido ${alvo}`;
      l.mudancas.push(["Total", din(d.before), din(d.after)]);
      det(txt(d.note));
      break;
    case "pedido.vazio_ficou":
      l.titulo = `O cliente do pedido ${alvo} ficou com o vazio`;
      det(typeof d.quantidade === "number" && d.quantidade > 1 ? `${d.quantidade} vazios a buscar` : "Vazio a buscar");
      break;
    case "pedido.vazio_desfeito":
      l.titulo = `Desfez o vazio a buscar do pedido ${alvo}`;
      det("O acerto da volta foi estornado");
      break;
    case "pedido.vazio_buscado":
      l.titulo = `Buscou no cliente o vazio do pedido ${alvo}`;
      det(typeof d.quantidade === "number" && d.quantidade > 1 ? `${d.quantidade} vazios` : "");
      break;
    case "pedido.pix_conferido":
      l.titulo = `Conferiu o Pix do pedido ${alvo} no extrato`;
      break;
    case "pedido.cancelar":
      l.titulo = `Cancelou o pedido ${alvo}`;
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      break;
    case "pedido.estornar":
      l.titulo = `Estornou o pedido ${alvo}`;
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      det(d.restock ? "Produtos voltaram ao estoque" : "Produtos não voltaram ao estoque");
      break;

    case "turno.acerto_volta": {
      l.titulo = `Acertou a volta de ${alvo || "entregador"}`;
      det(`Esperado ${din(d.esperado)}, entregou ${din(d.countedCashCents)}`);
      const diff = typeof d.diff === "number" ? d.diff : 0;
      det(diff < 0 ? `Faltou ${din(-diff)}` : diff > 0 ? `Sobrou ${din(diff)}` : "");
      if (d.vaziosQueFicaram && typeof d.vaziosQueFicaram === "object") {
        const n = Object.values(d.vaziosQueFicaram as Record<string, number>).reduce((s, q) => s + (Number(q) || 0), 0);
        const pedidos = Array.isArray(d.pedidos) ? d.pedidos.map((x) => `#${x}`) : [];
        const de = pedidos.length ? ` (${pedidos.length === 1 ? "pedido" : "pedidos"} ${new Intl.ListFormat("pt-BR").format(pedidos)})` : "";
        det(n ? `${n} ${n === 1 ? "vazio ficou" : "vazios ficaram"} com o cliente${de}` : "");
      }
      break;
    }
    case "programado.criar":
      l.titulo = `Programou entrega para ${alvo || "cliente"}`;
      det(`A cada ${num(d.aCadaDias)} dias, a partir de ${diaMes(d.proxima)}`);
      break;
    case "programado.alterar": {
      l.titulo = `Alterou a entrega programada de ${alvo || "cliente"}`;
      const antes = (d.antes ?? {}) as Record<string, unknown>;
      const depois = (d.depois ?? {}) as Record<string, unknown>;
      l.mudancas.push(["A cada", `${num(antes.aCadaDias)} dias`, `${num(depois.aCadaDias)} dias`], ["Próxima", diaMes(antes.proxima), diaMes(depois.proxima)]);
      break;
    }
    case "programado.pausar":
      l.titulo = `Pausou a entrega programada de ${alvo || "cliente"}`;
      break;
    case "programado.retomar":
      l.titulo = `Retomou a entrega programada de ${alvo || "cliente"}`;
      break;
    case "programado.excluir":
      l.titulo = `Excluiu a entrega programada de ${alvo || "cliente"}`;
      break;
    case "programado.pular":
      l.titulo = `Pulou a entrega programada de ${alvo || "cliente"}`;
      det(`Próxima: ${diaMes(d.proxima)}`);
      break;
    case "programado.lancar":
      l.titulo = `Lançou o pedido programado ${alvo}`;
      det(`Próxima: ${diaMes(d.proxima)}`);
      break;

    case "turno.abrir":
      l.titulo = `Abriu o turno de ${nome(d.driverId)}`;
      det(`Troco inicial ${din(d.openingCashCents)}`);
      break;
    case "turno.repasse":
      l.titulo = `Recebeu repasse de ${alvo || "entregador"}`;
      det(din(d.amountCents));
      break;
    case "turno.saida":
      l.titulo = `Registrou gasto autorizado de ${alvo || "entregador"}`;
      det(din(d.amountCents));
      break;
    case "turno.estornar_lancamento":
      l.titulo = `Estornou um lançamento do turno de ${alvo || "entregador"}`;
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      if (d.vaziosDesfeitos && typeof d.vaziosDesfeitos === "object") {
        const n = Object.values(d.vaziosDesfeitos as Record<string, number>).reduce((s, q) => s + (Number(q) || 0), 0);
        det(n ? `${n} ${n === 1 ? "vazio voltou" : "vazios voltaram"} para o entregador` : "");
      }
      break;
    case "turno.acerto": {
      l.titulo = `Fechou o acerto de ${alvo || "entregador"}`;
      det(`Esperado ${din(d.expected)}, contado ${din(d.countedCashCents)}`);
      const diff = typeof d.diff === "number" ? d.diff : 0;
      det(diff === 0 ? "Sem diferença" : diff < 0 ? `Falta de ${din(-diff)}` : `Sobra de ${din(diff)}`);
      break;
    }
    case "turno.resolver_diferenca":
      l.titulo = `Resolveu a diferença do acerto de ${alvo || "entregador"}`;
      det(resolucoes[txt(d.resolution)] ?? txt(d.resolution));
      det(txt(d.notes));
      break;

    case "estoque.ajuste": {
      l.titulo = `Ajustou o estoque de ${alvo}`;
      const antes = typeof d.before === "number" ? d.before : NaN;
      const delta = typeof d.delta === "number" ? d.delta : NaN;
      l.mudancas.push([maiuscula(estados[txt(d.state)] ?? "quantidade"), num(antes), `${num(d.counted)} (${Number.isNaN(delta) ? "?" : sinal(delta)})`]);
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      break;
    }
    case "estoque.compra":
      l.titulo = `Registrou entrada de compra de ${alvo}`;
      det(`${qtd(d.full, "cheio")}${typeof d.emptiesReturned === "number" && d.emptiesReturned > 0 ? `, ${d.emptiesReturned} vazios devolvidos` : ""}`);
      if (typeof d.costCents === "number" && d.costCents > 0) det(`Custo ${din(d.costCents)} (${metodos[txt(d.costMethod)] ?? txt(d.costMethod)})`);
      det(txt(d.note));
      break;
    case "estoque.avaria":
      l.titulo = `Registrou avaria em ${alvo}`;
      det(qtd(d.quantity, txt(d.from)));
      det(txt(d.note));
      break;
    case "estoque.transferencia":
      l.titulo = `Transferiu ${alvo} para ${txt(d.para) || "outra filial"}`;
      det([typeof d.cheios === "number" && d.cheios > 0 && qtd(d.cheios, "cheio"), typeof d.vazios === "number" && d.vazios > 0 && qtd(d.vazios, "vazio")].filter(Boolean).join(", "));
      det(txt(d.de) && `Saiu de ${txt(d.de)}`);
      det(txt(d.note));
      break;
    case "estoque.inventario": {
      l.titulo = "Registrou inventário";
      const diffs = Array.isArray(d.diffs) ? (d.diffs as Record<string, unknown>[]) : [];
      det(diffs.length ? `${diffs.length} ${diffs.length === 1 ? "diferença ajustada" : "diferenças ajustadas"}` : "Tudo bateu, nada ajustado");
      for (const x of diffs) l.mudancas.push([`${txt(x.product)} ${estados[txt(x.state)] ?? ""}`.trim(), num(x.before), num(x.counted)]);
      det(txt(d.note));
      break;
    }

    case "produto.criar":
      l.titulo = `Cadastrou o produto ${txt(d.name) || alvo}`;
      det(`Preço ${din(d.priceCents)}`);
      break;
    case "produto.editar": {
      const antes = (d.before ?? {}) as Record<string, unknown>;
      const depois = (d.after ?? {}) as Record<string, unknown>;
      l.titulo = `Alterou o produto ${txt(depois.name) || txt(antes.name) || alvo}`;
      for (const [k, rotulo, f] of camposProduto) if (k in depois && f(antes[k]) !== f(depois[k])) l.mudancas.push([rotulo, f(antes[k]), f(depois[k])]);
      if (!l.mudancas.length) det("Salvou sem mudar nada");
      break;
    }

    case "fiado.pagamento":
      l.titulo = `Recebeu pagamento de fiado de ${alvo}`;
      det(`${din(d.amountCents)} em ${metodos[txt(d.method)] ?? txt(d.method)}`);
      if (typeof d.before === "number" && typeof d.amountCents === "number") l.mudancas.push(["Saldo devedor", din(d.before), din(Math.max(0, d.before - d.amountCents))]);
      break;
    case "fiado.estorno_pagamento":
      l.titulo = `Estornou um pagamento de fiado de ${alvo}`;
      det(din(d.amountCents));
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      break;

    case "despesa.criar":
      l.titulo = `Lançou a despesa ${txt(d.description) || alvo}`;
      det(`${din(d.amountCents)} em ${metodos[txt(d.method)] ?? txt(d.method)}`);
      break;
    case "despesa.cancelar":
      l.titulo = `Cancelou uma despesa`;
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      break;

    case "cliente.criar":
      l.titulo = alvo ? `Cadastrou o cliente ${alvo}` : "Cadastrou um cliente";
      if (d.origin === "portal") det("Pelo pedido no site");
      break;
    case "cliente.editar":
      l.titulo = alvo ? `Editou o cadastro de ${alvo}` : "Editou o cadastro de um cliente";
      break;
    case "cliente.endereco":
      l.titulo = `Adicionou um endereço para ${alvo}`;
      break;
    case "cliente.remover_endereco":
      l.titulo = `Removeu um endereço de ${alvo}`;
      break;
    case "cliente.comodato":
      l.titulo = `Registrou comodato de ${alvo}`;
      det(`${num(d.quantity)} ${txt(d.product)}`);
      if (typeof d.deposit === "number") det(`Caução de ${din(d.deposit)}`);
      det(txt(d.note));
      break;
    case "cliente.devolver_comodato":
      l.titulo = `Recebeu vasilhames de comodato de ${alvo}`;
      det(`${num(d.quantity)} ${txt(d.product)}`);
      if (typeof d.refund === "number") det(`Caução devolvida: ${din(d.refund)}`);
      break;
    case "cliente.anonimizar":
      l.titulo = "Apagou os dados pessoais de um cliente";
      break;

    case "empresa.mp_conectar":
      l.titulo = "Conectou o Mercado Pago";
      det(`Conta ${txt(d.conta)}${d.teste ? " (teste)" : ""}`);
      break;
    case "empresa.mp_desconectar":
      l.titulo = "Desconectou o Mercado Pago";
      break;
    // o motivo é anotação interna da Solace: o dono vê só quantos dias e até quando
    case "assinatura.dias":
      l.titulo = `Solace liberou ${Number(d.dias)} ${Number(d.dias) === 1 ? "dia" : "dias"} de acesso`;
      det(`Acesso até ${String(d.ate ?? "").split("-").reverse().join("/")}`);
      break;
    case "whatsapp.numero":
      l.titulo = d.numeroId ? "Solace ligou o robô ao número do WhatsApp" : "Solace desligou o robô do WhatsApp";
      break;
    case "assinatura.pago":
      l.titulo = "Mensalidade do depo paga";
      det(`Valor ${din(d.valor)}`);
      break;
    case "pedido.pix_mercadopago":
      l.titulo = `Mercado Pago confirmou o Pix do pedido ${alvo}`;
      det(`Valor ${din(d.valor)}`);
      break;
    case "conta.criar":
      l.titulo = `Lançou a conta a pagar "${txt(d.description)}"`;
      det(`${din(d.amountCents)}, vence ${String(d.dueOn ?? "").split("-").reverse().join("/")}`);
      break;
    case "conta.pagar":
      l.titulo = `Pagou a conta "${txt(d.description)}"`;
      det(`${din(d.amountCents)} em ${String(d.paidOn ?? "").split("-").reverse().join("/")}`);
      break;
    case "conta.cancelar":
      l.titulo = `Cancelou a conta "${txt(d.description)}"`;
      det(txt(d.reason) && `Motivo: ${txt(d.reason)}`);
      break;
    case "pedido.pix_vencido":
      l.titulo = `Pedido ${alvo} cancelado: Pix não pago em 15 minutos`;
      break;
    case "empresa.filial_criar":
      l.titulo = `Criou a filial ${txt(d.name)}`;
      break;
    case "empresa.filial_desativar":
      l.titulo = `Desativou a filial ${txt(d.name)}`;
      break;
    case "empresa.filial_reativar":
      l.titulo = `Reativou a filial ${txt(d.name)}`;
      break;
    case "usuario.mudar_filial":
      l.titulo = `Passou ${alvo} para a filial ${txt(d.filial)}`;
      break;
    case "usuario.criar":
      l.titulo = `Cadastrou ${alvo} na equipe`;
      det(`Perfil: ${txt(d.role)}`);
      break;
    case "usuario.redefinir_senha":
      l.titulo = `Redefiniu a senha de ${alvo}`;
      break;
    case "usuario.ativar":
      l.titulo = `Reativou o acesso de ${alvo}`;
      break;
    case "usuario.desativar":
      l.titulo = `Desativou o acesso de ${alvo}`;
      break;
    case "termos.aceite":
      l.titulo = "Aceitou os termos de uso";
      det(txt(d.version) && `Versão ${txt(d.version)}`);
      break;

    case "empresa.regras":
      l.titulo = "Alterou as configurações da empresa";
      for (const [k, rotulo, f] of camposRegras) if (k in d) l.detalhes.push(`${rotulo}: ${f(d[k])}`);
      break;
    case "empresa.criar":
      l.titulo = "Solace criou a empresa";
      break;
    case "empresa.cadastro":
      l.titulo = "Criou a conta da empresa";
      break;
    case "empresa.suspender":
      l.titulo = "Solace suspendeu a empresa";
      break;
    case "empresa.reativar":
      l.titulo = "Solace reativou a empresa";
      break;
    case "empresa.redefinir_acesso_dono":
      l.titulo = "Solace redefiniu o acesso do dono";
      break;
    case "empresa.exportar":
      l.titulo = "Exportou os dados da empresa";
      break;

    case "fornecedor.criar":
      l.titulo = alvo ? `Cadastrou o fornecedor ${alvo}` : "Cadastrou um fornecedor";
      break;
    case "fornecedor.editar":
      l.titulo = alvo ? `Editou o fornecedor ${alvo}` : "Editou um fornecedor";
      break;
  }
  return l;
}
