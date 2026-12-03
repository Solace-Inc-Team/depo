import { assinaturaBloqueada, getUser, pendingTerms } from "@/lib/auth";
import { countOpenOrders, novidades } from "@/domain/queries";

// conferida das telas abertas, a cada 15 s: quantos esperam saída (o selo de Entregas), a versão da empresa (o
// Painel e a fila se atualizam quando ela muda) e os pedidos do site que chegaram desde a última (o aviso no canto)
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.role === "entregador" || pendingTerms(user) || assinaturaBloqueada(user)) return new Response("Não autorizado", { status: 401 });
  const d = new URL(req.url).searchParams.get("desde");
  const desde = d && !Number.isNaN(Date.parse(d)) ? new Date(d) : null;
  // a hora é a do servidor: a próxima conferida pergunta a partir dela, sem depender do relógio do aparelho
  const agora = new Date().toISOString();
  const [n, nov] = await Promise.all([countOpenOrders(user.tenantId, user.branchId), novidades(user.tenantId, user.branchId, desde)]);
  return Response.json({ n, agora, ...nov }, { headers: { "Cache-Control": "no-store" } });
}
