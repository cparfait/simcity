import { dateHeure } from "@/lib/libelles";
import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/guards";
import { idDe, json } from "@/server/http";

/** GET /api/lignes/<id>/sim : changements de SIM d'une ligne (port de ajax_sim_history). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return json([]);
  const id = idDe((await params).id);
  if (!id) return json([]);
  const rows = await prisma.simHistory.findMany({
    where: { lineId: id },
    orderBy: { swappedAt: "desc" },
  });
  return json(
    rows.map((r) => ({
      dt: dateHeure(r.swappedAt),
      old_iccid: r.oldIccid,
      new_iccid: r.newIccid,
      reason: r.reason,
      author: r.author,
    })),
  );
}
