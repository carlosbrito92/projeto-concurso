import { adminIdOuNulo } from "@/lib/admin";
import { repoAtual } from "@/lib/repo/index";

export const dynamic = "force-dynamic";

/** Documento de auditoria de um reporte (schemas/reporte-auditoria.schema.json), para baixar. Quem não é admin recebe 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await adminIdOuNulo())) return new Response("Não encontrado", { status: 404 });
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) return new Response("Não encontrado", { status: 404 });
  const doc = await repoAtual().auditoriaReporte(n);
  if (!doc) return new Response("Não encontrado", { status: 404 });
  return new Response(JSON.stringify(doc, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="reporte-${n}-auditoria.json"`,
      "cache-control": "no-store",
    },
  });
}
