/**
 * La connexion de SimCity (port du bloc « POST login » d'index.php) :
 *  - blocage après 5 échecs en 15 minutes sur le même identifiant OU la même adresse ;
 *  - une seule source par compte : un compte local n'accepte que son mot de passe, un
 *    compte AD (ou inconnu) que le bind LDAP — le titulaire AD d'un identifiant local
 *    homonyme (« admin »…) n'ouvre donc jamais ce compte ;
 *  - un utilisateur AD valide et inconnu est provisionné (jamais super-admin) ;
 *  - groupe AD des super-admins : statut accordé / retiré à chaque connexion (retrait
 *    réservé aux comptes AD, jamais le dernier super-administrateur).
 * La session elle-même est ouverte par Better Auth (`signInUsername`).
 */
import { randomBytes } from "node:crypto";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { fmtEmail, fmtFirstName, fmtLastName } from "@/lib/format";
import { auth } from "@/server/auth";
import { creerCompte, poserMotDePasse } from "@/server/comptes";
import { getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";
import { logHistory } from "@/server/historique";
import { type LdapInfo, ldapActif, ldapAuthentifier } from "@/server/ldap";
import { issueLdapToken } from "@/server/ldap-token";
import { journal } from "@/server/log";
import { estHachageAncien, verifyPassword } from "@/server/password";

export const MAX_ECHECS = 5;
export const FENETRE_ECHECS_MIN = 15;

export type Connexion = { ok: true; avertissement?: string } | { ok: false; message: string };

/** Ne garde `next` que s'il s'agit d'un chemin interne (pas de redirection ouverte). */
export function safeNext(value: string | null | undefined): string | null {
  if (value?.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

type Utilisateur = NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>;

async function provisionner(username: string, info: LdapInfo): Promise<Utilisateur> {
  const u = await creerCompte({
    username,
    // Mot de passe local inutilisable : le compte s'authentifie toujours via LDAP.
    motDePasse: randomBytes(24).toString("base64url"),
    firstName: fmtFirstName(info.firstName),
    lastName: fmtLastName(info.lastName || info.displayName),
    contactEmail: fmtEmail(info.email),
    isAdmin: false,
    authSource: "ldap",
  });
  await logHistory(
    "admin",
    0,
    `Compte provisionné automatiquement depuis l'Active Directory : ${username}`,
    username,
  );
  return u;
}

/** Aligne le statut super-admin sur le groupe AD d'administration. */
async function synchroniserSuperAdmin(u: Utilisateur, info: LdapInfo): Promise<Utilisateur> {
  if (info.isAdmin === null) return u;
  if (info.isAdmin && !u.isAdmin) {
    await logHistory(
      "admin",
      0,
      `Super-administrateur accordé automatiquement à ${u.username} : membre du groupe AD d'administration`,
      "Système",
    );
    return prisma.user.update({ where: { id: u.id }, data: { isAdmin: true } });
  }
  if (!info.isAdmin && u.isAdmin && u.authSource === "ldap") {
    const autres = await prisma.user.count({ where: { isAdmin: true, id: { not: u.id } } });
    if (autres === 0) {
      journal.avert(
        "connexion",
        "Retrait du statut super-admin ignoré : dernier super-administrateur",
        {
          username: u.username,
        },
      );
      return u;
    }
    await logHistory(
      "admin",
      0,
      `Super-administrateur retiré automatiquement à ${u.username} : sorti du groupe AD d'administration`,
      "Système",
    );
    return prisma.user.update({ where: { id: u.id }, data: { isAdmin: false } });
  }
  return u;
}

export async function seConnecter(
  usernameBrut: string,
  password: string,
  ip: string,
): Promise<Connexion> {
  const username = usernameBrut.trim();
  const maintenant = Date.now();

  await prisma.loginAttempt.deleteMany({
    where: { attemptedAt: { lt: new Date(maintenant - 24 * 3600_000) } },
  });
  const recents = await prisma.loginAttempt.count({
    where: {
      OR: [{ username }, { ip }],
      attemptedAt: { gt: new Date(maintenant - FENETRE_ECHECS_MIN * 60_000) },
    },
  });
  if (recents >= MAX_ECHECS) {
    return { ok: false, message: "Trop de tentatives échouées. Réessayez dans quelques minutes." };
  }

  let user = username ? await prisma.user.findUnique({ where: { username } }) : null;
  const estLocal = Boolean(user && user.authSource !== "ldap");
  let authed = false;
  let ldapUtilise = false;
  let hachageAncien = false;

  if (estLocal && user && password) {
    const cred = await prisma.authAccount.findFirst({
      where: { userId: user.id, providerId: "credential" },
    });
    if (cred?.password && (await verifyPassword(cred.password, password))) {
      authed = true;
      hachageAncien = estHachageAncien(cred.password);
    }
  }

  if (!authed && !estLocal && username && password) {
    const cfg = await getSettings();
    if (ldapActif(cfg)) {
      const info = await ldapAuthentifier(cfg, username, password);
      if (info) {
        authed = true;
        ldapUtilise = true;
        if (!user) user = await provisionner(username, info);
        user = await synchroniserSuperAdmin(user, info);
      }
    }
  }

  if (!authed || !user) {
    await prisma.loginAttempt.create({ data: { username, ip } });
    return { ok: false, message: "Identifiants incorrects." };
  }
  if (!user.active) {
    return { ok: false, message: "Ce compte est désactivé. Contactez un administrateur." };
  }

  // Purge du SEUL compte qui vient de réussir : effacer aussi les tentatives de
  // l'adresse rendrait le verrou contournable (salves de quatre essais sur un
  // compte admin, entrecoupées d'une connexion légitime avec son propre compte).
  await prisma.loginAttempt.deleteMany({ where: { username } });
  if (hachageAncien) await poserMotDePasse(user.id, password);

  try {
    await auth.api.signInUsername({
      body: { username: user.username, password: ldapUtilise ? issueLdapToken(user.id) : password },
      headers: await headers(),
    });
  } catch (e) {
    if (e instanceof APIError) return { ok: false, message: e.message || "Connexion refusée." };
    throw e;
  }

  if (!ldapUtilise && password.toLowerCase() === user.username.toLowerCase()) {
    return {
      ok: true,
      avertissement:
        "⚠️ Le mot de passe de ce compte est identique à son identifiant. Changez-le dès maintenant (Référentiels → Comptes Admin).",
    };
  }
  return { ok: true };
}
