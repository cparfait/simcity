import { varsDemo } from "@/modules/parametres/server";
import { GABARITS, rendreGabarit } from "@/server/courriels";
import { getCurrentUser } from "@/server/guards";
import { json, verifierCsrf } from "@/server/http";

/**
 * POST /api/apercu-gabarit (port de ajax_mail_preview) : rend un gabarit avec les valeurs
 * du formulaire, non enregistrées, et des données fictives. Le HTML est affiché dans
 * une iframe sandboxée.
 */
export async function POST(req: Request) {
  if (!(await getCurrentUser())) return json({ error: "Non authentifié" }, 403);
  if (!(await verifierCsrf(req)))
    return json({ error: "Session expirée, rechargez la page." }, 400);
  const c = (await req.json().catch(() => ({}))) as Record<string, string>;
  const cle = String(c.tpl ?? "");
  if (!(cle in GABARITS)) return json({ error: "Gabarit inconnu." }, 400);
  const surcharges: Record<string, string> = {
    [`mail_tpl_${cle}_subject`]: String(c.subject ?? ""),
    [`mail_tpl_${cle}_title`]: String(c.title ?? ""),
    [`mail_tpl_${cle}_body`]: String(c.body ?? ""),
    mail_banner_gradient: c.banner_gradient === "1" ? "1" : "0",
  };
  if (/^#[0-9a-fA-F]{6}$/.test(c.banner_color ?? "")) surcharges.mail_banner_color = c.banner_color;
  if (/^#[0-9a-fA-F]{6}$/.test(c.banner_color2 ?? ""))
    surcharges.mail_banner_color2 = c.banner_color2;
  const [subject, html] = await rendreGabarit(cle, (await varsDemo())[cle], surcharges);
  return json({ subject, html });
}
