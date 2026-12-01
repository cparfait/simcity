import { cookies } from "next/headers";
import { clearFlashes } from "@/server/flash";

/**
 * Efface les messages flash affichés (appelé par flash-clear.js), et avec eux la clé
 * d'API chatIA montrée une seule fois après sa génération.
 */
export async function POST() {
  await clearFlashes();
  (await cookies()).delete("simcity_cle_api");
  return new Response(null, { status: 204 });
}
