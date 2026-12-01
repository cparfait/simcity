/** Éléments communs des pages publiques des demandes (port de requestPublicBrand). */
import { fichierLogo } from "@/modules/parametres/server";

/** Bandeau logo : logo des bons s'il est paramétré, sinon celui de l'application. */
export async function Bandeau() {
  const logo = (await fichierLogo()) ? "/logo-bons" : "/logo.svg";
  return (
    <div className="brand">
      <img src={logo} alt="Logo" />
    </div>
  );
}

/** Coquille d'une page publique : feuille de style dédiée, fond, colonne centrée. */
export async function PagePublique({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link href="/css/demande.css" rel="stylesheet" />
      <div className="page-demande">
        <div className="wrap">
          <Bandeau />
          {children}
        </div>
      </div>
    </>
  );
}

/** Date « 30/11/2026 à 14:05 », heure de Paris. */
export function dateA(d: Date): string {
  return d
    .toLocaleString("fr-FR", {
      timeZone: "Europe/Paris",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(" ", " à ");
}

export function dateCourte(d: Date): string {
  return d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
}
