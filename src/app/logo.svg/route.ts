import { logoTeinte } from "@/lib/theming";
import { getSetting } from "@/server/config-store";

/** GET /logo.svg : le logo, teinté avec la couleur du site. Public (page de connexion). */
export async function GET() {
  const svg = logoTeinte(await getSetting("ui_primary_color", "").catch(() => ""));
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-cache" },
  });
}
