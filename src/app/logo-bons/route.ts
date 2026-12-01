import { readFile } from "node:fs/promises";
import path from "node:path";
import { fichierLogo } from "@/modules/parametres/server";
import { dossierTeleversements } from "@/server/sauvegarde";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/**
 * GET /logo-bons : le logo des bons (Paramètres → Général). Public : il figure sur les bons,
 * les pages publiques et les e-mails. Toujours une image (type contrôlé au dépôt).
 */
export async function GET() {
  const nom = await fichierLogo();
  if (!nom) return new Response("Aucun logo.", { status: 404 });
  try {
    const octets = await readFile(path.join(dossierTeleversements(), nom));
    return new Response(new Uint8Array(octets), {
      headers: {
        "Content-Type": TYPES[nom.split(".").pop() ?? ""] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Logo absent du serveur.", { status: 404 });
  }
}
