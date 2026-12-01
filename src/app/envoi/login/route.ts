import { safeNext, seConnecter } from "@/server/connexion";
import { flash } from "@/server/flash";
import { getCurrentUser } from "@/server/guards";
import { clientIp, redirection, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /login */
export async function POST(req: Request) {
  if (await getCurrentUser()) return redirection("/");
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const retour = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  return traiterFormulaire(
    req,
    async (form) => {
      const res = await seConnecter(
        String(form.get("username") ?? ""),
        String(form.get("password") ?? ""),
        await clientIp(),
      );
      if (!res.ok) return redirigerAvecMessage(retour, res.message, "danger");
      if (res.avertissement) await flash(res.avertissement, "warning");
      return redirection(next ?? "/");
    },
    retour,
  );
}
