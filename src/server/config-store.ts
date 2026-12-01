/**
 * Réglages de l'application (table `settings`), port de getSetting() et des
 * réglages par défaut de schema.php.
 *
 * - Une variable d'environnement LDAP_* / MAIL_* PRIME sur la valeur stockée et
 *   verrouille le champ dans l'interface (ldap_env_locked / smtp_env_locked).
 * - Les secrets (mot de passe SMTP, compte de service AD) sont chiffrés en base
 *   (AES-256-GCM, cf. server/secret-crypto.ts) — ils étaient en clair en PHP.
 * - Les clés dynamiques (mail_tpl_<modèle>_*, ui_primary_color, mail_banner_*)
 *   n'ont pas de défaut semé : getSetting(clé, défaut) s'en charge.
 */
import { prisma } from "@/server/db";
import { decryptSecret, encryptSecret } from "@/server/secret-crypto";

/** Variables d'environnement (process.env, ou un jeu fourni par les tests). */
type Env = Record<string, string | undefined>;

export type DefReglage = {
  cle: string;
  defaut: string;
  libelle: string;
  /** Variable d'environnement qui prime et verrouille le champ. */
  env?: string;
  /** Valeur chiffrée en base. */
  secret?: boolean;
};

export const REGLAGES: readonly DefReglage[] = [
  {
    cle: "sim_stock_alert",
    defaut: "5",
    libelle: "Seuil d'alerte Stock SIM (cartes SIM disponibles)",
  },
  {
    cle: "device_stock_alert",
    defaut: "3",
    libelle: "Seuil d'alerte Stock Smartphones (matériels disponibles)",
  },
  { cle: "pdf_logo_path", defaut: "", libelle: "Logo affiché sur les bons de remise PDF" },
  { cle: "site_url", defaut: "", libelle: "URL publique du site (base des QR codes de signature)" },
  // ── SMTP ──
  {
    cle: "smtp_host",
    defaut: "",
    libelle: "Serveur SMTP (envoi des liens de signature)",
    env: "MAIL_SERVER",
  },
  { cle: "smtp_port", defaut: "587", libelle: "Port SMTP", env: "MAIL_PORT" },
  {
    cle: "smtp_secure",
    defaut: "tls",
    libelle: "Chiffrement SMTP (tls, ssl ou none)",
    env: "MAIL_SECURE",
  },
  { cle: "smtp_user", defaut: "", libelle: "Identifiant SMTP", env: "MAIL_USERNAME" },
  {
    cle: "smtp_pass",
    defaut: "",
    libelle: "Mot de passe SMTP",
    env: "MAIL_PASSWORD",
    secret: true,
  },
  {
    cle: "smtp_from",
    defaut: "",
    libelle: "Adresse e-mail expéditrice",
    env: "MAIL_DEFAULT_SENDER",
  },
  {
    cle: "smtp_from_name",
    defaut: "SimCity — DSI",
    libelle: "Nom de l'expéditeur",
    env: "MAIL_FROM_NAME",
  },
  // ── Demandes de téléphone ──
  {
    cle: "request_notify_email",
    defaut: "",
    libelle: "Adresse notifiée à chaque nouvelle demande de téléphone",
  },
  {
    cle: "request_reminder_days",
    defaut: "5",
    libelle: "Relance automatique des valideurs après N jours sans réponse",
  },
  { cle: "request_dsi_name", defaut: "", libelle: "Visa D.S.I. — nom du valideur par défaut" },
  { cle: "request_dsi_email", defaut: "", libelle: "Visa D.S.I. — e-mail du valideur par défaut" },
  { cle: "request_dgs_name", defaut: "", libelle: "Visa D.G.S. — nom du valideur par défaut" },
  { cle: "request_dgs_email", defaut: "", libelle: "Visa D.G.S. — e-mail du valideur par défaut" },
  {
    cle: "request_form_title",
    defaut: "Demande de téléphone portable",
    libelle: "Formulaire public — titre",
  },
  {
    cle: "request_form_intro",
    defaut:
      "Attribution ou renouvellement — la demande suivra le circuit de validation habituel (Direction du service, D.S.I., D.G.A., D.G.S.).",
    libelle: "Formulaire public — texte d'introduction",
  },
  {
    cle: "request_form_motivation_label",
    defaut: "Motivation du besoin (astreinte, types de déplacement, fréquence d'utilisation…)",
    libelle: "Formulaire public — libellé du champ motivation",
  },
  {
    cle: "request_form_motifs",
    defaut: "Panne\nCasse\nPerte\nVol\nObsolescence",
    libelle: "Formulaire public — motifs de remplacement (un par ligne)",
  },
  {
    cle: "request_form_nota",
    defaut:
      "Nous vous rappelons que l'attribution d'un téléphone portable relève des avantages en nature susceptibles de demande de justificatif par la Chambre Régionale des Comptes. Il vous appartient de bien évaluer le besoin et d'en contrôler l'usage.",
    libelle: "Formulaire public — nota affiché sous le formulaire",
  },
  {
    cle: "request_form_success",
    defaut:
      "Votre demande a bien été transmise à la DSI. Un accusé de réception vous a été envoyé par e-mail ; vous pourrez suivre son avancement via le lien ci-dessous.",
    libelle: "Formulaire public — message de confirmation",
  },
  // ── LDAP / Active Directory ──
  {
    cle: "ldap_enabled",
    defaut: "0",
    libelle: "Authentification Active Directory activée (0/1)",
    env: "LDAP_ENABLED",
  },
  {
    cle: "ldap_server",
    defaut: "",
    libelle: "Serveur LDAP (FQDN, ldap:// ou ldaps://)",
    env: "LDAP_SERVER",
  },
  {
    cle: "ldap_port",
    defaut: "0",
    libelle: "Port LDAP (0 = auto : 389, ou 636 en LDAPS)",
    env: "LDAP_PORT",
  },
  {
    cle: "ldap_use_ssl",
    defaut: "1",
    libelle: "LDAPS — connexion chiffrée TLS (0/1)",
    env: "LDAP_USE_SSL",
  },
  {
    cle: "ldap_validate_cert",
    defaut: "1",
    libelle: "Validation du certificat serveur en LDAPS (0/1)",
    env: "LDAP_VALIDATE_CERT",
  },
  {
    cle: "ldap_ca_cert",
    defaut: "",
    libelle: "Fichier ou dossier CA (PEM / DER) ; vide = /certs",
    env: "LDAP_CA_CERT",
  },
  {
    cle: "ldap_domain",
    defaut: "",
    libelle: "Domaine AD — bind UPN utilisateur@domaine",
    env: "LDAP_DOMAIN",
  },
  {
    cle: "ldap_base_dn",
    defaut: "",
    libelle: "Base DN (ex : DC=exemple,DC=lan)",
    env: "LDAP_BASE_DN",
  },
  {
    cle: "ldap_required_group",
    defaut: "",
    libelle: "Groupe AD requis (DN ou nom) — fortement conseillé",
    env: "LDAP_REQUIRED_GROUP",
  },
  {
    cle: "ldap_admin_group",
    defaut: "",
    libelle: "Groupe AD des super-administrateurs (DN ou nom) — droits pilotés depuis l'AD",
    env: "LDAP_ADMIN_GROUP",
  },
  {
    cle: "ldap_bind_user",
    defaut: "",
    libelle: "Compte de service (bouton Tester la connexion)",
    env: "LDAP_BIND_USER",
  },
  {
    cle: "ldap_bind_password",
    defaut: "",
    libelle: "Mot de passe du compte de service",
    env: "LDAP_BIND_PASSWORD",
    secret: true,
  },
  // ── Facturation : seuils d'alerte ──
  {
    cle: "inv_alert_var_pct",
    defaut: "50",
    libelle: "Facturation — variation de consommation signalée au-delà de N % vs moyenne 3 mois",
  },
  {
    cle: "inv_alert_var_min_eur",
    defaut: "1",
    libelle: "Facturation — impact minimal en € HT pour signaler une variation",
  },
  {
    cle: "inv_alert_zero_months",
    defaut: "2",
    libelle: "Facturation — mois consécutifs sans consommation avant alerte",
  },
  {
    cle: "inv_alert_hf_eur",
    defaut: "5",
    libelle: "Facturation — hors-forfait signalé au-delà de N € HT par mois",
  },
  {
    cle: "inv_alert_intl_eur",
    defaut: "1",
    libelle: "Facturation — international signalé au-delà de N € HT par mois",
  },
  {
    cle: "inv_alert_surtaxe_eur",
    defaut: "1",
    libelle: "Facturation — numéros surtaxés signalés au-delà de N € HT par mois",
  },
  {
    cle: "inv_alert_remise_pct",
    defaut: "90",
    libelle: "Facturation — remise marché attendue (%) : en dessous, la ligne est signalée",
  },
  // ── API chatIA (SIMCITY_API_SETTINGS) ──
  {
    cle: "api_chatia_enabled",
    defaut: "0",
    libelle: "API chatIA — accès en lecture seule activé (0/1)",
  },
  {
    cle: "api_chatia_key_hash",
    defaut: "",
    libelle: "API chatIA — empreinte SHA-256 de la clé (la clé n'est jamais stockée)",
  },
  {
    cle: "api_chatia_key_hint",
    defaut: "",
    libelle: "API chatIA — 4 derniers caractères de la clé (repère)",
  },
  { cle: "api_chatia_key_date", defaut: "", libelle: "API chatIA — date de génération de la clé" },
  { cle: "api_chatia_key_by", defaut: "", libelle: "API chatIA — compte qui a généré la clé" },
  {
    cle: "api_chatia_rate",
    defaut: "120",
    libelle: "API chatIA — appels maximum par minute et par adresse",
  },
  {
    cle: "api_chatia_ip_allow",
    defaut: "",
    libelle: "API chatIA — adresses autorisées (IP ou CIDR, vide = toutes)",
  },
  {
    cle: "api_chatia_identifiers",
    defaut: "1",
    libelle: "API chatIA — transmettre ICCID, IMEI, n° de série et d'inventaire (0/1)",
  },
  {
    cle: "api_chatia_last_call",
    defaut: "",
    libelle: "API chatIA — dernier appel accepté (date|adresse|ressource)",
  },
];

const PAR_CLE = new Map(REGLAGES.map((r) => [r.cle, r]));

/** La valeur imposée par l'environnement, ou null. Pure (testable). */
export function valeurEnv(cle: string, env: Env = process.env): string | null {
  const nom = PAR_CLE.get(cle)?.env;
  if (nom) {
    const v = env[nom];
    if (v !== undefined && v !== "") return v;
  }
  // Compat Sentinelle : MAIL_USE_TLS pilote smtp_secure si MAIL_SECURE est absent.
  if (cle === "smtp_secure") {
    const tls = env.MAIL_USE_TLS;
    if (tls !== undefined && tls !== "") return /^(1|true|on|yes)$/i.test(tls) ? "tls" : "none";
  }
  return null;
}

/** Vrai si le champ est verrouillé 🔒 par une variable d'environnement. */
export function estVerrouille(cle: string, env: Env = process.env): boolean {
  return valeurEnv(cle, env) !== null;
}

/** Valeur d'un réglage : environnement, puis base, puis défaut. */
export async function getSetting(cle: string, defaut?: string): Promise<string> {
  const imposee = valeurEnv(cle);
  if (imposee !== null) return imposee;
  const row = await prisma.setting.findUnique({ where: { settingKey: cle } });
  const def = PAR_CLE.get(cle);
  if (row?.settingValue === null || row?.settingValue === undefined) {
    return defaut ?? def?.defaut ?? "";
  }
  return def?.secret ? decryptSecret(row.settingValue) : row.settingValue;
}

/** Tous les réglages connus, résolus (environnement > base > défaut). */
export async function getSettings(): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany();
  const base = new Map(rows.map((r) => [r.settingKey, r.settingValue]));
  const out: Record<string, string> = {};
  for (const [cle, v] of base) if (v !== null) out[cle] = v;
  for (const def of REGLAGES) {
    const imposee = valeurEnv(def.cle);
    const stockee = base.get(def.cle);
    if (imposee !== null) out[def.cle] = imposee;
    else if (stockee === null || stockee === undefined) out[def.cle] = def.defaut;
    else out[def.cle] = def.secret ? decryptSecret(stockee) : stockee;
  }
  return out;
}

/** Enregistre un réglage. Refusé (false) si le champ est verrouillé par l'environnement. */
export async function setSetting(cle: string, valeur: string): Promise<boolean> {
  if (estVerrouille(cle)) return false;
  const def = PAR_CLE.get(cle);
  const stockee = def?.secret ? encryptSecret(valeur) : valeur;
  await prisma.setting.upsert({
    where: { settingKey: cle },
    create: { settingKey: cle, settingValue: stockee, label: def?.libelle ?? null },
    update: { settingValue: stockee },
  });
  return true;
}

/** Sème les réglages par défaut absents (INSERT IGNORE de schema.php). Idempotent. */
export async function semerReglages(): Promise<number> {
  const res = await prisma.setting.createMany({
    data: REGLAGES.map((r) => ({ settingKey: r.cle, settingValue: r.defaut, label: r.libelle })),
    skipDuplicates: true,
  });
  return res.count;
}

/** Lecture booléenne d'une valeur de réglage (« 1 », « true », « on »). */
export function estVrai(v: string | null | undefined): boolean {
  return /^(1|true|on|yes)$/i.test(String(v ?? "").trim());
}
