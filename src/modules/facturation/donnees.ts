/**
 * État commun de la page Facturation / Contrôle (port du début de ?page=invoices) :
 * comptes de facturation, mois disponibles, période d'analyse, lignes du référentiel,
 * seuils et alertes du mois de référence.
 */
import { phoneCanon } from "@/lib/format";
import * as F from "@/modules/facturation/format";
import { SEUILS } from "@/modules/facturation/import";
import { getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";

export type Params = Record<string, string | undefined>;

export type Agg = {
  mk: string;
  t: number;
  abo: number;
  conso: number;
  hf: number;
  s: number;
  i: number;
  ko: number;
  secs: number;
  sms: number;
  n: number;
};

export type RefLigne = {
  id: number;
  phone: string;
  archived: boolean;
  status: string | null;
  agentId: number | null;
  simVierge: boolean;
  createdOn: string;
  activationDate: string | null;
  fn: string;
  ln: string;
  service: string;
  acct: string;
};

export type Alerte = {
  phone: string;
  who: string;
  plan: string | null;
  impact: number;
  detail: string;
  months?: number;
};
export const GROUPES = [
  "missing",
  "zero",
  "hf",
  "surtaxe",
  "intl",
  "remise",
  "var",
  "global",
] as const;
export type Groupe = (typeof GROUPES)[number];

export type LigneFact = Awaited<ReturnType<typeof prisma.invoiceLine.findMany>>[number];

const num = (v: unknown) => Number(v ?? 0);

/** Lignes du référentiel par numéro canonique ; à numéro égal, l'active écrase l'archivée. */
export async function lignesReferentiel(): Promise<Map<string, RefLigne>> {
  const lignes = await prisma.mobileLine.findMany({
    where: { phoneNumber: { not: null } },
    include: { agent: true, service: true, billing: true },
    orderBy: [{ archived: "desc" }, { id: "asc" }],
  });
  const out = new Map<string, RefLigne>();
  for (const l of lignes) {
    const ph = phoneCanon(l.phoneNumber);
    if (!ph) continue;
    out.set(ph, {
      id: l.id,
      phone: ph,
      archived: l.archived,
      status: l.status,
      agentId: l.agentId,
      simVierge: l.simVierge,
      createdOn: l.createdAt.toISOString().slice(0, 10),
      activationDate: l.activationDate ? l.activationDate.toISOString().slice(0, 10) : null,
      fn: l.agent?.firstName ?? "",
      ln: l.agent?.lastName ?? "",
      service: l.service?.name ?? "",
      acct: (l.billing?.accountNumber ?? "").replace(/\s+/g, ""),
    });
  }
  return out;
}

export async function contexte(sp: Params) {
  // ── Comptes de facturation (second axe de filtrage) ──
  const [parCompte, refComptes] = await Promise.all([
    prisma.invoice.groupBy({
      by: ["billingAccount"],
      where: { billingAccount: { not: null }, NOT: { billingAccount: "" } },
      _count: { _all: true },
      orderBy: { billingAccount: "asc" },
    }),
    prisma.billingAccount.findMany(),
  ]);
  const libelleCompte = new Map(
    refComptes.map((b) => [(b.accountNumber ?? "").replace(/\s+/g, ""), b.name ?? ""]),
  );
  const comptes = new Map<string, { label: string; nb: number }>();
  for (const c of parCompte) {
    const a = c.billingAccount ?? "";
    comptes.set(a, { label: libelleCompte.get(a) ?? "", nb: c._count._all });
  }
  const acct = sp.acct && comptes.has(sp.acct) ? sp.acct : "";
  const lblCompte = (a: string) => {
    const l = comptes.get(a)?.label;
    return l ? `${a} — ${l}` : a;
  };
  const acctLabel = acct === "" ? "tous les comptes" : lblCompte(acct);
  const filtreCompte = acct ? { billingAccount: acct } : {};

  // ── Toutes les lignes de facture du compte (séries, agrégats) ──
  const toutes = await prisma.invoiceLine.findMany({
    where: filtreCompte,
    orderBy: [{ monthKey: "asc" }, { id: "asc" }],
  });
  const parMois = new Map<string, Agg>();
  for (const l of toutes) {
    const a =
      parMois.get(l.monthKey) ??
      ({
        mk: l.monthKey,
        t: 0,
        abo: 0,
        conso: 0,
        hf: 0,
        s: 0,
        i: 0,
        ko: 0,
        secs: 0,
        sms: 0,
        n: 0,
      } as Agg);
    a.t += num(l.totalHt);
    a.abo += num(l.aboHt);
    a.conso += num(l.consoHt);
    a.hf += num(l.hfHt);
    a.s += num(l.surtaxeHt);
    a.i += num(l.intlHt);
    a.ko += Number(l.dataKo);
    a.secs += l.callsSeconds;
    a.sms += l.smsCount + l.mmsCount;
    a.n++;
    parMois.set(l.monthKey, a);
  }
  const mois = [...parMois.keys()].sort().reverse(); // décroissant
  const premier = mois.at(-1) ?? null;
  const dernier = mois[0] ?? null;

  // ── Période d'analyse : un seul couple de bornes pilote toute la page ──
  let de: string | null = null;
  let a: string | null = null;
  const axe: string[] = [];
  let moisPeriode: Agg[] = [];
  let periodLabel = "—";
  if (premier && dernier) {
    const borne = (v: string | undefined, defaut: string) =>
      v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= premier && v <= dernier ? v : defaut;
    a = borne(sp.to, dernier);
    const recul = F.decaler(a, -11);
    de = borne(sp.from, [recul, premier].sort()[1]); // la plus récente des deux clés AAAA-MM
    if (de > a) [de, a] = [a, de];
    // Axe CONTINU : un mois sans facture est une interruption, jamais 0 €.
    for (let k = de; k <= a && axe.length < 240; k = F.decaler(k, 1)) axe.push(k);
    moisPeriode = axe.map((k) => parMois.get(k)).filter((x): x is Agg => Boolean(x));
    periodLabel = de === a ? F.mois(de) : `${F.mois(de)} → ${F.mois(a)}`;
  }
  const qs = new URLSearchParams({ from: de ?? "", to: a ?? "" });
  if (acct) qs.set("acct", acct);

  const [ref, cfg] = await Promise.all([lignesReferentiel(), getSettings()]);
  const seuil = (k: keyof typeof SEUILS) => {
    const v = Number.parseFloat(cfg[k] ?? "");
    return Number.isFinite(v) ? v : SEUILS[k];
  };
  const thr = {
    var_pct: seuil("inv_alert_var_pct"),
    var_min_eur: seuil("inv_alert_var_min_eur"),
    zero_months: Math.max(1, Math.trunc(seuil("inv_alert_zero_months"))),
    hf_eur: seuil("inv_alert_hf_eur"),
    intl_eur: seuil("inv_alert_intl_eur"),
    surtaxe_eur: seuil("inv_alert_surtaxe_eur"),
    remise_pct: seuil("inv_alert_remise_pct"),
  };

  // Mois de référence : le mois d'arrivée s'il est facturé, sinon le précédent facturé.
  let latest = a;
  if (latest && !parMois.has(latest)) {
    latest =
      [...parMois.keys()]
        .filter((k) => k <= (a as string))
        .sort()
        .at(-1) ?? null;
  }

  const alertes: Record<Groupe, Alerte[]> = {
    missing: [],
    zero: [],
    hf: [],
    surtaxe: [],
    intl: [],
    remise: [],
    var: [],
    global: [],
  };
  if (latest) calculerAlertes(alertes, toutes, latest, ref, thr, parMois);
  if (axe.length) await facturesManquantes(alertes, axe, acct, lblCompte);
  const nbAlertes = GROUPES.reduce((s, g) => s + alertes[g].length, 0);

  return {
    comptes,
    acct,
    acctLabel,
    lblCompte,
    toutes,
    parMois,
    mois,
    premier,
    dernier,
    de,
    a,
    axe,
    moisPeriode,
    periodLabel,
    trous: axe.length - moisPeriode.length,
    qs: qs.toString(),
    ref,
    thr,
    latest,
    alertes,
    nbAlertes,
  };
}

export type Contexte = Awaited<ReturnType<typeof contexte>>;

/** Titulaire d'un numéro : le référentiel d'abord, le nom de la facture en repli. */
export function titulaire(ref: RefLigne | undefined, sfr: string | null | undefined): string {
  return (ref ? `${ref.ln} ${ref.fn}`.trim() : "") || (sfr ?? "");
}

export const consoTotale = (x: LigneFact) =>
  x.callsCount + x.smsCount + x.mmsCount + Number(x.dataKo) + x.intlCount + x.surtaxeCount;

function calculerAlertes(
  out: Record<Groupe, Alerte[]>,
  toutes: LigneFact[],
  latest: string,
  ref: Map<string, RefLigne>,
  thr: Contexte["thr"],
  parMois: Map<string, Agg>,
) {
  const series = new Map<string, Map<string, LigneFact>>();
  for (const l of toutes) {
    if (l.monthKey > latest) continue;
    const m = series.get(l.phoneNumber) ?? new Map();
    m.set(l.monthKey, l);
    series.set(l.phoneNumber, m);
  }
  for (const [phone, parM] of series) {
    const cur = parM.get(latest);
    if (!cur) continue;
    const base = { phone, who: titulaire(ref.get(phone), cur.sfrUser), plan: cur.planName };
    const hf = num(cur.hfHt);
    const sx = num(cur.surtaxeHt);
    const it = num(cur.intlHt);
    if (hf >= thr.hf_eur) {
      out.hf.push({
        ...base,
        impact: hf,
        detail: "Consommations hors forfait facturées ce mois-ci",
      });
    }
    if (sx >= thr.surtaxe_eur) {
      out.surtaxe.push({
        ...base,
        impact: sx,
        detail: `${cur.surtaxeCount} appel(s) vers des numéros surtaxés, ${F.duree(cur.surtaxeSeconds)}`,
      });
    }
    if (it >= thr.intl_eur) {
      out.intl.push({
        ...base,
        impact: it,
        detail: `${cur.intlCount} appel(s) international(aux) ou en itinérance, ${F.duree(cur.intlSeconds)}`,
      });
    }
    // Remise marché : taux et prix catalogue écrits en clair sur la facture.
    if (cur.remisePct !== null) {
      const r = num(cur.remisePct);
      if (r + 0.001 < thr.remise_pct) {
        const manque = Math.max(0, (num(cur.catalogHt) * (thr.remise_pct - r)) / 100);
        out.remise.push({
          ...base,
          impact: Math.round(manque * 100) / 100,
          detail: `Remise de ${F.pct(r)} % sur ${F.eur(cur.catalogHt)} catalogue, au lieu des ${F.pct(thr.remise_pct)} % attendus`,
        });
      }
    } else if (num(cur.aboHt) >= 15) {
      out.remise.push({
        ...base,
        impact: num(cur.aboHt),
        detail: `Abonnement facturé ${F.eur(cur.aboHt)} HT sans ligne de remise — remise marché absente ?`,
      });
    }
    // Zéro consommation depuis N mois consécutifs (itinérance et surtaxés compris).
    const cles = [...parM.keys()].sort();
    let zero = 0;
    for (const mk of [...cles].reverse()) {
      if (consoTotale(parM.get(mk) as LigneFact) === 0) zero++;
      else break;
    }
    if (zero >= thr.zero_months) {
      out.zero.push({
        ...base,
        impact: num(cur.totalHt),
        months: zero,
        detail: `Aucune consommation depuis ${zero} mois — candidate à suspension / résiliation`,
      });
    }
    // Variations vs moyenne des 3 mois précédents (seul le hors-forfait coûte des euros).
    const prec = cles.filter((mk) => mk < latest).slice(-3);
    if (prec.length) {
      const moy = (f: (x: LigneFact) => number) =>
        prec.reduce((s, mk) => s + f(parM.get(mk) as LigneFact), 0) / prec.length;
      const controles = [
        {
          f: (x: LigneFact) => num(x.hfHt),
          plancher: thr.var_min_eur,
          fmt: F.eur,
          lbl: "hors-forfait",
          euros: true,
        },
        {
          f: (x: LigneFact) => Number(x.dataKo),
          plancher: 1048576,
          fmt: F.data,
          lbl: "data",
          euros: false,
        },
        {
          f: (x: LigneFact) => x.callsSeconds,
          plancher: 3600,
          fmt: F.duree,
          lbl: "appels",
          euros: false,
        },
      ];
      for (const c of controles) {
        const m = moy(c.f);
        const v = c.f(cur);
        const diff = v - m;
        if (Math.abs(diff) < c.plancher) continue;
        if (m > 0 && (Math.abs(diff) / m) * 100 < thr.var_pct) continue;
        out.var.push({
          ...base,
          impact: c.euros ? Math.max(0, diff) : 0,
          detail: `${diff > 0 ? "▲" : "▼"} ${c.lbl} : ${c.fmt(v)} ce mois vs ${c.fmt(Math.round(m))} en moyenne sur 3 mois`,
        });
      }
    }
  }
  // Alerte globale : total du mois de référence vs mois précédent, dans les deux sens.
  const jusque = [...parMois.keys()].filter((k) => k <= latest).sort();
  if (jusque.length >= 2) {
    const pk = jusque[jusque.length - 2];
    const ck = jusque[jusque.length - 1];
    const va = parMois.get(pk)?.t ?? 0;
    const vb = parMois.get(ck)?.t ?? 0;
    const p = va > 0 ? ((vb - va) / va) * 100 : 0;
    if (Math.abs(p) >= 20) {
      out.global.push({
        phone: "",
        who: "",
        plan: "",
        impact: Math.abs(vb - va),
        detail: `Total des lignes mobiles : ${F.eur(vb)} HT en ${F.mois(ck)} contre ${F.eur(va)} en ${F.mois(pk)} — ${p > 0 ? "hausse" : "baisse"} de ${Math.abs(Math.round(p))} %`,
      });
    }
  }
}

/** Un mois sans facture pour un compte qui en a avant ET après est un trou. */
async function facturesManquantes(
  out: Record<Groupe, Alerte[]>,
  axe: string[],
  acct: string,
  lblCompte: (a: string) => string,
) {
  const vues = await prisma.invoice.groupBy({
    by: ["billingAccount", "monthKey"],
    where: {
      invoiceType: "lines",
      monthKey: { not: null },
      billingAccount: acct ? acct : { not: null },
    },
  });
  const parCompte = new Map<string, Set<string>>();
  for (const v of vues) {
    const s = parCompte.get(v.billingAccount ?? "") ?? new Set();
    s.add(v.monthKey ?? "");
    parCompte.set(v.billingAccount ?? "", s);
  }
  const moyennes = await prisma.$queryRaw<{ acc: string; moy: number }[]>`
    SELECT i.billing_account AS acc, (SUM(l.total_ht) / COUNT(DISTINCT l.month_key))::float AS moy
    FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
    WHERE i.billing_account IS NOT NULL GROUP BY i.billing_account`;
  const moy = new Map(moyennes.map((m) => [m.acc, m.moy]));
  for (const mk of axe) {
    for (const [compte, moisCompte] of parCompte) {
      if (moisCompte.has(mk)) continue;
      const k = [...moisCompte];
      if (!k.some((x) => x < mk) || !k.some((x) => x > mk)) continue;
      const m = moy.get(compte);
      out.missing.push({
        phone: "",
        plan: null,
        who: `Compte ${lblCompte(compte)}`,
        impact: Math.round((m ?? 0) * 100) / 100,
        detail: `Aucune facture importée pour ${F.mois(mk)} — les compteurs de ce mois sont incomplets${m !== undefined ? ` (environ ${F.eur(m)} HT non contrôlés)` : ""}`,
      });
    }
  }
}
