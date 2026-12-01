/**
 * API JSON en lecture seule pour chatIA — fonctions pures (port de api_lib.php).
 *
 * Données transmises — liste blanche, champ par champ : ligne (numéro, statut, agent,
 * service, opérateur, forfait, compte, type de SIM, ICCID*, terminal, date d'activation),
 * terminal (modèle, catégorie, statut, IMEI*, n° de série*, inventaire*, MDM), bon
 * (numéro, type, statut, dates). (*) seulement si « identifiants techniques » est coché.
 * JAMAIS : codes PIN/PUK, RIO, code d'activation eSIM, EID, e-mails, notes, signatures,
 * jetons, factures — les requêtes ne sélectionnent même pas ces colonnes.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { BlockList, isIP } from "node:net";
import { phoneCanon } from "@/lib/format";

export const VERSION_API = 1;
export const RESSOURCES = ["etat", "ligne", "agent", "stock", "synthese"] as const;
export type Ressource = (typeof RESSOURCES)[number];
export const REFUS_MAX = 20;
export const REFUS_MINUTES = 15;
export const LIGNES_MAX = 500;
export const AGENTS_MAX = 10;

const STATUTS: Record<string, string> = {
  Stock: "En Stock / Dispo",
  Deployed: "Déployé / Actif",
  Repair: "Réparation",
  HS: "Casse / Rebus",
  Lost: "Perdu / Volé",
  Active: "Active",
  Suspended: "Suspendue",
  Resiliated: "Résiliée",
};
export const statutLibelle = (s: string | null | undefined) => STATUTS[s ?? ""] ?? s ?? "";

/** [code, libellé] du statut d'un bon (expiration calculée comme dans l'interface). */
export function statutBon(
  b: { status: string; expiresAt: Date | null },
  maintenant = new Date(),
): [string, string] {
  if (b.status === "signed") return ["signe", "Signé"];
  if (b.status === "cancelled") return ["annule", "Annulé"];
  if (b.expiresAt && b.expiresAt < maintenant) return ["expire", "Lien de signature expiré"];
  return ["en_attente", "En attente de signature"];
}

// ── Authentification ──────────────────────────────────────────────────────

/** Clé présentée dans « Authorization: Bearer … » ; "" si absente ou mal formée. */
export function porteur(entete: string | null): string {
  const m = /^\s*Bearer\s+([A-Za-z0-9._~+/=-]{16,200})\s*$/i.exec(entete ?? "");
  return m ? m[1] : "";
}

/** Empreinte stockée : la clé (256 bits aléatoires) n'est jamais enregistrée. */
export const empreinteCle = (cle: string) => createHash("sha256").update(cle).digest("hex");

/** Comparaison à temps constant de la clé présentée avec l'empreinte stockée. */
export function cleValide(empreinte: string, cle: string): boolean {
  if (!empreinte || !cle) return false;
  const a = Buffer.from(empreinte.toLowerCase());
  const b = Buffer.from(empreinteCle(cle));
  return a.length === b.length && timingSafeEqual(a, b);
}

export const nouvelleCle = () => randomBytes(32).toString("hex");

/** Liste d'adresses saisie (virgules, espaces, retours) → [valides, refusées]. */
export function analyserAdresses(brut: string): [string[], string[]] {
  const ok: string[] = [];
  const ko: string[] = [];
  for (const e of brut
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean)) {
    const [adr, pre] = e.split("/", 2);
    const v = isIP(adr);
    const max = v === 6 ? 128 : 32;
    if (v && (pre === undefined || (/^\d+$/.test(pre) && Number(pre) <= max))) ok.push(e);
    else ko.push(e);
  }
  return [[...new Set(ok)], ko];
}

/** L'adresse appartient-elle au réseau (« 10.0.0.0/8 », « ::1/128 », ou adresse seule) ? */
export function dansReseau(ip: string, cidr: string): boolean {
  const a = ip.trim().replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, "$1");
  const [reseau, pre] = cidr.trim().split("/", 2);
  const va = isIP(a);
  const vr = isIP(reseau);
  if (!va || va !== vr) return false;
  const type = va === 6 ? "ipv6" : "ipv4";
  const bits = va === 6 ? 128 : 32;
  const p = pre === undefined || pre === "" ? bits : /^\d+$/.test(pre) ? Number(pre) : -1;
  if (p < 0 || p > bits) return false;
  const liste = new BlockList();
  liste.addSubnet(reseau, p, type);
  return liste.check(a, type);
}

/** Liste vide = toutes les adresses ; sinon l'appelant doit y figurer. */
export function adresseAutorisee(ip: string, liste: string): boolean {
  const [entrees] = analyserAdresses(liste);
  if (!entrees.length) return liste.trim() === "";
  return entrees.some((e) => dansReseau(ip, e));
}

// ── Mise en forme (liste blanche) ─────────────────────────────────────────

export const txt = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

export type TerminalSource = {
  id: number;
  imei: string | null;
  serialNumber: string | null;
  inventoryLabel: string | null;
  status: string | null;
  mdm: boolean;
  archived: boolean;
  model: { brand: string | null; name: string | null; category: string | null } | null;
};

export function vueTerminal(d: TerminalSource | null, ids: boolean) {
  if (!d) return null;
  const t: Record<string, unknown> = {
    modele: txt(`${d.model?.brand ?? ""} ${d.model?.name ?? ""}`),
    categorie: txt(d.model?.category),
    statut: txt(d.status),
    statut_libelle: statutLibelle(d.status),
    mdm: d.mdm,
    archive: d.archived,
  };
  if (ids) {
    t.imei = txt(d.imei);
    t.numero_serie = txt(d.serialNumber);
    t.inventaire = txt(d.inventoryLabel);
  }
  return t;
}

export type LigneSource = {
  phoneNumber: string | null;
  iccid: string | null;
  status: string | null;
  archived: boolean;
  esim: boolean;
  simVierge: boolean;
  personalDevice: boolean;
  activationDate: Date | null;
  service: { name: string | null } | null;
  agent: {
    firstName: string | null;
    lastName: string | null;
    service: { name: string | null } | null;
  } | null;
  plan: {
    name: string | null;
    dataLimit: string | null;
    operator: { name: string | null } | null;
  } | null;
  billing: { accountNumber: string | null; name: string | null } | null;
  device: TerminalSource | null;
};

export function vueLigne(l: LigneSource, ids: boolean) {
  const numero = phoneCanon(l.phoneNumber);
  const agent = l.agent
    ? {
        nom: txt(l.agent.lastName),
        prenom: txt(l.agent.firstName),
        service: txt(l.agent.service?.name),
      }
    : null;
  const sim: Record<string, unknown> = { type: l.esim ? "esim" : "physique", vierge: l.simVierge };
  if (ids) sim.iccid = txt(l.iccid);
  const forfait = txt(l.plan?.name);
  const compte = txt(l.billing?.accountNumber);
  return {
    numero: numero || null,
    numero_affiche: numero ? (numero.match(/.{1,2}/g) ?? []).join(" ") : null,
    statut: txt(l.status),
    statut_libelle: statutLibelle(l.status),
    archivee: l.archived,
    agent,
    service: txt(l.service?.name) ?? agent?.service ?? null,
    operateur: txt(l.plan?.operator?.name),
    forfait: forfait === null ? null : { nom: forfait, data: txt(l.plan?.dataLimit) },
    compte_facturation: compte === null ? null : { numero: compte, nom: txt(l.billing?.name) },
    sim,
    terminal: vueTerminal(l.device, ids),
    terminal_personnel: l.personalDevice,
    date_activation: l.activationDate ? l.activationDate.toISOString().slice(0, 10) : null,
  };
}

/** Bon de remise / restitution : jamais le jeton, la signature ni le contenu figé. */
export function vueBon(
  b: {
    numero: string | null;
    type: string;
    status: string;
    expiresAt: Date | null;
    createdAt: Date;
    signedAt: Date | null;
  },
  maintenant = new Date(),
) {
  const [code, libelle] = statutBon(b, maintenant);
  return {
    numero: txt(b.numero),
    type: b.type === "restitution" ? "restitution" : "remise",
    statut: code,
    statut_libelle: libelle,
    cree_le: b.createdAt.toISOString(),
    signe_le: code === "signe" && b.signedAt ? b.signedAt.toISOString() : null,
  };
}

/** Mots d'un nom : civilités retirées (« M. » réduirait la recherche), 4 mots au plus. */
export function mots(s: string): string[] {
  const civilites = ["m", "mr", "mme", "mlle", "madame", "monsieur", "mademoiselle"];
  return s
    .trim()
    .slice(0, 100)
    .split(/[\s\-'’.,]+/u)
    .filter((m) => m && !civilites.includes(m.toLocaleLowerCase("fr-FR")))
    .slice(0, 4);
}

// ── Paramètres de requête ─────────────────────────────────────────────────

export type Critere = { numero?: string; agent?: string; service?: string; nom?: string };
export type ErreurApi = { code: number; corps: Record<string, unknown> };

/** Paramètres → ressource et critère, ou erreur ; validés avant toute requête. */
export function analyserRequete(
  p: URLSearchParams,
): { ressource: Ressource; critere: Critere } | ErreurApi {
  const ressource = (p.get("ressource") ?? "").trim().toLowerCase() as Ressource;
  if (!RESSOURCES.includes(ressource)) {
    return {
      code: 404,
      corps: {
        erreur: "ressource_inconnue",
        message: "Ressource inconnue.",
        ressources: RESSOURCES,
      },
    };
  }
  const texte = (cle: string): string | null => {
    const vals = p.getAll(cle);
    if (vals.length !== 1) return null;
    const v = vals[0]
      .replace(/<[^>]*>?/g, "")
      .replace(/\s+/gu, " ")
      .trim();
    return v === "" ? null : v.slice(0, 100);
  };
  const critere: Critere = {};
  const ko = (code: number, erreur: string, message: string): ErreurApi => ({
    code,
    corps: { erreur, message },
  });
  if (ressource === "ligne") {
    const n = texte("numero");
    const a = texte("agent");
    const s = texte("service");
    if (n !== null) {
      const canon = phoneCanon(n);
      if (canon.length < 6 || canon.length > 15) {
        return ko(400, "numero_invalide", "Numéro de ligne illisible (6 à 15 chiffres).");
      }
      critere.numero = canon;
    } else if (a !== null) critere.agent = a;
    else if (s !== null) critere.service = s;
    else
      return ko(400, "critere_manquant", "Paramètre « numero », « agent » ou « service » attendu.");
    for (const k of ["agent", "service"] as const) {
      const v = critere[k];
      if (v !== undefined && [...v].length < 2)
        return ko(400, "critere_trop_court", "Deux caractères au moins.");
    }
  } else if (ressource === "agent") {
    const nom = texte("nom");
    if (nom === null || [...nom].length < 2) {
      return ko(400, "critere_manquant", "Paramètre « nom » attendu (deux caractères au moins).");
    }
    critere.nom = nom;
  }
  return { ressource, critere };
}

/** JSON lisible (accents gardés) sans balise interprétable si la réponse était affichée. */
export function jsonSur(v: unknown): string {
  return JSON.stringify(v)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}
