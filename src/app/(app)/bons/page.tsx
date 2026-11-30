import { ScriptsApres } from "@/components/scripts-apres";
import { formatPhone } from "@/lib/format";
import { dateHeure } from "@/lib/libelles";
import { contenu, etat, idsEquipements } from "@/modules/bons/server";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";

export const metadata = { title: "Historique des bons – SimCity" };

type Bon = Awaited<ReturnType<typeof chargerBons>>[number];

function chargerBons() {
  return prisma.bon.findMany({
    include: { agent: { include: { service: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

// État du CYCLE (remise + restitution) : ordre d'affichage, du plus urgent au plus classé.
const CYCLES = {
  waiting: ["⏳", "Remise à signer", "badge-info", "#2563eb"],
  returning: ["✍️", "Restitution à signer", "badge-warning", "#d97706"],
  active: ["📱", "En dotation", "badge-success", "#059669"],
  closed: ["✅", "Terminé — restitué", "badge-muted", "#64748b"],
  superseded: ["♻️", "Clos — cycle remplacé", "badge-muted", "#94a3b8"],
} as const;
type Cycle = keyof typeof CYCLES;
const ORDRE = Object.keys(CYCLES) as Cycle[];

const ETATS: Record<string, [string, string]> = {
  signed: ["✅ Signé", "etat-signe"],
  cancelled: ["🚫 Annulé", "etat-annule"],
  expired: ["⏰ Expiré", "etat-expire"],
  pending: ["⏳ En attente", "etat-attente"],
};

function EtatBon({ b }: { b: Bon }) {
  const [libelle, classe] = ETATS[etat(b)] ?? ETATS.pending;
  return <span className={`pastille ${classe}`}>{libelle}</span>;
}

/** Historique des bons (port de ?page=history) : un cycle par remise, avec sa restitution. */
export default async function Bons() {
  await contextePage();
  const [bons, lignesActuelles] = await Promise.all([
    chargerBons(),
    prisma.mobileLine.findMany({
      where: { agentId: { not: null }, archived: false, simVierge: false },
      select: { agentId: true, phoneNumber: true },
      orderBy: { id: "asc" },
    }),
  ]);
  // Numéros du bon : depuis son contenu figé, sinon la dotation actuelle.
  const actuels = new Map<number, string[]>();
  for (const l of lignesActuelles) {
    const liste = actuels.get(l.agentId as number) ?? [];
    if (l.phoneNumber && !liste.includes(l.phoneNumber)) liste.push(l.phoneNumber);
    actuels.set(l.agentId as number, liste);
  }
  const numeros = (b: Bon) => {
    const c = contenu(b);
    const liste = c
      ? c.lines.map((l) => l.phone_number).filter(Boolean)
      : (actuels.get(b.agentId) ?? []);
    return liste.map((n) => formatPhone(n)).join(" / ");
  };

  const enfants = new Map<number, Bon[]>();
  const remisesParAgent = new Map<number, Bon[]>();
  for (const b of bons) {
    if (b.type === "restitution" && b.parentId)
      enfants.set(b.parentId, [...(enfants.get(b.parentId) ?? []), b]);
    if (b.type === "remise" && b.status !== "cancelled") {
      remisesParAgent.set(b.agentId, [...(remisesParAgent.get(b.agentId) ?? []), b]);
    }
  }

  type Paire = {
    remise: Bon | null;
    restitution: Bon | null;
    remplacePar: string | null;
    cycle: Cycle;
  };
  const paires: Paire[] = [];
  for (const b of bons) {
    // Les bons annulés restent consultables depuis la fiche agent, pas ici.
    if (b.status === "cancelled") continue;
    if (b.type === "remise") {
      const enfant = (enfants.get(b.id) ?? []).find((c) => c.status !== "cancelled") ?? null;
      // Cycle sans restitution : ses équipements sont-ils tous repris par un bon plus récent ?
      let remplacePar: string | null = null;
      if (!enfant) {
        const mes = idsEquipements(contenu(b));
        for (const autre of remisesParAgent.get(b.agentId) ?? []) {
          if (autre.id === b.id) continue;
          const t = autre.createdAt.getTime() - b.createdAt.getTime();
          if (t < 0 || (t === 0 && autre.id < b.id)) continue;
          const siens = idsEquipements(contenu(autre));
          if (mes && siens && mes.every((x) => siens.includes(x))) {
            remplacePar = autre.numero;
            break;
          }
        }
      }
      paires.push({ remise: b, restitution: enfant, remplacePar, cycle: "waiting" });
    } else if (!b.parentId) {
      paires.push({ remise: null, restitution: b, remplacePar: null, cycle: "waiting" });
    }
  }
  for (const p of paires) {
    if (p.restitution?.status === "signed") p.cycle = "closed";
    else if (p.restitution) p.cycle = "returning";
    else if (p.remplacePar) p.cycle = "superseded";
    else if (p.remise?.status === "signed") p.cycle = "active";
  }
  const date = (p: Paire) => ((p.remise ?? p.restitution) as Bon).createdAt.getTime();
  paires.sort((x, y) => ORDRE.indexOf(x.cycle) - ORDRE.indexOf(y.cycle) || date(y) - date(x));
  const comptes = Object.fromEntries(
    ORDRE.map((k) => [k, paires.filter((p) => p.cycle === k).length]),
  );

  return (
    <>
      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            id="history-search"
            placeholder="Rechercher agent, service, numéro de ligne..."
          />
        </div>
        <div className="search-count" id="count-history" />
      </div>

      {paires.length ? (
        <div className="puces-historique">
          <button type="button" className="hist-chip badge badge-info" data-state="">
            Tout ({paires.length})
          </button>
          {ORDRE.filter((k) => comptes[k]).map((k) => (
            <button key={k} type="button" className="hist-chip badge badge-muted" data-state={k}>
              {CYCLES[k][0]} {CYCLES[k][1]} ({comptes[k]})
            </button>
          ))}
        </div>
      ) : null}

      <div id="history-pairs-container">
        {!paires.length ? (
          <div className="card vide-historique">Aucun bon de remise généré.</div>
        ) : null}
        {paires.map((p) => {
          const [ico, libelle, classe, bordure] = CYCLES[p.cycle];
          const ref = (p.remise ?? p.restitution) as Bon;
          const nom = `${ref.agent.firstName ?? ""} ${ref.agent.lastName ?? ""}`.trim();
          const service = ref.agent.service?.name ?? "—";
          const tel = numeros(ref);
          const recherche = [
            nom,
            service,
            tel,
            p.remise?.dsiName,
            p.restitution?.dsiName,
            p.remise?.numero,
            p.restitution?.numero,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return (
            <div
              key={ref.id}
              className="history-pair-card"
              data-state={p.cycle}
              data-search={recherche}
              style={{ borderLeftColor: bordure }}
            >
              <div className="cycle-entete">
                <div className="cycle-agent">
                  <a
                    data-action="voir-agent"
                    data-id={ref.agentId}
                    data-nom={nom}
                    href={`/utilisateurs/${ref.agentId}`}
                    title="Voir la fiche"
                  >
                    <strong>👤 {nom}</strong>
                  </a>
                  <span className="muted petit">
                    <i className="bi bi-building" /> {service}
                  </span>
                  {ref.agent.archived ? (
                    <span className="badge badge-sim-vierge">
                      <i className="bi bi-archive" /> Parti
                    </span>
                  ) : null}
                  <span className={`badge ${classe}`}>
                    {ico} {libelle}
                  </span>
                </div>
                {tel ? <div className="cycle-tel">📞 {tel}</div> : null}
                <a
                  href={`/bon?bon_id=${ref.id}`}
                  target="_blank"
                  rel="noopener"
                  className="btn-icon"
                  title="Voir / imprimer ce bon"
                >
                  <i className="bi bi-printer" />
                </a>
              </div>
              <div className="cycle-bons">
                {(
                  [
                    ["remise", "📥", "Bon de Remise", "cycle-remise"],
                    ["restitution", "📤", "Bon de Restitution", "cycle-restitution"],
                  ] as const
                ).map(([type, icone, titre, classeType]) => {
                  const b = p[type];
                  return (
                    <div key={type} className={`cycle-bon ${b ? classeType : "cycle-absent"}`}>
                      {b ? (
                        <>
                          <div className="cycle-bon-titre">
                            <span className="cycle-bon-nom">
                              {icone} {titre} <span className="petit">{b.numero}</span>
                            </span>
                            <span className="cycle-bon-etat">
                              <EtatBon b={b} />
                              <a
                                href={`/bon?bon_id=${b.id}`}
                                target="_blank"
                                rel="noopener"
                                title="Voir / imprimer ce bon"
                              >
                                🖨️
                              </a>
                            </span>
                          </div>
                          <div className="muted petit">
                            Créé le <strong>{dateHeure(b.createdAt)}</strong>
                            {b.dsiName || b.createdBy ? ` — par ${b.dsiName || b.createdBy}` : ""}
                          </div>
                          {b.status === "signed" && b.signedAt ? (
                            <div className="petit cycle-signe">
                              ✍️ {b.signerName}{" "}
                              <span className="muted">— le {dateHeure(b.signedAt)}</span>
                            </div>
                          ) : null}
                        </>
                      ) : type === "restitution" && p.remplacePar ? (
                        <div className="muted cycle-vide">
                          ♻️ Cycle remplacé
                          <br />
                          <span className="petit">
                            Équipements repris dans le bon <strong>{p.remplacePar}</strong> — pas de
                            restitution attendue ici
                          </span>
                        </div>
                      ) : (
                        <div className="muted cycle-vide">
                          {icone} {titre}
                          <br />
                          <span className="petit">
                            {type === "restitution"
                              ? "Pas encore générée — matériel toujours en dotation"
                              : "Non généré"}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <ScriptsApres srcs={["/js/historique-bons.js"]} />
    </>
  );
}
