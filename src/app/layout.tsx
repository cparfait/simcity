import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { cssCouleurPrincipale } from "@/lib/theming";
import { getSetting } from "@/server/config-store";

export const metadata: Metadata = {
  title: "SimCity",
  description: "Gestion du parc mobile — DSI",
  icons: { icon: "/logo.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

// Anti-flash : applique le thème choisi avant le premier rendu (même clé que l'application PHP).
const BOOT =
  "(function(){try{if(localStorage.getItem('pm_theme')==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(e){}})();";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const surcharge = cssCouleurPrincipale(await getSetting("ui_primary_color", "").catch(() => ""));
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: script inline statique, sans donnée externe. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: BOOT }} suppressHydrationWarning />
        <link href="/vendor/plex.css" rel="stylesheet" />
        <link href="/vendor/bootstrap-icons.css" rel="stylesheet" />
        <link href="/css/simcity.css" rel="stylesheet" />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: CSS calculée côté serveur depuis une couleur validée (#rrggbb). */}
        {surcharge ? <style dangerouslySetInnerHTML={{ __html: surcharge }} /> : null}
      </head>
      <body>{children}</body>
    </html>
  );
}
