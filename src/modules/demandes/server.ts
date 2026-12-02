/**
 * Demandes de téléphone (port de requestNumero, requestDefaultSteps,
 * requestSendStepEmail, requestAdvance, requestEquipmentHtml, requestMatchAgent,
 * requestOpenByEmail, requestProcessReminders, du formulaire public, du visa par lien
 * et des actions `request` du traitement POST).
 *
 * Cycle : à qualifier → en validation (visas successifs, un lien personnel par étape)
 * → validée → livrée ; refusée ou annulée à tout moment avant la validation.
 */
import { randomBytes } from "node:crypto";
import { fmtEmail, formatPhone } from "@/lib/format";
import { coche, entierOuNull, sansBalises, texte } from "@/lib/formulaire";
import { genererRemise, instantane } from "@/modules/bons/server";
import { estDoublon, type Tx } from "@/modules/parc/commun";
import { getSetting, getSettings } from "@/server/config-store";
import { boutonMail, gabaritActif, h, rendreGabarit } from "@/server/courriels";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import { journal } from "@/server/log";
import { envoyerMail } from "@/server/mailer";
import { urlPublique } from "@/server/url";

export type Demande = NonNullable<Awaited<ReturnType<typeof prisma.request.findUnique>>>;
export type Etape = NonNullable<Awaited<ReturnType<typeof prisma.requestStep.findUnique>>>;
export type EtapeCircuit = { label: string; name: string; email: string };
export type Issue = {
  vers: string;
  message?: string;
  categorie?: "success" | "danger" | "warning";
};

const STATUTS: Record<string, [string, string]> = {
  a_qualifier: ["📥 À qualifier", "badge-warning"],
  en_validation: ["⏳ En validation", "badge-info"],
  validee: ["✅ Validée", "badge-success"],
  refusee: ["⛔ Refusée", "badge-danger"],
  livree: ["📦 Livrée", "badge-success"],
  annulee: ["🚫 Annulée", "badge-muted"],
};
export const STATUTS_OUVERTS = ["a_qualifier", "en_validation", "validee"];
export const STATUTS_CLOS = ["livree", "refusee", "annulee"];

/** [libellé, classe du badge] d'un statut de demande. */
export function statutDemande(s: string): [string, string] {
  return STATUTS[s] ?? [s, "badge-muted"];
}

export function typeDemande(t: string): string {
  return t === "renouvellement" ? "Renouvellement / remplacement" : "Première attribution";
}

export const MOTIFS_DEFAUT = "Panne\nCasse\nPerte\nVol\nObsolescence";

export function motifs(brut: string | undefined): string[] {
  return (brut || MOTIFS_DEFAUT)
    .split(/\r\n|\r|\n/)
    .map((m) => m.trim())
    .filter(Boolean);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const emailValide = (e: string | null | undefined): boolean => EMAIL.test(e ?? "");

// ── Adresses ────────────────────────────────────────────────────────────────

export async function lienVisa(jeton: string): Promise<string> {
  return `${await urlPublique()}/valider/${jeton}`;
}
export async function lienSuivi(jeton: string): Promise<string> {
  return `${await urlPublique()}/demande/suivi/${jeton}`;
}
async function lienAdmin(id: number): Promise<string> {
  return `${await urlPublique()}/demandes/${id}`;
}

// ── Numérotation ────────────────────────────────────────────────────────────

/** Numéro séquentiel de l'année : DT-2026-0042. */
async function numero(tx: Tx): Promise<string> {
  const annee = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    year: "numeric",
  }).format(new Date());
  const prefixe = `DT-${annee}-`;
  const existants = await tx.request.findMany({
    where: { numero: { startsWith: prefixe } },
    select: { numero: true },
  });
  const max = existants.reduce(
    (m, r) => Math.max(m, Number.parseInt((r.numero ?? "").slice(prefixe.length), 10) || 0),
    0,
  );
  return `${prefixe}${String(max + 1).padStart(4, "0")}`;
}

// ── Référentiel ─────────────────────────────────────────────────────────────

/**
 * Rapproche un bénéficiaire d'un agent du référentiel : e-mail prioritaire, sinon nom
 * complet exact et unique (dans les deux ordres).
 */
export async function trouverAgent(email: string | null | undefined, nomComplet: string) {
  const e = (email ?? "").trim();
  if (e) {
    const a = await prisma.agent.findFirst({
      where: { archived: false, email: { equals: e, mode: "insensitive" } },
    });
    if (a) return a;
  }
  const n = nomComplet.trim().replace(/\s+/g, " ").toLocaleLowerCase("fr-FR");
  if (!n) return null;
  const mots = n.split(" ");
  const candidats = await prisma.agent.findMany({
    where: {
      archived: false,
      AND: mots.map((m) => ({
        OR: [
          { firstName: { contains: m, mode: "insensitive" as const } },
          { lastName: { contains: m, mode: "insensitive" as const } },
        ],
      })),
    },
    take: 50,
  });
  const egal = candidats.filter((a) => {
    const p = (a.firstName ?? "").trim();
    const f = (a.lastName ?? "").trim();
    return [`${p} ${f}`, `${f} ${p}`].some(
      (v) => v.replace(/\s+/g, " ").toLocaleLowerCase("fr-FR") === n,
    );
  });
  return egal.length === 1 ? egal[0] : null;
}

/**
 * Dotation actuelle d'un agent en HTML autonome (pages publiques, valideurs).
 * `compact` : version ANONYMISÉE du formulaire public, un simple comptage (nombre de
 * lignes, de matériels par type), jamais le détail (modèles, numéros, IMEI).
 */
export async function equipementHtml(agentId: number, compact = false): Promise<string> {
  const dot = await instantane(prisma as unknown as Tx, agentId);
  if (!dot.devices.length && !dot.lines.length) {
    return '<div style="font-size:.85rem;color:#64748b;font-style:italic;">Aucun équipement actuellement attribué à cet agent.</div>';
  }
  const ligne = (s: string) => `<div style="margin-bottom:.3rem;font-size:.88rem;">${s}</div>`;
  let html = "";
  if (compact) {
    const n = dot.lines.length;
    if (n) html += ligne(`📞 ${n} ligne${n > 1 ? "s" : ""} mobile${n > 1 ? "s" : ""}`);
    const parType = new Map<string, number>();
    for (const d of dot.devices) {
      const cat = d.category.trim() || "Matériel";
      parType.set(cat, (parType.get(cat) ?? 0) + 1);
    }
    for (const [cat, k] of parType) html += ligne(`📱 ${k} × ${h(cat)}`);
    return html;
  }
  for (const d of dot.devices) {
    html += ligne(
      `📱 ${h(`${d.brand} ${d.name}`.trim())} <span style="color:#94a3b8;font-size:.78rem;">IMEI ${h(d.imei)}</span>`,
    );
  }
  for (const l of dot.lines) {
    let tags = "";
    if (l.esim)
      tags +=
        ' <span style="background:#ede9fe;color:#6d28d9;padding:0 4px;border-radius:3px;font-size:.72rem;">eSIM</span>';
    if (l.personal_device)
      tags += ' <span style="color:#94a3b8;font-size:.78rem;">(appareil personnel)</span>';
    html += ligne(
      `📞 ${h(formatPhone(l.phone_number))}${tags} <span style="color:#94a3b8;font-size:.78rem;">${h(l.plan_name)}</span>`,
    );
  }
  return html;
}

/** Demandes non closes liées à une adresse (demandeur ou bénéficiaire). */
export async function demandesOuvertes(email: string | null | undefined) {
  const e = fmtEmail(email);
  if (!e || !emailValide(e)) return [];
  return prisma.request.findMany({
    where: {
      status: { in: STATUTS_OUVERTS },
      OR: [
        { requesterEmail: { equals: e, mode: "insensitive" } },
        { agentEmail: { equals: e, mode: "insensitive" } },
      ],
    },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Envoi des liens de suivi par e-mail : les détails ne s'affichent JAMAIS à l'écran,
 * ils partent dans la boîte saisie (ce qui prouve qu'on la possède). Au plus un envoi
 * toutes les 5 minutes par adresse.
 */
export async function envoyerLiensSuivi(email: string | null | undefined): Promise<void> {
  const e = fmtEmail(email);
  if (!e || !emailValide(e)) return;
  const recent = await prisma.historyLog.count({
    where: {
      entityType: "req_links",
      actionDesc: e,
      actionDate: { gt: new Date(Date.now() - 5 * 60_000) },
    },
  });
  if (recent) return;
  const lignes = await demandesOuvertes(e);
  if (!lignes.length) return;
  let liste = "";
  for (const r of lignes) {
    const url = await lienSuivi(r.trackToken ?? "");
    liste += `<p style="margin:.5rem 0;"><strong>${h(r.numero)}</strong> — ${h(r.agentName)} <span style="color:#666;">(${h(statutDemande(r.status)[0])})</span><br><a href="${h(url)}">${h(url)}</a></p>`;
  }
  if (await gabaritActif("suivi")) {
    const [sujet, html] = await rendreGabarit("suivi", { liste });
    await envoyerMail(e, sujet, html);
  }
  await logHistory("req_links", 0, e, "Formulaire public");
}

// ── Circuit ────────────────────────────────────────────────────────────────

/**
 * Circuit par défaut : les 4 visas du formulaire papier. Chef de service et DGA viennent
 * du référentiel des services ; DSI et DGS des paramètres.
 */
export async function etapesParDefaut(serviceId: number | null): Promise<EtapeCircuit[]> {
  const svc = serviceId ? await prisma.service.findUnique({ where: { id: serviceId } }) : null;
  const cfg = await getSettings();
  const t = (v: string | null | undefined) => (v ?? "").trim();
  return [
    { label: "Direction du service", name: t(svc?.chefName), email: t(svc?.chefEmail) },
    { label: "D.S.I.", name: t(cfg.request_dsi_name), email: t(cfg.request_dsi_email) },
    { label: "D.G.A. de secteur", name: t(svc?.dgaName), email: t(svc?.dgaEmail) },
    { label: "D.G.S.", name: t(cfg.request_dgs_name), email: t(cfg.request_dgs_email) },
  ];
}

/** Étapes saisies dans un formulaire (step_label[] / step_name[] / step_email[]) ; null si invalide. */
export function etapesDuFormulaire(form: FormData): EtapeCircuit[] | null {
  const libelles = form.getAll("step_label[]").map(String);
  const noms = form.getAll("step_name[]").map(String);
  const emails = form.getAll("step_email[]").map(String);
  const etapes: EtapeCircuit[] = [];
  for (let i = 0; i < libelles.length; i++) {
    const label = sansBalises(libelles[i]).trim();
    const name = sansBalises(noms[i] ?? "").trim();
    const email = (emails[i] ?? "").trim();
    if (!label && !name && !email) continue; // ligne vide : ignorée
    if (!label || !emailValide(email)) return null;
    etapes.push({ label, name, email });
  }
  return etapes.length ? etapes : null;
}

const BLOC_MAIL =
  'style="margin:12px 0;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"';
const TITRE_MAIL =
  '<div style="font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;margin-bottom:6px;">';

/** Équipement actuel du bénéficiaire (et de l'agent remplacé) pour l'e-mail de visa. */
async function equipementMail(req: Demande): Promise<string> {
  let html = `<div ${BLOC_MAIL}>${TITRE_MAIL}📦 Équipement actuel de l'agent</div>${
    req.agentId
      ? await equipementHtml(req.agentId)
      : '<div style="font-size:.85rem;color:#64748b;font-style:italic;">Agent non rattaché au référentiel : équipement actuel inconnu.</div>'
  }</div>`;
  const remplace = req.replaceAgent
    ? await trouverAgent(req.replacedAgentEmail, req.replacedAgentName ?? "")
    : null;
  if (remplace) {
    const nom = `${remplace.firstName ?? ""} ${remplace.lastName ?? ""}`.trim();
    html += `<div ${BLOC_MAIL}>${TITRE_MAIL}♻️ Équipement de l'agent remplacé (${h(nom)})</div>${await equipementHtml(remplace.id)}</div>`;
  }
  return html;
}

/** Visas déjà rendus et leurs avis motivés, pour l'e-mail de visa (vide s'il n'y en a pas). */
export function avisPrecedentsMail(etapes: Etape[]): string {
  if (!etapes.length) return "";
  const lignes = etapes.map((s) => {
    const favorable = s.decision === "approuve";
    const avis = s.avis
      ? `<div style="margin-top:3px;padding:4px 8px;border-left:3px solid #4f46e5;background:#fff;white-space:pre-line;">« ${h(s.avis)} »</div>`
      : '<div style="color:#64748b;font-style:italic;">Aucun avis rédigé.</div>';
    return `<div style="margin-bottom:8px;font-size:.88rem;">${favorable ? "✅" : "⛔"} <strong>${h(s.label)}</strong>${s.validatorName ? ` — ${h(s.validatorName)}` : ""} <span style="color:#64748b;">(${favorable ? "favorable" : "défavorable"})</span>${avis}</div>`;
  });
  return `<div ${BLOC_MAIL}>${TITRE_MAIL}💬 Avis des visas précédents</div>${lignes.join("")}</div>`;
}

/** Envoi (ou relance) de l'e-mail de visa au valideur d'une étape : true ou un message. */
export async function envoyerEtape(
  req: Demande,
  etape: Etape,
  rappel = false,
): Promise<true | string> {
  if (!etape.validatorEmail) return `Aucune adresse e-mail pour l'étape « ${etape.label} ».`;
  if (!(await gabaritActif("visa"))) {
    return "L'envoi des e-mails « Visa requis » est désactivé (Paramètres → Envoi d'e-mails).";
  }
  const url = await lienVisa(etape.token ?? "");
  const [equipement, precedents] = await Promise.all([
    equipementMail(req),
    prisma.requestStep.findMany({
      where: { requestId: req.id, ordre: { lt: etape.ordre }, decision: { not: null } },
      orderBy: { ordre: "asc" },
    }),
  ]);
  const [sujet, html] = await rendreGabarit("visa", {
    equipement,
    avis_precedents: avisPrecedentsMail(precedents),
    validateur: etape.validatorName ? ` ${h(etape.validatorName)}` : "",
    rappel: rappel
      ? '<p style="color:#c2410c;"><strong>Rappel :</strong> cette demande attend votre avis depuis plusieurs jours.</p>'
      : "",
    numero: h(req.numero),
    type: h(typeDemande(req.type)),
    beneficiaire: h(req.agentName),
    service: req.serviceName ? ` — service ${h(req.serviceName)}` : "",
    etape: h(etape.label),
    bouton: (c) => boutonMail(url, "Examiner et viser la demande", c),
    lien: h(url),
  });
  const res = await envoyerMail(etape.validatorEmail, (rappel ? "Rappel — " : "") + sujet, html);
  if (res === true) {
    await prisma.requestStep.update({
      where: { id: etape.id },
      data: rappel ? { remindedAt: new Date() } : { notifiedAt: new Date() },
    });
  }
  return res;
}

/**
 * Fait avancer le circuit : notifie l'étape suivante en attente, ou clôt la demande en
 * « validée » quand tous les visas sont posés (seule la boîte DSI est alors notifiée).
 */
export async function avancer(reqId: number): Promise<void> {
  const req = await prisma.request.findUnique({ where: { id: reqId } });
  if (!req) return;
  const suivante = await prisma.requestStep.findFirst({
    where: { requestId: reqId, decision: null },
    orderBy: { ordre: "asc" },
  });
  if (suivante) {
    await prisma.request.update({
      where: { id: reqId },
      data: { status: "en_validation", currentStep: suivante.ordre },
    });
    // Sans trace, un « mail jamais reçu » serait indiagnosticable.
    const res = await envoyerEtape(req, suivante);
    if (res !== true) {
      await logHistory(
        "request",
        reqId,
        `⚠️ E-mail de visa « ${suivante.label} » non envoyé : ${res}`,
        "Système",
        req.agentId,
      );
    }
    return;
  }
  await prisma.request.update({
    where: { id: reqId },
    data: { status: "validee", currentStep: 0, closedAt: new Date() },
  });
  await logHistory(
    "request",
    reqId,
    `✅ Demande ${req.numero} validée — circuit de visas complet`,
    "Système",
    req.agentId,
  );
  const notif = (await getSetting("request_notify_email", "")).trim();
  if (notif && (await gabaritActif("validee"))) {
    const [sujet, html] = await rendreGabarit("validee", {
      numero: h(req.numero),
      beneficiaire: h(req.agentName),
      lien: h(await lienAdmin(reqId)),
    });
    await envoyerMail(notif, sujet, html);
  }
}

// ── Formulaire public ───────────────────────────────────────────────────────

export type ValeursDemande = Record<string, string>;
/** Saisie refusée par le serveur, rendue au formulaire (cookie lisible, 2 minutes). */
export const COOKIE_SAISIE = "simcity_demande_saisie";
export type DepotDemande =
  | { ok: true; numero: string; suivi: string }
  | { ok: false; erreur: string; valeurs: ValeursDemande }
  | { ok: false; robot: true };

const CHAMPS = [
  "requester_name",
  "requester_email",
  "service_id",
  "agent_first_name",
  "agent_last_name",
  "agent_fonction",
  "agent_email",
  "replace_agent",
  "replaced_agent_name",
  "replaced_agent_email",
  "replace_device",
  "replace_motif",
  "motivation",
];

/** Dépôt d'une demande depuis le formulaire public. */
export async function deposer(form: FormData): Promise<DepotDemande> {
  // Pot de miel anti-robots : ce champ caché doit rester vide.
  if (texte(form, "website") !== "") return { ok: false, robot: true };
  const valeurs: ValeursDemande = {};
  for (const c of CHAMPS) valeurs[c] = String(form.get(c) ?? "").slice(0, 4000);
  const echec = (erreur: string): DepotDemande => ({ ok: false, erreur, valeurs });

  const prenom = texte(form, "agent_first_name");
  const nom = texte(form, "agent_last_name");
  const nomAgent = `${prenom} ${nom}`.trim();
  const emailAgent = fmtEmail(texte(form, "agent_email"));
  const fonction = texte(form, "agent_fonction");
  const demandeur = texte(form, "requester_name");
  const emailDemandeur = fmtEmail(texte(form, "requester_email"));
  const serviceId = entierOuNull(form, "service_id");
  const remplAgent = coche(form, "replace_agent");
  const remplNom = remplAgent ? texte(form, "replaced_agent_name") : "";
  let remplEmail = remplAgent ? fmtEmail(texte(form, "replaced_agent_email")) : null;
  if (remplEmail && !emailValide(remplEmail)) remplEmail = null;
  const remplMateriel = coche(form, "replace_device");
  const motifsOk = motifs(await getSetting("request_form_motifs", MOTIFS_DEFAUT));
  const motifSaisi = String(form.get("replace_motif") ?? "");
  const motif = remplMateriel && motifsOk.includes(motifSaisi) ? motifSaisi : null;
  const motivation = texte(form, "motivation");
  const svc = serviceId ? await prisma.service.findUnique({ where: { id: serviceId } }) : null;

  if (nom === "" || !svc || motivation === "") {
    return echec(
      "Veuillez remplir tous les champs obligatoires (nom du bénéficiaire, service et motivation).",
    );
  }
  if (demandeur === "") return echec("Indiquez vos prénom et nom (demandeur).");
  if (!emailValide(emailDemandeur)) {
    return echec("Indiquez votre adresse e-mail (demandeur) pour recevoir l'accusé de réception.");
  }
  if (emailAgent !== null && !emailValide(emailAgent)) {
    return echec("L'adresse e-mail du bénéficiaire n'est pas valide.");
  }
  if (remplMateriel && !motif) {
    return echec("Précisez le motif du remplacement du téléphone existant.");
  }

  // Rapprochement avec le référentiel ; sinon la DSI liera à la main.
  const agent = await trouverAgent(emailAgent, nomAgent);
  const type = remplMateriel ? "renouvellement" : "attribution";
  const suivi = randomBytes(32).toString("hex");
  let req: Demande | null = null;
  // Numéro MAX+1 sans verrou : on réessaie sur collision (comme les bons).
  for (let essai = 0; !req; essai++) {
    try {
      req = await prisma.$transaction(async (tx) =>
        tx.request.create({
          data: {
            numero: await numero(tx),
            type,
            agentId: agent?.id ?? null,
            agentName: nomAgent.slice(0, 200),
            agentFonction: fonction.slice(0, 150) || null,
            agentEmail: emailAgent?.slice(0, 150) ?? null,
            serviceId: svc.id,
            serviceName: svc.name,
            replaceAgent: remplAgent,
            replacedAgentName: remplNom.slice(0, 200) || null,
            replacedAgentEmail: remplEmail?.slice(0, 150) ?? null,
            replaceDevice: remplMateriel,
            replaceMotif: motif,
            motivation,
            requesterName: demandeur.slice(0, 200),
            requesterEmail: (emailDemandeur as string).slice(0, 150),
            trackToken: suivi,
          },
        }),
      );
    } catch (e) {
      if (!estDoublon(e) || essai >= 5) throw e;
    }
  }
  const num = req.numero ?? "";
  await logHistory(
    "request",
    req.id,
    `📥 Demande ${num} déposée pour ${nomAgent}`,
    "Formulaire public",
    agent?.id ?? null,
  );

  // Deux e-mails (échec silencieux : la demande vit dans l'application même sans SMTP).
  try {
    const notif = (await getSetting("request_notify_email", "")).trim();
    if (notif && (await gabaritActif("nouvelle"))) {
      const adm = await lienAdmin(req.id);
      const [sujet, html] = await rendreGabarit("nouvelle", {
        numero: h(num),
        type: h(typeDemande(type)),
        beneficiaire: h(nomAgent),
        fonction: fonction ? ` (${h(fonction)})` : "",
        email_beneficiaire: emailAgent ? `<br>E-mail : ${h(emailAgent)}` : "",
        service: h(svc.name),
        demandeur: h(demandeur),
        email_demandeur: h(emailDemandeur),
        bouton: (c) => boutonMail(adm, "Qualifier la demande", c),
      });
      await envoyerMail(notif, sujet, html);
    }
    if (await gabaritActif("accuse")) {
      const url = await lienSuivi(suivi);
      const [sujet, html] = await rendreGabarit("accuse", {
        numero: h(num),
        beneficiaire: h(nomAgent),
        bouton: (c) => boutonMail(url, "Suivre ma demande", c),
      });
      await envoyerMail(emailDemandeur as string, sujet, html);
    }
  } catch (e) {
    journal.avert("demandes", "E-mails de dépôt non envoyés", { numero: num, erreur: e });
  }
  return { ok: true, numero: num, suivi };
}

// ── Visa d'un valideur (lien magique) ───────────────────────────────────────

/** L'étape attend-elle le visa de son valideur ? */
export function etapeActive(etape: Etape | null, req: Demande | null): boolean {
  return Boolean(
    etape &&
      req &&
      req.status === "en_validation" &&
      req.currentStep === etape.ordre &&
      etape.decision === null &&
      (!etape.expiresAt || etape.expiresAt >= new Date()),
  );
}

/**
 * Pose un visa. L'étape est verrouillée et revérifiée dans la transaction : elle ne se
 * vise qu'une fois. Retourne un message d'erreur de saisie, ou null.
 */
export async function viser(
  jeton: string,
  decision: "approuve" | "refuse",
  nomSaisi: string,
  avis: string,
  ip: string,
): Promise<string | null> {
  if (decision === "refuse" && avis === "") {
    return "Un avis motivé est obligatoire pour refuser la demande.";
  }
  const pose = await prisma.$transaction(async (tx) => {
    const verrou = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM request_steps WHERE token = ${jeton} AND decision IS NULL FOR UPDATE`;
    if (!verrou.length) return null;
    const etape = await tx.requestStep.findUnique({ where: { id: verrou[0].id } });
    const req = etape ? await tx.request.findUnique({ where: { id: etape.requestId } }) : null;
    if (!etape || !req || !etapeActive(etape, req)) return null;
    const nom = (nomSaisi || etape.validatorName || "").slice(0, 200);
    await tx.requestStep.update({
      where: { id: etape.id },
      data: { decision, avis: avis || null, validatorName: nom || null, decidedAt: new Date(), ip },
    });
    await tx.historyLog.create({
      data: {
        entityType: "request",
        entityId: req.id,
        agentId: req.agentId,
        author: (nom || "Valideur").slice(0, 100),
        actionDesc: `${decision === "approuve" ? "✅" : "⛔"} Visa « ${etape.label} » ${decision === "approuve" ? "favorable" : "défavorable"} — demande ${req.numero}`,
      },
    });
    if (decision === "refuse") {
      await tx.request.update({
        where: { id: req.id },
        data: {
          status: "refusee",
          currentStep: 0,
          closedAt: new Date(),
          refusalReason: `Refus au visa « ${etape.label} »${nom ? ` (${nom})` : ""}`.slice(0, 255),
        },
      });
    }
    return { etape, req, nom };
  });
  if (!pose) return null; // double soumission : la page réaffiche l'état réel
  if (decision === "approuve") {
    await avancer(pose.req.id);
    return null;
  }
  // Le demandeur n'est pas notifié à chaque étape : il suit via son lien.
  const notif = (await getSetting("request_notify_email", "")).trim();
  if (notif && (await gabaritActif("refusee"))) {
    const [sujet, html] = await rendreGabarit("refusee", {
      numero: h(pose.req.numero),
      beneficiaire: h(pose.req.agentName),
      etape: h(pose.etape.label),
      valideur: pose.nom ? ` par ${h(pose.nom)}` : "",
      avis: h(avis),
      lien: h(await lienAdmin(pose.req.id)),
    });
    await envoyerMail(notif, sujet, html);
  }
  return null;
}

// ── Actions de la DSI ───────────────────────────────────────────────────────

export async function traiterDemande(form: FormData, user: CurrentUser): Promise<Issue> {
  const act = texte(form, "_action");
  const id = entierOuNull(form, "request_id") ?? 0;
  const req = id ? await prisma.request.findUnique({ where: { id } }) : null;
  if (!req) return { vers: "/demandes", message: "Demande introuvable.", categorie: "danger" };
  const vers = `/demandes/${id}`;
  const ok = (message: string): Issue => ({ vers, message, categorie: "success" });
  const ko = (message: string): Issue => ({ vers, message, categorie: "danger" });
  const trace = (desc: string, agentId: number | null = req.agentId) =>
    logHistory("request", id, desc, user.username, agentId);
  const ouverte = req.status === "a_qualifier" || req.status === "en_validation";

  switch (act) {
    case "link_agent": {
      const aid = entierOuNull(form, "agent_id");
      const agent = aid ? await prisma.agent.findUnique({ where: { id: aid } }) : null;
      if (aid && !agent) return ko("Agent introuvable.");
      await prisma.request.update({ where: { id }, data: { agentId: agent?.id ?? null } });
      if (agent) {
        const nom = `${agent.firstName ?? ""} ${agent.lastName ?? ""}`.trim();
        await trace(`🔗 Demande ${req.numero} liée à la fiche de ${nom}`, agent.id);
        return ok(
          "Agent du référentiel lié à la demande — sa dotation actuelle est maintenant visible des valideurs.",
        );
      }
      await trace(`Demande ${req.numero} déliée du référentiel`, null);
      return ok("Agent délié.");
    }
    case "launch": {
      if (req.status !== "a_qualifier") return ko("Cette demande a déjà été lancée ou close.");
      const etapes = etapesDuFormulaire(form);
      if (!etapes) {
        return ko(
          "Circuit invalide : chaque étape doit avoir un libellé et une adresse e-mail valide (retirez les lignes inutiles).",
        );
      }
      const expire = new Date(Date.now() + 120 * 86_400_000);
      const lance = await prisma.$transaction(async (tx) => {
        const n = await tx.request.updateMany({
          where: { id, status: "a_qualifier" },
          data: { status: "en_validation", currentStep: 1, launchedAt: new Date() },
        });
        if (!n.count) return false;
        await tx.requestStep.deleteMany({ where: { requestId: id } });
        await tx.requestStep.createMany({
          data: etapes.map((e, i) => ({
            requestId: id,
            ordre: i + 1,
            label: e.label.slice(0, 100),
            validatorName: e.name.slice(0, 200) || null,
            validatorEmail: e.email.slice(0, 150),
            token: randomBytes(32).toString("hex"),
            expiresAt: expire,
          })),
        });
        return true;
      });
      if (!lance) return ko("Cette demande a déjà été lancée ou close.");
      await trace(
        `🚀 Circuit de validation lancé (${etapes.length} étape(s)) — demande ${req.numero}`,
      );
      const premiere = await prisma.requestStep.findFirst({ where: { requestId: id, ordre: 1 } });
      const frais = await prisma.request.findUnique({ where: { id } });
      const res = premiere && frais ? await envoyerEtape(frais, premiere) : "Étape introuvable.";
      return res === true
        ? ok(`Circuit lancé — e-mail envoyé au premier valideur (${etapes[0].email}).`)
        : ko(
            `Circuit lancé, mais l'e-mail au premier valideur n'a pas pu partir : ${res} — corrigez puis utilisez « Relancer le valideur en cours ».`,
          );
    }
    case "resend": {
      if (req.status !== "en_validation")
        return ko("Cette demande n'est pas en cours de validation.");
      const etape = await prisma.requestStep.findFirst({
        where: { requestId: id, ordre: req.currentStep },
      });
      const res = etape ? await envoyerEtape(req, etape) : "Étape courante introuvable.";
      return res === true
        ? ok(`E-mail renvoyé à ${etape?.validatorEmail}.`)
        : ko(`Échec de l'envoi : ${res}`);
    }
    case "refuse": {
      if (!ouverte) return ko("Cette demande est déjà close.");
      const motif = texte(form, "reason") || "Refus DSI";
      await prisma.request.update({
        where: { id },
        data: {
          status: "refusee",
          currentStep: 0,
          closedAt: new Date(),
          refusalReason: `Refus DSI : ${motif}`.slice(0, 255),
        },
      });
      await trace(`⛔ Demande ${req.numero} refusée par la DSI — ${motif}`);
      return ok("Demande refusée. Le demandeur peut consulter le motif via son lien de suivi.");
    }
    case "cancel": {
      if (!ouverte) return ko("Cette demande est déjà close.");
      await prisma.request.update({
        where: { id },
        data: { status: "annulee", currentStep: 0, closedAt: new Date() },
      });
      await trace(`🚫 Demande ${req.numero} annulée par la DSI`);
      return ok("Demande annulée.");
    }
    case "generate_bon": {
      if (req.status !== "validee") {
        return ko("Le bon de remise se génère une fois la demande validée.");
      }
      if (!req.agentId) return ko("Liez d'abord la demande à un agent du référentiel.");
      const r = await genererRemise(req.agentId, null, user);
      const bonId = Number.parseInt(/bon_id=(\d+)/.exec(r.vers)?.[1] ?? "", 10);
      if (r.categorie === "danger" || !bonId) {
        return ko(
          r.message ??
            "Aucun équipement attribué à cet agent — attribuez d'abord un matériel et/ou une ligne (fiche agent), puis générez le bon.",
        );
      }
      const bon = await prisma.bon.findUnique({ where: { id: bonId } });
      await prisma.request.update({ where: { id }, data: { bonId } });
      await trace(`📄 Bon de remise ${bon?.numero} lié à la demande ${req.numero}`);
      return { vers: r.vers, message: r.message, categorie: r.categorie };
    }
    case "deliver": {
      if (req.status !== "validee")
        return ko("Seule une demande validée peut être marquée livrée.");
      await prisma.request.update({
        where: { id },
        data: { status: "livree", deliveredAt: new Date() },
      });
      await trace(`📦 Demande ${req.numero} marquée livrée`);
      return ok("Demande marquée comme livrée.");
    }
    default:
      return ko("Action inconnue.");
  }
}

// ── Relances (tâche planifiée) ──────────────────────────────────────────────

/**
 * Relance le valideur de l'étape courante resté sans réponse depuis N jours
 * (request_reminder_days), N jours après la notification ou la relance précédente.
 */
export async function relancerValideurs(): Promise<{ envoyees: number; echecs: number }> {
  const jours = Math.max(
    1,
    Number.parseInt(await getSetting("request_reminder_days", "5"), 10) || 5,
  );
  const limite = new Date(Date.now() - jours * 86_400_000);
  const etapes = await prisma.requestStep.findMany({
    where: {
      decision: null,
      notifiedAt: { not: null },
      request: { status: "en_validation" },
      OR: [{ remindedAt: null, notifiedAt: { lt: limite } }, { remindedAt: { lt: limite } }],
    },
    include: { request: true },
  });
  let envoyees = 0;
  let echecs = 0;
  for (const e of etapes) {
    if (e.ordre !== e.request.currentStep) continue;
    const res = await envoyerEtape(e.request, e, true);
    if (res === true) envoyees++;
    else {
      echecs++;
      journal.avert("demandes", "Relance de valideur non envoyée", {
        numero: e.request.numero,
        erreur: res,
      });
    }
  }
  return { envoyees, echecs };
}
