import { modeleCsv } from "@/modules/maintenance/imports";
import { getCurrentUser } from "@/server/guards";

/** GET /maintenance/modele-csv : modèle d'import CSV (super-administrateurs). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isSuperAdmin)
    return new Response("Accès refusé — réservé aux super-administrateurs.", { status: 403 });
  return new Response(new Uint8Array(modeleCsv()), {
    headers: {
      "Content-Type": "text/csv; charset=windows-1252",
      "Content-Disposition": 'attachment; filename="simcity_modele_import.csv"',
    },
  });
}
