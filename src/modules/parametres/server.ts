/**
 * Référentiels et Paramètres → Paramètres (port des entités settings, smtp_test,
 * mail_tpl, req_circuit, ldap_test et secret_purge du traitement POST).
 */
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fmtEmail } from "@/lib/format";
import { coche, entierOuNull, sansBalises, texte } from "@/lib/formulaire";
import { couleurValide } from "@/lib/theming";
import { estVerrouille, getSetting, getSettings, setSetting } from "@/server/config-store";
import { boutonMail, GABARITS, h, rendreGabarit } from "@/server/courriels";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import { testerConnexionLdap } from "@/server/ldap";
import { envoyerMail } from "@/server/mailer";
import { dossierTeleversements } from "@/server/sauvegarde";
import { urlPublique } from "@/server/url";

export type Message = { message: string; categorie: "success" | "danger" | "warning" };
const ok = (message: string): Message => ({ message, categorie: "success" });
const ko = (message: string): Message => ({ message, categorie: "danger" });

export const SOUS_ONGLETS = {
  general: { libelle: "Général", icone: "bi-sliders", superAdmin: false },
  email: { libelle: "Envoi d'e-mails", icone: "bi-envelope", superAdmin: false },
  requests: { libelle: "Demandes de téléphone", icone: "bi-inbox", superAdmin: false },
  security: { libelle: "Sécurité (AD/LDAP)", icone: "bi-shield-lock", superAdmin: false },
  api: { libelle: "API chatIA", icone: "bi-plug", superAdmin: true },
  maintenance: { libelle: "Maintenance", icone: "bi-hdd", superAdmin: true },
} as const;
export type SousOnglet = keyof typeof SOUS_ONGLETS;

export function sousOnglet(v: string | undefined, superAdmin: boolean): SousOnglet {
  const s = (v && v in SOUS_ONGLETS ? v : "general") as SousOnglet;
  return SOUS_ONGLETS[s].superAdmin && !superAdmin ? "general" : s;
}

// ── Logo des bons ─────────────────────────────────────────────
const TYPES_LOGO: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

function typeImage(o: Uint8Array): string | null {
  const d = (...s: number[]) => s.every((b, i) => o[i] === b);
  if (d(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (d(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (d(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (d(0x52, 0x49, 0x46, 0x46) && o[8] === 0x57 && o[9] === 0x45 && o[10] === 0x42)
    return "image/webp";
  return null;
}

/** Nom du fichier du logo (dans le dossier des téléversements), ou "". */
export async function fichierLogo(): Promise<string> {
  const v = (await getSetting("pdf_logo_path", "")).trim();
  return /^pdf_logo_[0-9a-f]+\.(png|jpg|gif|webp)$/.test(v) ? v : "";
}

async function supprimerLogo(): Promise<void> {
  const ancien = await fichierLogo();
  if (ancien) await rm(path.join(dossierTeleversements(), ancien), { force: true });
  await setSetting("pdf_logo_path", "");
}

// ── Enregistrements ───────────────────────────────────────────
export async function enregistrerGeneral(form: FormData, user: CurrentUser): Promise<Message[]> {
  const messages: Message[] = [];
  for (const cle of ["sim_stock_alert", "device_stock_alert"]) {
    if (form.has(cle)) {
      await setSetting(cle, String(Math.max(0, Number.parseInt(texte(form, cle), 10) || 0)));
    }
  }
  if (form.has("ui_color_form")) {
    const c = coche(form, "ui_primary_color_enabled")
      ? couleurValide(texte(form, "ui_primary_color"))
      : "";
    await setSetting("ui_primary_color", c);
  }
  if (form.has("site_url")) {
    const url = texte(form, "site_url").replace(/\/+$/, "");
    // http(s) uniquement : la valeur finit dans des href et des liens envoyés par e-mail.
    if (url && !/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~%/-]*)?$/.test(url)) {
      messages.push(ko("URL du site ignorée : attendu http(s)://serveur[:port][/chemin]."));
    } else {
      await setSetting("site_url", url);
    }
  }
  if (coche(form, "delete_logo")) await supprimerLogo();
  const fichier = form.get("pdf_logo");
  if (fichier instanceof File && fichier.size > 0) {
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const type = typeImage(octets);
    if (fichier.size > 1024 * 1024) messages.push(ko("Logo trop volumineux (max 1 Mo)."));
    else if (!type) messages.push(ko("Format non autorisé. Utilisez PNG, JPG, GIF ou WEBP."));
    else {
      // Extension déduite du type réel, jamais du nom envoyé.
      const nom = `pdf_logo_${randomBytes(8).toString("hex")}.${TYPES_LOGO[type]}`;
      await supprimerLogo();
      await mkdir(dossierTeleversements(), { recursive: true });
      await writeFile(path.join(dossierTeleversements(), nom), octets);
      await setSetting("pdf_logo_path", nom);
    }
  }
  void user;
  if (!messages.length) messages.push(ok("Paramètres enregistrés."));
  return messages;
}

/** Serveur SMTP (super-admins) : un changement de destination sans nouveau mot de passe l'efface. */
export async function enregistrerSmtp(form: FormData, user: CurrentUser): Promise<Message[]> {
  if (!user.isSuperAdmin)
    return [ko("La configuration SMTP est réservée aux super-administrateurs.")];
  const messages: Message[] = [];
  const cfg = await getSettings();
  const nouveauMdp = estVerrouille("smtp_pass") ? "" : String(form.get("smtp_pass") ?? "");
  const deplace = ["smtp_host", "smtp_port", "smtp_user"].some(
    (k) => !estVerrouille(k) && texte(form, k) !== (cfg[k] ?? "").trim(),
  );
  let champs = ["smtp_host", "smtp_port", "smtp_user", "smtp_from", "smtp_from_name"];
  if (deplace && !nouveauMdp && estVerrouille("smtp_pass")) {
    messages.push(
      ko(
        "Serveur, port ou identifiant SMTP non modifiés : le mot de passe est imposé par MAIL_PASSWORD et ne peut pas suivre un changement de destination fait dans l'interface.",
      ),
    );
    champs = ["smtp_from", "smtp_from_name"];
  } else if (deplace && !nouveauMdp && (cfg.smtp_pass ?? "").trim()) {
    // Sinon, pointer smtp_host vers son propre serveur suffirait à recevoir le mot de passe.
    await setSetting("smtp_pass", "");
    messages.push({
      message:
        "Destination SMTP modifiée : le mot de passe enregistré a été effacé. Ressaisissez-le.",
      categorie: "warning",
    });
  }
  for (const k of champs) if (!estVerrouille(k)) await setSetting(k, texte(form, k));
  if (!estVerrouille("smtp_secure")) {
    const s = texte(form, "smtp_secure");
    await setSetting("smtp_secure", ["tls", "ssl", "none"].includes(s) ? s : "tls");
  }
  if (nouveauMdp) await setSetting("smtp_pass", nouveauMdp);
  messages.push(ok("Paramètres enregistrés."));
  return messages;
}

/** Variables fictives de chaque gabarit (e-mail de test, aperçu). */
export async function varsDemo(): Promise<
  Record<string, Record<string, string | ((c: string) => string)>>
> {
  const url = h(await urlPublique());
  const bouton = (lib: string) => (c: string) => boutonMail(url, lib, c);
  const fin = new Date(Date.now() + 15 * 86_400_000).toLocaleDateString("fr-FR", {
    timeZone: "Europe/Paris",
  });
  return {
    test: {},
    accuse: {
      numero: "DEM-0000",
      beneficiaire: "Jean EXEMPLE",
      bouton: bouton("Suivre ma demande"),
    },
    nouvelle: {
      numero: "DEM-0000",
      type: "Première attribution",
      beneficiaire: "Jean EXEMPLE",
      fonction: " (Chargé de mission)",
      email_beneficiaire: "<br>E-mail : jean.exemple@exemple.fr",
      service: "DSI",
      demandeur: "Marie DÉMO",
      email_demandeur: "marie.demo@exemple.fr",
      bouton: bouton("Qualifier la demande"),
    },
    visa: {
      validateur: " Marie DÉMO",
      rappel: "",
      numero: "DEM-0000",
      type: "Première attribution",
      beneficiaire: "Jean EXEMPLE",
      service: " — service DSI",
      etape: "D.G.A. de secteur",
      avis_precedents: `<div style="margin:12px 0;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><div style="font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;margin-bottom:6px;">💬 Avis des visas précédents</div><div style="font-size:.88rem;">✅ <strong>Direction du service</strong> — Paul DÉMO <span style="color:#64748b;">(favorable)</span><div style="margin-top:3px;padding:4px 8px;border-left:3px solid #4f46e5;background:#fff;">« Besoin confirmé : astreintes le week-end. »</div></div></div>`,
      equipement: `<div style="margin:12px 0;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><div style="font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;margin-bottom:6px;">📦 Équipement actuel de l'agent</div><div style="font-size:.88rem;">📞 06 00 00 00 00 <span style="color:#94a3b8;font-size:.78rem;">Forfait démo</span></div></div>`,
      bouton: bouton("Examiner et viser la demande"),
      lien: url,
    },
    validee: { numero: "DEM-0000", beneficiaire: "Jean EXEMPLE", lien: url },
    refusee: {
      numero: "DEM-0000",
      beneficiaire: "Jean EXEMPLE",
      etape: "D.G.A. de secteur",
      valideur: " par Paul DÉMO",
      avis: "Dotation existante suffisante.",
      lien: url,
    },
    suivi: {
      liste: `<p style="margin:.5rem 0;"><strong>DEM-0000</strong> — Jean EXEMPLE <span style="color:#666;">(🟡 En validation)</span><br><a href="${url}" style="color:#4f46e5;">${url}</a></p>`,
    },
    bon: {
      prenom: "Jean",
      type_bon: "remise",
      numero: "BR-0000",
      bouton: bouton("Signer le bon"),
      lien: url,
      expiration: `<p style="font-size:13px;color:#666;">Ce lien est valable jusqu'au <strong>${fin}</strong>.</p>`,
    },
  };
}

export async function testerSmtp(form: FormData): Promise<Message[]> {
  const a = fmtEmail(texte(form, "test_email")) ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) {
    return [ko("Renseignez une adresse e-mail de destination valide pour le test.")];
  }
  const demo = await varsDemo();
  const cles = form
    .getAll("tpl[]")
    .map(String)
    .filter((k) => k in demo);
  if (!cles.length) return [ko("Cochez au moins un e-mail à tester.")];
  let envoyes = 0;
  let erreur: string | null = null;
  for (const k of cles) {
    const [sujet, html] = await rendreGabarit(k, demo[k]);
    const r = await envoyerMail(a, `[DÉMO] ${sujet}`, html);
    if (r === true) envoyes++;
    else erreur ??= r;
  }
  if (envoyes === cles.length) {
    return [
      ok(
        `📧 ${envoyes} e-mail(s) de démonstration envoyé(s) à ${a} — vérifiez la boîte de réception (et les indésirables).`,
      ),
    ];
  }
  if (envoyes > 0)
    return [
      ko(`Envoi partiel : ${envoyes}/${cles.length} e-mails partis. Première erreur : ${erreur}`),
    ];
  return [ko(`Échec de l'envoi : ${erreur}`)];
}

/** Gabarits : un champ identique au défaut n'est pas une surcharge (suit l'application). */
export async function enregistrerGabarits(form: FormData, user: CurrentUser): Promise<Message[]> {
  for (const [cle, g] of Object.entries(GABARITS)) {
    for (const part of ["subject", "title", "body"] as const) {
      let v = String(form.get(`tpl_${part}[${cle}]`) ?? "").trim();
      if (v === g[part].trim()) v = "";
      await setSetting(`mail_tpl_${cle}_${part}`, v);
    }
    if (cle !== "test")
      await setSetting(`mail_tpl_${cle}_enabled`, coche(form, `tpl_enabled[${cle}]`) ? "1" : "0");
  }
  const c1 = couleurValide(texte(form, "banner_color"));
  const c2 = couleurValide(texte(form, "banner_color2"));
  if (c1) await setSetting("mail_banner_color", c1);
  if (c2) await setSetting("mail_banner_color2", c2);
  await setSetting("mail_banner_gradient", coche(form, "banner_gradient") ? "1" : "0");
  await logHistory("admin", 0, "Modification des gabarits d'e-mails", user.username);
  return [ok("Gabarits d'e-mails enregistrés.")];
}

export async function enregistrerDemandes(form: FormData): Promise<Message[]> {
  if (form.has("request_form")) {
    for (const k of ["request_notify_email", "request_dsi_email", "request_dgs_email"]) {
      if (form.has(k)) await setSetting(k, fmtEmail(texte(form, k)) ?? "");
    }
    for (const k of ["request_dsi_name", "request_dgs_name"])
      if (form.has(k)) await setSetting(k, texte(form, k));
    if (form.has("request_reminder_days")) {
      await setSetting(
        "request_reminder_days",
        String(Math.max(1, Number.parseInt(texte(form, "request_reminder_days"), 10) || 1)),
      );
    }
  }
  if (form.has("request_form_texts")) {
    for (const k of [
      "request_form_title",
      "request_form_intro",
      "request_form_motivation_label",
      "request_form_motifs",
      "request_form_nota",
      "request_form_success",
    ]) {
      if (!form.has(k)) continue;
      const v = sansBalises(String(form.get(k) ?? "")).trim();
      // Titre et libellé de motivation : jamais vides.
      if ((k === "request_form_title" || k === "request_form_motivation_label") && !v) continue;
      await setSetting(
        k,
        v || (k === "request_form_motifs" ? "Panne\nCasse\nPerte\nVol\nObsolescence" : ""),
      );
    }
  }
  return [ok("Paramètres enregistrés.")];
}

export async function enregistrerCircuit(form: FormData): Promise<Message[]> {
  const act = texte(form, "_action");
  const id = entierOuNull(form, "_id");
  if (act === "circuit_delete" && id) {
    await prisma.requestCircuit.deleteMany({ where: { id } });
    return [
      ok("Circuit supprimé. Les demandes déjà lancées avec ce circuit ne sont pas modifiées."),
    ];
  }
  const nom = texte(form, "circuit_name");
  const libelles = form.getAll("step_label[]").map(String);
  const noms = form.getAll("step_name[]").map(String);
  const emails = form.getAll("step_email[]").map(String);
  const etapes: { label: string; name: string; email: string }[] = [];
  let invalide = false;
  libelles.forEach((l, i) => {
    const label = sansBalises(l).trim();
    const name = sansBalises(noms[i] ?? "").trim();
    const email = (emails[i] ?? "").trim();
    if (!label && !name && !email) return;
    if (!label || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalide = true;
    etapes.push({ label, name, email });
  });
  if (!nom)
    return [ko("Donnez un nom au circuit (ex : « Circuit standard », « Direction générale »).")];
  if (invalide || !etapes.length) {
    return [
      ko(
        "Circuit invalide : chaque étape doit avoir un libellé et une adresse e-mail valide (retirez les lignes inutiles).",
      ),
    ];
  }
  const steps = JSON.stringify(etapes);
  if (id) {
    await prisma.requestCircuit.update({ where: { id }, data: { name: nom, steps } });
    return [
      ok(
        `Circuit « ${nom} » mis à jour (${etapes.length} étape(s)). Les demandes déjà lancées ne sont pas modifiées.`,
      ),
    ];
  }
  await prisma.requestCircuit.create({ data: { name: nom, steps } });
  return [
    ok(
      `Circuit « ${nom} » enregistré (${etapes.length} étape(s)) — il est maintenant proposé à la qualification des demandes.`,
    ),
  ];
}

export async function enregistrerLdap(form: FormData, user: CurrentUser): Promise<Message[]> {
  if (!user.isSuperAdmin)
    return [ko("La configuration LDAP est réservée aux super-administrateurs.")];
  // Un schéma saisi (ldap:// ou ldaps://) est retiré et fixe la case LDAPS.
  let serveur = texte(form, "ldap_server");
  let ssl = coche(form, "ldap_use_ssl");
  if (/^ldaps:\/\//i.test(serveur)) {
    serveur = serveur.slice(8);
    ssl = true;
  } else if (/^ldap:\/\//i.test(serveur)) {
    serveur = serveur.slice(7);
    ssl = false;
  }
  const valeurs: Record<string, string> = {
    ldap_enabled: coche(form, "ldap_enabled") ? "1" : "0",
    ldap_use_ssl: ssl ? "1" : "0",
    ldap_validate_cert: coche(form, "ldap_validate_cert") ? "1" : "0",
    ldap_port: String(Math.max(0, Number.parseInt(texte(form, "ldap_port"), 10) || 0)),
    ldap_server: serveur.replace(/\/+$/, "").trim(),
  };
  for (const k of [
    "ldap_ca_cert",
    "ldap_domain",
    "ldap_base_dn",
    "ldap_required_group",
    "ldap_admin_group",
    "ldap_bind_user",
  ]) {
    valeurs[k] = texte(form, k);
  }
  for (const [k, v] of Object.entries(valeurs)) if (!estVerrouille(k)) await setSetting(k, v);
  const mdp = String(form.get("ldap_bind_password") ?? "");
  if (mdp && !estVerrouille("ldap_bind_password")) await setSetting("ldap_bind_password", mdp);
  await logHistory("admin", 0, "Modification de la configuration LDAP/AD", user.username);
  return [ok("Configuration LDAP enregistrée.")];
}

export async function testerLdap(user: CurrentUser): Promise<Message[]> {
  if (!user.isSuperAdmin) return [ko("Action réservée aux super-administrateurs.")];
  const [succes, msg] = await testerConnexionLdap(await getSettings());
  return [succes ? ok(`🔌 ${msg}`) : ko(msg)];
}

const PURGEABLES: Record<string, [string, string]> = {
  smtp_pass: ["mot de passe SMTP", "MAIL_PASSWORD"],
  ldap_bind_password: ["mot de passe du compte de service AD", "LDAP_BIND_PASSWORD"],
};

/** Valeur stockée en base pour un secret (l'environnement ne l'efface pas). */
export async function secretStocke(cle: string): Promise<boolean> {
  const row = await prisma.setting.findUnique({ where: { settingKey: cle } });
  return Boolean(row?.settingValue?.trim());
}

export async function effacerSecret(form: FormData, user: CurrentUser): Promise<Message[]> {
  if (!user.isSuperAdmin) return [ko("Accès refusé — réservé aux super-administrateurs.")];
  const cle = texte(form, "setting_key");
  const def = PURGEABLES[cle];
  if (!def) return [ko("Secret inconnu.")];
  const [libelle, env] = def;
  if (!(await secretStocke(cle)))
    return [ok(`Aucune valeur stockée pour le ${libelle} — rien à effacer.`)];
  await prisma.setting.update({ where: { settingKey: cle }, data: { settingValue: "" } });
  const parEnv = Boolean(process.env[env]);
  await logHistory(
    "admin",
    0,
    `Effacement du ${libelle} stocké en base${parEnv ? ` (désormais fourni par ${env})` : ""}`,
    user.username,
  );
  return [
    ok(
      `Le ${libelle} a été effacé de la base.${parEnv ? ` Il continue d'être lu depuis la variable d'environnement ${env}.` : " L'authentification correspondante est désormais sans mot de passe."}`,
    ),
  ];
}
