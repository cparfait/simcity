/**
 * Adresse publique de l'application (port de baseUrl) : base des liens de signature,
 * de visa et de suivi envoyés par e-mail ou imprimés en QR code. Priorité au réglage
 * site_url, puis à APP_URL / BETTER_AUTH_URL. L'en-tête Host n'est jamais cru : un
 * anonyme pourrait sinon faire partir des liens porteurs de jetons vers son domaine.
 */
import { getSetting } from "@/server/config-store";

export async function urlPublique(): Promise<string> {
  const site = (await getSetting("site_url", "")).trim();
  const base =
    site || process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000";
  return base.replace(/\/+$/, "").replace(/\/index\.php$/, "");
}

export async function lienSignature(jeton: string): Promise<string> {
  return `${await urlPublique()}/signer/${encodeURIComponent(jeton)}`;
}
