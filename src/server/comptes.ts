/**
 * Comptes d'administration (table `users`) : création et mot de passe.
 *
 * Better Auth exige une adresse unique par compte ; l'e-mail réel de SimCity
 * est facultatif et peut se répéter. Le compte reçoit donc une adresse
 * TECHNIQUE dérivée de l'identifiant (`email`), l'adresse réelle allant dans
 * `contactEmail`.
 */
import { prisma } from "@/server/db";
import { hashPassword } from "@/server/password";

export function emailTechnique(username: string): string {
  const local = username.toLowerCase().replace(/[^a-z0-9._-]/g, "_") || "compte";
  return `${local}@simcity.local`;
}

/** Pose (ou remplace) le mot de passe local d'un compte. */
export async function poserMotDePasse(userId: string, motDePasse: string): Promise<void> {
  const password = await hashPassword(motDePasse);
  const existant = await prisma.authAccount.findFirst({
    where: { userId, providerId: "credential" },
    select: { id: true },
  });
  if (existant) {
    await prisma.authAccount.update({ where: { id: existant.id }, data: { password } });
  } else {
    await prisma.authAccount.create({
      data: { userId, accountId: userId, providerId: "credential", password },
    });
  }
}

export type NouveauCompte = {
  username: string;
  motDePasse: string;
  firstName?: string | null;
  lastName?: string | null;
  contactEmail?: string | null;
  isAdmin?: boolean;
  authSource?: "local" | "ldap";
};

export async function creerCompte(c: NouveauCompte) {
  const nom = [c.firstName, c.lastName].filter(Boolean).join(" ");
  const user = await prisma.user.create({
    data: {
      username: c.username,
      displayUsername: c.username,
      email: emailTechnique(c.username),
      name: nom || c.username,
      firstName: c.firstName ?? null,
      lastName: c.lastName ?? null,
      contactEmail: c.contactEmail ?? null,
      isAdmin: Boolean(c.isAdmin),
      authSource: c.authSource ?? "local",
    },
  });
  await poserMotDePasse(user.id, c.motDePasse);
  return user;
}
