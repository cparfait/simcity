/**
 * Sauvegarde de la base et des fichiers téléversés (remplace backup_lib.php,
 * files_lib.php côté archive, et la sauvegarde « à la visite » d'index.php).
 *
 *  - base : `pg_dump --format=custom` → BACKUP_DIR/simcity-<horodatage>.dump ;
 *  - fichiers : archive tar.gz du dossier UPLOAD_DIR, jointe à la sauvegarde
 *    (sans elle, une restauration ramènerait des lignes dont les fichiers ont
 *    disparu depuis) ;
 *  - rotation : BACKUP_RETENTION dumps, BACKUP_FILES_RETENTION archives.
 */
import { execFile, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);

/** Variables d'environnement (process.env, ou un jeu fourni par les tests). */
type Env = Record<string, string | undefined>;

/**
 * pg_dump au format custom, lu sur sa sortie standard : PG_DUMP_BIN peut ainsi être
 * une commande avec arguments (« docker exec simcity-db pg_dump » sur un poste sans
 * client PostgreSQL), le fichier restant écrit côté application.
 */
async function pgDump(env: Env, url: string, fichier: string): Promise<void> {
  const [bin, ...argsBin] = (env.PG_DUMP_BIN || "pg_dump").split(" ").filter(Boolean);
  const p = spawn(bin, [...argsBin, "--format=custom", "--no-owner", "--no-privileges", url], {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30 * 60_000,
  });
  let erreurs = "";
  p.stderr.on("data", (d: Buffer) => {
    erreurs = (erreurs + d.toString()).slice(-2000);
  });
  const fin = new Promise<number>((ok, ko) => {
    p.on("error", ko);
    p.on("close", (code) => ok(code ?? 1));
  });
  await pipeline(p.stdout, createWriteStream(fichier));
  const code = await fin;
  if (code !== 0) throw new Error(`pg_dump a échoué (code ${code}) : ${erreurs.trim()}`);
}

export const PREFIXE = "simcity-";

export function dossierSauvegardes(env: Env = process.env): string {
  return path.resolve(/* turbopackIgnore: true */ env.BACKUP_DIR || "backups");
}

export function dossierTeleversements(env: Env = process.env): string {
  return path.resolve(/* turbopackIgnore: true */ env.UPLOAD_DIR || "uploads");
}

/** Horodatage de fichier, heure de Paris : 20261130-020000. */
export function horodatage(d: Date): string {
  const p = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return `${v("year")}${v("month")}${v("day")}-${v("hour")}${v("minute")}${v("second")}`;
}

/** URL de connexion pour pg_dump : sans le paramètre `schema`, propre à Prisma. */
export function urlPourPg(url: string): string {
  const u = new URL(url);
  u.searchParams.delete("schema");
  return u.toString();
}

/** Les fichiers à supprimer pour n'en garder que `garder` (les plus récents d'abord). */
export function aPurger(noms: string[], suffixe: string, garder: number): string[] {
  return noms
    .filter((n) => n.startsWith(PREFIXE) && n.endsWith(suffixe))
    .sort()
    .reverse()
    .slice(Math.max(0, garder));
}

function entier(v: string | undefined, defaut: number): number {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isInteger(n) && n > 0 ? n : defaut;
}

async function dossierNonVide(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length > 0;
  } catch {
    return false;
  }
}

export type ResultatSauvegarde = { dump: string; archive: string | null; purges: number };

export async function sauvegarder(env: Env = process.env): Promise<ResultatSauvegarde> {
  const url = env.PG_DUMP_URL || env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL absente : rien à sauvegarder.");
  const dir = dossierSauvegardes(env);
  await mkdir(dir, { recursive: true });
  const base = `${PREFIXE}${horodatage(new Date())}`;

  const dump = path.join(dir, `${base}.dump`);
  try {
    await pgDump(env, urlPourPg(url), dump);
  } catch (e) {
    await rm(dump, { force: true });
    throw e;
  }
  if ((await stat(dump)).size === 0) {
    await rm(dump, { force: true });
    throw new Error("pg_dump n'a rien produit.");
  }

  let archive: string | null = null;
  const uploads = dossierTeleversements(env);
  if (await dossierNonVide(uploads)) {
    archive = path.join(dir, `${base}.uploads.tar.gz`);
    await exec("tar", ["-czf", archive, "-C", uploads, "."], { timeout: 30 * 60_000 });
  }

  const noms = await readdir(/* turbopackIgnore: true */ dir);
  const purge = [
    ...aPurger(noms, ".dump", entier(env.BACKUP_RETENTION, 7)),
    ...aPurger(noms, ".uploads.tar.gz", entier(env.BACKUP_FILES_RETENTION, 3)),
  ];
  for (const n of purge) await rm(/* turbopackIgnore: true */ path.join(dir, n), { force: true });

  return {
    dump: path.basename(dump),
    archive: archive && path.basename(archive),
    purges: purge.length,
  };
}
