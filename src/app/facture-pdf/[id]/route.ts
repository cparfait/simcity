import { readFile } from "node:fs/promises";
import { cheminPdf } from "@/modules/facturation/import";
import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/guards";
import { idDe, pasTrouve } from "@/server/http";

/** GET /facture-pdf/<id> : PDF archivé d'une facture, servi après contrôle de session. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser()))
    return new Response("Accès refusé — connexion requise.", { status: 401 });
  const id = idDe((await params).id);
  const f = id ? await prisma.invoice.findUnique({ where: { id } }) : null;
  const chemin = cheminPdf(f?.pdfPath ?? null);
  if (!f || !chemin) return pasTrouve();
  try {
    const octets = await readFile(chemin);
    const nom = (f.invoiceNumber ?? "facture").replace(/[^A-Za-z0-9_-]/g, "");
    return new Response(new Uint8Array(octets), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="facture_${nom}.pdf"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("PDF archivé introuvable sur le serveur.", { status: 404 });
  }
}
