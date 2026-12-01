/**
 * Parseur des factures PDF « SFR Business » (port de invoice_lib.php), appliqué au texte
 * produit par `pdftotext -layout`. Déterministe, sans dépendance : aucune donnée ne sort
 * du serveur. Types reconnus :
 *   9A…  facture mensuelle avec « Votre détail par compte client » → 'lines'
 *   9T…  achats de terminaux / accessoires (IMEI en clair)        → 'devices'
 *   9AF… facture manuelle de régularisation                       → 'manual'
 *   9AA… avoir                                                     → 'credit'
 * Unités : durées en secondes, data en Ko, montants en € HT.
 */

export type TypeFacture = "lines" | "devices" | "manual" | "credit" | "other";

export type EnTete = {
  invoice_number: string | null;
  invoice_type: TypeFacture;
  billing_account: string | null;
  invoice_date: string | null;
  period_start: string | null;
  period_end: string | null;
  month_key: string | null;
  total_ht: number | null;
  total_ttc: number | null;
};

export type LigneFacture = {
  phone_number: string;
  sfr_user: string;
  plan_name: string | null;
  abo_ht: number;
  conso_ht: number;
  total_ht: number;
  calls_count: number;
  calls_seconds: number;
  sms_count: number;
  mms_count: number;
  data_ko: number;
  surtaxe_count: number;
  surtaxe_seconds: number;
  surtaxe_ht: number;
  intl_count: number;
  intl_seconds: number;
  intl_ht: number;
  hf_ht: number;
  catalog_ht: number | null;
  remise_pct: number | null;
  period_start: string | null;
  period_end: string | null;
};

export type MaterielFacture = {
  label: string;
  imei: string | null;
  qty: number;
  unit_ht: number;
  total_ht: number;
};

export type FactureAnalysee = {
  header: EnTete;
  lines: LigneFacture[];
  devices: MaterielFacture[];
};

const LIGNES = /\r\n|\n|\r/u;

// ── Petits convertisseurs ──────────────────────────────────────────────────

/** « 13 224,04 » / « -2,00 » → nombre (les espaces sont des séparateurs de milliers). */
export function montant(s: string | null | undefined): number {
  if (s === null || s === undefined) return 0;
  const v = Number.parseFloat(s.trim().replace(/[   ]/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
}

/** « 01:33:37 » → secondes. */
export function secondes(s: string): number {
  const p = s.split(":").map((x) => Number.parseInt(x, 10) || 0);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : 0;
}

/** « 01/06/2026 » ou « 30/03/26 » → « AAAA-MM-JJ » (null si invalide). */
export function dateFacture(s: string | null | undefined): string | null {
  const m = s ? /^(\d{2})\/(\d{2})\/(\d{2,4})$/.exec(s) : null;
  if (!m) return null;
  let a = Number(m[3]);
  // Année sur deux chiffres : 00-69 → 2000, 70-99 → 1900 (comme DateTime 'y' de PHP).
  if (m[3].length === 2) a += a < 70 ? 2000 : 1900;
  else if (m[3].length !== 4) return null;
  // Débordement accepté comme createFromFormat (32/01 → 01/02).
  const d = new Date(Date.UTC(a, Number(m[2]) - 1, Number(m[1])));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

const ACCENTS: Record<string, string> = {
  à: "a",
  â: "a",
  ä: "a",
  á: "a",
  é: "e",
  è: "e",
  ê: "e",
  ë: "e",
  î: "i",
  ï: "i",
  í: "i",
  ô: "o",
  ö: "o",
  ó: "o",
  ù: "u",
  û: "u",
  ü: "u",
  ú: "u",
  ç: "c",
  ñ: "n",
  œ: "oe",
  æ: "ae",
  À: "A",
  Â: "A",
  Ä: "A",
  Á: "A",
  É: "E",
  È: "E",
  Ê: "E",
  Ë: "E",
  Î: "I",
  Ï: "I",
  Í: "I",
  Ô: "O",
  Ö: "O",
  Ó: "O",
  Ù: "U",
  Û: "U",
  Ü: "U",
  Ú: "U",
  Ç: "C",
  Ñ: "N",
  Œ: "OE",
  Æ: "AE",
};

/**
 * Nom normalisé pour le rapprochement : majuscules sans accents, sans civilité,
 * espaces uniques. « Mme CAZAUX RIBEIRE Anaïs » → « CAZAUX RIBEIRE ANAIS ».
 */
export function normaliserNom(s: string | null | undefined): string {
  let v = String(s ?? "").trim();
  if (!v) return "";
  v = v.replace(/^(M\.|Mme|Mlle|Mr|Mme\.)\s+/iu, "");
  v = [...v].map((c) => ACCENTS[c] ?? c).join("");
  v = v.replace(/[^A-Za-z0-9\- ]/g, " ").toUpperCase();
  return v.replace(/\s+/g, " ").trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prec = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) {
      cour[j] = Math.min(
        prec[j] + 1,
        cour[j - 1] + 1,
        prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prec = cour;
  }
  return prec[b.length];
}

/**
 * Deux noms désignent-ils la même personne ? Règle unique de l'application (factures et
 * état de parc) : tolérante à l'ordre des mots, aux prénoms composés absents d'un côté et
 * aux fautes de frappe légères.
 */
export function memesNoms(a: string | null | undefined, b: string | null | undefined): boolean {
  const wa = normaliserNom(a).split(" ").filter(Boolean);
  const wb = normaliserNom(b).split(" ").filter(Boolean);
  if (!wa.length || !wb.length) return false;
  // array_intersect de PHP : les mots de a présents dans b (doublons de a compris).
  const communs = wa.filter((w) => wb.includes(w)).length;
  if (communs >= Math.min(wa.length, wb.length)) return true; // l'un contient l'autre
  // Chaque côté garde un mot propre : on ne conclut que sur la distance globale.
  return levenshtein(wa.join(" "), wb.join(" ")) <= 3;
}

/** Mots de libellé qui ne sont pas des morceaux de patronyme (matériel, type de ligne…). */
export const MOTS_NEUTRES = [
  "IPAD",
  "IPHONE",
  "TABLETTE",
  "TABLET",
  "TEL",
  "TELEPHONE",
  "PORTABLE",
  "MOBILE",
  "LIGNE",
  "SIM",
  "CLE",
  "BOX",
  "ASTREINTE",
  "AUTR",
  "SERVICE",
];

/**
 * Le NOM DE FAMILLE complet du référentiel se retrouve-t-il dans le libellé SFR ? Le
 * prénom n'est plus exigé (décision du 28/07/2026) : un écart de prénom relève de la
 * saisie, pas d'un changement de titulaire.
 */
export function nomTrouveDans(
  texteSfr: string | null | undefined,
  nom: string | null | undefined,
  _prenom?: string | null,
): boolean {
  const meule = new Set(normaliserNom(texteSfr).split(" ").filter(Boolean));
  const mots = normaliserNom(nom)
    .split(" ")
    .filter((w) => w && !MOTS_NEUTRES.includes(w));
  if (!meule.size || !mots.length) return false;
  return mots.every((w) => meule.has(w));
}

// ── Parseur principal ──────────────────────────────────────────────────────

/**
 * Analyse d'une facture. `texte` : sortie de `pdftotext -layout` (structure : blocs,
 * utilisateur, forfait, montants des blocs). `brut` (facultatif) : sortie de `pdftotext -raw`.
 * Sur les duplicatas SFR, la mise en page décale les colonnes : la durée et le volume d'une
 * consommation remontent sur d'autres lignes que leur libellé, et le total HT de l'en-tête se
 * colle à la colonne de remise (montant brut lu au lieu du net). Le mode brut garde chaque
 * consommation et chaque total sur une seule ligne : quand il est fourni, il fait foi pour
 * les consommations et pour les totaux de l'en-tête.
 */
export function analyserFacture(texte: string, brut?: string): FactureAnalysee {
  const header = analyserEnTete(texte);
  if (brut) {
    const t = totauxBruts(brut);
    if (t.ht !== null) header.total_ht = t.ht;
    if (t.ttc !== null) header.total_ttc = t.ttc;
  }
  let lines: LigneFacture[] = [];
  let devices: MaterielFacture[] = [];
  if (header.invoice_type === "lines") {
    lines = fusionnerLignes(analyserLignes(texte));
    if (brut) appliquerConsoBrutes(lines, consommationsBrutes(brut));
    // Le mois de consommation des blocs fait foi pour month_key.
    if (lines.length && lines[0].period_start) {
      header.period_start = lines[0].period_start;
      header.period_end = lines[0].period_end;
      header.month_key = lines[0].period_start.slice(0, 7);
    }
    if (!lines.length) header.invoice_type = "other"; // 9A sans détail par ligne
  } else if (header.invoice_type === "devices") {
    devices = analyserMateriels(texte);
  }
  return { header, lines, devices };
}

const MONTANT_ENTETE = "(-?\\s?[\\d\\s\\u00a0\\u202f]*\\d,\\d{2})";

/** En-tête (page 1) : numéro, type, compte, dates, totaux. */
export function analyserEnTete(texte: string): EnTete {
  const h: EnTete = {
    invoice_number: null,
    invoice_type: "other",
    billing_account: null,
    invoice_date: null,
    period_start: null,
    period_end: null,
    month_key: null,
    total_ht: null,
    total_ttc: null,
  };
  let m = /N° d(?:e facture|'avoir)\s*:\s*(9[A-Z0-9]+)/u.exec(texte);
  if (m) h.invoice_number = m[1];
  const num = h.invoice_number ?? "";
  if (num.startsWith("9AA")) h.invoice_type = "credit";
  else if (num.startsWith("9AF")) h.invoice_type = "manual";
  else if (num.startsWith("9T")) h.invoice_type = "devices";
  else if (num.startsWith("9A")) {
    h.invoice_type = texte.toLowerCase().includes("détail par compte client") ? "lines" : "other";
  }
  // « N° de compte de facturation : 1166808 H09 » (espace de mise en page).
  m = /N° de compte de facturation\s*:\s*([0-9]+(?:\s*[A-Z0-9]{1,5})?)\b/u.exec(texte);
  if (m) h.billing_account = m[1].replace(/\s+/g, "");
  m = /Date(?:\s*facture)?\s*:\s*(\d{2}\/\d{2}\/\d{4})/u.exec(texte);
  if (m) h.invoice_date = dateFacture(m[1]);
  m = new RegExp(`Montant total HT\\s+${MONTANT_ENTETE}`, "u").exec(texte);
  if (m) h.total_ht = montant(m[1]);
  m = new RegExp(`Montant total TTC\\s+${MONTANT_ENTETE}`, "u").exec(texte);
  if (m) h.total_ttc = montant(m[1]);
  m = /consommations facturées du\s+(\d{2}\/\d{2}\/\d{2,4})\s+au\s+(\d{2}\/\d{2}\/\d{2,4})/u.exec(
    texte,
  );
  if (m) {
    h.period_start = dateFacture(m[1]);
    h.period_end = dateFacture(m[2]);
  }
  h.month_key = h.period_start
    ? h.period_start.slice(0, 7)
    : h.invoice_date
      ? h.invoice_date.slice(0, 7)
      : null;
  return h;
}

/** Lignes parasites de la mise en page (en-têtes / pieds de page répétés). */
function estParasite(ligne: string): boolean {
  const l = ligne.trim();
  if (l === "") return true;
  return (
    /^(AE\/FE|\d+\/\d+$|Date facture|N° de|Votre détail|MAIRIE |SFR, 16|Veuillez trouver|\d{5} [A-Z])/u.test(
      l,
    ) || l.includes("/P/")
  );
}

const CUMULABLES = [
  "abo_ht",
  "conso_ht",
  "total_ht",
  "surtaxe_ht",
  "intl_ht",
  "hf_ht",
  "calls_count",
  "calls_seconds",
  "sms_count",
  "mms_count",
  "data_ko",
  "surtaxe_count",
  "surtaxe_seconds",
  "intl_count",
  "intl_seconds",
] as const;

/**
 * Fusionne les blocs d'un même numéro (changement de forfait ou de sous-compte en cours
 * de mois) : un seul enregistrement par numéro et par facture.
 */
export function fusionnerLignes(lignes: LigneFacture[]): LigneFacture[] {
  const fusion = new Map<string, LigneFacture>();
  for (const l of lignes) {
    const m = fusion.get(l.phone_number);
    if (!m) {
      fusion.set(l.phone_number, { ...l });
      continue;
    }
    for (const f of CUMULABLES) m[f] += l[f];
    if (m.sfr_user === "" && l.sfr_user !== "") m.sfr_user = l.sfr_user;
    if (m.plan_name === null && l.plan_name !== null) m.plan_name = l.plan_name;
    if (m.period_start === null && l.period_start !== null) {
      m.period_start = l.period_start;
      m.period_end = l.period_end;
    }
    if (m.catalog_ht === null && l.catalog_ht !== null) {
      m.catalog_ht = l.catalog_ht;
      m.remise_pct = l.remise_pct;
    }
  }
  return [...fusion.values()];
}

/** Détail par compte client → un enregistrement par numéro de ligne. */
export function analyserLignes(texte: string): LigneFacture[] {
  const pos = texte.toLowerCase().indexOf("détail par compte client");
  if (pos < 0) return [];
  const section = texte.slice(pos);
  const parts = section.split(/^(?=\s*Référence\s*:\s*\d{2}\.)/mu);
  parts.shift(); // avant le premier bloc
  const out: LigneFacture[] = [];
  for (const bloc of parts) {
    const r = analyserBloc(bloc);
    if (r) out.push(r);
  }
  return out;
}

/**
 * Libellé de forfait débarrassé de la période de facturation (prorata : « … du
 * 02/06/2026 au 30/06/2026 »), qui sinon crée autant de faux forfaits que de prorata.
 */
export function libelleForfait(nom: string | null): string | null {
  if (nom === null) return null;
  const d = "\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}";
  const v = nom
    .replace(new RegExp(`\\s+du\\s+${d}\\s+au\\s+${d}\\s*$`, "iu"), "")
    .replace(new RegExp(`\\s+(?:à partir |a partir )?du\\s+${d}\\s*$`, "iu"), "")
    .replace(new RegExp(`\\s+au\\s+${d}\\s*$`, "iu"), "");
  return v.replace(/\s+/gu, " ").trim();
}

const premiereColonne = (s: string) => s.split(/\s{3,}/u)[0] ?? "";

export function analyserBloc(bloc: string): LigneFacture | null {
  const ref = /Référence\s*:\s*((?:\d{2}\.){4}\d{2})/u.exec(bloc);
  if (!ref) return null;
  const r: LigneFacture = {
    phone_number: ref[1].replaceAll(".", ""),
    sfr_user: "",
    plan_name: null,
    abo_ht: 0,
    conso_ht: 0,
    total_ht: 0,
    calls_count: 0,
    calls_seconds: 0,
    sms_count: 0,
    mms_count: 0,
    data_ko: 0,
    surtaxe_count: 0,
    surtaxe_seconds: 0,
    surtaxe_ht: 0,
    intl_count: 0,
    intl_seconds: 0,
    intl_ht: 0,
    hf_ht: 0,
    catalog_ht: null,
    remise_pct: null,
    period_start: null,
    period_end: null,
  };
  const lignes = bloc.split(LIGNES);

  // ── Nom d'utilisateur : la ligne « Utilisateur : » puis les suivantes (colonne de
  // gauche) jusqu'à la phrase « Vos abonnements ».
  const morceaux: string[] = [];
  let ouvert = false;
  let fini = false;
  for (const ligne of lignes) {
    if (fini) break;
    if (!ouvert) {
      const mm = /Utilisateur\s*:\s*(.*)$/u.exec(ligne);
      if (mm) {
        ouvert = true;
        const premier = premiereColonne(mm[1].trim());
        if (premier !== "") morceaux.push(premier);
        if (ligne.includes("Vos abonnements")) fini = true;
      }
      continue;
    }
    if (estParasite(ligne)) continue;
    const p = ligne.indexOf("Vos abonnements");
    if (p >= 0) {
      const gauche = ligne.slice(0, p).trim();
      if (gauche !== "") morceaux.push(premiereColonne(gauche));
      fini = true;
    } else {
      const gauche = premiereColonne(ligne.trim());
      if (gauche === "" || /\d,\d{2}\s*$/.test(ligne)) continue;
      // Résidus : lettres orphelines du filigrane DUPLICATA, en-têtes de colonnes,
      // libellés d'un bloc voisin décalés par la mise en page.
      if ([...gauche].length <= 2) continue;
      if (
        /^(MONTANT TOTAL|Total de vos|Nombre|unitaire|EUR HT|TVA|Prix|Quantité|Compris dans|Au-delà|Forfait )/u.test(
          gauche,
        )
      )
        continue;
      morceaux.push(gauche);
    }
    if (morceaux.length > 4) fini = true; // garde-fou
  }
  r.sfr_user = morceaux.join(" ").replace(/\s+/g, " ").trim();

  // ── Forfait : première ligne d'abonnement commençant par « Forfait ».
  let mm = /^\s+(Forfait [^\n]*?)\s{2,}\d+\s+\d/mu.exec(bloc);
  if (mm) r.plan_name = mm[1].trim();
  else {
    // Repli : la mise en page décroche parfois le libellé de sa quantité.
    mm = /(Forfait [A-Za-z0-9À-ÿ'’+ ./-]{2,60}?)(?:\s{2,}|\s*$)/mu.exec(bloc);
    if (mm) r.plan_name = mm[1].trim();
  }
  if (r.plan_name !== null) r.plan_name = libelleForfait(r.plan_name);

  // ── Remise marché : « Remise sur abonnement (96,00% de 20,00€ HT) ».
  mm = /Remise sur abonnement\s*\(\s*(\d{1,3},\d+)\s*%\s*de\s*([\d\s]*\d,\d{2})\s*€/u.exec(bloc);
  if (mm) {
    r.remise_pct = montant(mm[1]);
    r.catalog_ht = montant(mm[2]);
  }

  // ── Montants de synthèse du bloc.
  mm = /Total de vos abonnements, options et services\s+(-?[\d\s]*\d,\d{2})/u.exec(bloc);
  if (mm) r.abo_ht = montant(mm[1]);
  mm = /Total de vos consommations(?:\s+avant remise applicable)?\s+(-?[\d\s]*\d,\d{2})/u.exec(
    bloc,
  );
  if (mm) r.conso_ht = montant(mm[1]);
  mm = /MONTANT TOTAL HT(?!\s+DE)\s+(-?[\d\s]*\d,\d{2})/u.exec(bloc);
  if (mm) r.total_ht = montant(mm[1]);
  mm = /consommations facturées du\s+(\d{2}\/\d{2}\/\d{2,4})\s+au\s+(\d{2}\/\d{2}\/\d{2,4})/u.exec(
    bloc,
  );
  if (mm) {
    r.period_start = dateFacture(mm[1]);
    r.period_end = dateFacture(mm[2]);
  }
  // Filigrane DUPLICATA : montant décroché de son libellé → abonnements + consommations.
  if (r.total_ht === 0 && (r.abo_ht !== 0 || r.conso_ht !== 0)) {
    r.total_ht = Math.round((r.abo_ht + r.conso_ht) * 100) / 100;
  }

  // ── Rubriques de consommation : « Compris dans vos forfaits » (sans montant) puis
  // « Au-delà ou hors forfait » (montants facturés).
  let horsForfait = false;
  for (const ligne of lignes) {
    const bas = ligne.toLowerCase();
    if (bas.includes("compris dans vos forfaits")) {
      horsForfait = false;
      continue;
    }
    if (bas.includes("au-delà ou hors forfait")) {
      horsForfait = true;
      continue;
    }
    if (bas.includes("total de vos consommations")) {
      horsForfait = false;
      continue;
    }
    // Durée : « Appels France   53   01:33:37 [20,00%  0,62] »
    let c =
      /^\s+(\D[^\n]*?)\s{2,}(\d+)\s+(\d{1,3}:\d{2}:\d{2})(?:\s+[\d,]+%)?(?:\s+(-?[\d\s]*\d,\d{2}))?\s*$/u.exec(
        ligne,
      );
    if (c) {
      ajouterConso(r, c[1].trim(), Number(c[2]), secondes(c[3]), 0, horsForfait, montant(c[4]));
      continue;
    }
    // Data : « Data France   35   413386 Ko [20,00%  1,20] »
    c =
      /^\s+(\D[^\n]*?)\s{2,}(\d+)\s+([\d\s]+)\s?Ko(?:\s+[\d,]+%)?(?:\s+(-?[\d\s]*\d,\d{2}))?\s*$/u.exec(
        ligne,
      );
    if (c) {
      const ko = Number(c[3].replace(/\s+/g, ""));
      ajouterConso(r, c[1].trim(), Number(c[2]), 0, ko, horsForfait, montant(c[4]));
      continue;
    }
    // À l'acte (SMS / MMS) : « SMS France   8   08 A l acte [ 0,00] ».
    c =
      /^\s+(\D[^\n]*?)\s{2,}(\d+)\s+\d+\s+A\s+l\W{0,2}acte(?:\s+[\d,]+%)?(?:\s+(-?[\d\s]*\d,\d{2}))?\s*$/u.exec(
        ligne,
      );
    if (c) ajouterConso(r, c[1].trim(), Number(c[2]), 0, 0, horsForfait, montant(c[3]));
  }
  return r;
}

/** Ventile une rubrique de consommation dans les compteurs de la ligne. */
function ajouterConso(
  r: LigneFacture,
  libelle: string,
  nombre: number,
  sec: number,
  ko: number,
  horsForfait: boolean,
  eur: number,
): void {
  const l = libelle.toLowerCase();
  const surtaxe = l.includes("surtax");
  // « internationa » couvre « international » ET « internationaux ».
  const intl =
    l.includes("internationa") ||
    l.includes("étranger") ||
    l.includes("dom") ||
    l.includes("roaming") ||
    l.includes("maghreb");
  if (surtaxe) {
    r.surtaxe_count += nombre;
    r.surtaxe_seconds += sec;
    r.surtaxe_ht += eur;
  } else if (l.startsWith("sms")) {
    // Un SMS reste un SMS ; seul son surcoût part dans la colonne international.
    r.sms_count += nombre;
    if (intl) r.intl_ht += eur;
  } else if (l.startsWith("mms")) {
    r.mms_count += nombre;
    if (intl) r.intl_ht += eur;
  } else if (ko > 0 || l.startsWith("data")) {
    r.data_ko += ko;
    if (intl) r.intl_ht += eur;
  } else if (intl) {
    r.intl_count += nombre;
    r.intl_seconds += sec;
    r.intl_ht += eur;
  } else {
    r.calls_count += nombre;
    r.calls_seconds += sec;
  }
  if (horsForfait) r.hf_ht += eur;
}

/**
 * Factures 9T : terminaux et accessoires. Un article multi-quantité liste un IMEI par
 * exemplaire : une ligne par IMEI, le montant réparti au centime près.
 */
export function analyserMateriels(texte: string): MaterielFacture[] {
  const out: MaterielFacture[] = [];
  type Courant = MaterielFacture & { imeis: string[] };
  const vider = (cur: Courant | null) => {
    if (!cur) return;
    const { imeis, ...base } = cur;
    if (imeis.length <= 1) {
      out.push({ ...base, imei: imeis[0] ?? null });
      return;
    }
    const n = imeis.length;
    let reste = base.total_ht;
    imeis.forEach((im, i) => {
      const part =
        i === n - 1 ? Math.round(reste * 100) / 100 : Math.round((base.total_ht / n) * 100) / 100;
      reste -= part;
      out.push({ label: base.label, imei: im, qty: 1, unit_ht: base.unit_ht, total_ht: part });
    });
  };
  let cur: Courant | null = null;
  for (const ligne of texte.split(LIGNES)) {
    // « 558160 - APPLE IPHONE 17 256GO BLANC   1   799,00   799,00 »
    const m =
      /^\s+(\d{4,8})\s*-\s*(.+?)\s{2,}(\d+)\s+(-?[\d\s]*\d,\d{2})\s+(-?[\d\s]*\d,\d{2})\s*$/u.exec(
        ligne,
      );
    if (m) {
      vider(cur);
      cur = {
        label: m[2].trim(),
        imei: null,
        imeis: [],
        qty: Number(m[3]),
        unit_ht: montant(m[4]),
        total_ht: montant(m[5]),
      };
      continue;
    }
    // Ligne(s) suivante(s) : « IMEI 358843989542106 Garantie 12 mois »
    const i = cur ? /IMEI\s+(\d{14,16})/u.exec(ligne) : null;
    if (cur && i) cur.imeis.push(i[1]);
  }
  vider(cur);
  return out;
}

// ── Mode brut (pdftotext -raw) ────────────────────────────────────────────

/** Totaux HT / TTC de l'en-tête, une ligne chacun en mode brut. */
export function totauxBruts(brut: string): { ht: number | null; ttc: number | null } {
  const ht = /^Montant total HT\s+(-?[\d ]*\d,\d{2})\s*$/mu.exec(brut);
  const ttc = /^Montant total TTC\s+(-?[\d ]*\d,\d{2})\s*$/mu.exec(brut);
  return { ht: ht ? montant(ht[1]) : null, ttc: ttc ? montant(ttc[1]) : null };
}

/** Champs de consommation d'une ligne (ceux que le mode brut remplace). */
const CHAMPS_CONSO = [
  "calls_count",
  "calls_seconds",
  "sms_count",
  "mms_count",
  "data_ko",
  "surtaxe_count",
  "surtaxe_seconds",
  "surtaxe_ht",
  "intl_count",
  "intl_seconds",
  "intl_ht",
  "hf_ht",
] as const;
type Conso = Pick<LigneFacture, (typeof CHAMPS_CONSO)[number]>;

/**
 * Consommations par numéro, lues en mode brut : « Appels France 1 00:00:27 »,
 * « Data France 35 266674 Ko », « SMS nationaux 2 2 A l acte ». Mêmes rubriques et même
 * ventilation que le mode mis en page ; les blocs d'un même numéro sont cumulés.
 */
export function consommationsBrutes(brut: string): Map<string, Conso> {
  const out = new Map<string, Conso>();
  const pos = brut.toLowerCase().indexOf("détail par compte client");
  if (pos < 0) return out;
  const blocs = brut.slice(pos).split(/^(?=Référence\s*:\s*\d{2}\.)/mu);
  blocs.shift();
  for (const bloc of blocs) {
    const ref = /^Référence\s*:\s*((?:\d{2}\.){4}\d{2})/u.exec(bloc);
    if (!ref) continue;
    const phone = ref[1].replaceAll(".", "");
    const r = analyserBloc(`Référence : ${ref[1]}\n`) as LigneFacture;
    for (const k of CHAMPS_CONSO) r[k] = 0;
    let hf = false;
    for (const brute of bloc.split(LIGNES)) {
      const ligne = brute.trim();
      const bas = ligne.toLowerCase();
      if (bas.includes("compris dans vos forfaits")) {
        hf = false;
        continue;
      }
      if (bas.includes("au-delà ou hors forfait")) {
        hf = true;
        continue;
      }
      if (bas.startsWith("total de vos consommations")) {
        hf = false;
        continue;
      }
      let c =
        /^(\D.*?)\s+(\d+)\s+(\d{1,3}:\d{2}:\d{2})(?:\s+[\d,]+%)?(?:\s+(-?[\d ]*\d,\d{2}))?$/u.exec(
          ligne,
        );
      if (c) {
        ajouterConso(r, c[1].trim(), Number(c[2]), secondes(c[3]), 0, hf, montant(c[4]));
        continue;
      }
      c = /^(\D.*?)\s+(\d+)\s+(\d[\d ]*?)\s?Ko(?:\s+[\d,]+%)?(?:\s+(-?[\d ]*\d,\d{2}))?$/u.exec(
        ligne,
      );
      if (c) {
        ajouterConso(
          r,
          c[1].trim(),
          Number(c[2]),
          0,
          Number(c[3].replace(/\s+/g, "")),
          hf,
          montant(c[4]),
        );
        continue;
      }
      c =
        /^(\D.*?)\s+(\d+)\s+\d+\s+A\s+l\W{0,2}acte(?:\s+[\d,]+%)?(?:\s+(-?[\d ]*\d,\d{2}))?$/u.exec(
          ligne,
        );
      if (c) ajouterConso(r, c[1].trim(), Number(c[2]), 0, 0, hf, montant(c[3]));
    }
    const cumul = out.get(phone);
    if (!cumul) {
      out.set(phone, Object.fromEntries(CHAMPS_CONSO.map((k) => [k, r[k]])) as Conso);
    } else for (const k of CHAMPS_CONSO) cumul[k] += r[k];
  }
  return out;
}

/** Remplace les consommations lues en mode mis en page par celles du mode brut. */
function appliquerConsoBrutes(lignes: LigneFacture[], conso: Map<string, Conso>): void {
  for (const l of lignes) {
    const c = conso.get(l.phone_number);
    if (!c) continue;
    for (const k of CHAMPS_CONSO) l[k] = c[k];
  }
}
