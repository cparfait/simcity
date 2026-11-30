/**
 * `pnpm db:init` : amorçage d'une base vierge (réglages par défaut, compte admin).
 * Le serveur fait la même chose à son démarrage ; ce script sert avant le premier
 * lancement, ou depuis le conteneur `init` (`docker compose run --rm init`).
 */
import "dotenv/config";
import { amorcer } from "../src/server/amorcage";
import { prisma } from "../src/server/db";

amorcer({ annoncer: true })
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
