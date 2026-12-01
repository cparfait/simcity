"use client";

import { useEffect } from "react";

/**
 * Charge des scripts de l'application APRÈS l'hydratation React, dans l'ordre donné.
 *
 * Ces scripts modifient la page (éditeur des gabarits, cadre de signature…). Exécutés
 * avant l'hydratation, ils rendraient le HTML différent de celui que React attend : React
 * jetterait l'arbre et le reconstruirait, effaçant ce qu'ils ont posé (même raison que
 * ChargeurScripts sur sentinelle-next). Un script déjà chargé ne l'est pas deux fois.
 * CSP : un script inséré par un script de confiance l'est aussi ('strict-dynamic').
 */
// Une promesse par script : un second passage (effet rejoué en mode strict, autre
// composant) attend la fin du chargement au lieu de passer au script suivant trop tôt.
const chargements = new Map<string, Promise<void>>();

function charger(src: string): Promise<void> {
  let p = chargements.get(src);
  if (!p) {
    p = new Promise<void>((fini) => {
      const el = document.createElement("script");
      el.src = src;
      el.dataset.apres = src;
      el.onload = () => fini();
      el.onerror = () => fini();
      document.body.appendChild(el);
    });
    chargements.set(src, p);
  }
  return p;
}

export function ScriptsApres({ srcs }: { srcs: string[] }) {
  const cle = srcs.join("|");
  useEffect(() => {
    let annule = false;
    (async () => {
      for (const src of cle.split("|").filter(Boolean)) {
        if (annule) return;
        await charger(src);
      }
    })();
    return () => {
      annule = true;
    };
  }, [cle]);
  return null;
}
