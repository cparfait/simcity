/**
 * Autorité(s) de certification pour le LDAPS.
 *
 * « unable to verify the first certificate » : Node ne connaît pas l'autorité qui a signé
 * le certificat du contrôleur de domaine (ou il lui manque un intermédiaire). On lui
 * donne donc TOUTE la chaîne interne :
 *  - le réglage peut désigner un fichier OU un dossier (tous ses .pem / .crt / .cer) ;
 *  - vide, on prend le dossier monté /certs (CA interne, cf. portainer-stack.yml) ;
 *  - chaque fichier peut contenir plusieurs certificats PEM, ou un certificat DER
 *    (export Windows « .cer » binaire).
 * Les certificats système restent reconnus en plus de ceux-ci.
 */
import { X509Certificate } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { rootCertificates } from "node:tls";

export const DOSSIER_CA_DEFAUT = "/certs";
const EXTENSIONS = new Set([".pem", ".crt", ".cer", ".cert"]);
const BLOC_PEM = /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g;

export type ChargementCa = {
  /** Certificats PEM trouvés (vide : rien d'exploitable). */
  certificats: string[];
  /** Fichiers d'où ils viennent, pour le message de test. */
  fichiers: string[];
  /** Problème à signaler (chemin introuvable, fichier illisible…). */
  erreur: string | null;
};

/** Certificats contenus dans un fichier, PEM (un ou plusieurs) ou DER. */
export function certificatsDuFichier(contenu: Buffer): string[] {
  const texte = contenu.toString("latin1");
  const blocs = texte.match(BLOC_PEM);
  if (blocs?.length) return blocs.filter((b) => estCertificat(b));
  try {
    return [new X509Certificate(contenu).toString()];
  } catch {
    return [];
  }
}

function estCertificat(pem: string): boolean {
  try {
    new X509Certificate(pem);
    return true;
  } catch {
    return false;
  }
}

function fichiersDe(chemin: string): string[] {
  if (!statSync(chemin).isDirectory()) return [chemin];
  return readdirSync(chemin)
    .filter((n) => EXTENSIONS.has(path.extname(n).toLowerCase()))
    .sort()
    .map((n) => path.join(chemin, n))
    .filter((f) => statSync(f).isFile());
}

/**
 * Chemins essayés pour un réglage saisi à la main : tel quel, puis rattaché à la racine
 * (« certs/ca.pem »), puis le même nom dans le dossier monté (chemin de l'hôte
 * « /home/…/ca_chatillon/ca.pem »), enfin le dossier monté lui-même.
 */
export function cheminsCandidats(demande: string, dossierDefaut = DOSSIER_CA_DEFAUT): string[] {
  const nom = path.posix.basename(demande.replaceAll("\\", "/"));
  const liste = [demande];
  if (!path.posix.isAbsolute(demande)) liste.push(`/${demande}`);
  if (nom) liste.push(path.posix.join(dossierDefaut, nom));
  if (!EXTENSIONS.has(path.extname(nom).toLowerCase())) liste.push(dossierDefaut);
  return [...new Set(liste)];
}

export function chargerCa(
  reglage: string | undefined,
  dossierDefaut = DOSSIER_CA_DEFAUT,
): ChargementCa {
  const demande = (reglage ?? "").trim();
  const chemin = demande
    ? cheminsCandidats(demande, dossierDefaut).find(existsSync)
    : dossierDefaut;
  if (!chemin || !existsSync(chemin)) {
    return {
      certificats: [],
      fichiers: [],
      erreur: demande
        ? `fichier CA introuvable dans le conteneur : ${demande}` +
          (demande.startsWith("/home/")
            ? ` (chemin de l'hôte : le dossier de la CA est monté sur ${DOSSIER_CA_DEFAUT})`
            : "")
        : null,
    };
  }
  const certificats: string[] = [];
  const fichiers: string[] = [];
  try {
    for (const f of fichiersDe(chemin)) {
      const c = certificatsDuFichier(readFileSync(f));
      if (c.length) {
        certificats.push(...c);
        fichiers.push(f);
      }
    }
  } catch (e) {
    return {
      certificats: [],
      fichiers: [],
      erreur: `lecture de ${chemin} impossible : ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  if (!certificats.length && demande) {
    return { certificats, fichiers, erreur: `aucun certificat lisible dans ${demande}` };
  }
  return { certificats, fichiers, erreur: null };
}

/** Liste `ca` pour tls : la CA interne EN PLUS des autorités publiques. */
export function listeCa(certificats: string[]): string[] {
  return [...rootCertificates, ...certificats];
}

/** Message d'erreur TLS traduit, avec la piste à suivre. */
export function expliquerErreurTls(message: string): string {
  const m = message.toLowerCase();
  if (
    m.includes("unable to verify the first certificate") ||
    m.includes("unable to get local issuer certificate") ||
    m.includes("self-signed certificate in certificate chain") ||
    m.includes("self signed certificate in certificate chain")
  ) {
    return (
      `${message} — le certificat du contrôleur de domaine n'est pas signé par une autorité ` +
      `connue : déposez la CA racine ET les intermédiaires (PEM ou .cer) dans le dossier ` +
      `monté sur ${DOSSIER_CA_DEFAUT}, et laissez le champ « Fichier CA » vide ou pointez-le ` +
      `sur ce dossier.`
    );
  }
  if (m.includes("hostname/ip does not match") || m.includes("altnames")) {
    return (
      `${message} — le nom du serveur LDAP ne figure pas dans le certificat : utilisez le ` +
      `nom DNS complet du contrôleur de domaine plutôt que son adresse IP.`
    );
  }
  return message;
}
