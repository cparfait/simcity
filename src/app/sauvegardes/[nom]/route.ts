import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { nomSauvegardeValide } from "@/modules/maintenance/server";
import { getCurrentUser } from "@/server/guards";
import { pasTrouve } from "@/server/http";
import { dossierSauvegardes } from "@/server/sauvegarde";

/** GET /sauvegardes/<nom> : téléchargement d'un dump ou d'une archive (super-admins). */
export async function GET(_req: Request, { params }: { params: Promise<{ nom: string }> }) {
  const user = await getCurrentUser();
  if (!user?.isSuperAdmin) return new Response("Accès refusé.", { status: 403 });
  const nom = (await params).nom;
  if (!nomSauvegardeValide(nom)) return pasTrouve();
  const chemin = path.join(dossierSauvegardes(), nom);
  try {
    const s = await stat(chemin);
    return new Response(Readable.toWeb(createReadStream(chemin)) as ReadableStream, {
      headers: {
        "Content-Type": nom.endsWith(".dump") ? "application/octet-stream" : "application/gzip",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "Content-Length": String(s.size),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return pasTrouve();
  }
}
