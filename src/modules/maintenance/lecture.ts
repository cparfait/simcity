/**
 * Lecture des fichiers d'import (port de sfr_parc_lib.php et de la partie lecture
 * d'import_lib.php), sans dépendance : classeur .xlsx (ZIP + XML) de l'export « État de
 * parc » SFR, et CSV d'inventaire (séparateur et encodage détectés).
 */
import { inflateRawSync } from "node:zlib";
import { fmtFirstName, fmtLastName, phoneCanon } from "@/lib/format";

/** Enregistrement commun aux deux sources (export SFR et CSV). */
export type EnregistrementParc = {
  phone: string;
  last_name: string;
  first_name: string;
  civility: string;
  billing_acct: string;
  billing_name: string;
  status: string;
  activation: string | null;
  engagement: string | null;
  plan: string;
  device_used: string;
  device_bought: string;
  imei_used: string;
  imei_bought: string;
  sim_format: string;
  eid: string;
  iccid: string;
  offer: string;
  pin: string;
  pin2: string;
  puk: string;
  puk2: string;
  rio: string;
};

// ── Normalisations ────────────────────────────────────────────────────────

const ACCENTS: Record<string, string> = {
  à: "a",
  â: "a",
  ä: "a",
  é: "e",
  è: "e",
  ê: "e",
  ë: "e",
  î: "i",
  ï: "i",
  ô: "o",
  ö: "o",
  ù: "u",
  û: "u",
  ü: "u",
  ç: "c",
  "°": "",
  À: "A",
  Â: "A",
  É: "E",
  È: "E",
  Ê: "E",
  Î: "I",
  Ô: "O",
  Ù: "U",
  Ç: "C",
};

/** En-tête de colonne normalisé : minuscules, sans accent, espaces simples. */
export function normEnTete(s: string): string {
  const v = [...s].map((c) => ACCENTS[c] ?? c).join("");
  return v
    .replace(/[^A-Za-z0-9]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Identifiant long (ICCID, IMEI, EID) : chiffres seuls ; notation scientifique écartée. */
export function chiffres(s: string): string {
  if (/\dE\+?\d/i.test(s)) return "";
  return s.replace(/\D/g, "");
}

/** Code SIM : chiffres uniquement, dans une longueur plausible, sinon "". */
export function codeSim(s: string, min: number, max: number): string {
  const d = s.replace(/\D/g, "");
  return d.length >= min && d.length <= max ? d : "";
}

/** « 18/06/2019 » ou numéro de série Excel → « AAAA-MM-JJ » (null si invalide). */
export function dateParc(brut: string): string | null {
  const s = brut.trim();
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = Math.trunc(Number(s));
    if (n < 20000 || n > 80000) return null;
    return new Date((n - 25569) * 86_400_000).toISOString().slice(0, 10);
  }
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const [j, mo, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Statut SFR → statut SimCity ("" si non reconnu). */
export function statutParc(sfr: string): string {
  const s = normEnTete(sfr);
  if (s === "actif" || s === "active") return "Active";
  if (s.startsWith("suspend")) return "Suspended";
  if (s.startsWith("resili")) return "Resiliated";
  return "";
}

// ── ZIP / XLSX ────────────────────────────────────────────────────────────

const TAILLE_MAX_DECOMPRESSEE = 256 * 1024 * 1024;

/** Contenu d'une entrée d'archive ZIP, lu via le répertoire central ; null si absente. */
export function lireZip(zip: Buffer, entree: string): Buffer | null {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > zip.length) return null;
  const total = zip.readUInt16LE(eocd + 10);
  let pos = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < total; i++) {
    if (zip.readUInt32LE(pos) !== 0x02014b50) return null;
    const methode = zip.readUInt16LE(pos + 10);
    const tailleC = zip.readUInt32LE(pos + 20);
    const lgNom = zip.readUInt16LE(pos + 28);
    const lgExtra = zip.readUInt16LE(pos + 30);
    const lgComm = zip.readUInt16LE(pos + 32);
    const local = zip.readUInt32LE(pos + 42);
    const nom = zip.subarray(pos + 46, pos + 46 + lgNom).toString("utf8");
    if (nom === entree) {
      if (zip.readUInt32LE(local) !== 0x04034b50) return null;
      const debut = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const bloc = zip.subarray(debut, debut + tailleC);
      if (methode === 0) return Buffer.from(bloc);
      if (methode === 8) {
        try {
          // Plafond : une « bombe » ZIP ne doit pas épuiser la mémoire.
          return inflateRawSync(bloc, { maxOutputLength: TAILLE_MAX_DECOMPRESSEE });
        } catch {
          return null;
        }
      }
      return null;
    }
    pos += 46 + lgNom + lgExtra + lgComm;
  }
  return null;
}

function decoderXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

/** Concatène les textes <t> (ou <x:t>) d'un fragment XML. */
function textes(fragment: string): string {
  let out = "";
  for (const m of fragment.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g))
    out += decoderXml(m[1]);
  return out;
}

/** « AB12 » → index de colonne 0-based. */
export function indexColonne(ref: string): number {
  const lettres = /^([A-Z]+)/.exec(ref)?.[1] ?? "A";
  let n = 0;
  for (const c of lettres) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Chemin de la première feuille, résolu par workbook.xml et ses relations. */
function premiereFeuille(zip: Buffer): string | null {
  const wb = lireZip(zip, "xl/workbook.xml")?.toString("utf8");
  const rels = lireZip(zip, "xl/_rels/workbook.xml.rels")?.toString("utf8");
  if (!wb || !rels) return null;
  const feuille = /<(?:\w+:)?sheet\s[^>]*>/.exec(wb)?.[0];
  const rid = feuille ? /\br:id="([^"]+)"|\b\w+:id="([^"]+)"/.exec(feuille) : null;
  const id = rid?.[1] ?? rid?.[2];
  if (!id) return null;
  for (const r of rels.matchAll(/<Relationship\s[^>]*>/g)) {
    if (new RegExp(`\\bId="${id}"`).test(r[0])) {
      const cible = /\bTarget="([^"]+)"/.exec(r[0])?.[1] ?? "";
      return cible.startsWith("/") ? cible.slice(1) : `xl/${cible}`;
    }
  }
  return null;
}

/** Lignes de la première feuille (tableau indexé par colonne) ; tronque au-delà de max. */
export function lignesXlsx(zip: Buffer, max = 20000): { lignes: string[][]; tronque: boolean } {
  const chemin = premiereFeuille(zip) ?? "xl/worksheets/sheet1.xml";
  const feuille = (lireZip(zip, chemin) ?? lireZip(zip, "xl/worksheets/sheet1.xml"))?.toString(
    "utf8",
  );
  if (!feuille) throw new Error("Feuille de calcul illisible dans le classeur.");
  const partagees: string[] = [];
  const sst = lireZip(zip, "xl/sharedStrings.xml")?.toString("utf8");
  if (sst)
    for (const si of sst.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g))
      partagees.push(textes(si[1]));
  const lignes: string[][] = [];
  let tronque = false;
  for (const row of feuille.matchAll(/<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const r: string[] = [];
    for (const c of row[1].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attrs = c[1];
      const corps = c[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1] ?? "A1";
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "";
      let v = "";
      if (type === "inlineStr") v = textes(corps);
      else {
        const brut = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(corps)?.[1];
        v =
          type === "s"
            ? (partagees[Number(brut)] ?? "")
            : brut !== undefined
              ? decoderXml(brut)
              : "";
      }
      r[indexColonne(ref)] = v.trim();
    }
    lignes.push(Array.from(r, (x) => x ?? ""));
    if (lignes.length >= max) {
      tronque = true;
      break;
    }
  }
  return { lignes, tronque };
}

const COLONNES_PARC: Record<string, string> = {
  phone: "reference",
  civility: "civilite",
  last_name: "nom",
  first_name: "prenom",
  billing_acct: "n cf",
  billing_name: "nom cf",
  status: "statut ligne",
  activation: "date de mise en service",
  engagement: "date de fin de periode d engagement",
  plan: "forfait",
  device_used: "terminal communiquant",
  device_bought: "terminal achete",
  imei_used: "imei communiquant",
  imei_bought: "imei achete",
  sim_format: "format sim",
  eid: "eid",
  iccid: "n de csim",
  offer: "type d offre",
  pin: "pin 1",
  pin2: "pin 2",
  puk: "puk 1",
  puk2: "puk 2",
  rio: "rio",
};

/** Export « État de parc » SFR → enregistrements. */
export function analyserParc(zip: Buffer): {
  records: EnregistrementParc[];
  ignorees: number;
  tronque: boolean;
} {
  const { lignes, tronque } = lignesXlsx(zip);
  if (lignes.length < 2) throw new Error("Le classeur ne contient aucune donnée.");
  const carte = new Map<string, number>();
  lignes[0].forEach((h, i) => {
    const n = normEnTete(h);
    for (const [cle, attendu] of Object.entries(COLONNES_PARC)) {
      if (n === attendu && !carte.has(cle)) {
        carte.set(cle, i);
        break;
      }
    }
  });
  if (!carte.has("phone")) {
    throw new Error(
      "Colonne « Référence » introuvable — ce classeur n'est pas un export de parc SFR.",
    );
  }
  const records: EnregistrementParc[] = [];
  let ignorees = 0;
  for (const r of lignes.slice(1)) {
    const get = (k: string) => {
      const i = carte.get(k);
      return i === undefined ? "" : (r[i] ?? "").trim();
    };
    const phone = phoneCanon(get("phone"));
    if (phone.length < 9) {
      ignorees++;
      continue;
    }
    const rio = get("rio");
    records.push({
      phone,
      last_name: fmtLastName(get("last_name")) ?? "",
      first_name: fmtFirstName(get("first_name")) ?? "",
      civility: get("civility"),
      billing_acct: get("billing_acct").replace(/\s+/g, ""),
      billing_name: get("billing_name"),
      status: get("status"),
      activation: dateParc(get("activation")),
      engagement: dateParc(get("engagement")),
      plan: get("plan"),
      device_used: get("device_used"),
      device_bought: get("device_bought"),
      imei_used: chiffres(get("imei_used")),
      imei_bought: chiffres(get("imei_bought")),
      sim_format: get("sim_format"),
      eid: chiffres(get("eid")),
      iccid: chiffres(get("iccid")),
      offer: get("offer"),
      pin: codeSim(get("pin"), 4, 8),
      pin2: codeSim(get("pin2"), 4, 8),
      puk: codeSim(get("puk"), 8, 12),
      puk2: codeSim(get("puk2"), 8, 12),
      rio: /^[A-Za-z0-9]{12}$/.test(rio) ? rio.toUpperCase() : "",
    });
  }
  return { records, ignorees, tronque };
}

// ── CSV ───────────────────────────────────────────────────────────────────

/**
 * Lignes d'un CSV : séparateur « ; » ou « , » (le plus fréquent en tête de fichier),
 * UTF-8 conservé s'il est valide, Windows-1252 sinon ; BOM retiré ; guillemets RFC 4180.
 */
export function lignesCsv(octets: Uint8Array): string[][] {
  let texte: string;
  try {
    texte = new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    texte = new TextDecoder("windows-1252").decode(octets);
  }
  if (texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1);
  const tete = texte.slice(0, 65536);
  const sep = (tete.match(/;/g)?.length ?? 0) >= (tete.match(/,/g)?.length ?? 0) ? ";" : ",";
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"') {
        if (texte[i + 1] === '"') {
          champ += '"';
          i++;
        } else guillemets = false;
      } else champ += c;
    } else if (c === '"' && champ === "") guillemets = true;
    else if (c === sep) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ !== "" || ligne.length) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes;
}

/** Lignes de données : tout ce qui précède l'en-tête « LIGNE » est ignoré. */
export function donneesCsv(octets: Uint8Array): string[][] {
  const toutes = lignesCsv(octets);
  const i = toutes.findIndex((r) => (r[0] ?? "").toUpperCase().includes("LIGNE"));
  return i < 0 ? [] : toutes.slice(i + 1);
}

/** CSV → enregistrements au format de l'export SFR (même moteur de comparaison). */
export function enregistrementsCsv(octets: Uint8Array): EnregistrementParc[] {
  const out: EnregistrementParc[] = [];
  for (const r of donneesCsv(octets)) {
    const phone = phoneCanon(r[0] ?? "");
    if (phone.length < 9) continue;
    const imei = (r[10] ?? "").replace(/\D/g, "");
    const modele = (r[11] ?? "").trim();
    out.push({
      phone,
      last_name: fmtLastName(r[2]) ?? "",
      first_name: fmtFirstName(r[3]) ?? "",
      civility: "",
      billing_acct: (r[5] ?? "").replace(/\s+/g, ""),
      billing_name: "",
      status: "", // absent du CSV
      activation: dateParc((r[9] ?? "").trim()),
      engagement: null,
      plan: (r[12] ?? "").trim(),
      device_used: modele,
      device_bought: modele,
      imei_used: imei,
      imei_bought: imei,
      sim_format: "",
      eid: "",
      iccid: (r[13] ?? "").replace(/\D/g, ""),
      offer: "",
      pin: codeSim(r[14] ?? "", 4, 8),
      pin2: "",
      puk: codeSim(r[15] ?? "", 8, 12),
      puk2: "",
      rio: "",
    });
  }
  return out;
}

export const MARQUES = [
  "XIAOMI",
  "APPLE",
  "SAMSUNG",
  "ALCATEL",
  "OPPO",
  "ALTICE",
  "MOTOROLA",
  "MOBIWIRE",
  "CROSSCALL",
  "HUAWEI",
  "TP-LINK",
  "ZTE",
  "SIERRA",
  "NOKIA",
];

/** Catégorie devinée depuis le libellé du matériel (Smartphone / Tablette / Borne 4G…). */
export function categorieDevinee(marque: string, modele: string): string {
  const t = `${marque} ${modele}`.toLocaleUpperCase("fr-FR");
  if (/TABLET|TABLETTE|\bTAB\b|IPAD|GALAXY TAB|MEDIAPAD/u.test(t)) return "Tablette";
  if (
    /AIRBOX|\bBOX\b|BORNE|MODEM|ROUTEUR|ROUTER|MIFI|HOTSPOT|TP-LINK|SIERRA|\bM7\d{3}\b/u.test(t)
  ) {
    return "Borne 4G";
  }
  if (/CLE 4G|CLÉ 4G|DONGLE|\bE3\d{3}\b|\bE8\d{3}\b/u.test(t)) return "Clé 4G";
  return "Smartphone";
}

/** « APPLE IPHONE 13 » → [« APPLE », « IPHONE 13 »] ; marque inconnue → « Inconnu ». */
export function scinderModele(brut: string): [string, string] {
  for (const m of MARQUES) {
    if (brut.toUpperCase().startsWith(m)) return [m, brut.slice(m.length).trim()];
  }
  return ["Inconnu", brut];
}
