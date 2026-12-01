/**
 * Authentification LDAP / Active Directory (port de ldap_auth.php).
 *
 * - bind UPN `utilisateur@domaine` (ou identifiant nu sans domaine) ;
 * - LDAPS avec validation du certificat (par défaut) et CA optionnelle ;
 * - groupe requis (groupes imbriqués inclus) : échec fermé s'il n'est pas vérifiable ;
 * - groupe des super-administrateurs : l'appartenance est relue à chaque connexion
 *   (`isAdmin` : true / false, ou null quand aucun groupe n'est configuré).
 */
import { Client, type ClientOptions } from "ldapts";
import { estVrai } from "@/server/config-store";
import { type ChargementCa, chargerCa, expliquerErreurTls, listeCa } from "@/server/ldap-ca";
import { journal } from "@/server/log";

export type ConfigLdap = Record<string, string>;

export type LdapInfo = {
  email: string | null;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  /** Membre du groupe AD des super-admins ; null si ce groupe n'est pas configuré. */
  isAdmin: boolean | null;
};

export function ldapActif(cfg: ConfigLdap): boolean {
  return estVrai(cfg.ldap_enabled) && Boolean((cfg.ldap_server ?? "").trim());
}

type Serveur = {
  url: string;
  ssl: boolean;
  port: number;
  options: ClientOptions;
  /** Autorités chargées pour le LDAPS (null en LDAP clair). */
  ca: ChargementCa | null;
};

/** URI et options TLS (port de ldap_build_uri / ldap_open_connection). */
export function construireServeur(cfg: ConfigLdap): Serveur {
  let raw = (cfg.ldap_server ?? "").trim();
  const low = raw.toLowerCase();
  let ssl = estVrai(cfg.ldap_use_ssl);
  if (low.startsWith("ldaps://")) {
    ssl = true;
    raw = raw.slice(8);
  } else if (low.startsWith("ldap://")) {
    ssl = false;
    raw = raw.slice(7);
  }
  const host = raw.replace(/\/+$/, "").trim();
  const port = Number.parseInt(cfg.ldap_port ?? "0", 10) || (ssl ? 636 : 389);
  const url = `${ssl ? "ldaps" : "ldap"}://${host}:${port}`;
  const options: ClientOptions = { url, timeout: 8000, connectTimeout: 8000 };
  let ca: ChargementCa | null = null;
  if (ssl) {
    // Validation fail-closed : seul un « 0 » explicite la coupe.
    const valider = (cfg.ldap_validate_cert ?? "1") === "" || estVrai(cfg.ldap_validate_cert);
    const tls: Record<string, unknown> = { rejectUnauthorized: valider };
    ca = chargerCa(cfg.ldap_ca_cert);
    if (ca.erreur) journal.avert("ldap", "Certificat CA", { erreur: ca.erreur });
    if (ca.certificats.length) tls.ca = listeCa(ca.certificats);
    options.tlsOptions = tls;
  }
  return { url, ssl, port, options, ca };
}

/**
 * Identifiant de bind du compte de service : un nom nu (« svc-simcity ») reçoit le
 * domaine (« svc-simcity@chatillon.lan »), comme les connexions des utilisateurs ;
 * un UPN, une forme DOMAINE\compte ou un DN sont envoyés tels quels.
 */
export function compteService(cfg: ConfigLdap): string {
  const compte = (cfg.ldap_bind_user ?? "").trim();
  const domaine = (cfg.ldap_domain ?? "").trim();
  if (!compte || !domaine || /[@\\=]/.test(compte)) return compte;
  return `${compte}@${domaine}`;
}

/** Codes « data » d'Active Directory sur un bind refusé (erreur 49 / 0x31). */
const CODES_AD: Record<string, string> = {
  "525": "compte introuvable",
  "52e": "identifiant ou mot de passe incorrect",
  "530": "connexion interdite à cette heure",
  "531": "connexion interdite depuis ce poste",
  "532": "mot de passe expiré",
  "533": "compte désactivé",
  "701": "compte expiré",
  "773": "le mot de passe doit être changé",
  "775": "compte verrouillé",
};

/** Ajoute la signification du code AD au message brut. */
export function expliquerErreurAd(message: string): string {
  const code = /data ([0-9a-f]{3}),/i.exec(message)?.[1]?.toLowerCase();
  const sens = code ? CODES_AD[code] : undefined;
  return sens ? `${message} — ${sens}` : message;
}

/** Échappe une valeur pour un filtre LDAP (RFC 4515). */
export function esc(v: string | null | undefined): string {
  let out = v ?? "";
  for (const [ch, rep] of [
    ["\\", "\\5c"],
    ["(", "\\28"],
    [")", "\\29"],
    ["*", "\\2a"],
    ["\x00", "\\00"],
  ] as const) {
    out = out.split(ch).join(rep);
  }
  return out;
}

function attr(entry: Record<string, unknown>, name: string): string {
  const v = entry[name];
  if (Array.isArray(v)) return v.length ? String(v[0]) : "";
  if (v === undefined || v === null) return "";
  return String(v);
}

/** Vrai si l'utilisateur appartient au groupe (DN ou nom), groupes imbriqués inclus. */
async function membreDuGroupe(
  client: Client,
  base: string,
  username: string,
  groupe: string,
): Promise<boolean> {
  const g = groupe.trim();
  if (!g) return true;
  try {
    let dn = g;
    if (!g.includes("=")) {
      const r = await client.search(base, {
        filter: `(&(objectClass=group)(|(cn=${esc(g)})(sAMAccountName=${esc(g)})))`,
        attributes: ["cn"],
      });
      if (!r.searchEntries.length) return false;
      dn = String(r.searchEntries[0].dn);
    }
    // LDAP_MATCHING_RULE_IN_CHAIN : appartenance directe ou imbriquée.
    const r = await client.search(base, {
      filter: `(&(sAMAccountName=${esc(username)})(memberOf:1.2.840.113556.1.4.1941:=${esc(dn)}))`,
      attributes: ["cn"],
    });
    return r.searchEntries.length > 0;
  } catch (e) {
    journal.info("ldap", "Vérification d'appartenance au groupe impossible", {
      username,
      groupe: g,
      erreur: e,
    });
    return false;
  }
}

/** Tente un bind LDAP. Retourne les informations (succès) ou null (échec / désactivé). */
export async function ldapAuthentifier(
  cfg: ConfigLdap,
  username: string,
  password: string,
): Promise<LdapInfo | null> {
  // Un mot de passe vide déclencherait un bind anonyme « réussi ».
  if (!ldapActif(cfg) || !username || !password) return null;
  const domaine = (cfg.ldap_domain ?? "").trim();
  const bindUser = domaine ? `${username}@${domaine}` : username;
  const client = new Client(construireServeur(cfg).options);
  try {
    await client.bind(bindUser, password);
  } catch (e) {
    journal.info("ldap", "Échec du bind LDAP", { username, erreur: e });
    await client.unbind().catch(() => {});
    return null;
  }
  try {
    const base = (cfg.ldap_base_dn ?? "").trim();
    const requis = (cfg.ldap_required_group ?? "").trim();
    if (requis && (!base || !(await membreDuGroupe(client, base, username, requis)))) {
      // Sans cette trace, le refus est indiscernable d'un mot de passe erroné.
      journal.avert("ldap", "Bind réussi mais appartenance au groupe requis non vérifiée", {
        username,
        groupe: requis,
        baseVide: !base,
      });
      return null;
    }
    const groupeAdmin = (cfg.ldap_admin_group ?? "").trim();
    const isAdmin = groupeAdmin
      ? Boolean(base) && (await membreDuGroupe(client, base, username, groupeAdmin))
      : null;
    const info: LdapInfo = {
      email: null,
      displayName: null,
      firstName: null,
      lastName: null,
      isAdmin,
    };
    if (base) {
      try {
        const r = await client.search(base, {
          filter: `(sAMAccountName=${esc(username)})`,
          attributes: ["mail", "displayName", "givenName", "sn"],
          sizeLimit: 1,
        });
        const e = r.searchEntries[0] as Record<string, unknown> | undefined;
        if (e) {
          info.email = attr(e, "mail") || null;
          info.displayName = attr(e, "displayName") || null;
          info.firstName = attr(e, "givenName") || null;
          info.lastName = attr(e, "sn") || null;
        }
      } catch {
        // les attributs sont facultatifs
      }
    }
    return info;
  } finally {
    await client.unbind().catch(() => {});
  }
}

/** Bouton « Tester la connexion » (compte de service). Retourne [ok, message]. */
export async function testerConnexionLdap(cfg: ConfigLdap): Promise<[boolean, string]> {
  if (!(cfg.ldap_server ?? "").trim()) return [false, "Aucun serveur LDAP configuré."];
  const serveur = construireServeur(cfg);
  const client = new Client(serveur.options);
  const proto = serveur.ssl
    ? `LDAPS (port ${serveur.port})`
    : `LDAP non chiffré (port ${serveur.port})`;
  const ca = serveur.ca;
  const noteCa = ca?.erreur
    ? ` Attention : ${ca.erreur}.`
    : ca?.fichiers.length
      ? ` CA : ${ca.fichiers.join(", ")} (${ca.certificats.length} certificat(s)).`
      : "";
  const compte = cfg.ldap_bind_user && cfg.ldap_bind_password ? compteService(cfg) : "";
  const noteCompte = compte ? ` Compte envoyé : ${compte}.` : "";
  try {
    if (compte) {
      await client.bind(compte, cfg.ldap_bind_password);
      return [true, `Connexion et authentification réussies via ${proto}.${noteCa}`];
    }
    await client.bind("", "");
    return [true, `Connexion au serveur réussie via ${proto} (aucun compte de service).${noteCa}`];
  } catch (e) {
    const msg = expliquerErreurAd(expliquerErreurTls(e instanceof Error ? e.message : String(e)));
    return [false, `Échec de connexion LDAP : ${msg}${noteCompte}${noteCa}`];
  } finally {
    await client.unbind().catch(() => {});
  }
}

export type Personne = {
  first_name: string;
  last_name: string;
  display_name: string;
  email: string;
  title: string;
  login: string;
};

/**
 * Recherche de personnes dans l'annuaire via le COMPTE DE SERVICE (port de
 * ldap_search_people). [] si l'AD est inactif ou sans compte de service : on n'expose
 * jamais un bind anonyme depuis une page publique.
 */
export type GroupeAd = { nom: string; dn: string; description: string };

/** Groupes de l'AD dont le nom contient la saisie (champs « groupe » des paramètres LDAP). */
export async function rechercherGroupes(
  cfg: ConfigLdap,
  requete: string,
  limite = 15,
): Promise<GroupeAd[]> {
  const q = requete.trim();
  if (!ldapActif(cfg) || q.length < 2) return [];
  if (!cfg.ldap_bind_user || !cfg.ldap_bind_password || !cfg.ldap_base_dn) return [];
  const client = new Client(construireServeur(cfg).options);
  try {
    await client.bind(compteService(cfg), cfg.ldap_bind_password);
    const t = esc(q);
    const r = await client.search(cfg.ldap_base_dn, {
      filter: `(&(objectClass=group)(|(cn=*${t}*)(sAMAccountName=*${t}*)(description=*${t}*)))`,
      attributes: ["cn", "sAMAccountName", "description"],
      sizeLimit: Math.max(1, Math.min(50, limite)),
    });
    return (r.searchEntries as Record<string, unknown>[])
      .map((e) => ({
        nom: attr(e, "cn") || attr(e, "sAMAccountName"),
        dn: String(e.dn ?? ""),
        description: attr(e, "description"),
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }));
  } catch (e) {
    journal.info("ldap", "Recherche de groupes échouée", { erreur: e });
    return [];
  } finally {
    await client.unbind().catch(() => {});
  }
}

export async function rechercherPersonnes(
  cfg: ConfigLdap,
  requete: string,
  limite = 10,
): Promise<Personne[]> {
  const q = requete.trim();
  if (!ldapActif(cfg) || q.length < 2) return [];
  if (!cfg.ldap_bind_user || !cfg.ldap_bind_password || !cfg.ldap_base_dn) return [];
  const client = new Client(construireServeur(cfg).options);
  try {
    await client.bind(compteService(cfg), cfg.ldap_bind_password);
  } catch {
    await client.unbind().catch(() => {});
    return [];
  }
  try {
    const t = esc(q);
    const r = await client.search(cfg.ldap_base_dn, {
      filter: `(&(objectCategory=person)(objectClass=user)(|(givenName=*${t}*)(sn=*${t}*)(displayName=*${t}*)(cn=*${t}*)(sAMAccountName=*${t}*)(mail=*${t}*)))`,
      attributes: ["givenName", "sn", "displayName", "cn", "mail", "title", "sAMAccountName"],
      sizeLimit: Math.max(1, Math.min(50, limite)),
    });
    const personnes = (r.searchEntries as Record<string, unknown>[]).map((e) => {
      const prenom = attr(e, "givenName");
      const nom = attr(e, "sn");
      return {
        first_name: prenom,
        last_name: nom,
        display_name: attr(e, "displayName") || attr(e, "cn") || `${prenom} ${nom}`.trim(),
        email: attr(e, "mail"),
        title: attr(e, "title"),
        login: attr(e, "sAMAccountName"),
      };
    });
    personnes.sort((a, b) =>
      a.display_name.localeCompare(b.display_name, "fr", { sensitivity: "base" }),
    );
    return personnes.slice(0, limite);
  } catch (e) {
    journal.info("ldap", "Recherche annuaire échouée", { erreur: e });
    return [];
  } finally {
    await client.unbind().catch(() => {});
  }
}
