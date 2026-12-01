import { getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/guards";
import { clientIp, json } from "@/server/http";
import { rechercherPersonnes } from "@/server/ldap";
import { appelPublicAutorise } from "@/server/limite";

/**
 * GET /api/annuaire?q= (port de ajax_request_lookup) : personnes de l'AD (prioritaires)
 * et agents du référentiel. Public (formulaire de demande) : 3 caractères au moins sans
 * session, et appels limités par adresse.
 */
export async function GET(req: Request) {
  const connecte = Boolean(await getCurrentUser());
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < (connecte ? 2 : 3)) return json([]);
  if (!(await appelPublicAutorise("req_lookup", await clientIp(), connecte))) {
    return new Response("[]", {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "300" },
    });
  }
  const out: Record<string, unknown>[] = [];
  const vus = new Set<string>();
  for (const p of await rechercherPersonnes(await getSettings(), q, 8)) {
    const nom = p.display_name.trim() || `${p.first_name} ${p.last_name}`.trim();
    const email = p.email.trim().toLowerCase();
    const agent = email
      ? await prisma.agent.findFirst({
          where: { archived: false, email: { equals: email, mode: "insensitive" } },
        })
      : null;
    out.push({
      first_name: p.first_name,
      last_name: p.last_name,
      name: nom,
      email,
      fonction: p.title,
      login: p.login,
      source: "ad",
      in_tool: Boolean(agent),
    });
    if (email) vus.add(email);
  }
  const mots = q.split(/\s+/).filter(Boolean);
  const agents = await prisma.agent.findMany({
    where: {
      archived: false,
      AND: mots.map((m) => ({
        OR: [
          { firstName: { contains: m, mode: "insensitive" as const } },
          { lastName: { contains: m, mode: "insensitive" as const } },
          { email: { contains: m, mode: "insensitive" as const } },
        ],
      })),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 8,
  });
  for (const a of agents) {
    const email = (a.email ?? "").trim().toLowerCase();
    if (email && vus.has(email)) continue; // déjà fourni par l'AD
    out.push({
      first_name: a.firstName ?? "",
      last_name: a.lastName ?? "",
      name: `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim(),
      email,
      fonction: a.fonction ?? "",
      source: "local",
      in_tool: true,
    });
  }
  return json(out.slice(0, 12));
}
