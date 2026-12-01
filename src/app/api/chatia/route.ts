import {
  adresseAutorisee,
  analyserRequete,
  cleValide,
  jsonSur,
  porteur,
  REFUS_MAX,
  REFUS_MINUTES,
} from "@/modules/api/lib";
import { compter, ecrireReglage, executer, marquer, reglagesApi } from "@/modules/api/server";
import { clientIp } from "@/server/http";
import { journal } from "@/server/log";

/**
 * GET /api/chatia?ressource=etat|ligne|agent|stock|synthese — API JSON en lecture seule
 * pour chatIA (port de api.php). Aucune session ni cookie : « Authorization: Bearer <clé> ».
 * Réponses : 200, 400, 401, 403, 404, 405, 429, 500.
 */
function repondre(code: number, corps: unknown, entetes: Record<string, string> = {}): Response {
  return new Response(jsonSur(corps), {
    status: code,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...entetes,
    },
  });
}

/** HTTPS exigé en production (sauf déploiement explicitement en clair) : pas de redirection. */
function httpsRequis(req: Request): boolean {
  if (process.env.NODE_ENV !== "production" || process.env.ALLOW_INSECURE_COOKIES === "true")
    return false;
  const proto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  return proto !== "https" && new URL(req.url).protocol !== "https:";
}

export async function GET(req: Request) {
  if (httpsRequis(req)) {
    return repondre(403, {
      erreur: "https_requis",
      message: "HTTPS exigé : appelez l'adresse en https://.",
    });
  }
  const cfg = await reglagesApi();
  if (!cfg.enabled) {
    return repondre(403, {
      erreur: "api_desactivee",
      message: "API désactivée : Référentiels et Paramètres → Paramètres → API chatIA.",
    });
  }
  const ip = await clientIp();
  // Anti-acharnement : trop d'échecs récents depuis cette adresse → tout est refusé.
  if ((await compter("api_chatia_refus", ip, REFUS_MINUTES)) >= REFUS_MAX) {
    return repondre(
      429,
      {
        erreur: "trop_d_echecs",
        message: `Trop d'échecs d'authentification depuis cette adresse : réessayez dans ${REFUS_MINUTES} minutes.`,
      },
      { "Retry-After": String(REFUS_MINUTES * 60) },
    );
  }
  if (!adresseAutorisee(ip, cfg.ipAllow)) {
    await marquer("api_chatia_refus", ip);
    journal.avert("api", "Appel refusé (adresse non autorisée)", { ip });
    return repondre(403, {
      erreur: "adresse_refusee",
      message: "Adresse appelante non autorisée.",
    });
  }
  if (!cleValide(cfg.keyHash, porteur(req.headers.get("authorization")))) {
    await marquer("api_chatia_refus", ip);
    journal.avert("api", "Clé absente ou refusée", { ip });
    return repondre(
      401,
      { erreur: "cle_refusee", message: "Clé d'API absente, révoquée ou incorrecte." },
      { "WWW-Authenticate": 'Bearer realm="SimCity"' },
    );
  }
  if ((await compter("api_chatia", ip, 1)) >= cfg.rate) {
    return repondre(
      429,
      {
        erreur: "limite_de_debit",
        message: `Limite de ${cfg.rate} appels par minute atteinte : réessayez dans une minute.`,
      },
      { "Retry-After": "60" },
    );
  }
  await marquer("api_chatia", ip);
  const r = analyserRequete(new URL(req.url).searchParams);
  if ("code" in r) return repondre(r.code, r.corps);
  try {
    const [code, corps] = await executer(r.ressource, r.critere, cfg.identifiers);
    // Dernier appel accepté : la ressource seule, jamais le numéro ni le nom cherchés.
    const maintenant = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" });
    await ecrireReglage("api_chatia_last_call", `${maintenant}|${ip}|${r.ressource}`);
    return repondre(code, corps);
  } catch (e) {
    journal.erreur("api", "Erreur interne de l'API", { erreur: e });
    return repondre(500, { erreur: "erreur_interne", message: "Erreur interne de SimCity." });
  }
}

const lectureSeule = () =>
  repondre(
    405,
    { erreur: "methode", message: "Lecture seule : méthode GET uniquement." },
    { Allow: "GET, HEAD" },
  );
export const POST = lectureSeule;
export const PUT = lectureSeule;
export const PATCH = lectureSeule;
export const DELETE = lectureSeule;
