import {
  BarreRecherche,
  BoutonModifier,
  type Champ,
  FormAction,
  FormulairesEntite,
  Onglets,
} from "@/components/ui";
import { listeAgents } from "@/modules/agents/server";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";

export const metadata = { title: "Utilisateurs – SimCity" };

const COLONNES: [string, "last_name" | "first_name" | "fonction" | "email" | "service_name"][] = [
  ["Nom", "last_name"],
  ["Prénom", "first_name"],
  ["Fonction", "fonction"],
  ["Email", "email"],
  ["Service", "service_name"],
];

export default async function Utilisateurs({
  searchParams,
}: {
  searchParams: Promise<{ arch?: string }>;
}) {
  const { csrf } = await contextePage();
  const archives = (await searchParams).arch === "1";
  const [{ lignes, actifs, partis }, services] = await Promise.all([
    listeAgents(archives),
    prisma.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const action = archives ? "/utilisateurs?arch=1" : "/utilisateurs";
  const champs: Champ[] = [
    { type: "text", nom: "last_name", libelle: "Nom *", requis: true, annuaire: true },
    { type: "text", nom: "first_name", libelle: "Prénom *", requis: true },
    {
      type: "text",
      nom: "fonction",
      libelle: "Fonction",
      pleine: true,
      placeholder: "ex : Responsable voirie",
    },
    { type: "email", nom: "email", libelle: "Adresse e-mail", pleine: true },
    {
      type: "select",
      nom: "service_id",
      libelle: "Service / Direction",
      pleine: true,
      vide: "-- Aucun --",
      options: services.map((s) => ({ value: String(s.id), label: s.name ?? "" })),
      ajoutRapide: { entite: "service", titre: "Ajouter un service" },
    },
  ];

  return (
    <>
      <Onglets
        onglets={[
          {
            href: "/utilisateurs",
            libelle: "Actifs",
            icone: "bi-people",
            actif: !archives,
            badge: actifs,
          },
          {
            href: "/utilisateurs?arch=1",
            libelle: "Partis",
            icone: "bi-archive",
            actif: archives,
            badge: partis,
          },
        ]}
      />
      <BarreRecherche
        tbody="tbody-refs"
        compteur="count"
        ajout={{ modale: "modal-add-agent", libelle: "Ajouter un(e) utilisateur(trice)" }}
      />
      <div className="card carte-defilante">
        <table className="data-table">
          <thead>
            <tr>
              {COLONNES.map(([nom]) => (
                <th key={nom}>{nom}</th>
              ))}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-refs">
            {lignes.length === 0 ? (
              <tr>
                <td colSpan={COLONNES.length + 1} className="empty-cell">
                  Aucune donnée
                </td>
              </tr>
            ) : null}
            {lignes.map((a) => (
              <tr key={a.id} className={a.archived ? "ligne-partie" : undefined}>
                {COLONNES.map(([nom, cle]) => (
                  <td key={nom}>
                    {nom === "Nom" && a.archived ? (
                      <>
                        {a.last_name}{" "}
                        <span className="badge badge-danger badge-mini">
                          <i className="bi bi-archive" /> Parti
                        </span>
                      </>
                    ) : cle === "service_name" && a.service_name.trim() ? (
                      <span
                        className="cell-link"
                        data-refs-filter={a.service_name}
                        title="Filtrer sur ce service"
                      >
                        {a.service_name}
                      </span>
                    ) : (
                      a[cle]
                    )}
                  </td>
                ))}
                <td className="actions">
                  <a
                    data-action="voir-agent"
                    data-id={a.id}
                    data-nom={`${a.first_name} ${a.last_name}`.trim()}
                    href={`/utilisateurs/${a.id}`}
                    className="btn-icon txt-primary"
                    title="Voir la Fiche Utilisateur"
                  >
                    <i className="bi bi-eye" />
                  </a>
                  {!a.archived ? (
                    <>
                      <BoutonModifier ent="agent" ligne={a} />
                      <FormAction
                        action={action}
                        csrf={csrf}
                        valeurs={{ _action: "archive", _id: a.id }}
                        confirmation="Archiver cet agent ? Son téléphone retournera en stock et sa ligne sera libérée automatiquement."
                        titre="Archiver (Départ de la société)"
                        icone="bi-archive"
                        classe="btn-del"
                      />
                    </>
                  ) : (
                    <FormAction
                      action={action}
                      csrf={csrf}
                      valeurs={{ _action: "restore", _id: a.id }}
                      confirmation="Restaurer cet agent dans la liste active ?"
                      titre="Restaurer (Retour dans la société)"
                      icone="bi-arrow-counterclockwise"
                      couleur="success"
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <FormulairesEntite ent="agent" action={action} csrf={csrf} champs={champs} />
    </>
  );
}
