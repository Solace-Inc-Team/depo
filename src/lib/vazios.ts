type Pendente = { clienteId: string | null; orderId: string; quantidade: number; produto: string; numero: number };

const lista = (partes: string[]) => new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(partes);

/**
 * O que o entregador busca de quebra num pedido novo: os vazios que ficaram com o mesmo cliente em outra entrega.
 * "Buscar também 1 vazio de Gás P13, do pedido #109"; null quando não há nada.
 */
export function buscarTambem(pendentes: Pendente[], clienteId: string | null | undefined, orderId: string) {
  const deste = pendentes.filter((v) => clienteId && v.clienteId === clienteId && v.orderId !== orderId);
  if (!deste.length) return null;
  // somados por produto: "3 vazios de Gás P13", não "2 vazios de Gás P13 e 1 vazio de Gás P13"
  const porProduto = Map.groupBy(deste, (v) => v.produto);
  const vazios = lista([...porProduto].map(([produto, vs]) => {
    const n = vs.reduce((s, v) => s + v.quantidade, 0);
    return `${n} ${n === 1 ? "vazio" : "vazios"} de ${produto}`;
  }));
  const pedidos = [...new Set(deste.map((v) => `#${v.numero}`))];
  return `Buscar também ${vazios}, ${pedidos.length === 1 ? "do pedido" : "dos pedidos"} ${lista(pedidos)}`;
}
