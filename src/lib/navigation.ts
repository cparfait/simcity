/**
 * Menu latéral (port de la barre latérale d'index.php). Les adresses de
 * l'application PHP (`?page=…&tab=…`) deviennent des chemins.
 */
export type EntreeMenu = { href: string; libelle: string; icone: string; titre: string };
export type SectionMenu = { titre: string; entrees: EntreeMenu[] };

export const MENU: SectionMenu[] = [
  {
    titre: "Principal",
    entrees: [
      { href: "/", libelle: "Tableau de bord", icone: "bi-grid-1x2", titre: "Tableau de bord" },
    ],
  },
  {
    titre: "Parc & Stocks",
    entrees: [
      { href: "/utilisateurs", libelle: "Utilisateurs", icone: "bi-people", titre: "Utilisateurs" },
      {
        href: "/lignes",
        libelle: "Lignes & SIM",
        icone: "bi-sim",
        titre: "Gestion des Lignes & SIM",
      },
      {
        href: "/materiels",
        libelle: "Matériels",
        icone: "bi-phone",
        titre: "Parc Matériel & Terminaux",
      },
    ],
  },
  {
    titre: "Outils",
    entrees: [
      {
        href: "/demandes",
        libelle: "Demandes de téléphone",
        icone: "bi-inbox",
        titre: "Demandes de téléphone",
      },
      {
        href: "/bons",
        libelle: "Historique des bons",
        icone: "bi-file-earmark-text",
        titre: "Historique des Bons de Remise",
      },
      {
        href: "/statistiques",
        libelle: "Statistiques",
        icone: "bi-bar-chart-line",
        titre: "Statistiques",
      },
      {
        href: "/facturation",
        libelle: "Facturation / Contrôle",
        icone: "bi-receipt",
        titre: "Facturation / Contrôle",
      },
      {
        href: "/referentiels",
        libelle: "Référentiels et Paramètres",
        icone: "bi-gear",
        titre: "Référentiels et Paramètres",
      },
    ],
  },
];

const TOUTES = MENU.flatMap((s) => s.entrees);

/** L'entrée active pour un chemin (la plus longue qui le préfixe). */
export function entreeActive(chemin: string): EntreeMenu | undefined {
  return TOUTES.filter((e) =>
    e.href === "/" ? chemin === "/" : chemin === e.href || chemin.startsWith(`${e.href}/`),
  ).sort((a, b) => b.href.length - a.href.length)[0];
}

/** Titres des pages qui n'ont pas d'entrée dans le menu. */
const HORS_MENU: Record<string, string> = { "/marques": "Parc par marque et modèle" };

/** Titre de la barre supérieure pour un chemin. */
export function titrePage(chemin: string): string {
  return HORS_MENU[chemin] ?? entreeActive(chemin)?.titre ?? "Accueil";
}
