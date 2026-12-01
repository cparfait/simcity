import { sansBalises } from "@/lib/formulaire";
import { signer } from "@/modules/bons/server";
import { clientIp, redirection, traiterFormulaire } from "@/server/http";

/** POST /signer/<jeton> : signature publique d'un bon (sans session). */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const jeton = (await params).token.replace(/[^a-zA-Z0-9]/g, "");
  const page = `/signer/${jeton}`;
  return traiterFormulaire(
    req,
    async (form) => {
      // Source publique : balisage retiré à l'entrée, apostrophes conservées.
      const nom = sansBalises(String(form.get("signer_name") ?? ""))
        .trim()
        .slice(0, 200);
      const sig = String(form.get("signature_data") ?? "");
      const ok = await signer(jeton, nom, sig, await clientIp());
      // Double soumission ou données invalides : la page réaffiche l'état réel du bon.
      return redirection(ok ? `${page}?signe=1` : page);
    },
    page,
  );
}
