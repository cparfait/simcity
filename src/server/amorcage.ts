/**
 * Amorçage idempotent de la base, joué au démarrage du serveur et par
 * `pnpm db:init` (port de la fin de schema.php) :
 *  - réglages par défaut absents ;
 *  - compte initial `admin` s'il n'existe aucun compte : mot de passe de
 *    ADMIN_INITIAL_PASSWORD, sinon aléatoire et affiché UNE fois dans le journal ;
 *  - au moins un super-administrateur.
 */
import { randomBytes } from "node:crypto";
import { creerCompte } from "@/server/comptes";
import { semerReglages } from "@/server/config-store";
import { prisma } from "@/server/db";

export async function amorcer({ annoncer = false }: { annoncer?: boolean } = {}): Promise<void> {
  const semes = await semerReglages();
  if (annoncer && semes) console.log(`[amorçage] ${semes} réglage(s) par défaut créé(s).`);

  if ((await prisma.user.count()) === 0) {
    const fourni = process.env.ADMIN_INITIAL_PASSWORD ?? "";
    const motDePasse = fourni || randomBytes(9).toString("hex");
    await creerCompte({ username: "admin", motDePasse, isAdmin: true });
    console.log(
      fourni
        ? "[amorçage] Compte initial « admin » créé avec le mot de passe de ADMIN_INITIAL_PASSWORD."
        : `[amorçage] Compte initial « admin » créé — mot de passe : ${motDePasse} (à changer dès la première connexion).`,
    );
  }

  if ((await prisma.user.count({ where: { isAdmin: true } })) === 0) {
    await prisma.user.updateMany({ where: { username: "admin" }, data: { isAdmin: true } });
  }
}
