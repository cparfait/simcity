/**
 * Import des factures PDF (port de simcity_invoice_import, _store_detail, _reparse et
 * des actions `invoice`) : extraction par pdftotext, analyse, enregistrement, archivage du
 * PDF justificatif sous UPLOAD_DIR/invoices.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { analyserFacture, type FactureAnalysee } from "@/modules/facturation/analyse";
import { setSetting } from "@/server/config-store";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import { dossierTeleversements } from "@/server/sauvegarde";

export const TAILLE_MAX_FACTURE = 30 * 1024 * 1024;
const DELAI_PDFTOTEXT_MS = 60_000;

export type CompteRendu = {
  file: string;
  status: "ok" | "duplicate" | "error";
  invoice_number?: string;
  month_key?: string | null;
  nb_lines?: number;
  nb_devices?: number;
  total_ttc?: number | null;
  message?: string | null;
  existing?: { month_key: string | null; imported_at: string; imported_by: string | null } | null;
};

/** Dossier d'archivage des PDF (chemin relatif stocké : invoices/<numéro>.pdf). */
export function dossierFactures(): string {
  return path.join(dossierTeleversements(), "invoices");
}

/** Chemin absolu d'un PDF archivé ; null si le chemin stocké n'a pas la forme attendue. */
export function cheminPdf(pdfPath: string | null): string | null {
  const m = /^(?:uploads\/)?invoices\/([A-Za-z0-9_-]+\.pdf)$/.exec(pdfPath ?? "");
  return m ? path.join(dossierFactures(), m[1]) : null;
}

/**
 * Texte d'un PDF (pdftotext -layout), borné dans le temps : poppler peut boucler sur un
 * PDF malformé. stdout et stderr sont séparés (les avertissements ne polluent pas le texte).
 */
export function extraireTexte(pdf: string, mode: "layout" | "raw" = "layout"): Promise<string> {
  const bin = process.env.SIMCITY_PDFTOTEXT || "pdftotext";
  return new Promise((resolve, reject) => {
    const p = spawn(/* turbopackIgnore: true */ bin, [`-${mode}`, "-enc", "UTF-8", pdf, "-"], {
      windowsHide: true,
    });
    const out: Buffer[] = [];
    let err = "";
    let fini = false;
    const minuteur = setTimeout(() => {
      fini = true;
      p.kill("SIGKILL");
      reject(
        new Error(
          `Extraction interrompue : pdftotext a dépassé ${DELAI_PDFTOTEXT_MS / 1000} s sur ce PDF. Fichier probablement corrompu.`,
        ),
      );
    }, DELAI_PDFTOTEXT_MS);
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d: Buffer) => {
      err += d.toString();
    });
    p.on("error", (e) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      reject(new Error(`pdftotext indisponible (binaire : ${bin}) — ${e.message}`));
    });
    p.on("close", () => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      const texte = Buffer.concat(out).toString("utf8");
      if (texte.trim() === "") {
        const e = err.trim();
        reject(new Error(`PDF illisible par pdftotext${e ? ` — ${e.slice(0, 200)}` : ""}.`));
      } else resolve(texte);
    });
  });
}

/**
 * Texte mis en page (structure) et texte brut (consommations, totaux) : voir analyserFacture.
 */
export async function analyserPdf(pdf: string): Promise<FactureAnalysee> {
  const [mis, brut] = await Promise.all([extraireTexte(pdf, "layout"), extraireTexte(pdf, "raw")]);
  return analyserFacture(mis, brut);
}

const n2 = (v: number) => Math.round(v * 100) / 100;

/** Détail (lignes + matériels) d'une facture déjà enregistrée. */
async function enregistrerDetail(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  factureId: number,
  a: FactureAnalysee,
): Promise<void> {
  const h = a.header;
  if (a.lines.length) {
    await tx.invoiceLine.createMany({
      data: a.lines.map((l) => ({
        invoiceId: factureId,
        monthKey: l.period_start ? l.period_start.slice(0, 7) : (h.month_key ?? ""),
        billingAccount: h.billing_account,
        phoneNumber: l.phone_number,
        sfrUser: l.sfr_user.slice(0, 190) || null,
        planName: l.plan_name?.slice(0, 120) ?? null,
        aboHt: n2(l.abo_ht),
        consoHt: n2(l.conso_ht),
        totalHt: n2(l.total_ht),
        callsCount: l.calls_count,
        callsSeconds: l.calls_seconds,
        smsCount: l.sms_count,
        mmsCount: l.mms_count,
        dataKo: BigInt(l.data_ko),
        surtaxeCount: l.surtaxe_count,
        surtaxeSeconds: l.surtaxe_seconds,
        surtaxeHt: n2(l.surtaxe_ht),
        intlCount: l.intl_count,
        intlSeconds: l.intl_seconds,
        intlHt: n2(l.intl_ht),
        hfHt: n2(l.hf_ht),
        catalogHt: l.catalog_ht,
        remisePct: l.remise_pct,
      })),
    });
  }
  if (a.devices.length) {
    await tx.invoiceDevice.createMany({
      data: a.devices.map((d) => ({
        invoiceId: factureId,
        label: d.label.slice(0, 190),
        imei: d.imei,
        qty: d.qty,
        unitHt: d.unit_ht,
        totalHt: d.total_ht,
      })),
    });
  }
}

const enDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** Importe un PDF déjà validé. */
async function importerUn(octets: Uint8Array, nom: string, auteur: string): Promise<CompteRendu> {
  const tmp = path.join(tmpdir(), `simcity-facture-${randomBytes(8).toString("hex")}.pdf`);
  await writeFile(tmp, octets);
  let a: FactureAnalysee;
  try {
    a = await analyserPdf(tmp);
  } finally {
    await rm(tmp, { force: true });
  }
  const h = a.header;
  if (!h.invoice_number) {
    return {
      file: nom,
      status: "error",
      message: "Numéro de facture introuvable — est-ce bien une facture SFR ?",
    };
  }
  const existe = await prisma.invoice.findUnique({ where: { invoiceNumber: h.invoice_number } });
  if (existe) {
    return {
      file: nom,
      status: "duplicate",
      invoice_number: h.invoice_number,
      existing: {
        month_key: existe.monthKey,
        imported_at: existe.importedAt.toISOString(),
        imported_by: existe.importedBy,
      },
    };
  }
  const facture = await prisma.$transaction(async (tx) => {
    const f = await tx.invoice.create({
      data: {
        invoiceNumber: h.invoice_number,
        invoiceType: h.invoice_type,
        billingAccount: h.billing_account,
        invoiceDate: enDate(h.invoice_date),
        periodStart: enDate(h.period_start),
        periodEnd: enDate(h.period_end),
        monthKey: h.month_key,
        totalHt: h.total_ht,
        totalTtc: h.total_ttc,
        nbLines: a.lines.length,
        fileName: nom.slice(0, 255),
        importedBy: auteur,
      },
    });
    await enregistrerDetail(tx, f.id, a);
    return f;
  });
  // Archivage APRÈS les écritures : un échec d'insertion ne laisse pas de PDF orphelin.
  let message: string | null = null;
  try {
    await mkdir(dossierFactures(), { recursive: true });
    const sur = h.invoice_number.replace(/[^A-Za-z0-9_-]/g, "");
    await writeFile(path.join(dossierFactures(), `${sur}.pdf`), octets);
    await prisma.invoice.update({
      where: { id: facture.id },
      data: { pdfPath: `invoices/${sur}.pdf` },
    });
  } catch {
    message =
      "importée, mais PDF non archivé (droits sur le dossier des factures ?) — la ré-analyse sera impossible";
  }
  return {
    file: nom,
    status: "ok",
    invoice_number: h.invoice_number,
    month_key: h.month_key,
    nb_lines: a.lines.length,
    nb_devices: a.devices.length,
    total_ttc: h.total_ttc,
    message,
  };
}

/** Dépôt d'un ou plusieurs PDF : compte rendu fichier par fichier et message de synthèse. */
export async function importerFactures(
  fichiers: File[],
  user: CurrentUser,
): Promise<{ rapport: CompteRendu[]; message: string; categorie: "success" | "danger" }> {
  const rapport: CompteRendu[] = [];
  const erreurs: string[] = [];
  for (const f of fichiers) {
    const nom = f.name || "facture.pdf";
    const ko = (message: string) => {
      erreurs.push(`${nom} : ${message}`);
      rapport.push({ file: nom, status: "error", message });
    };
    if (f.size > TAILLE_MAX_FACTURE) {
      ko(`Fichier trop volumineux (max ${TAILLE_MAX_FACTURE / 1048576} Mo).`);
      continue;
    }
    const octets = new Uint8Array(await f.arrayBuffer());
    if (!(octets[0] === 0x25 && octets[1] === 0x50 && octets[2] === 0x44 && octets[3] === 0x46)) {
      ko("Type de fichier non autorisé. Envoyez la facture PDF de l'opérateur.");
      continue;
    }
    try {
      const r = await importerUn(octets, nom, user.username);
      if (r.status === "error") erreurs.push(`${nom} : ${r.message ?? "erreur"}`);
      rapport.push(r);
    } catch (e) {
      ko(e instanceof Error ? e.message : String(e));
    }
  }
  const ok = rapport.filter((r) => r.status === "ok").length;
  const doublons = rapport.filter((r) => r.status === "duplicate").length;
  const nbErr = rapport.filter((r) => r.status === "error").length;
  let somme = `${ok} facture(s) importée(s)`;
  if (doublons) somme += `, ${doublons} déjà présente(s) — ignorée(s)`;
  if (nbErr) somme += `, ${nbErr} en erreur`;
  if (ok)
    await logHistory("invoice", 0, `Import de facture(s) opérateur : ${somme}`, user.username);
  return {
    rapport,
    message: `${somme}${erreurs.length ? ` — ${erreurs.slice(0, 4).join(" · ")}` : ""}.`,
    categorie: ok || !nbErr ? "success" : "danger",
  };
}

/** Suppression d'une facture, de son détail (cascade) et de son PDF. */
export async function supprimerFacture(id: number, user: CurrentUser): Promise<string | null> {
  const f = await prisma.invoice.findUnique({ where: { id } });
  if (!f) return null;
  const pdf = cheminPdf(f.pdfPath);
  if (pdf) await rm(pdf, { force: true });
  await prisma.invoice.delete({ where: { id } });
  await logHistory(
    "invoice",
    id,
    `Suppression de la facture ${f.invoiceNumber} (${f.monthKey}, ${f.nbLines} lignes, PDF justificatif supprimé)`,
    user.username,
  );
  return f.invoiceNumber;
}

/** Ré-analyse toutes les factures depuis les PDF archivés, avec le parseur courant. */
export async function reanalyser(user: CurrentUser): Promise<{ ok: number; erreurs: string[] }> {
  let ok = 0;
  const erreurs: string[] = [];
  for (const f of await prisma.invoice.findMany()) {
    const pdf = cheminPdf(f.pdfPath);
    if (!pdf) {
      erreurs.push(`${f.invoiceNumber} : PDF archivé introuvable`);
      continue;
    }
    let a: FactureAnalysee;
    try {
      a = await analyserPdf(pdf);
    } catch (e) {
      erreurs.push(`${f.invoiceNumber} : ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const h = a.header;
    if (h.invoice_number !== f.invoiceNumber) {
      erreurs.push(`${f.invoiceNumber} : numéro inattendu dans le PDF`);
      continue;
    }
    await prisma.$transaction(async (tx) => {
      await tx.invoiceLine.deleteMany({ where: { invoiceId: f.id } });
      await tx.invoiceDevice.deleteMany({ where: { invoiceId: f.id } });
      await tx.invoice.update({
        where: { id: f.id },
        data: {
          invoiceType: h.invoice_type,
          billingAccount: h.billing_account,
          invoiceDate: enDate(h.invoice_date),
          periodStart: enDate(h.period_start),
          periodEnd: enDate(h.period_end),
          monthKey: h.month_key,
          totalHt: h.total_ht,
          totalTtc: h.total_ttc,
          nbLines: a.lines.length,
        },
      });
      await enregistrerDetail(tx, f.id, a);
    });
    ok++;
  }
  await logHistory(
    "invoice",
    0,
    `Ré-analyse des factures depuis les PDF archivés : ${ok} reconstruite(s), ${erreurs.length} échec(s)`,
    user.username,
  );
  return { ok, erreurs };
}

export const SEUILS = {
  inv_alert_var_pct: 50,
  inv_alert_var_min_eur: 1,
  inv_alert_zero_months: 2,
  inv_alert_hf_eur: 5,
  inv_alert_intl_eur: 1,
  inv_alert_surtaxe_eur: 1,
  inv_alert_remise_pct: 90,
} as const;

export async function enregistrerSeuils(form: FormData): Promise<void> {
  for (const k of Object.keys(SEUILS)) {
    const brut = form.get(k);
    if (typeof brut !== "string") continue;
    const v = Math.max(0, Number.parseFloat(brut.replace(",", ".")) || 0);
    await setSetting(k, String(v));
  }
}
