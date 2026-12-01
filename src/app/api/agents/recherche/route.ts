import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/guards";
import { json } from "@/server/http";

/**
 * GET /api/agents/recherche?q= : agents actifs dont le nom, le prénom ou l'e-mail
 * contient la recherche (port de ajax_agent_search), 10 au plus.
 */
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return json([]);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return json([]);
  const contient = { contains: q, mode: "insensitive" as const };
  const mots = q.split(/\s+/).filter(Boolean);
  const rows = await prisma.agent.findMany({
    where: {
      archived: false,
      OR: [
        { firstName: contient },
        { lastName: contient },
        { email: contient },
        // « Prénom Nom » ou « Nom Prénom » : chaque mot dans le prénom ou le nom.
        ...(mots.length > 1
          ? [
              {
                AND: mots.map((m) => ({
                  OR: [
                    { firstName: { contains: m, mode: "insensitive" as const } },
                    { lastName: { contains: m, mode: "insensitive" as const } },
                  ],
                })),
              },
            ]
          : []),
      ],
    },
    include: { service: { select: { name: true } } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 10,
  });
  return json(
    rows.map((a) => ({
      id: a.id,
      name: `${a.lastName ?? ""} ${a.firstName ?? ""}`.trim(),
      email: a.email ?? "",
      service_id: a.serviceId ?? 0,
      service_name: a.service?.name ?? "",
    })),
  );
}
