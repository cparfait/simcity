/**
 * Session et droits. SimCity a deux niveaux :
 *  - administrateur : tout le parc, les référentiels et les paramètres courants ;
 *  - super-administrateur (`isAdmin`) : en plus, API chatIA, Maintenance et comptes admin.
 * Un compte désactivé perd sa session à la requête suivante.
 */
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth, SESSION_LIFETIME_MINUTES } from "@/server/auth";
import { prisma } from "@/server/db";
import { redirigerAvecFlashDepuisRendu } from "@/server/flash";

const TOUCH_THROTTLE_MS = 60_000;

type SessionResult = Awaited<ReturnType<typeof auth.api.getSession>>;

/** Lit la session Better Auth et applique le délai d'inactivité. */
async function readSession(): Promise<SessionResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const lastSeen = session.session.updatedAt.getTime();
  if (Date.now() - lastSeen > SESSION_LIFETIME_MINUTES * 60_000) {
    await prisma.session.deleteMany({ where: { id: session.session.id } });
    return null;
  }
  if (Date.now() - lastSeen >= TOUCH_THROTTLE_MS) {
    await prisma.session
      .update({ where: { id: session.session.id }, data: { updatedAt: new Date() } })
      .catch(() => {});
  }
  return session;
}

export const getSession = cache(async () => readSession());

export type CurrentUser = {
  id: string;
  username: string;
  /** « Prénom NOM » si renseigné, sinon l'identifiant (sidebar, auteur des journaux). */
  nomAffiche: string;
  isSuperAdmin: boolean;
  authSource: string;
  isLdap: boolean;
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;
  const row = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!row?.active) {
    await prisma.session.deleteMany({ where: { id: session.session.id } });
    return null;
  }
  const nom = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  return {
    id: row.id,
    username: row.username,
    nomAffiche: nom || row.username,
    isSuperAdmin: row.isAdmin,
    authSource: row.authSource,
    isLdap: row.authSource === "ldap",
  };
});

/** Chemin courant, pour le paramètre `next` de la page de connexion. */
async function cheminCourant(): Promise<string> {
  const h = await headers();
  return `${h.get("x-pathname") ?? "/"}${h.get("x-search") ?? ""}`;
}

/** Exige une session ; redirige vers /login sinon. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    const next = await cheminCourant();
    redirect(next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }
  return user;
}

/** Réservé aux super-administrateurs. */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isSuperAdmin) {
    redirigerAvecFlashDepuisRendu("/", "Accès réservé aux super-administrateurs.", "danger");
  }
  return user;
}

/** Un identifiant de fiche depuis un paramètre de route ; 404 sinon. */
export function idDeRoute(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isInteger(n) || n <= 0) notFound();
  return n;
}
