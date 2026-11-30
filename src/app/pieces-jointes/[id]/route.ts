import { readFile } from "node:fs/promises";
import path from "node:path";
import { typeReel } from "@/modules/agents/fiche";
import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/guards";
import { idDe } from "@/server/http";
import { dossierTeleversements } from "@/server/sauvegarde";

const AFFICHABLES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
]);

/**
 * GET /pieces-jointes/<id> : diffusion d'une pièce jointe après contrôle de session. Le
 * chemin vient de la base mais reste confiné au dossier des téléversements ; seuls les
 * types inoffensifs s'affichent dans le navigateur, le reste est téléchargé.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser()))
    return new Response("Accès refusé — connexion requise.", { status: 403 });
  const id = idDe((await params).id);
  const piece = id ? await prisma.attachment.findUnique({ where: { id } }) : null;
  const relatif = piece?.filePath ?? "";
  if (!piece || !/^[A-Za-z0-9._-]+$/.test(relatif)) {
    return new Response("Pièce jointe introuvable.", { status: 404 });
  }
  let octets: Buffer;
  try {
    octets = await readFile(path.join(dossierTeleversements(), relatif));
  } catch {
    return new Response("Fichier absent du serveur.", { status: 404 });
  }
  const extension = (relatif.split(".").pop() ?? "").toLowerCase();
  const type = typeReel(octets, extension) ?? "application/octet-stream";
  const enLigne = AFFICHABLES.has(type);
  const nom = (piece.fileName || relatif).replace(/[^\w .()-]/g, "_");
  return new Response(new Uint8Array(octets), {
    headers: {
      "Content-Type": enLigne ? type : "application/octet-stream",
      "Content-Disposition": `${enLigne ? "inline" : "attachment"}; filename="${nom}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
