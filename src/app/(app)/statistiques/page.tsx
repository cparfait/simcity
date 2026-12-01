import { ScriptsApres } from "@/components/scripts-apres";
import type { Graphique } from "@/modules/tableau/server";
import { statistiques } from "@/modules/tableau/statistiques";
import { contextePage } from "@/server/page";

export const metadata = { title: "Statistiques – SimCity" };

const nombre = (n: number, d = 0) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });

function Carte({
  titre,
  icone,
  g,
  vide = "Aucune donnée pour l'instant.",
}: {
  titre: string;
  icone: string;
  g: Graphique;
  vide?: string;
}) {
  return (
    <div className="card sans-marge">
      <div className="card-header">
        <span>
          <i className={`bi bi-${icone}`} /> {titre}
        </span>
      </div>
      <div className="zone-graphique haute">
        {g.labels.length ? (
          <canvas data-graphique={JSON.stringify(g)} />
        ) : (
          <div className="graphique-vide">{vide}</div>
        )}
      </div>
    </div>
  );
}

function Chiffre({
  valeur,
  libelle,
  couleur,
  centre,
  children,
}: {
  valeur: React.ReactNode;
  libelle: string;
  couleur: string;
  centre?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`card sans-marge chiffre-stat${centre ? " centre" : ""}`}
      style={{ borderLeftColor: couleur }}
    >
      <div className="chiffre-valeur" style={centre ? { color: couleur } : undefined}>
        {valeur}
      </div>
      <div className="chiffre-libelle">{libelle}</div>
      {children}
    </div>
  );
}

/** Statistiques (port de ?page=stats). */
export default async function Statistiques() {
  await contextePage();
  const s = await statistiques();
  const g = s.graphiques;
  const f = s.facturation;
  return (
    <div className="page-stats">
      <div className="grille-chiffres">
        <Chiffre valeur={s.chiffres.agents} libelle="👤 Utilisateurs" couleur="var(--success)" />
        <Chiffre valeur={s.chiffres.lignesActives} libelle="📞 Lignes actives" couleur="#2563eb" />
        <Chiffre
          valeur={s.chiffres.materielsActifs}
          libelle="📱 Matériels actifs"
          couleur="#7c3aed"
        />
        <Chiffre valeur={s.chiffres.deployes} libelle="🚀 Déployés" couleur="#0891b2" />
        <Chiffre
          valeur={s.chiffres.demandesTotal}
          libelle="📨 Demandes (total)"
          couleur="#d97706"
        />
        <Chiffre
          valeur={s.chiffres.demandesOuvertes}
          libelle="⏳ Demandes en cours"
          couleur="#dc2626"
        />
      </div>

      <h3 className="titre-stats">
        <i className="bi bi-hdd-stack" /> Parc &amp; stock
      </h3>
      <div className="grille-2">
        <Carte titre="Matériels par marque" icone="phone" g={g.marques} />
        <Carte titre="Statut des matériels" icone="pie-chart" g={g.statutsMateriel} />
        <Carte titre="Lignes par opérateur" icone="broadcast" g={g.operateurs} />
        <Carte titre="Lignes par forfait" icone="globe2" g={g.forfaits} />
      </div>
      <div className="grille-3">
        <Chiffre valeur={s.sims.esim} libelle="eSIM" couleur="#7c3aed" centre />
        <Chiffre valeur={s.sims.simPhysiques} libelle="SIM physique" couleur="#2563eb" centre />
        <Chiffre valeur={s.sims.byod} libelle="Appareils perso (BYOD)" couleur="#0891b2" centre />
      </div>

      <h3 className="titre-stats">
        <i className="bi bi-building" /> Par service / direction
      </h3>
      <Carte titre="Lignes & matériels par service (top 10)" icone="bar-chart" g={g.services} />

      <h3 className="titre-stats">
        <i className="bi bi-inbox" /> Demandes de téléphone
      </h3>
      <div className="grille-3">
        <Chiffre
          valeur={s.demandes.validees}
          libelle="Validées / livrées"
          couleur="var(--success)"
          centre
        />
        <Chiffre valeur={s.demandes.refusees} libelle="Refusées" couleur="var(--danger)" centre />
        <Chiffre
          valeur={s.demandes.delai !== null ? `${nombre(s.demandes.delai, 1)} j` : "—"}
          libelle="Délai moyen du circuit"
          couleur="var(--primary)"
          centre
        />
      </div>
      <div className="grille-2">
        <Carte titre="Demandes par mois (12 mois)" icone="calendar3" g={g.demandesMois} />
        <Carte titre="Répartition par statut" icone="pie-chart" g={g.demandesStatut} />
        <Carte titre="Par type de demande" icone="tags" g={g.demandesType} />
        <Carte
          titre="Motifs de remplacement"
          icone="exclamation-triangle"
          g={g.demandesMotif}
          vide="Aucun renouvellement avec motif."
        />
      </div>

      {f ? (
        <>
          <h3 className="titre-stats">
            <i className="bi bi-receipt" /> Facturation{" "}
            <a href="/facturation" className="lien-analyse">
              analyse détaillée →
            </a>
          </h3>
          <div className="grille-3">
            <Chiffre
              valeur={`${nombre(f.total)} €`}
              libelle="Dernier mois facturé (HT)"
              couleur="var(--primary)"
              centre
            >
              {f.manquants.length ? (
                <div
                  className="txt-warning tres-petit"
                  title={`Compte(s) facturé(s) les mois précédents mais absent(s) du dernier mois : ${f.manquants.join(", ")}`}
                >
                  <i className="bi bi-exclamation-triangle" /> total probablement partiel —{" "}
                  {f.manquants.length} compte(s) sans facture
                </div>
              ) : null}
            </Chiffre>
            <Chiffre
              valeur={`${nombre(f.horsForfait, 2)} €`}
              libelle="Hors-forfait du mois"
              couleur="var(--warning)"
              centre
            />
            <Chiffre
              valeur={`${nombre(f.moyenne, 2)} €`}
              libelle="Coût moyen par ligne"
              couleur="var(--info)"
              centre
            />
          </div>
          <div className="grille-2">
            <Carte titre="Coût mensuel des lignes (€ HT)" icone="graph-up" g={f.mensuel} />
            <Carte
              titre="Coût par service (top 10, dernier mois)"
              icone="building"
              g={f.services}
              vide="Aucune ligne facturée rattachée à un service — voir le rapprochement."
            />
          </div>
        </>
      ) : null}

      <h3 className="titre-stats">
        <i className="bi bi-tools" /> Incidents &amp; renouvellement
      </h3>
      <div className="grille-2">
        <Carte
          titre="Matériels archivés par motif"
          icone="trash3"
          g={g.archives}
          vide="Aucun matériel archivé."
        />
        <Carte
          titre="Vieillissement du parc (matériels actifs)"
          icone="hourglass-split"
          g={g.age}
        />
        <Carte
          titre="Changements de SIM par motif"
          icone="sim"
          g={g.sim}
          vide="Aucun changement de SIM."
        />
      </div>
      <ScriptsApres srcs={["/vendor/chart.umd.min.js", "/js/graphiques.js"]} />
    </div>
  );
}
