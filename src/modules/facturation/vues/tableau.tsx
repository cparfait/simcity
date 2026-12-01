/** Onglet « Tableau de bord » de la Facturation (port de ?page=invoices&tab=dash). */
import { formatPhone } from "@/lib/format";
import type { Agg, Contexte, LigneFact } from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";
import { Accordeon, lien, Numero, Periode } from "@/modules/facturation/vues/commun";
import { prisma } from "@/server/db";

const num = (v: unknown) => Number(v ?? 0);

type Critere = {
  libelle: string;
  colonne: string;
  val: (l: LigneFact) => number;
  fmt: (v: number) => string;
};
const TOPS: Record<string, Critere> = {
  cost: { libelle: "Les plus chères", colonne: "Total HT", val: (l) => num(l.totalHt), fmt: F.eur },
  sms: {
    libelle: "Le plus de SMS / MMS",
    colonne: "SMS + MMS",
    val: (l) => l.smsCount + l.mmsCount,
    fmt: F.entier,
  },
  hf: { libelle: "Hors-forfait", colonne: "Hors-forfait", val: (l) => num(l.hfHt), fmt: F.eur },
  intl: {
    libelle: "International",
    colonne: "International",
    val: (l) => num(l.intlHt),
    fmt: F.eur,
  },
  surtaxe: {
    libelle: "Numéros surtaxés",
    colonne: "Surtaxés",
    val: (l) => num(l.surtaxeHt),
    fmt: F.eur,
  },
  data: { libelle: "Le plus de data", colonne: "Data", val: (l) => Number(l.dataKo), fmt: F.data },
  voice: {
    libelle: "Le plus d'appels",
    colonne: "Durée d'appel",
    val: (l) => l.callsSeconds,
    fmt: F.duree,
  },
};

export async function TableauFacturation({ ctx, top }: { ctx: Contexte; top?: string }) {
  const axe = ctx.axe;
  const dansPeriode = new Set(axe);
  const lignesPeriode = ctx.toutes.filter((l) => dansPeriode.has(l.monthKey));
  const curKey = ctx.a && ctx.parMois.has(ctx.a) ? ctx.a : (ctx.moisPeriode.at(-1)?.mk ?? null);
  const cur = curKey ? (ctx.parMois.get(curKey) as Agg) : null;
  const somme = (k: keyof Omit<Agg, "mk">) => ctx.moisPeriode.reduce((s, r) => s + r[k], 0);
  const total = somme("t");
  const hf = somme("hf");
  const sx = somme("s");
  const intl = somme("i");
  const ko = somme("ko");
  const sms = somme("sms");
  const ligneMois = somme("n");
  const nbMois = Math.max(1, ctx.moisPeriode.length);

  // Régularisations (9AF) et avoirs (9AA) depuis le début de période, sans borne haute :
  // ils corrigent du passé et sont émis après coup.
  const ajustements = await prisma.invoice.findMany({
    where: {
      invoiceType: { in: ["manual", "credit"] },
      monthKey: { gte: ctx.de ?? "" },
      ...(ctx.acct ? { billingAccount: ctx.acct } : {}),
    },
    orderBy: [{ invoiceDate: "desc" }, { invoiceNumber: "asc" }],
  });
  const ajManuel = ajustements
    .filter((r) => r.invoiceType === "manual")
    .reduce((s, r) => s + num(r.totalHt), 0);
  const ajAvoir = ajustements
    .filter((r) => r.invoiceType === "credit")
    .reduce((s, r) => s + num(r.totalHt), 0);
  const ajNet = ajManuel + ajAvoir;

  const zero = ctx.alertes.zero;
  const eurZero = zero.reduce((s, z) => s + z.impact, 0);

  // ── Top 10 sur la période ──
  const critere = top && TOPS[top] ? top : "cost";
  const t = TOPS[critere];
  const parNumero = new Map<string, { val: number; ht: number }>();
  for (const l of lignesPeriode) {
    const x = parNumero.get(l.phoneNumber) ?? { val: 0, ht: 0 };
    x.val += t.val(l);
    x.ht += num(l.totalHt);
    parNumero.set(l.phoneNumber, x);
  }
  const dernierNom = (ph: string) =>
    ctx.toutes.filter((x) => x.phoneNumber === ph && x.monthKey <= (ctx.a ?? "")).at(-1)?.sfrUser ??
    null;
  const top10 = [...parNumero.entries()]
    .filter(([, v]) => v.val > 0)
    .sort((a, b) => b[1].val - a[1].val || b[1].ht - a[1].ht)
    .slice(0, 10);

  // ── Photo du mois de référence : forfaits, remise ──
  const photo = curKey ? ctx.toutes.filter((l) => l.monthKey === curKey) : [];
  type StatForfait = { abos: number[]; lignes: LigneFact[]; ht: number; ko: number };
  const forfaits = new Map<string, StatForfait>();
  for (const s of photo) {
    const p = (s.planName ?? "").trim() || "(forfait non identifié)";
    const x = forfaits.get(p) ?? { abos: [], lignes: [], ht: 0, ko: 0 };
    x.abos.push(num(s.aboHt));
    x.lignes.push(s);
    x.ht += num(s.totalHt);
    x.ko += Number(s.dataKo);
    forfaits.set(p, x);
  }
  const statsForfaits = [...forfaits.entries()]
    .map(([p, x]) => {
      const abos = [...x.abos].sort((a, b) => a - b);
      const mediane = abos[Math.floor(abos.length / 2)];
      const vol = /(\d+)\s*(Go|Mo)/i.exec(p);
      const inclus = vol ? Number(vol[1]) * (vol[2].toLowerCase() === "go" ? 1048576 : 1024) : null;
      return {
        p,
        n: abos.length,
        mediane,
        ht: x.ht,
        ko: x.ko,
        inclus,
        hors: x.lignes.filter((r) => Math.abs(num(r.aboHt) - mediane) > 0.01),
        depasse: inclus ? x.lignes.filter((r) => Number(r.dataKo) > inclus).length : 0,
      };
    })
    .sort((a, b) => b.ht - a.ht);
  const nbHors = statsForfaits.reduce((s, x) => s + x.hors.length, 0);

  const remises = new Map<string, { n: number; abo: number; cat: number; pct: number }>();
  let sansRemise = 0;
  let catTotal = 0;
  let aboTotal = 0;
  let remConnue = 0;
  for (const s of photo) {
    aboTotal += num(s.aboHt);
    if (s.remisePct === null) {
      sansRemise++;
      continue;
    }
    remConnue++;
    catTotal += num(s.catalogHt);
    const k = `${F.pct(num(s.remisePct))} % de ${F.eur(s.catalogHt)}`;
    const g = remises.get(k) ?? { n: 0, abo: 0, cat: 0, pct: num(s.remisePct) };
    g.n++;
    g.abo += num(s.aboHt);
    g.cat += num(s.catalogHt);
    remises.set(k, g);
  }
  const groupesRemise = [...remises.entries()].sort((a, b) => b[1].n - a[1].n);

  // ── Répartition par service (référentiel, numéro canonique) ──
  const parPhone = new Map<string, { ht: number; hf: number }>();
  for (const l of lignesPeriode) {
    const x = parPhone.get(l.phoneNumber) ?? { ht: 0, hf: 0 };
    x.ht += num(l.totalHt);
    x.hf += num(l.hfHt);
    parPhone.set(l.phoneNumber, x);
  }
  const services = new Map<string, { n: number; ht: number; hf: number }>();
  for (const [ph, v] of parPhone) {
    const r = ctx.ref.get(ph);
    const k = r ? r.service.trim() || "(sans service dans SimCity)" : "(ligne inconnue de SimCity)";
    const x = services.get(k) ?? { n: 0, ht: 0, hf: 0 };
    x.n++;
    x.ht += v.ht;
    x.hf += v.hf;
    services.set(k, x);
  }
  const statsServices = [...services.entries()].sort((a, b) => b[1].ht - a[1].ht);

  // ── Terminaux facturés (9T), bornés à la période, et présence au parc ──
  const tousMateriels = await prisma.invoiceDevice.findMany({
    where: ctx.acct ? { invoice: { billingAccount: ctx.acct } } : {},
    include: { invoice: true },
    orderBy: [{ invoice: { invoiceDate: "desc" } }, { id: "asc" }],
  });
  const imeis = [
    ...new Set(tousMateriels.map((d) => d.imei).filter((x): x is string => Boolean(x))),
  ];
  const auParc = new Set(
    (await prisma.device.findMany({ where: { imei: { in: imeis } }, select: { imei: true } })).map(
      (d) => d.imei,
    ),
  );
  const materiels = tousMateriels.filter(
    (d) =>
      d.invoice.monthKey !== null &&
      d.invoice.monthKey >= (ctx.de ?? "") &&
      d.invoice.monthKey <= (ctx.a ?? ""),
  );
  const horsPeriode = tousMateriels.length - materiels.length;
  const totalMateriels = materiels.reduce((s, d) => s + num(d.totalHt), 0);
  const sansImei = materiels.filter((d) => !d.imei).length;
  const orphelins = materiels.filter((d) => d.imei && !auParc.has(d.imei)).length;

  // ── Lignes dormantes par ancienneté ──
  const parAnciennete = new Map<number, typeof zero>();
  for (const z of zero) {
    const k = z.months ?? 0;
    parAnciennete.set(k, [...(parAnciennete.get(k) ?? []), z]);
  }
  const tranches = [...parAnciennete.entries()].sort((a, b) => b[0] - a[0]);

  // ── Graphiques d'évolution ──
  const etiquettes = axe.map((k, i) => {
    const m = F.mois(k).split(" ")[0];
    return i === 0 || i === axe.length - 1 || k.slice(5) === "01" ? [m, k.slice(0, 4)] : [m];
  });
  const serieCout = axe.map((k) => {
    const r = ctx.parMois.get(k);
    return r ? Math.round(r.t * 100) / 100 : null;
  });
  const serieNb = axe.map((k) => ctx.parMois.get(k)?.n ?? null);
  const nbPremier = serieNb[0];
  const nbDernier = serieNb.at(-1);
  const delta = nbPremier != null && nbDernier != null ? nbDernier - nbPremier : null;
  const prixMoyen =
    nbDernier && ctx.a && ctx.parMois.get(ctx.a) ? (ctx.parMois.get(ctx.a)?.t ?? 0) / nbDernier : 0;

  const lienSvc = (sv: string) =>
    sv === "(ligne inconnue de SimCity)"
      ? lien(ctx, "conso", { flag: "unknown" })
      : sv === "(sans service dans SimCity)"
        ? lien(ctx, "conso", { flag: "nosvc" })
        : lien(ctx, "conso", { svc: sv });

  return (
    <>
      <Periode ctx={ctx} tab="dash" extra={{ top: critere }} />
      {ctx.acct ? (
        <p className="muted petit note-compte">
          <i className="bi bi-funnel" /> Compteurs, graphiques et top 10 restreints au compte{" "}
          <strong>{ctx.acctLabel}</strong>.
        </p>
      ) : null}
      <div className="kpi-factures">
        <a href="#inv-hist" className="card kpi-facture" title="Voir l'historique mensuel détaillé">
          <div className="kpi-titre">
            Lignes mobiles facturées <i className="bi bi-clock-history" />
          </div>
          <div className="kpi-valeur">
            {F.eur(total)} <span className="kpi-unite">HT</span>
          </div>
          <div className="muted">
            {ctx.periodLabel} · {F.eur(total / nbMois)}/mois en moyenne
          </div>
          {totalMateriels || ajustements.length ? (
            <div className="muted kpi-pied">
              hors{" "}
              {[
                totalMateriels ? `${F.eur(totalMateriels)} de terminaux` : "",
                ajustements.length
                  ? `${ajustements.length} régularisation(s) / avoir(s), net ${F.eur(ajNet)}`
                  : "",
              ]
                .filter(Boolean)
                .join(" et ")}{" "}
              — voir plus bas
            </div>
          ) : null}
        </a>
        <a href="#inv-hist" className="card kpi-facture" title="Voir l'historique mensuel détaillé">
          <div className="kpi-titre">
            Hors-forfait <i className="bi bi-clock-history" />
          </div>
          <div className={`kpi-valeur ${hf > 0 ? "txt-warning" : "txt-success"}`}>{F.eur(hf)}</div>
          <div className="muted">
            dont surtaxés {F.eur(sx)} · international {F.eur(intl)}
          </div>
        </a>
        <div className="card kpi-facture">
          <div className="kpi-titre">Lignes facturées</div>
          {cur ? (
            <>
              <div className="kpi-valeur txt-primary">{cur.n}</div>
              <div className="muted">
                en {F.mois(curKey)}
                {curKey !== ctx.a ? (
                  <span title={`Aucune facture importée pour ${F.mois(ctx.a)}`}>
                    {" "}
                    (dernier mois facturé)
                  </span>
                ) : null}{" "}
                · {F.eur(cur.t / Math.max(1, cur.n))} HT/ligne
              </div>
            </>
          ) : (
            <>
              <div className="kpi-valeur muted">—</div>
              <div className="muted">aucune facture importée sur {ctx.periodLabel}</div>
            </>
          )}
        </div>
        <a
          href={lien(ctx, "alerts", { type: "zero" })}
          className="card kpi-facture"
          title="Voir les lignes concernées"
        >
          <div className="kpi-titre">Lignes sans consommation</div>
          <div className={`kpi-valeur ${zero.length ? "txt-info" : "txt-success"}`}>
            {zero.length}
          </div>
          <div className="muted">
            {eurZero > 0
              ? `${F.eur(eurZero)} HT/mois — ${F.eur(eurZero * 12)}/an`
              : "aucune ligne dormante"}
          </div>
        </a>
        <a href={lien(ctx, "alerts")} className="card kpi-facture">
          <div className="kpi-titre">Alertes en cours</div>
          <div className={`kpi-valeur ${ctx.nbAlertes ? "txt-danger" : "txt-success"}`}>
            {ctx.nbAlertes}
          </div>
          <div className="muted">
            sur {F.mois(ctx.a)} · voir le détail <i className="bi bi-arrow-right" />
          </div>
        </a>
      </div>

      <Accordeon
        icone="bi-graph-up"
        titre="Évolution du coût et du parc"
        indice={`${axe.length} mois · ${ctx.periodLabel}`}
        ouvert
      >
        <div className="grille-2 aligne-haut">
          <div>
            <div className="titre-evol">
              <div>Évolution sur {axe.length} mois</div>
              <div>du coût mensuel des lignes mobiles (€ HT)</div>
            </div>
            <div className="zone-evol">
              <canvas
                data-evol={JSON.stringify({
                  labels: etiquettes,
                  data: serieCout,
                  nb: serieNb,
                  unite: "eur",
                })}
              />
            </div>
            {ctx.trous ? (
              <p className="muted centre petit marge-haut-s">
                <i className="bi bi-exclamation-triangle txt-warning" /> {ctx.trous} mois sans
                facture importée sur la période — le tracé est interrompu (aucun mois n'est affiché
                à 0 €).
              </p>
            ) : null}
          </div>
          <div>
            <div className="titre-evol">
              <div>Évolution sur {axe.length} mois</div>
              <div>du nombre de lignes mobiles facturées</div>
            </div>
            <div className="zone-evol">
              <canvas
                data-evol={JSON.stringify({ labels: etiquettes, data: serieNb, unite: "lignes" })}
              />
            </div>
            {delta !== null ? (
              <p className="muted centre petit marge-haut-s">
                {nbDernier} lignes facturées en {F.mois(ctx.a)} —{" "}
                <strong className={delta > 0 ? "txt-warning" : delta < 0 ? "txt-success" : ""}>
                  {delta > 0 ? "+" : ""}
                  {delta}
                </strong>{" "}
                depuis {F.mois(ctx.de)}
                {delta !== 0
                  ? ` (${F.eur(Math.abs(delta) * prixMoyen)} HT/mois au prix moyen actuel)`
                  : ""}
              </p>
            ) : null}
          </div>
        </div>
      </Accordeon>

      <Accordeon
        icone="bi-trophy"
        titre="Top 10 des lignes"
        indice={`${t.libelle} · cumul sur ${axe.length} mois`}
        ouvert
        flush
      >
        <form method="get" action="/facturation" className="form-top">
          <input type="hidden" name="tab" value="dash" />
          <input type="hidden" name="from" value={ctx.de ?? ""} />
          <input type="hidden" name="to" value={ctx.a ?? ""} />
          {ctx.acct ? <input type="hidden" name="acct" value={ctx.acct} /> : null}
          <label htmlFor="top-critere">Classer par</label>
          <select name="top" id="top-critere" defaultValue={critere} data-soumettre>
            {Object.entries(TOPS).map(([k, d]) => (
              <option key={k} value={k}>
                {d.libelle}
              </option>
            ))}
          </select>
          <span className="muted petit">sur {ctx.periodLabel}</span>
        </form>
        <table className="data-table petit-tableau">
          <thead>
            <tr>
              <th>Ligne</th>
              <th title="Titulaire du référentiel SimCity ; à défaut, le nom porté par la facture">
                Titulaire
              </th>
              <th>Service (SimCity)</th>
              <th className="droite">{t.colonne}</th>
              {critere !== "cost" ? <th className="droite">Total HT</th> : null}
            </tr>
          </thead>
          <tbody>
            {!top10.length ? (
              <tr>
                <td colSpan={5} className="empty-cell">
                  Aucune ligne concernée sur la période
                </td>
              </tr>
            ) : null}
            {top10.map(([ph, v]) => {
              const r = ctx.ref.get(ph);
              const nom = r ? `${r.ln} ${r.fn}`.trim() : "";
              const sfr = nom ? null : dernierNom(ph);
              return (
                <tr key={ph}>
                  <td>
                    <Numero ctx={ctx} phone={ph} />
                  </td>
                  <td>
                    {nom && r?.agentId ? (
                      <a
                        href={lien(ctx, "conso", { agent: r.agentId })}
                        title="Toutes les lignes de cet utilisateur"
                      >
                        {nom}
                      </a>
                    ) : nom ? (
                      nom
                    ) : sfr ? (
                      <>
                        {sfr}{" "}
                        <span
                          className="muted tres-petit"
                          title="Nom repris de la facture, faute de titulaire au référentiel"
                        >
                          <i className="bi bi-receipt" />
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="muted">
                    {r ? (
                      r.service || "—"
                    ) : (
                      <span className="badge badge-danger badge-mini">hors SimCity</span>
                    )}
                  </td>
                  <td className="droite mono gras">{t.fmt(v.val)}</td>
                  {critere !== "cost" ? <td className="droite mono muted">{F.eur(v.ht)}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Accordeon>

      <Accordeon
        icone="bi-clock-history"
        titre="Historique mensuel"
        indice={`${ctx.periodLabel} · ${ctx.moisPeriode.length} mois facturés`}
        flush
        id="inv-hist"
      >
        <div className="defilement-x">
          <table className="data-table petit-tableau">
            <thead>
              <tr>
                <th>Mois</th>
                <th className="droite">Lignes</th>
                <th className="droite">Abonnements</th>
                <th className="droite">Consommations</th>
                <th className="droite">Hors-forfait</th>
                <th className="droite">dont surtaxés</th>
                <th className="droite">dont international</th>
                <th className="droite">Appels</th>
                <th className="droite">SMS+MMS</th>
                <th className="droite">Data</th>
                <th className="droite">Total HT</th>
                <th className="droite">€/ligne</th>
              </tr>
            </thead>
            <tbody>
              {[...axe].reverse().map((mk) => {
                const r = ctx.parMois.get(mk);
                return (
                  <tr key={mk} className={mk === ctx.a ? "ligne-courante" : ""}>
                    <td className="gras nowrap">{F.mois(mk)}</td>
                    {!r ? (
                      <td colSpan={11} className="muted italique">
                        <i className="bi bi-exclamation-triangle txt-warning" /> aucune facture
                        importée pour ce mois
                      </td>
                    ) : (
                      <>
                        <td className="droite">{r.n}</td>
                        <td className="droite mono">{F.eur(r.abo)}</td>
                        <td className="droite mono">{F.eur(r.conso)}</td>
                        <td className={`droite mono ${r.hf > 0 ? "txt-warning" : ""}`}>
                          {r.hf > 0 ? F.eur(r.hf) : "—"}
                        </td>
                        <td className="droite mono muted">{r.s > 0 ? F.eur(r.s) : "—"}</td>
                        <td className="droite mono muted">{r.i > 0 ? F.eur(r.i) : "—"}</td>
                        <td className="droite muted">{F.duree(r.secs)}</td>
                        <td className="droite muted">{F.entier(r.sms)}</td>
                        <td className="droite muted">{F.data(r.ko)}</td>
                        <td className="droite mono gras">{F.eur(r.t)}</td>
                        <td className="droite mono muted">{F.eur(r.t / Math.max(1, r.n))}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="ligne-total">
                <td>Total {ctx.moisPeriode.length} mois</td>
                <td className="droite">
                  {ligneMois}
                  <br />
                  <span className="muted tres-petit normal">ligne·mois</span>
                </td>
                <td colSpan={2} />
                <td className="droite mono">{F.eur(hf)}</td>
                <td className="droite mono">{F.eur(sx)}</td>
                <td className="droite mono">{F.eur(intl)}</td>
                <td />
                <td className="droite">{F.entier(sms)}</td>
                <td className="droite">{F.data(ko)}</td>
                <td className="droite mono">{F.eur(total)}</td>
                <td className="droite mono">{F.eur(ligneMois ? total / ligneMois : 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Accordeon>

      <Accordeon
        icone="bi-globe2"
        titre="Répartition par forfait"
        indice={`${statsForfaits.length} forfaits en ${F.mois(curKey)}${nbHors ? ` · ${nbHors} ligne(s) hors prix médian` : ""}`}
        flush
      >
        <div className="defilement-x">
          <table className="data-table petit-tableau">
            <thead>
              <tr>
                <th>Forfait</th>
                <th className="droite">Lignes</th>
                <th className="droite">Abo médian</th>
                <th className="droite">Total HT du mois</th>
                <th className="droite">Data</th>
                <th className="droite">Dépassement data</th>
                <th>Prix hors médiane</th>
              </tr>
            </thead>
            <tbody>
              {statsForfaits.map((s) => (
                <tr key={s.p}>
                  <td>
                    {s.p}
                    {s.inclus ? (
                      <>
                        <br />
                        <span className="muted tres-petit">{F.data(s.inclus)} inclus</span>
                      </>
                    ) : null}
                  </td>
                  <td className="droite gras">{s.n}</td>
                  <td className="droite mono">{F.eur(s.mediane)}</td>
                  <td className="droite mono">{F.eur(s.ht)}</td>
                  <td className="droite muted">{F.data(s.ko)}</td>
                  <td className="droite">
                    {s.depasse ? (
                      <span className="badge badge-warning badge-mini">{s.depasse} ligne(s)</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {!s.hors.length ? (
                      <span className="muted">—</span>
                    ) : (
                      <>
                        {s.hors.slice(0, 4).map((o) => (
                          <span key={o.id} className="bloc">
                            <Numero ctx={ctx} phone={o.phoneNumber} />{" "}
                            <span className="badge badge-warning badge-mini">{F.eur(o.aboHt)}</span>
                          </span>
                        ))}
                        {s.hors.length > 4 ? (
                          <span className="muted petit">+ {s.hors.length - 4} autres</span>
                        ) : null}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted note-acc">
          <i className="bi bi-lightbulb" /> Une ligne facturée à un autre prix que ses jumelles sur
          le même forfait est une anomalie de facturation à faire corriger. « Dépassement data »
          compare la consommation au volume lisible dans le nom du forfait.
        </p>
      </Accordeon>

      <Accordeon
        icone="bi-percent"
        titre="Remise marché"
        indice={
          remConnue
            ? `${groupesRemise.length} taux appliqués · ${F.eur(catTotal - aboTotal)} d'économie/mois`
            : "donnée non encore extraite"
        }
      >
        {!remConnue ? (
          <p className="muted sans-marge">
            <i className="bi bi-info-circle" /> Le taux de remise et le prix catalogue sont écrits
            en clair dans chaque bloc de la facture, mais ils n'ont pas encore été extraits pour les
            factures déjà importées. Lancez{" "}
            <a href="/facturation?tab=import" className="txt-primary">
              Factures → Ré-analyser toutes les factures
            </a>{" "}
            pour les récupérer sans rien re-téléverser.
          </p>
        ) : (
          <>
            <div className="kpi-factures marge-bas">
              <div>
                <div className="kpi-titre">Prix catalogue</div>
                <div className="kpi-valeur moyen">{F.eur(catTotal)}</div>
                <div className="muted">sans remise, pour {remConnue} lignes</div>
              </div>
              <div>
                <div className="kpi-titre">Facturé</div>
                <div className="kpi-valeur moyen">{F.eur(aboTotal)}</div>
                <div className="muted">abonnements du mois</div>
              </div>
              <div>
                <div className="kpi-titre">Économie du marché</div>
                <div className="kpi-valeur moyen txt-success">{F.eur(catTotal - aboTotal)}</div>
                <div className="muted">{F.eur((catTotal - aboTotal) * 12)} sur 12 mois</div>
              </div>
            </div>
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th>Remise appliquée</th>
                  <th className="droite">Lignes</th>
                  <th className="droite">Catalogue</th>
                  <th className="droite">Facturé</th>
                  <th className="droite">Économie</th>
                  <th>Conformité</th>
                </tr>
              </thead>
              <tbody>
                {groupesRemise.map(([k, g]) => (
                  <tr key={k}>
                    <td className="mono">{k}</td>
                    <td className="droite gras">{g.n}</td>
                    <td className="droite mono">{F.eur(g.cat)}</td>
                    <td className="droite mono">{F.eur(g.abo)}</td>
                    <td className="droite mono txt-success">{F.eur(g.cat - g.abo)}</td>
                    <td>
                      {g.pct + 0.001 >= ctx.thr.remise_pct ? (
                        <span className="badge badge-success badge-mini">
                          <i className="bi bi-check-lg" /> ≥{" "}
                          {F.pct(ctx.thr.remise_pct).replace(/,?0+$/, "")} %
                        </span>
                      ) : (
                        <span className="badge badge-danger badge-mini">
                          <i className="bi bi-exclamation-triangle" /> sous le taux attendu
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {sansRemise ? (
                  <tr>
                    <td colSpan={2}>
                      <span className="badge badge-warning badge-mini">Aucune remise lisible</span>
                    </td>
                    <td colSpan={4} className="muted">
                      {sansRemise} ligne(s) sans ligne « Remise sur abonnement » dans la facture —
                      abonnement déjà net, ou remise non appliquée.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </>
        )}
      </Accordeon>

      <Accordeon
        icone="bi-building"
        titre="Répartition par service"
        indice={`${statsServices.length} regroupements · ${ctx.periodLabel}`}
        flush
      >
        <table className="data-table petit-tableau">
          <thead>
            <tr>
              <th>Service (référentiel SimCity)</th>
              <th className="droite">Lignes</th>
              <th className="droite">Total HT sur la période</th>
              <th className="droite">Hors-forfait</th>
              <th className="droite">€ HT / ligne / mois</th>
              <th className="droite">Part</th>
            </tr>
          </thead>
          <tbody>
            {statsServices.map(([sv, d]) => (
              <tr key={sv}>
                <td className={sv.startsWith("(") ? "muted" : ""}>
                  <a
                    href={lienSvc(sv)}
                    className="lien-herite"
                    title="Voir les consommations de ce regroupement"
                  >
                    {sv}
                  </a>
                </td>
                <td className="droite gras">{d.n}</td>
                <td className="droite mono">{F.eur(d.ht)}</td>
                <td className={`droite mono ${d.hf > 0 ? "txt-warning" : ""}`}>
                  {d.hf > 0 ? F.eur(d.hf) : "—"}
                </td>
                <td className="droite mono">{F.eur(d.ht / Math.max(1, d.n) / nbMois)}</td>
                <td className="droite">
                  {total > 0 ? `${F.pct((d.ht / total) * 100, 1)} %` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted note-acc">
          <i className="bi bi-info-circle" /> Le service vient du référentiel SimCity (ligne → agent
          → service) : une ligne facturée mais inconnue du référentiel, ou sans service renseigné,
          tombe dans les regroupements entre parenthèses. C'est le tableau à joindre au dialogue de
          gestion — voir l'onglet Rapprochement pour réduire les lignes non rattachées.
        </p>
      </Accordeon>

      <Accordeon
        icone="bi-phone"
        titre="Terminaux et accessoires facturés"
        indice={
          materiels.length
            ? `${materiels.length} lignes d'achat · ${F.eur(totalMateriels)} HT sur ${ctx.periodLabel}${orphelins ? ` · ${orphelins} IMEI absent(s) du parc` : ""}`
            : horsPeriode
              ? "aucun achat sur la période"
              : "aucune facture 9T importée"
        }
        flush
      >
        {!materiels.length ? (
          <p className="muted note-vide">
            <i className="bi bi-info-circle" />{" "}
            {horsPeriode ? (
              <>
                Aucun achat de terminal facturé sur <strong>{ctx.periodLabel}</strong> —{" "}
                {horsPeriode} ligne(s) d'achat existent en dehors de cette période. Élargissez les
                bornes pour les voir.
              </>
            ) : (
              <>
                Les factures d'achat de terminaux (numéro <code>9T…</code>) contiennent le libellé,
                la quantité, le prix et l'IMEI de chaque matériel. Déposez-les dans l'onglet
                Factures : ce tableau les rapprochera automatiquement du parc matériel par IMEI.
              </>
            )}
          </p>
        ) : (
          <>
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th>Matériel</th>
                  <th>IMEI</th>
                  <th className="droite">Qté</th>
                  <th className="droite">PU HT</th>
                  <th className="droite">Total HT</th>
                  <th>Facture</th>
                  <th>Présent au parc</th>
                </tr>
              </thead>
              <tbody>
                {materiels.map((d) => (
                  <tr key={d.id}>
                    <td>{d.label}</td>
                    <td className="mono petit">{d.imei || "—"}</td>
                    <td className="droite">{d.qty}</td>
                    <td className="droite mono">{F.eur(d.unitHt)}</td>
                    <td className="droite mono gras">{F.eur(d.totalHt)}</td>
                    <td className="muted petit">
                      {d.invoice.invoiceNumber}
                      <br />
                      {d.invoice.invoiceDate ? F.jour(d.invoice.invoiceDate) : ""}
                    </td>
                    <td>
                      {!d.imei ? (
                        <span className="muted">IMEI non facturé</span>
                      ) : auParc.has(d.imei) ? (
                        <span className="badge badge-success badge-mini">
                          <i className="bi bi-check-lg" /> au parc
                        </span>
                      ) : (
                        <a
                          href={`/materiels?q=${encodeURIComponent(d.imei)}`}
                          className="badge badge-danger badge-mini sans-soulignement"
                        >
                          <i className="bi bi-exclamation-triangle" /> absent du parc
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted note-acc">
              <i className="bi bi-lightbulb" /> Un IMEI facturé mais absent du parc, c'est un
              matériel payé et jamais enregistré dans SimCity.
              {sansImei
                ? ` ${sansImei} ligne(s) d'achat sans IMEI (accessoires, prestations) ne sont pas rapprochables.`
                : ""}
              {horsPeriode
                ? ` ${horsPeriode} ligne(s) d'achat hors de la période retenue ne sont pas listées ici.`
                : ""}
            </p>
          </>
        )}
      </Accordeon>

      <Accordeon
        icone="bi-arrow-left-right"
        titre="Régularisations et avoirs"
        indice={
          ajustements.length
            ? `${ajustements.length} facture(s) · ${F.eur(ajNet)} HT net depuis ${F.mois(ctx.de)}`
            : `aucune depuis ${F.mois(ctx.de)}`
        }
        flush
      >
        {!ajustements.length ? (
          <p className="muted note-vide">
            <i className="bi bi-info-circle" /> Aucune facture de régularisation (<code>9AF…</code>)
            ni avoir (<code>9AA…</code>) depuis <strong>{F.mois(ctx.de)}</strong>. Ces documents
            n'ont pas de détail par ligne : ils ne peuvent pas être ventilés par numéro, seulement
            suivis à part.
          </p>
        ) : (
          <>
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th>N° de facture</th>
                  <th>Type</th>
                  <th>Compte</th>
                  <th>Date</th>
                  <th>Mois</th>
                  <th className="droite">Montant HT</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ajustements.map((aj) => {
                  const avoir = aj.invoiceType === "credit";
                  return (
                    <tr key={aj.id}>
                      <td className="mono petit">{aj.invoiceNumber}</td>
                      <td>
                        <span
                          className={`badge badge-mini ${avoir ? "badge-danger" : "badge-warning"}`}
                        >
                          {avoir ? "Avoir" : "Régularisation"}
                        </span>
                      </td>
                      <td className="muted">{aj.billingAccount || "—"}</td>
                      <td>{F.jour(aj.invoiceDate)}</td>
                      <td className="muted">{F.mois(aj.monthKey)}</td>
                      <td
                        className={`droite mono gras ${num(aj.totalHt) < 0 ? "txt-success" : "txt-warning"}`}
                      >
                        {F.eur(aj.totalHt)}
                      </td>
                      <td className="actions">
                        <a
                          className="btn-icon"
                          title="Voir la facture dans l'onglet Factures"
                          href={`/facturation?tab=import${ctx.acct ? `&acct=${encodeURIComponent(ctx.acct)}` : ""}`}
                        >
                          <i className="bi bi-box-arrow-up-right" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="ligne-total">
                  <td colSpan={5}>
                    Net depuis {F.mois(ctx.de)} — {F.eur(ajManuel)} de régularisations,{" "}
                    {F.eur(ajAvoir)} d'avoirs
                  </td>
                  <td className="droite mono">{F.eur(ajNet)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
            <p className="muted note-acc">
              <i className="bi bi-lightbulb" /> Ces montants ne sont <strong>pas</strong> compris
              dans les compteurs ci-dessus : ceux-ci sont construits à partir du détail par ligne
              des factures mensuelles, que les régularisations et les avoirs n'ont pas. Un net
              proche de zéro signifie qu'une régularisation a bien été compensée par son avoir.
            </p>
          </>
        )}
      </Accordeon>

      <Accordeon
        icone="bi-moon-stars"
        titre="Activité du parc"
        indice={`${zero.length} ligne(s) sans consommation · ${F.eur(eurZero)} HT/mois`}
      >
        {!tranches.length ? (
          <p className="muted sans-marge">
            Toutes les lignes facturées en {F.mois(curKey)} ont consommé au moins une fois sur la
            période de référence.
          </p>
        ) : (
          <>
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th>Ancienneté du silence</th>
                  <th className="droite">Lignes</th>
                  <th>Lecture</th>
                </tr>
              </thead>
              <tbody>
                {tranches.flatMap(([m, lignes]) => [
                  <tr
                    key={`t${m}`}
                    className="ligne-depliable"
                    data-deplier={`zero-det-${m}`}
                    title="Afficher / masquer les lignes concernées"
                  >
                    <td>
                      <i className="bi bi-chevron-right zb-chev" /> <strong>{m} mois</strong>{" "}
                      consécutifs sans appel, SMS ni data
                    </td>
                    <td className="droite gras">{lignes.length}</td>
                    <td className="muted">
                      {m >= 4
                        ? "Résiliation à envisager"
                        : m >= 2
                          ? "Suspension ou résiliation à étudier"
                          : "À surveiller"}
                    </td>
                  </tr>,
                  ...lignes.map((z) => (
                    <tr
                      key={`z${m}-${z.phone}`}
                      className={`zero-det-${m}`}
                      style={{ display: "none" }}
                    >
                      <td className="retrait">
                        <Numero ctx={ctx} phone={z.phone} />
                        {z.who ? <span className="muted"> {z.who}</span> : null}
                        {z.plan ? <span className="muted tres-petit"> · {z.plan}</span> : null}
                      </td>
                      <td className="droite mono">{F.eur(z.impact)}</td>
                      <td>
                        {ctx.ref.has(z.phone) ? (
                          <a
                            className="muted petit"
                            href={`/lignes?tab=active&q=${encodeURIComponent(formatPhone(z.phone))}`}
                          >
                            voir la fiche →
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
            <p className="muted note-acc">
              <i className="bi bi-lightbulb" /> Ces lignes sont payées chaque mois sans être
              utilisées : <strong>{F.eur(eurZero)} HT/mois</strong>, soit{" "}
              <strong>{F.eur(eurZero * 12)} par an</strong>. Certaines sont légitimes (astreinte,
              alarme, ligne de secours) —{" "}
              <a href={lien(ctx, "alerts", { type: "zero" })}>voir le détail ligne par ligne</a>.
            </p>
          </>
        )}
      </Accordeon>
    </>
  );
}
