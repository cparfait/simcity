/**
 * Maintenance (port des entités backup, wipe_data, db_reset et de files_lib.php) :
 * sauvegardes et restauration, cohérence fichiers ↔ base, vidage des données de test,
 * réinitialisation, journal des opérations d'administration.
 */
import { execFile, spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { cheminPdf, dossierFactures } from "@/modules/facturation/import";
import { fichierLogo } from "@/modules/parametres/server";
import { semerReglages } from "@/server/config-store";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import {
  dossierSauvegardes,
  dossierTeleversements,
  PREFIXE,
  sauvegarder,
  urlPourPg,
} from "@/server/sauvegarde";

const exec = promisify(execFile);

export type Resultat = { message: string; categorie: "success" | "danger" | "warning" };
const ok = (message: string): Resultat => ({ message, categorie: "success" });
const ko = (message: string): Resultat => ({ message, categorie: "danger" });

/** Nom de sauvegarde valide (dump ou archive de fichiers), sans chemin. */
export function nomSauvegardeValide(nom: string): boolean {
  return /^simcity-\d{8}-\d{6}\.(dump|uploads\.tar\.gz)$/.test(nom);
}
const archiveDe = (dump: string) => dump.replace(/\.dump$/, ".uploads.tar.gz");

export type Sauvegarde = {
  nom: string;
  date: Date;
  taille: number;
  archive: { nom: string; taille: number } | null;
};

export async function listerSauvegardes(): Promise<Sauvegarde[]> {
  const dir = dossierSauvegardes();
  let noms: string[] = [];
  try {
    noms = await readdir(/* turbopackIgnore: true */ dir);
  } catch {
    return [];
  }
  const out: Sauvegarde[] = [];
  for (const nom of noms
    .filter((n) => n.startsWith(PREFIXE) && n.endsWith(".dump"))
    .sort()
    .reverse()) {
    const s = await stat(path.join(dir, nom));
    let archive: Sauvegarde["archive"] = null;
    try {
      const a = await stat(path.join(dir, archiveDe(nom)));
      archive = { nom: archiveDe(nom), taille: a.size };
    } catch {
      archive = null;
    }
    out.push({ nom, date: s.mtime, taille: s.size, archive });
  }
  return out;
}

export async function creerSauvegarde(user: CurrentUser): Promise<Resultat> {
  try {
    const r = await sauvegarder();
    await logHistory("admin", 0, `Sauvegarde manuelle : ${r.dump}`, user.username);
    return ok(
      `Sauvegarde créée sur le serveur : ${r.dump}${r.archive ? ` — fichiers téléversés archivés dans ${r.archive}` : ""}`,
    );
  } catch (e) {
    return ko(`Échec de la sauvegarde : ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function supprimerSauvegarde(nom: string, user: CurrentUser): Promise<Resultat> {
  if (!nomSauvegardeValide(nom) || !nom.endsWith(".dump")) return ko("Nom de fichier invalide.");
  const dir = dossierSauvegardes();
  try {
    await stat(path.join(dir, nom));
  } catch {
    return ko("Suppression impossible (fichier absent ou droits).");
  }
  await rm(path.join(dir, nom), { force: true });
  // L'archive suit son dump : seule, elle ne permettrait aucune restauration cohérente.
  let archive = false;
  try {
    await stat(path.join(dir, archiveDe(nom)));
    await rm(path.join(dir, archiveDe(nom)), { force: true });
    archive = true;
  } catch {
    archive = false;
  }
  await logHistory("admin", 0, `Suppression de la sauvegarde ${nom}`, user.username);
  return ok(`Sauvegarde supprimée : ${nom}${archive ? " (et son archive de fichiers)" : ""}`);
}

/**
 * pg_restore d'un dump custom, lu sur l'entrée standard (PG_RESTORE_BIN peut donc être
 * « docker exec -i <conteneur> pg_restore »). --clean --if-exists remplace les objets,
 * --single-transaction annule tout en cas d'échec.
 */
async function pgRestore(fichier: string): Promise<void> {
  const url = process.env.PG_DUMP_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL absente.");
  const [bin, ...args] = (process.env.PG_RESTORE_BIN || "pg_restore").split(" ").filter(Boolean);
  const p = spawn(
    bin,
    [
      ...args,
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      "--single-transaction",
      "-d",
      urlPourPg(url),
    ],
    { stdio: ["pipe", "ignore", "pipe"], timeout: 30 * 60_000 },
  );
  let erreurs = "";
  p.stderr.on("data", (d: Buffer) => {
    erreurs = (erreurs + d.toString()).slice(-2000);
  });
  const fin = new Promise<number>((resolve, reject) => {
    p.on("error", reject);
    p.on("close", (code) => resolve(code ?? 1));
  });
  createReadStream(fichier).pipe(p.stdin);
  const code = await fin;
  if (code !== 0) throw new Error(`pg_restore a échoué (code ${code}) : ${erreurs.trim()}`);
}

/**
 * Contrôle d'une archive de fichiers avant extraction : uniquement des fichiers et des
 * dossiers, chemins relatifs sans « .. » (une archive externe pourrait sinon écrire
 * hors du dossier des téléversements, ou y déposer un lien symbolique).
 */
export function archiveSure(listing: string): boolean {
  for (const ligne of listing.split(/\r?\n/).filter(Boolean)) {
    const type = ligne[0];
    if (type !== "-" && type !== "d") return false;
    const nom = ligne.split(/\s+/).slice(5).join(" ");
    if (nom.startsWith("/") || nom.split("/").includes("..")) return false;
  }
  return true;
}

/** Remplace le contenu du dossier des téléversements par celui d'une archive. */
async function restaurerFichiers(archive: string): Promise<number> {
  const { stdout } = await exec("tar", ["-tvzf", archive], { maxBuffer: 64 << 20 });
  if (!archiveSure(stdout))
    throw new Error("archive de fichiers refusée (lien ou chemin hors du dossier)");
  const cible = dossierTeleversements();
  // Remplacement complet : aucun mélange entre les fichiers d'aujourd'hui et ceux de l'archive.
  await mkdir(cible, { recursive: true });
  for (const n of await readdir(cible).catch(() => [] as string[])) {
    await rm(path.join(cible, n), { recursive: true, force: true });
  }
  await exec("tar", ["-xzf", archive, "-C", cible], { timeout: 30 * 60_000 });
  return stdout.split(/\r?\n/).filter((l) => l.startsWith("-")).length;
}

/**
 * Restauration : une sauvegarde de sécurité complète est créée d'abord (seul recours si
 * le résultat n'est pas celui attendu), puis la base et, si demandé, les fichiers.
 */
export async function restaurer(
  source: { stockee: string } | { dump: string; archive: string | null; libelle: string },
  avecFichiers: boolean,
  user: CurrentUser,
): Promise<Resultat> {
  let dump: string;
  let archive: string | null = null;
  let libelle: string;
  if ("stockee" in source) {
    if (!nomSauvegardeValide(source.stockee) || !source.stockee.endsWith(".dump")) {
      return ko("Nom de fichier invalide.");
    }
    dump = path.join(dossierSauvegardes(), source.stockee);
    libelle = source.stockee;
    if (avecFichiers) {
      const a = path.join(dossierSauvegardes(), archiveDe(source.stockee));
      archive = await stat(a).then(
        () => a,
        () => null,
      );
    }
  } else {
    dump = source.dump;
    archive = avecFichiers ? source.archive : null;
    libelle = source.libelle;
  }
  try {
    await stat(dump);
  } catch {
    return ko(
      "Aucune sauvegarde valide fournie (sélectionnez un fichier stocké ou envoyez un .dump).",
    );
  }
  let securite: string;
  try {
    securite = (await sauvegarder()).dump;
  } catch (e) {
    return ko(
      `Restauration annulée : la sauvegarde de sécurité préalable a échoué (${e instanceof Error ? e.message : String(e)}).`,
    );
  }
  try {
    await pgRestore(dump);
  } catch (e) {
    return ko(
      `Échec de la restauration : ${e instanceof Error ? e.message : String(e)} — la base n'a pas été modifiée (transaction annulée). Sauvegarde de sécurité : ${securite}.`,
    );
  }
  let msg = `Restauration effectuée depuis « ${libelle} ».`;
  if (archive) {
    try {
      const n = await restaurerFichiers(archive);
      msg += ` Fichiers téléversés remplacés : ${n} fichier(s) restauré(s).`;
    } catch (e) {
      msg += ` Les fichiers téléversés n'ont PAS été restaurés : ${e instanceof Error ? e.message : String(e)}.`;
    }
  } else {
    msg +=
      " Les fichiers téléversés n'ont PAS été touchés (aucune archive) : des documents peuvent être orphelins ou manquants — voir « Cohérence fichiers ↔ base ».";
  }
  await logHistory("admin", 0, `Restauration de la base depuis ${libelle}`, user.username).catch(
    () => {},
  );
  return ok(
    `${msg} Sauvegarde de sécurité créée avant écrasement : ${securite}. Reconnectez-vous si besoin.`,
  );
}

// ── Cohérence fichiers ↔ base ───────────────────────────────────────────────

export type Orphelin = {
  chemin: string;
  taille: number;
  date: Date;
  nature: string;
  indice: string | null;
};
export type Manquant = { chemin: string; nature: string; libelle: string };

async function lister(dir: string, base = ""): Promise<string[]> {
  const out: string[] = [];
  let entrees: { name: string; isDirectory(): boolean; isFile(): boolean }[] = [];
  try {
    entrees = await readdir(path.join(dir, base), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entrees) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await lister(dir, rel)));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

const nature = (rel: string) =>
  rel.startsWith("invoices/") ? "invoice" : /^pdf_logo_/.test(rel) ? "logo" : "attachment";

/** Fichiers référencés en base : pièces jointes, PDF de factures, logo des bons. */
async function references(): Promise<Map<string, { nature: string; libelle: string }>> {
  const ref = new Map<string, { nature: string; libelle: string }>();
  for (const a of await prisma.attachment.findMany()) {
    if (a.filePath) {
      ref.set(a.filePath, {
        nature: "attachment",
        libelle: `${a.fileName ?? a.filePath} (${a.entityType ?? "?"} n° ${a.entityId ?? "?"})`,
      });
    }
  }
  for (const f of await prisma.invoice.findMany({ where: { pdfPath: { not: null } } })) {
    if (cheminPdf(f.pdfPath))
      ref.set(f.pdfPath as string, { nature: "invoice", libelle: `Facture ${f.invoiceNumber}` });
  }
  const logo = await fichierLogo();
  if (logo) ref.set(logo, { nature: "logo", libelle: "Logo des bons" });
  return ref;
}

export async function coherenceFichiers() {
  const dir = dossierTeleversements();
  const disque = await lister(dir);
  const ref = await references();
  const orphelins: Orphelin[] = [];
  let octets = 0;
  for (const rel of disque) {
    const s = await stat(path.join(dir, rel));
    octets += s.size;
    if (ref.has(rel)) continue;
    const n = nature(rel);
    orphelins.push({
      chemin: rel,
      taille: s.size,
      date: s.mtime,
      nature: n,
      indice: n === "invoice" ? (/^invoices\/(9[A-Z0-9]+)\.pdf$/.exec(rel)?.[1] ?? null) : null,
    });
  }
  const presents = new Set(disque);
  const manquants: Manquant[] = [...ref.entries()]
    .filter(([rel]) => !presents.has(rel))
    .map(([chemin, v]) => ({ chemin, nature: v.nature, libelle: v.libelle }));
  return { orphelins, manquants, nbFichiers: disque.length, octets };
}

/** Suppression des orphelins sélectionnés, revérifiés au moment de supprimer. */
export async function supprimerOrphelins(chemins: string[], user: CurrentUser): Promise<Resultat> {
  if (!chemins.length) return ko("Aucun fichier sélectionné.");
  const { orphelins } = await coherenceFichiers();
  const permis = new Set(orphelins.map((o) => o.chemin));
  let supprimes = 0;
  let refuses = 0;
  for (const c of chemins) {
    if (!permis.has(c)) {
      refuses++;
      continue;
    }
    try {
      await rm(path.join(dossierTeleversements(), c));
      supprimes++;
    } catch {
      refuses++;
    }
  }
  if (!supprimes) {
    return ko(
      `Aucun fichier supprimé (${refuses} ignoré(s) : redevenus référencés ou droits insuffisants).`,
    );
  }
  await logHistory(
    "admin",
    0,
    `Suppression de ${supprimes} fichier(s) orphelin(s) des téléversements`,
    user.username,
  );
  return ok(
    `${supprimes} fichier(s) orphelin(s) supprimé(s).${refuses ? ` ${refuses} ignoré(s) (redevenus référencés ou droits insuffisants).` : ""}`,
  );
}

// ── Vidage et réinitialisation ─────────────────────────────────────────────

const DONNEES = [
  "request_steps",
  "requests",
  "bons",
  "sim_history",
  "attachments",
  "history_logs",
  "login_attempts",
  "mobile_lines",
  "devices",
  "agents",
  "invoice_lines",
  "invoice_devices",
  "invoices",
];
const REFERENTIELS = ["billing_accounts", "plan_types", "operators", "models", "services"];

async function supprimerFichiersDonnees(): Promise<number> {
  const dir = dossierTeleversements();
  for (const a of await prisma.attachment.findMany({ select: { filePath: true } })) {
    if (a.filePath && !a.filePath.includes(".."))
      await rm(path.join(dir, a.filePath), { force: true });
  }
  let n = 0;
  for (const f of await readdir(dossierFactures()).catch(() => [] as string[])) {
    if (f.endsWith(".pdf")) {
      await rm(path.join(dossierFactures(), f), { force: true });
      n++;
    }
  }
  return n;
}

async function vider(tables: string[]): Promise<void> {
  // Noms en liste blanche ci-dessus : jamais une saisie.
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
}

/**
 * Vidage des données de test. Conserve TOUJOURS les paramètres, les circuits de
 * validation et les comptes ; les référentiels en option. Sauvegarde de sécurité d'abord.
 */
export async function viderDonnees(
  garderReferentiels: boolean,
  user: CurrentUser,
): Promise<Resultat> {
  let securite = "";
  try {
    securite = (await sauvegarder()).dump;
  } catch {
    securite = "";
  }
  const pdf = await supprimerFichiersDonnees();
  await vider(garderReferentiels ? DONNEES : [...DONNEES, ...REFERENTIELS]);
  // Journalisé APRÈS la purge : la trace de l'opération survit.
  await logHistory(
    "admin",
    0,
    `🧹 Données vidées (tests) — référentiels ${garderReferentiels ? "conservés" : "compris"}${pdf ? `, ${pdf} PDF de facture supprimé(s)` : ""}`,
    user.username,
  );
  return ok(
    `Données vidées${garderReferentiels ? " — référentiels conservés" : " (référentiels compris)"}. Paramètres, circuits de validation et comptes admin intacts.${securite ? ` Sauvegarde de sécurité : ${securite}.` : ""}`,
  );
}

/** Purge complète (données, référentiels, paramètres remis par défaut) ; comptes conservés. */
export async function purger(): Promise<void> {
  await supprimerFichiersDonnees();
  await vider([...DONNEES, ...REFERENTIELS, "settings"]);
  await semerReglages();
}

/** Réinitialisation : toutes les données et les paramètres ; comptes et circuits conservés. */
export async function reinitialiser(user: CurrentUser): Promise<Resultat> {
  let securite = "";
  try {
    securite = (await sauvegarder()).dump;
  } catch {
    securite = "";
  }
  await purger();
  await logHistory("admin", 0, "Réinitialisation complète de la base", user.username);
  return ok(
    `Base réinitialisée${securite ? ` (sauvegarde de sécurité : ${securite})` : ""} — paramètres remis par défaut, comptes d'administration conservés.`,
  );
}

/** Journal des opérations d'administration (entrées sans fiche : admin, invoice, import). */
export function journalAdministration() {
  return prisma.historyLog.findMany({
    where: { entityType: { in: ["admin", "invoice", "import"] } },
    orderBy: [{ actionDate: "desc" }, { id: "desc" }],
    take: 50,
  });
}
