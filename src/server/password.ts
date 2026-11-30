/**
 * Mots de passe : hachage et vérification.
 *
 * Les nouveaux mots de passe sont hachés par Better Auth (scrypt, format `sel:hex`).
 * Un hachage bcrypt produit par `password_hash()` de PHP (`$2y$…`, ou `$2a$` / `$2b$`)
 * est encore accepté à la connexion, puis remplacé par un hachage Better Auth
 * (cf. server/connexion.ts, `rehacherSiAncien`).
 */
import bcrypt from "bcryptjs";
import { hashPassword as baHash, verifyPassword as baVerify } from "better-auth/crypto";

/** Préfixe des jetons à usage unique posés après un bind LDAP réussi (cf. server/ldap-token.ts). */
export const LDAP_TOKEN_PREFIX = "ldap-token:";

const BCRYPT = /^\$2[aby]\$\d{2}\$/;

/** Vrai pour un hachage bcrypt (format PHP), à remplacer après une connexion réussie. */
export function estHachageAncien(hash: string): boolean {
  return BCRYPT.test(hash);
}

/** Hache un mot de passe au format Better Auth (scrypt). */
export async function hashPassword(password: string): Promise<string> {
  return baHash(password);
}

/** Vérifie un mot de passe contre un hachage Better Auth OU bcrypt (PHP). */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  if (!hash || !password) return false;
  if (estHachageAncien(hash)) {
    // `$2y$` (PHP) et `$2b$` désignent le même algorithme ; bcryptjs attend `$2b$`.
    return bcrypt.compare(password, `$2b$${hash.slice(4)}`);
  }
  try {
    return await baVerify({ hash, password });
  } catch {
    return false;
  }
}
