/** Onglet « Consommations » : liste filtrée, historique d'une ligne, vue utilisateur. */
import { formatPhone, phoneCanon } from "@/lib/format";
import { memesNoms } from "@/modules/facturation/analyse";
import {
  type Contexte,
  consoTotale,
  type LigneFact,
  type Params,
} from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";
import { lien, Numero, Periode } from "@/modules/facturation/vues/commun";
import { type Periode as PeriodeDetention, periodesLigne } from "@/modules/parc/periodes";
import { prisma } from "@/server/db";

const num = (v: unknown) => Number(v ?? 0);

function Retour({ ctx }: { ctx: Contexte }) {
  return (
    <p className="marge-bas">
      <a href={lien(ctx, "conso")} className="btn-secondary btn-petit sans-soulignement">
        <i className="bi bi-arrow-left" /> Toutes les lignes
      </a>
    </p>
  );
}

/** Graphique mixte (data et appels en barres, coût en courbe) avec repères de détention. */
function Combo({
  id,
  mois,
  lignes,
  marques,
}: {
  id: string;
  mois: string[];
  lignes: { ko: number; secs: number; ht: number }[];
  marques: { i: number; txt?: string; shade?: boolean; color?: string }[];
}) {
  return (
    <canvas
      id={id}
      data-combo={JSON.stringify({
        labels: mois.map(F.mois),
        data: lignes.map((l) => Math.round((l.ko / 1048576) * 100) / 100),
        appels: lignes.map((l) => Math.round((l.secs / 3600) * 100) / 100),
        cout: lignes.map((l) => Math.round(l.ht * 100) / 100),
        marques,
      })}
    />
  );
}

export async function Conso({ ctx, sp }: { ctx: Contexte; sp: Params }) {
  const agent = Math.max(0, Number.parseInt(sp.agent ?? "", 10) || 0);
  if (agent > 0) return <VueAgent ctx={ctx} agentId={agent} />;
  const ligne = phoneCanon(sp.line ?? "");
  if (ligne) return <VueLigne ctx={ctx} phone={ligne} />;
  return <Liste ctx={ctx} sp={sp} />;
}

// ── Historique d'une ligne ─────────────────────────────────────────────────

async function VueLigne({ ctx, phone }: { ctx: Contexte; phone: string }) {
  const hist = await prisma.invoiceLine.findMany({
    where: { phoneNumber: phone },
    orderBy: { monthKey: "asc" },
  });
  const app = ctx.ref.get(phone);
  const periodes = app ? await periodesLigne(app.id) : [];
  let titulaire: PeriodeDetention | null = periodes.find((p) => p.fin === null) ?? null;
  let devine = false;
  if (!titulaire && app?.agentId) {
    // Fiche attribuée, journal muet : repli sur la création de la fiche, signalé comme tel.
    let debut = app.createdOn || app.activationDate || "";
    const derniereFin = periodes.at(-1)?.fin;
    if (derniereFin && derniereFin > debut) debut = derniereFin;
    titulaire = { agentId: app.agentId, nom: `${app.ln} ${app.fn}`.trim(), debut, fin: null };
    devine = true;
  }
  const vue = devine && titulaire?.debut ? [...periodes, titulaire] : periodes;
  const detenteurEn = (mk: string) => {
    let t: PeriodeDetention | null = null;
    for (const p of vue) {
      if (p.debut.slice(0, 7) <= mk && (p.fin === null || p.fin.slice(0, 7) >= mk)) t = p;
    }
    return t;
  };
  const marques: { i: number; txt: string; shade: boolean }[] = [];
  if (titulaire?.debut) {
    const debutMk = titulaire.debut.slice(0, 7);
    const i = hist.findIndex((h) => h.monthKey >= debutMk);
    if (i > 0) marques.push({ i, shade: true, txt: `Titulaire actuel depuis ${F.mois(debutMk)}` });
  }
  if (!hist.length) {
    return (
      <>
        <Retour ctx={ctx} />
        <div className="card vide-facturation">
          Aucune donnée de facturation pour {formatPhone(phone)}.
        </div>
      </>
    );
  }
  const dernier = hist[hist.length - 1];
  const nomApp = app ? `${app.ln} ${app.fn}`.trim() : "";
  return (
    <>
      <Retour ctx={ctx} />
      <div className="card bandeau-ligne">
        <div>
          <div className="numero-grand">{formatPhone(phone)}</div>
          <div className="muted">
            {nomApp && app?.agentId ? (
              <a
                href={lien(ctx, "conso", { agent: app.agentId })}
                title="Toutes les lignes de cet utilisateur, passées et présentes"
              >
                {nomApp}
              </a>
            ) : app ? (
              "Ligne non attribuée"
            ) : (
              <span className="badge badge-danger badge-mini">
                <i className="bi bi-question-circle" /> Inconnue de SimCity
              </span>
            )}
          </div>
        </div>
        {app ? (
          <div>
            <div className="gras">
              <i className="bi bi-building" /> {app.service || "Aucun service"}
            </div>
            <div className="muted">statut {app.status}</div>
          </div>
        ) : null}
        {dernier.sfrUser && (nomApp === "" || !memesNoms(dernier.sfrUser, nomApp)) ? (
          <div>
            <div className="muted">Nom sur la facture</div>
            <div className="gras">
              <i className="bi bi-receipt" /> {dernier.sfrUser}
            </div>
            {nomApp ? (
              <div className="muted tres-petit">
                diffère du référentiel — <a href={lien(ctx, "reconcile")}>rapprochement des noms</a>
              </div>
            ) : null}
          </div>
        ) : null}
        {titulaire?.debut ? (
          <div>
            <div className="muted">Détenue par le titulaire actuel depuis</div>
            <div className="gras">
              <i className="bi bi-calendar-check" /> {F.jour(titulaire.debut)}
            </div>
            <div className="muted tres-petit">
              {F.dureeDepuis(titulaire.debut)}
              {devine ? " · d'après la création de la fiche (attribution non journalisée)" : ""}
            </div>
          </div>
        ) : app && !app.agentId ? (
          <div>
            <div className="muted">Détention</div>
            <div className="gras">Ligne non attribuée</div>
          </div>
        ) : null}
        <div className="pousse-droite">
          <div className="muted">Forfait (dernier mois)</div>
          <div className="gras">{dernier.planName || "—"}</div>
        </div>
      </div>
      <div className="card marge-bas-l">
        <div className="card-header">
          <i className="bi bi-bar-chart-line" /> Évolution mensuelle
        </div>
        <div className="zone-combo">
          <Combo
            id="invLine"
            mois={hist.map((h) => h.monthKey)}
            lignes={hist.map((h) => ({
              ko: Number(h.dataKo),
              secs: h.callsSeconds,
              ht: num(h.totalHt),
            }))}
            marques={marques}
          />
        </div>
        {marques.length && titulaire ? (
          <p className="muted petit note-combo">
            La zone grisée précède la prise en main de la ligne par <strong>{titulaire.nom}</strong>{" "}
            : cette consommation est celle d'un titulaire précédent.
          </p>
        ) : titulaire ? (
          <p className="muted petit note-combo">
            <strong>{titulaire.nom}</strong> détient la ligne sur toute la période facturée
            affichée.
          </p>
        ) : null}
      </div>
      <div className="card defilement-x">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mois</th>
              <th title="Titulaire du référentiel SimCity, reconstruit depuis le journal">
                Titulaire (SimCity)
              </th>
              <th title="Nom porté par la facture de l'opérateur, mois par mois">
                Nom sur la facture
              </th>
              <th>Forfait</th>
              <th>Appels</th>
              <th>Durée</th>
              <th>SMS</th>
              <th>MMS</th>
              <th>Data</th>
              <th>Surtaxés</th>
              <th>International</th>
              <th>Hors-forfait</th>
              <th>Abo HT</th>
              <th>Total HT</th>
            </tr>
          </thead>
          <tbody>
            {[...hist].reverse().map((h) => {
              const ow = detenteurEn(h.monthKey);
              const ecart = ow && h.sfrUser && !memesNoms(h.sfrUser, ow.nom);
              return (
                <tr key={h.id}>
                  <td className="gras">{F.mois(h.monthKey)}</td>
                  <td className={`petit nowrap ${ow?.fin ? "muted" : ""}`}>
                    {!ow ? (
                      <span className="muted">—</span>
                    ) : ow.agentId ? (
                      <a href={lien(ctx, "conso", { agent: ow.agentId })} className="lien-herite">
                        {ow.nom}
                      </a>
                    ) : (
                      ow.nom
                    )}
                    {ow?.fin ? <span className="badge badge-muted badge-mini"> ancien</span> : null}
                  </td>
                  <td
                    className={`petit nowrap ${ecart ? "txt-warning" : "muted"}`}
                    title={ecart ? "Diffère du titulaire du référentiel" : undefined}
                  >
                    {h.sfrUser || "—"}
                  </td>
                  <td className="muted petit">{h.planName || "—"}</td>
                  <td>{h.callsCount}</td>
                  <td>{F.duree(h.callsSeconds)}</td>
                  <td>{h.smsCount || "—"}</td>
                  <td>{h.mmsCount || "—"}</td>
                  <td>{F.data(Number(h.dataKo))}</td>
                  <td className={num(h.surtaxeHt) > 0 ? "txt-danger" : ""}>
                    {num(h.surtaxeHt) > 0 ? `${F.eur(h.surtaxeHt)} (${h.surtaxeCount})` : "—"}
                  </td>
                  <td className={num(h.intlHt) > 0 ? "txt-danger" : ""}>
                    {num(h.intlHt) > 0
                      ? `${F.eur(h.intlHt)} (${h.intlCount})`
                      : h.intlCount
                        ? `${h.intlCount} app.`
                        : "—"}
                  </td>
                  <td className={`gras ${num(h.hfHt) > 0 ? "txt-warning" : ""}`}>
                    {num(h.hfHt) > 0 ? F.eur(h.hfHt) : "—"}
                  </td>
                  <td>{F.eur(h.aboHt)}</td>
                  <td className="gras">{F.eur(h.totalHt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ── Vue utilisateur : toutes ses lignes, passées et présentes ──────────────

async function VueAgent({ ctx, agentId }: { ctx: Contexte; agentId: number }) {
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    include: { service: true },
  });
  if (!agent) {
    return (
      <>
        <Retour ctx={ctx} />
        <div className="card vide-facturation">Utilisateur introuvable dans le référentiel.</div>
      </>
    );
  }
  const complet = `${agent.firstName ?? ""} ${agent.lastName ?? ""}`.trim();
  const [actuelles, journal] = await Promise.all([
    prisma.mobileLine.findMany({ where: { agentId }, select: { id: true } }),
    prisma.historyLog.findMany({
      where: {
        entityType: "line",
        OR: [
          { agentId },
          ...(complet
            ? [{ agentId: null, actionDesc: { contains: `attribuée à ${complet}` } }]
            : []),
        ],
      },
      select: { entityId: true },
    }),
  ]);
  const ids = [
    ...new Set(
      [...actuelles.map((l) => l.id), ...journal.map((j) => j.entityId ?? 0)].filter(Boolean),
    ),
  ];
  type Cumul = {
    total: number;
    abo: number;
    hf: number;
    sx: number;
    intl: number;
    ko: number;
    secs: number;
    appels: number;
    sms: number;
    mms: number;
    n: number;
  };
  const vide = (): Cumul => ({
    total: 0,
    abo: 0,
    hf: 0,
    sx: 0,
    intl: 0,
    ko: 0,
    secs: 0,
    appels: 0,
    sms: 0,
    mms: 0,
    n: 0,
  });
  const ajouter = (c: Cumul, r: LigneFact) => {
    c.total += num(r.totalHt);
    c.abo += num(r.aboHt);
    c.hf += num(r.hfHt);
    c.sx += num(r.surtaxeHt);
    c.intl += num(r.intlHt);
    c.ko += Number(r.dataKo);
    c.secs += r.callsSeconds;
    c.appels += r.callsCount;
    c.sms += r.smsCount;
    c.mms += r.mmsCount;
    c.n++;
  };
  const parMois = new Map<string, Cumul>();
  const lignes: {
    id: number;
    phone: string;
    archived: boolean;
    actuelle: boolean;
    periodes: PeriodeDetention[];
    devine: boolean;
    nbm: number;
    somme: Cumul;
    forfait: string | null;
  }[] = [];
  for (const id of ids) {
    const ml = await prisma.mobileLine.findUnique({ where: { id } });
    if (!ml?.phoneNumber) continue; // SIM vierge : rien à facturer
    let per = (await periodesLigne(id)).filter(
      (p) =>
        p.agentId === agentId ||
        (p.agentId === null && complet !== "" && memesNoms(p.nom, complet)),
    );
    let devine = false;
    if (!per.length && ml.agentId === agentId) {
      per = [{ agentId, nom: complet, debut: ml.createdAt.toISOString().slice(0, 10), fin: null }];
      devine = true;
    }
    if (!per.length) continue;
    const detient = (mk: string) =>
      per.some((p) => p.debut.slice(0, 7) <= mk && (p.fin === null || p.fin.slice(0, 7) >= mk));
    const canon = phoneCanon(ml.phoneNumber);
    const lignesFact = (
      await prisma.invoiceLine.findMany({
        where: { phoneNumber: canon },
        orderBy: { monthKey: "asc" },
      })
    ).filter((r) => detient(r.monthKey));
    const somme = vide();
    for (const r of lignesFact) {
      ajouter(somme, r);
      const m = parMois.get(r.monthKey) ?? vide();
      ajouter(m, r);
      parMois.set(r.monthKey, m);
    }
    lignes.push({
      id,
      phone: canon,
      archived: ml.archived,
      actuelle: ml.agentId === agentId,
      periodes: per,
      devine,
      nbm: lignesFact.length,
      somme,
      forfait: lignesFact.at(-1)?.planName ?? null,
    });
  }
  lignes.sort(
    (a, b) =>
      Number(b.actuelle) - Number(a.actuelle) ||
      (b.periodes[0]?.debut ?? "").localeCompare(a.periodes[0]?.debut ?? ""),
  );
  const axe = [...parMois.keys()].sort();
  const marques: { i: number; txt: string; color: string }[] = [];
  for (const l of lignes) {
    const debut = l.periodes[0].debut.slice(0, 7);
    const i = axe.findIndex((mk) => mk >= debut);
    if (i > 0) marques.push({ i, txt: formatPhone(l.phone), color: "#0891b2" });
  }
  const nomAff = `${agent.lastName ?? ""} ${agent.firstName ?? ""}`.trim();

  return (
    <>
      <Retour ctx={ctx} />
      <div className="card bandeau-ligne">
        <div>
          <div className="nom-grand">
            {nomAff}
            {agent.archived ? " 🗄️" : ""}
          </div>
          <div className="muted">
            <i className="bi bi-building" /> {agent.service?.name || "Aucun service"}
          </div>
        </div>
        <div>
          <div className="muted">Lignes détenues</div>
          <div className="gras">
            {lignes.length} au total · {lignes.filter((l) => l.actuelle).length} en cours
          </div>
        </div>
        <div className="pousse-droite">
          <div className="muted">Total facturé sur ses périodes</div>
          <div className="gras grand">
            {F.eur(lignes.reduce((s, l) => s + l.somme.total, 0))} HT
          </div>
        </div>
        <div>
          <a
            href={`/lignes?tab=active&q=${encodeURIComponent(nomAff)}`}
            className="btn-secondary btn-petit sans-soulignement"
          >
            <i className="bi bi-person-vcard" /> Fiche
          </a>
        </div>
      </div>
      {!lignes.length ? (
        <div className="card vide-facturation">
          Aucune ligne rattachée à cet utilisateur, ni actuellement ni dans l'historique.
        </div>
      ) : (
        <>
          <div className="card marge-bas-l">
            <div className="card-header">
              <i className="bi bi-bar-chart-line" /> Évolution mensuelle — toutes ses lignes
              cumulées
            </div>
            <div className="zone-combo">
              <Combo
                id="invAgent"
                mois={axe}
                lignes={axe.map((mk) => {
                  const m = parMois.get(mk) as Cumul;
                  return { ko: m.ko, secs: m.secs, ht: m.total };
                })}
                marques={marques}
              />
            </div>
            <p className="muted petit note-combo">
              Chaque mois ne compte que les lignes détenues à cette date : la consommation des
              titulaires précédents ou suivants est exclue. Les traits repèrent la prise en main de
              chaque ligne.
            </p>
          </div>
          <div className="card defilement-x marge-bas-l">
            <div className="card-header">
              <i className="bi bi-sim" /> Ses lignes
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ligne</th>
                  <th>Détention</th>
                  <th>Forfait</th>
                  <th className="droite">Mois facturés</th>
                  <th>Appels</th>
                  <th className="droite">SMS</th>
                  <th className="droite">Data</th>
                  <th className="droite">Hors-forfait</th>
                  <th className="droite">Total HT</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    <td className="mono nowrap">
                      <a
                        href={lien(ctx, "conso", { line: l.phone })}
                        title="Historique complet de la ligne"
                      >
                        {formatPhone(l.phone)}
                      </a>
                      {!l.actuelle ? (
                        <span className="badge badge-muted badge-mini"> rendue</span>
                      ) : null}
                      {l.archived ? (
                        <span className="badge badge-danger badge-mini"> résiliée</span>
                      ) : null}
                    </td>
                    <td className="petit nowrap">
                      {l.periodes.map((p) => (
                        <div key={`${p.debut}-${p.fin}`}>
                          {p.debut ? (
                            `du ${F.jour(p.debut)}`
                          ) : (
                            <span className="muted">début inconnu</span>
                          )}{" "}
                          {p.fin === null ? <strong>à aujourd'hui</strong> : `au ${F.jour(p.fin)}`}
                        </div>
                      ))}
                      {l.devine ? (
                        <div className="muted tres-petit">
                          date de création de la fiche (non journalisée)
                        </div>
                      ) : null}
                    </td>
                    <td className="muted petit">{l.forfait || "—"}</td>
                    <td className="droite">{l.nbm}</td>
                    <td>
                      {l.somme.appels} <span className="muted">({F.duree(l.somme.secs)})</span>
                    </td>
                    <td className="droite">{l.somme.sms || "—"}</td>
                    <td className="droite">{F.data(l.somme.ko)}</td>
                    <td className={`droite gras ${l.somme.hf > 0 ? "txt-warning" : ""}`}>
                      {l.somme.hf > 0 ? F.eur(l.somme.hf) : "—"}
                    </td>
                    <td className="droite gras">{F.eur(l.somme.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card defilement-x">
            <div className="card-header">
              <i className="bi bi-calendar3" /> Détail mensuel cumulé
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mois</th>
                  <th className="droite">Lignes</th>
                  <th>Appels</th>
                  <th>Durée</th>
                  <th className="droite">SMS</th>
                  <th className="droite">Data</th>
                  <th className="droite">Surtaxés</th>
                  <th className="droite">International</th>
                  <th className="droite">Hors-forfait</th>
                  <th className="droite">Abo HT</th>
                  <th className="droite">Total HT</th>
                </tr>
              </thead>
              <tbody>
                {[...axe].reverse().map((mk) => {
                  const m = parMois.get(mk) as Cumul;
                  return (
                    <tr key={mk}>
                      <td className="gras">{F.mois(mk)}</td>
                      <td className="droite">{m.n}</td>
                      <td>{m.appels}</td>
                      <td>{F.duree(m.secs)}</td>
                      <td className="droite">{m.sms || "—"}</td>
                      <td className="droite">{F.data(m.ko)}</td>
                      <td className={`droite ${m.sx > 0 ? "txt-danger" : ""}`}>
                        {m.sx > 0 ? F.eur(m.sx) : "—"}
                      </td>
                      <td className={`droite ${m.intl > 0 ? "txt-danger" : ""}`}>
                        {m.intl > 0 ? F.eur(m.intl) : "—"}
                      </td>
                      <td className={`droite gras ${m.hf > 0 ? "txt-warning" : ""}`}>
                        {m.hf > 0 ? F.eur(m.hf) : "—"}
                      </td>
                      <td className="droite">{F.eur(m.abo)}</td>
                      <td className="droite gras">{F.eur(m.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

// ── Liste cumulée sur la période ───────────────────────────────────────────

const SIGNALEMENTS: Record<string, string> = {
  hf: "Hors-forfait > 0",
  intl: "International > 0",
  surtaxe: "Surtaxés > 0",
  zero: "Aucune consommation",
  unknown: "Inconnue de SimCity",
  nosvc: "Sans service renseigné",
};

type Ligne = {
  phone: string;
  nbm: number;
  appels: number;
  secs: number;
  sms: number;
  mms: number;
  ko: number;
  sx: number;
  sxN: number;
  intl: number;
  intlN: number;
  hf: number;
  abo: number;
  total: number;
  conso: number;
  sfr: string;
  forfait: string;
  service: string;
  dansApp: boolean;
  agentId: number | null;
  agent: string;
};

const TRIS: Record<string, (l: Ligne) => number | string> = {
  total: (l) => l.total,
  phone: (l) => l.phone,
  user: (l) => l.agent,
  sfr: (l) => l.sfr,
  svc: (l) => l.service,
  plan: (l) => l.forfait,
  hf: (l) => l.hf,
  data: (l) => l.ko,
  sms: (l) => l.sms,
  calls: (l) => l.secs,
  intl: (l) => l.intl,
  surtaxe: (l) => l.sx,
};

type Tri = { tri: string; sens: number; lien: (col: string) => string };

function EnTeteTri({
  e,
  col,
  libelle,
  droite,
  titre,
}: {
  e: Tri;
  col: string;
  libelle: string;
  droite?: boolean;
  titre?: string;
}) {
  return (
    <th className={droite ? "droite" : undefined}>
      <a href={e.lien(col)} title={titre}>
        {libelle}
        {e.tri === col ? (
          <i className={`bi bi-caret-${e.sens < 0 ? "down" : "up"}-fill tri-icone`} />
        ) : null}
      </a>
    </th>
  );
}

async function Liste({ ctx, sp }: { ctx: Contexte; sp: Params }) {
  const axe = new Set(ctx.axe);
  const a = ctx.a ?? "";
  // Service et titulaire : lignes ACTIVES du référentiel ; service de la ligne, à défaut de l'agent.
  const actives = await prisma.mobileLine.findMany({
    where: { archived: false, phoneNumber: { not: null } },
    include: { service: true, agent: { include: { service: true } } },
    orderBy: { id: "asc" },
  });
  const infos = new Map<string, { service: string; agentId: number | null; agent: string }>();
  for (const l of actives) {
    const ph = phoneCanon(l.phoneNumber);
    if (!ph || infos.has(ph)) continue;
    infos.set(ph, {
      service: l.service?.name ?? l.agent?.service?.name ?? "",
      agentId: l.agentId,
      agent: l.agent ? `${l.agent.lastName ?? ""} ${l.agent.firstName ?? ""}`.trim() : "",
    });
  }
  const parNumero = new Map<string, LigneFact[]>();
  for (const l of ctx.toutes) {
    if (!axe.has(l.monthKey)) continue;
    parNumero.set(l.phoneNumber, [...(parNumero.get(l.phoneNumber) ?? []), l]);
  }
  const dernierAvant = (ph: string) =>
    ctx.toutes.filter((x) => x.phoneNumber === ph && x.monthKey <= a).at(-1);
  const toutes: Ligne[] = [...parNumero.entries()].map(([ph, ls]) => {
    const s = (f: (x: LigneFact) => number) => ls.reduce((t, x) => t + f(x), 0);
    const der = dernierAvant(ph);
    const info = infos.get(ph);
    return {
      phone: ph,
      nbm: ls.length,
      appels: s((x) => x.callsCount),
      secs: s((x) => x.callsSeconds),
      sms: s((x) => x.smsCount),
      mms: s((x) => x.mmsCount),
      ko: s((x) => Number(x.dataKo)),
      sx: s((x) => num(x.surtaxeHt)),
      sxN: s((x) => x.surtaxeCount),
      intl: s((x) => num(x.intlHt)),
      intlN: s((x) => x.intlCount),
      hf: s((x) => num(x.hfHt)),
      abo: s((x) => num(x.aboHt)),
      total: s((x) => num(x.totalHt)),
      conso: s(consoTotale),
      sfr: der?.sfrUser ?? "",
      forfait: der?.planName ?? "",
      service: info?.service ?? "",
      dansApp: Boolean(info),
      agentId: info?.agentId ?? null,
      agent: info?.agent ?? "",
    };
  });

  // Filtres
  const q = (sp.q ?? "").trim();
  const plan = sp.plan ?? "";
  const svc = sp.svc ?? "";
  const flag = sp.flag && SIGNALEMENTS[sp.flag] ? sp.flag : "";
  const mots = q.toLowerCase().split(/\s+/).filter(Boolean);
  const retenues = toutes.filter((l) => {
    if (mots.length) {
      const champs = [l.phone, l.agent, l.sfr, l.forfait, l.service].join(" ").toLowerCase();
      if (!mots.every((m) => champs.includes(m))) return false;
    }
    if (plan && l.forfait !== plan) return false;
    if (svc && l.service !== svc) return false;
    if (flag === "hf" && !(l.hf > 0)) return false;
    if (flag === "intl" && !(l.intl > 0)) return false;
    if (flag === "surtaxe" && !(l.sx > 0)) return false;
    if (flag === "zero" && l.conso !== 0) return false;
    if (flag === "unknown" && l.dansApp) return false;
    if (flag === "nosvc" && !(l.dansApp && l.service === "")) return false;
    return true;
  });
  // Tri (liste blanche)
  const tri = sp.sort && TRIS[sp.sort] ? sp.sort : "total";
  const sens = sp.dir === "asc" ? 1 : -1;
  retenues.sort((x, y) => {
    const vx = TRIS[tri](x);
    const vy = TRIS[tri](y);
    const c =
      typeof vx === "number"
        ? (vx as number) - (vy as number)
        : String(vx).localeCompare(String(vy), "fr");
    return c * sens || x.phone.localeCompare(y.phone);
  });
  // Totaux sur toute la sélection, puis pagination
  const tot = (f: (l: Ligne) => number) => retenues.reduce((s, l) => s + f(l), 0);
  const parPage =
    sp.per === "all" ? 0 : [25, 50, 100, 500].includes(Number(sp.per)) ? Number(sp.per) : 50;
  const nb = retenues.length;
  const pages = parPage ? Math.max(1, Math.ceil(nb / parPage)) : 1;
  const page = Math.max(1, Math.min(pages, Number.parseInt(sp.p ?? "1", 10) || 1));
  const decal = (page - 1) * parPage;
  const affichees = parPage ? retenues.slice(decal, decal + parPage) : retenues;

  // Valeurs des listes de filtres
  const forfaits = new Map<string, number>();
  const services = new Map<string, number>();
  for (const l of toutes) {
    if (l.forfait) forfaits.set(l.forfait, (forfaits.get(l.forfait) ?? 0) + 1);
    if (l.service) services.set(l.service, (services.get(l.service) ?? 0) + 1);
  }
  const tries = (m: Map<string, number>) =>
    [...m.entries()].sort((x, y) => x[0].localeCompare(y[0]));
  const multi = ctx.moisPeriode.length > 1;
  const filtre = q !== "" || plan !== "" || svc !== "" || flag !== "";

  const garder: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(plan ? { plan } : {}),
    ...(svc ? { svc } : {}),
    ...(flag ? { flag } : {}),
    sort: tri,
    dir: sens > 0 ? "asc" : "desc",
    per: parPage ? String(parPage) : "all",
  };
  const lnk = (sur: Record<string, string | number> = {}) =>
    lien(ctx, "conso", { ...garder, ...sur });
  const triLien = (col: string) =>
    lnk({ sort: col, dir: tri === col && sens < 0 ? "asc" : "desc", p: 1 });
  const e = { tri, sens, lien: triLien };
  const fenetre = [...new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2])]
    .filter((p) => p >= 1 && p <= pages)
    .sort((x, y) => x - y);

  return (
    <>
      <Periode ctx={ctx} tab="conso" extra={garder} />
      <form method="get" action="/facturation" className="filtres-conso">
        <input type="hidden" name="tab" value="conso" />
        <input type="hidden" name="from" value={ctx.de ?? ""} />
        <input type="hidden" name="to" value={ctx.a ?? ""} />
        {ctx.acct ? <input type="hidden" name="acct" value={ctx.acct} /> : null}
        <input type="hidden" name="sort" value={tri} />
        <input type="hidden" name="dir" value={sens > 0 ? "asc" : "desc"} />
        <div className="form-group flex-1 min-220">
          <label htmlFor="c-q">Recherche</label>
          <input
            type="text"
            id="c-q"
            name="q"
            defaultValue={q}
            placeholder="numéro, nom, forfait, service..."
          />
        </div>
        <div className="form-group">
          <label htmlFor="c-plan">Forfait</label>
          <select name="plan" id="c-plan" defaultValue={plan}>
            <option value="">Tous ({[...forfaits.values()].reduce((s, n) => s + n, 0)})</option>
            {tries(forfaits).map(([p, n]) => (
              <option key={p} value={p}>
                {p} ({n})
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="c-svc">Service</label>
          <select name="svc" id="c-svc" defaultValue={svc}>
            <option value="">
              Tous{services.size ? ` (${[...services.values()].reduce((s, n) => s + n, 0)})` : ""}
            </option>
            {tries(services).map(([s, n]) => (
              <option key={s} value={s}>
                {s} ({n})
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="c-flag">Signalement</label>
          <select name="flag" id="c-flag" defaultValue={flag}>
            <option value="">Aucun filtre</option>
            {Object.entries(SIGNALEMENTS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="c-per">Par page</label>
          <select name="per" id="c-per" defaultValue={parPage ? String(parPage) : "all"}>
            {[25, 50, 100, 500].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="all">Tout</option>
          </select>
        </div>
        <button type="submit" className="btn-primary">
          <i className="bi bi-funnel" /> Filtrer
        </button>
        {filtre ? (
          <a href={lien(ctx, "conso")} className="btn-secondary sans-soulignement">
            <i className="bi bi-x-lg" /> Effacer
          </a>
        ) : null}
      </form>
      <p className="muted petit note-compte">
        <strong>{nb}</strong> ligne(s) retenue(s){filtre ? " après filtrage" : ""} sur{" "}
        {ctx.periodLabel}
        {multi ? ` (cumul de ${ctx.moisPeriode.length} mois)` : ""}
        {ctx.acct ? `, compte ${ctx.acctLabel}` : ""} — total{" "}
        <strong>{F.eur(tot((l) => l.total))} HT</strong>. Les totaux du pied de tableau portent sur
        l'ensemble de la sélection, pas sur la page affichée. Cliquez sur un numéro pour son
        historique détaillé.
      </p>
      <div className="card defilement-x">
        <table className="data-table">
          <thead>
            <tr>
              <EnTeteTri e={e} col="phone" libelle="Ligne" />
              <EnTeteTri
                e={e}
                col="user"
                libelle="Titulaire (SimCity)"
                titre="Titulaire du référentiel SimCity"
              />
              <EnTeteTri
                e={e}
                col="sfr"
                libelle="Nom sur la facture"
                titre="Nom porté par la facture de l'opérateur"
              />
              <EnTeteTri e={e} col="svc" libelle="Service (SimCity)" />
              <EnTeteTri e={e} col="plan" libelle="Forfait" />
              {multi ? <th className="droite">Mois</th> : null}
              <EnTeteTri e={e} col="calls" libelle="Appels" />
              <EnTeteTri e={e} col="sms" libelle="SMS" droite />
              <EnTeteTri e={e} col="data" libelle="Data" droite />
              <EnTeteTri e={e} col="surtaxe" libelle="Surtaxés" droite />
              <EnTeteTri e={e} col="intl" libelle="International" droite />
              <EnTeteTri e={e} col="hf" libelle="Hors-forfait" droite />
              <EnTeteTri e={e} col="total" libelle="Total HT" droite />
            </tr>
          </thead>
          <tbody id="tbody-conso">
            {!affichees.length ? (
              <tr>
                <td colSpan={13} className="empty-cell">
                  Aucune ligne ne correspond aux filtres
                </td>
              </tr>
            ) : null}
            {affichees.map((c) => {
              const ecart = c.agent !== "" && c.sfr && !memesNoms(c.sfr, c.agent);
              return (
                <tr key={c.phone}>
                  <td>
                    <Numero ctx={ctx} phone={c.phone} />
                  </td>
                  <td>
                    {c.agentId && c.agent ? (
                      <a
                        href={lien(ctx, "conso", { agent: c.agentId })}
                        title="Toutes les lignes de cet utilisateur, passées et présentes"
                      >
                        {c.agent}
                      </a>
                    ) : c.dansApp ? (
                      <span className="muted">non attribuée</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td
                    className={ecart ? "txt-warning" : "muted"}
                    title={ecart ? "Diffère du titulaire du référentiel" : undefined}
                  >
                    {c.sfr || "—"}
                  </td>
                  <td className="muted">
                    {c.dansApp ? (
                      c.service || "—"
                    ) : (
                      <span className="badge badge-danger badge-mini">hors SimCity</span>
                    )}
                  </td>
                  <td className="muted petit">{c.forfait || "—"}</td>
                  {multi ? <td className="muted droite">{c.nbm}</td> : null}
                  <td>
                    {c.appels} <span className="muted">({F.duree(c.secs)})</span>
                  </td>
                  <td className="droite">{c.sms || "—"}</td>
                  <td className="droite">{F.data(c.ko)}</td>
                  <td className={`droite ${c.sx > 0 ? "txt-danger" : ""}`}>
                    {c.sx > 0 ? F.eur(c.sx) : "—"}
                  </td>
                  <td className={`droite ${c.intl > 0 ? "txt-danger" : ""}`}>
                    {c.intl > 0 ? F.eur(c.intl) : c.intlN ? `${c.intlN} app.` : "—"}
                  </td>
                  <td className={`droite gras ${c.hf > 0 ? "txt-warning" : ""}`}>
                    {c.hf > 0 ? F.eur(c.hf) : "—"}
                  </td>
                  <td className="droite gras">{F.eur(c.total)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="ligne-total">
              <td colSpan={multi ? 6 : 5}>Total de la sélection — {nb} ligne(s)</td>
              <td>
                {F.entier(tot((l) => l.appels))}{" "}
                <span className="muted normal">({F.duree(tot((l) => l.secs))})</span>
              </td>
              <td className="droite">{F.entier(tot((l) => l.sms))}</td>
              <td className="droite">{F.data(tot((l) => l.ko))}</td>
              <td className="droite">{F.eur(tot((l) => l.sx))}</td>
              <td className="droite">{F.eur(tot((l) => l.intl))}</td>
              <td className="droite">{F.eur(tot((l) => l.hf))}</td>
              <td className="droite">{F.eur(tot((l) => l.total))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {pages > 1 ? (
        <div className="pagination">
          <a
            href={lnk({ p: Math.max(1, page - 1) })}
            className={`btn-secondary btn-petit${page <= 1 ? " inactif" : ""}`}
          >
            <i className="bi bi-chevron-left" />
          </a>
          {fenetre.flatMap((p, i) => [
            i > 0 && p > fenetre[i - 1] + 1 ? (
              <span key={`s${p}`} className="muted">
                …
              </span>
            ) : null,
            <a
              key={p}
              href={lnk({ p })}
              className={`badge page-num ${p === page ? "badge-info" : "badge-muted"}`}
            >
              {p}
            </a>,
          ])}
          <a
            href={lnk({ p: Math.min(pages, page + 1) })}
            className={`btn-secondary btn-petit${page >= pages ? " inactif" : ""}`}
          >
            <i className="bi bi-chevron-right" />
          </a>
          <span className="muted petit marge-g">
            page {page} / {pages} · lignes {decal + 1} à {Math.min(nb, decal + parPage)} sur {nb}
          </span>
        </div>
      ) : null}
    </>
  );
}
