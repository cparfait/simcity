/**
 * Périodes de détention d'une ligne, reconstruites depuis le journal (port de
 * simcity_line_periods) : « attribuée à X » ouvre une période, « retirée de la
 * dotation », « désattribuée », « libérée automatiquement » ou un archivage la ferment.
 */
import { prisma } from "@/server/db";

export type Periode = { agentId: number | null; nom: string; debut: string; fin: string | null };

type Evenement = {
  date: Date;
  desc: string | null;
  agentId: number | null;
  nomAgent: string;
};

/** Logique pure, testable : événements triés par date → périodes. */
export function periodesDepuis(evenements: Evenement[]): Periode[] {
  const out: Periode[] = [];
  let ouverte: Periode | null = null;
  for (const ev of evenements) {
    const date = ev.date.toISOString().slice(0, 10);
    const desc = ev.desc ?? "";
    const m = /attribu[ée]e?\s+à\s*(.*)$/iu.exec(desc);
    if (m) {
      if (ouverte) {
        ouverte.fin = date;
        out.push(ouverte);
      }
      ouverte = {
        agentId: ev.agentId,
        nom: (ev.nomAgent || m[1]).trim() || "Utilisateur inconnu",
        debut: date,
        fin: null,
      };
    } else if (
      /retir[ée]e?\s+de la dotation|d[ée]sattribu|lib[ée]r[ée]e?\s+automatiquement|archiv/iu.test(
        desc,
      )
    ) {
      if (ouverte) {
        ouverte.fin = date;
        out.push(ouverte);
        ouverte = null;
      }
    }
  }
  if (ouverte) out.push(ouverte);
  return out;
}

export async function periodesLigne(ligneId: number): Promise<Periode[]> {
  const logs = await prisma.historyLog.findMany({
    where: { entityType: "line", entityId: ligneId },
    orderBy: [{ actionDate: "asc" }, { id: "asc" }],
  });
  const ids = [...new Set(logs.map((l) => l.agentId).filter((x): x is number => x !== null))];
  const agents = new Map(
    (await prisma.agent.findMany({ where: { id: { in: ids } } })).map((a) => [
      a.id,
      `${a.lastName ?? ""} ${a.firstName ?? ""}`.trim(),
    ]),
  );
  return periodesDepuis(
    logs.map((l) => ({
      date: l.actionDate,
      desc: l.actionDesc,
      agentId: l.agentId,
      nomAgent: l.agentId ? (agents.get(l.agentId) ?? "") : "",
    })),
  );
}
