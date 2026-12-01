import { notFound } from "next/navigation";
import { ScriptsApres } from "@/components/scripts-apres";
import {
  BarreRecherche,
  BoutonModifier,
  type Champ,
  Csrf,
  FormAction,
  FormulairesEntite,
  Modale,
  Onglets,
} from "@/components/ui";
import { VueApi } from "@/modules/api/vues";
import { VueMaintenance } from "@/modules/maintenance/vues";
import { sousOnglet } from "@/modules/parametres/server";
import { VueParametres } from "@/modules/parametres/vues";
import {
  CATEGORIES_MODELE,
  type CleOnglet,
  estOnglet,
  type Ligne,
  lignesOnglet,
  ONGLETS,
} from "@/modules/referentiels/server";
import { estVrai, getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";

export const metadata = { title: "Référentiels et Paramètres – SimCity" };

const COLONNES: Record<Exclude<CleOnglet, "parametres">, [string, string][]> = {
  services: [
    ["Nom", "name"],
    ["Direction", "direction"],
    ["Lignes", "nb_lines"],
    ["Matériels", "nb_devices"],
    ["Visa Chef de service", "chef_name"],
    ["Visa D.G.A.", "dga_name"],
    ["Notes", "notes"],
  ],
  modeles: [
    ["Marque", "brand"],
    ["Modèle", "name"],
    ["Catégorie", "category"],
  ],
  forfaits: [
    ["Opérateur", "operator_name"],
    ["Nom du forfait", "name"],
    ["Data", "data_limit"],
    ["Notes", "notes"],
  ],
  operateurs: [
    ["Opérateur", "name"],
    ["Site web", "website"],
    ["Notes", "notes"],
  ],
  facturation: [
    ["N° de Compte", "account_number"],
    ["Nom / Entité", "name"],
    ["Notes", "notes"],
  ],
  admins: [
    ["Identifiant", "username"],
    ["Nom", "last_name"],
    ["Prénom", "first_name"],
    ["Email", "email"],
    ["Créé le", "created_at"],
  ],
};

function champs(
  onglet: CleOnglet,
  operateurs: { value: string; label: string }[],
  superAdmin: boolean,
): Champ[] {
  switch (onglet) {
    case "services":
      return [
        { type: "text", nom: "name", libelle: "Nom", requis: true },
        { type: "text", nom: "direction", libelle: "Direction" },
        {
          type: "note",
          texte:
            "Valideurs du circuit « Demandes de téléphone » — pré-remplis à chaque demande de ce service.",
        },
        {
          type: "text",
          nom: "chef_name",
          libelle: "Chef de service (visa)",
          placeholder: "Prénom Nom",
        },
        {
          type: "email",
          nom: "chef_email",
          libelle: "E-mail du chef de service",
          placeholder: "chef@collectivite.fr",
        },
        {
          type: "text",
          nom: "dga_name",
          libelle: "D.G.A. de secteur (visa)",
          placeholder: "Prénom Nom",
        },
        {
          type: "email",
          nom: "dga_email",
          libelle: "E-mail du D.G.A.",
          placeholder: "dga@collectivite.fr",
        },
        { type: "textarea", nom: "notes", libelle: "Notes", pleine: true },
      ];
    case "modeles":
      return [
        { type: "text", nom: "brand", libelle: "Marque", requis: true },
        { type: "text", nom: "name", libelle: "Modèle", requis: true },
        {
          type: "select",
          nom: "category",
          libelle: "Catégorie",
          pleine: true,
          options: CATEGORIES_MODELE.map((c) => ({ value: c, label: c })),
        },
      ];
    case "forfaits":
      return [
        {
          type: "select",
          nom: "operator_id",
          libelle: "Opérateur *",
          pleine: true,
          requis: true,
          vide: "-- Sélectionner un opérateur --",
          options: operateurs,
          ajoutRapide: { entite: "operator", titre: "Ajouter un opérateur" },
        },
        { type: "text", nom: "name", libelle: "Nom du Forfait *", requis: true },
        { type: "text", nom: "data_limit", libelle: "Data Limit", placeholder: "ex: 50 Go" },
        { type: "textarea", nom: "notes", libelle: "Notes", pleine: true },
      ];
    case "operateurs":
      return [
        {
          type: "text",
          nom: "name",
          libelle: "Nom de l'opérateur *",
          requis: true,
          pleine: true,
          placeholder: "ex: SFR, Orange, Bouygues...",
        },
        {
          type: "url",
          nom: "website",
          libelle: "Site web",
          pleine: true,
          placeholder: "https://...",
          aide: "Repris comme raccourci dans la barre latérale et sur Facturation / Contrôle → Factures : indiquez de préférence l'espace client, page des factures, plutôt que le site vitrine.",
        },
        { type: "textarea", nom: "notes", libelle: "Notes", pleine: true },
      ];
    case "facturation":
      return [
        { type: "text", nom: "account_number", libelle: "N° Compte Facturation", requis: true },
        { type: "text", nom: "name", libelle: "Nom / Entité" },
        { type: "textarea", nom: "notes", libelle: "Notes", pleine: true },
      ];
    case "admins": {
      const base: Champ[] = [
        { type: "text", nom: "last_name", libelle: "Nom *", annuaire: true },
        { type: "text", nom: "first_name", libelle: "Prénom *" },
        { type: "email", nom: "email", libelle: "Adresse e-mail", pleine: true },
        { type: "text", nom: "username", libelle: "Identifiant (login) *", requis: true },
        { type: "password", nom: "password", libelle: "Mot de passe *", requisAjout: true },
      ];
      if (superAdmin) {
        base.push({
          type: "case",
          nom: "is_admin",
          libelle: "Super-administrateur",
          aide: "accès à la réinitialisation de la base de données",
        });
      }
      return base;
    }
    case "parametres":
      return [];
  }
}

function Cellule({
  onglet,
  cle,
  ligne,
  moiId,
}: {
  onglet: CleOnglet;
  cle: string;
  ligne: Ligne;
  moiId: string;
}) {
  const v = ligne[cle];
  const t = v === null || v === undefined ? "" : String(v);
  if (onglet === "admins" && cle === "username") {
    return (
      <>
        {t}
        {ligne.auth_source === "ldap" ? (
          <span
            className="badge badge-info badge-mini"
            title="Compte Active Directory : authentification via LDAP, pas de mot de passe local"
          >
            <i className="bi bi-globe2" /> AD
          </span>
        ) : null}
        {!ligne.active ? (
          <span className="badge badge-warning badge-mini">
            <i className="bi bi-lock" /> Désactivé
          </span>
        ) : ligne.id === moiId ? (
          <span className="badge badge-info badge-mini">
            <i className="bi bi-person" /> Vous
          </span>
        ) : null}
      </>
    );
  }
  if (onglet === "operateurs" && cle === "website" && t.trim()) {
    // Libellé court : un lien d'espace client fait facilement 100 caractères.
    return (
      <a href={t} target="_blank" rel="noopener noreferrer" title={t} className="lien-ouvrir">
        <i className="bi bi-box-arrow-up-right" />
        Ouvrir
      </a>
    );
  }
  if (onglet === "services" && (cle === "nb_lines" || cle === "nb_devices") && Number(v) > 0) {
    const page = cle === "nb_lines" ? "lignes" : "materiels";
    return (
      <a
        href={`/${page}?q=${encodeURIComponent(String(ligne.name ?? ""))}`}
        title={`Voir les ${cle === "nb_lines" ? "lignes" : "matériels"} de ce service`}
        className="lien-compteur"
      >
        {t}
      </a>
    );
  }
  return <>{t}</>;
}

export default async function Referentiel({
  params,
  searchParams,
}: {
  params: Promise<{ onglet: string }>;
  searchParams: Promise<{ sub?: string }>;
}) {
  const { onglet } = await params;
  if (!estOnglet(onglet)) notFound();
  const { user, csrf, search } = await contextePage();
  const def = ONGLETS[onglet];
  const action = `/referentiels/${onglet}`;

  const onglets = (Object.keys(ONGLETS) as CleOnglet[]).map((k) => ({
    href: `/referentiels/${k}`,
    libelle: ONGLETS[k].libelle,
    icone: ONGLETS[k].icone,
    actif: k === onglet,
  }));

  if (onglet === "parametres") {
    const sub = sousOnglet((await searchParams).sub, user.isSuperAdmin);
    return (
      <>
        <Onglets onglets={onglets} />
        <VueParametres
          sub={sub}
          user={user}
          csrf={csrf}
          extra={
            sub === "api" ? (
              <>
                <VueApi csrf={csrf} />
                <ScriptsApres srcs={["/js/bon.js"]} />
              </>
            ) : sub === "maintenance" ? (
              <>
                <VueMaintenance csrf={csrf} search={search} />
                <ScriptsApres srcs={["/js/maintenance.js"]} />
              </>
            ) : undefined
          }
        />
      </>
    );
  }

  const [lignes, operateurs, cfg] = await Promise.all([
    lignesOnglet(onglet),
    prisma.operator.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    onglet === "admins" ? getSettings() : Promise.resolve({} as Record<string, string>),
  ]);
  const colonnes = COLONNES[onglet];
  const ldapActif = estVrai(cfg.ldap_enabled) && Boolean(cfg.ldap_server);

  return (
    <>
      <Onglets onglets={onglets} />

      {onglet === "admins" ? (
        <div className={`bandeau-ldap ${ldapActif ? "actif" : ""}`}>
          <span>
            <i className="bi bi-globe2" /> <strong>Authentification Active Directory :</strong>{" "}
            {ldapActif ? (
              <>
                <span className="txt-success">
                  <strong>activée</strong>
                </span>{" "}
                <span className="muted">
                  — serveur : <code>{cfg.ldap_server}</code>
                  {cfg.ldap_required_group ? (
                    <>
                      {" "}
                      · groupe requis : <code>{cfg.ldap_required_group}</code>
                    </>
                  ) : (
                    <>
                      {" "}
                      · <strong className="txt-warning">⚠️ aucun groupe requis</strong>
                    </>
                  )}
                  {cfg.ldap_admin_group ? (
                    <>
                      {" "}
                      · super-admins : <code>{cfg.ldap_admin_group}</code>
                    </>
                  ) : null}
                </span>
              </>
            ) : (
              <span className="muted">désactivée</span>
            )}
          </span>
          {user.isSuperAdmin ? (
            <a href="/referentiels/parametres" className="btn-secondary">
              <i className="bi bi-gear" /> Configurer
            </a>
          ) : null}
        </div>
      ) : null}

      <BarreRecherche
        tbody="tbody-refs"
        compteur="count"
        ajout={
          onglet !== "admins" || user.isSuperAdmin
            ? { modale: `modal-add-${def.ent}`, libelle: def.ajout }
            : undefined
        }
      />

      <div className="card carte-defilante">
        <table className="data-table">
          <thead>
            <tr>
              {colonnes.map(([nom]) => (
                <th key={nom}>{nom}</th>
              ))}
              {onglet === "admins" ? <th>Signature (visa DSI)</th> : null}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-refs">
            {lignes.length === 0 ? (
              <tr>
                <td
                  colSpan={colonnes.length + (onglet === "admins" ? 2 : 1)}
                  className="empty-cell"
                >
                  Aucune donnée
                </td>
              </tr>
            ) : null}
            {lignes.map((ligne) => {
              const estSoi = onglet === "admins" && ligne.id === user.id;
              const { signature, ...sansSignature } = ligne;
              return (
                <tr key={String(ligne.id)}>
                  {colonnes.map(([nom, cle]) => (
                    <td key={nom}>
                      <Cellule onglet={onglet} cle={cle} ligne={ligne} moiId={user.id} />
                    </td>
                  ))}
                  {onglet === "admins" ? (
                    <td>
                      {signature ? (
                        <img src={String(signature)} alt="Signature" className="signature-mini" />
                      ) : (
                        <span className="sans-signature">— aucune —</span>
                      )}
                    </td>
                  ) : null}
                  <td className="actions">
                    {onglet === "admins" ? (
                      <>
                        {!estSoi && user.isSuperAdmin ? (
                          ligne.active ? (
                            <FormAction
                              action={action}
                              csrf={csrf}
                              valeurs={{ _action: "disable", _id: String(ligne.id) }}
                              confirmation={`Désactiver le compte « ${ligne.username} » ? Il ne pourra plus se connecter.`}
                              titre="Désactiver ce compte"
                              icone="bi-lock"
                              couleur="warning"
                            />
                          ) : (
                            <FormAction
                              action={action}
                              csrf={csrf}
                              valeurs={{ _action: "enable", _id: String(ligne.id) }}
                              confirmation={`Réactiver le compte « ${ligne.username} » ?`}
                              titre="Réactiver ce compte"
                              icone="bi-unlock"
                              couleur="success"
                            />
                          )
                        ) : null}
                        {estSoi || user.isSuperAdmin ? (
                          <button
                            type="button"
                            className="btn-icon txt-primary"
                            title={
                              estSoi
                                ? "Ma signature (visa DSI)"
                                : "Signature (visa DSI) de ce compte"
                            }
                            data-action="signature-dsi"
                            data-id={String(ligne.id)}
                            data-nom={
                              `${ligne.first_name} ${ligne.last_name}`.trim() ||
                              String(ligne.username)
                            }
                            data-signature={String(signature ?? "")}
                          >
                            <i className="bi bi-pencil-square" />
                          </button>
                        ) : null}
                        {estSoi || user.isSuperAdmin ? (
                          <BoutonModifier ent="admin" ligne={sansSignature} />
                        ) : null}
                        {!estSoi && user.isSuperAdmin ? (
                          <FormAction
                            action={action}
                            csrf={csrf}
                            valeurs={{ _action: "delete", _id: String(ligne.id) }}
                            confirmation={`Supprimer définitivement le compte « ${ligne.username} » ?`}
                            titre="Supprimer ce compte"
                            icone="bi-trash3"
                            classe="btn-del"
                          />
                        ) : null}
                      </>
                    ) : (
                      <BoutonModifier ent={def.ent} ligne={ligne} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {onglet === "admins" ? (
        <Modale
          id="modal-signature"
          titre={
            <>
              <i className="bi bi-pencil-square" /> Signature (visa DSI) —{" "}
              <span id="sig-admin-name" />
            </>
          }
        >
          <form method="POST" action={action} id="dsi-sig-form" className="modal-corps">
            <Csrf jeton={csrf} />
            <input type="hidden" name="_action" value="signature" />
            <input type="hidden" name="_id" id="sig-admin-id" />
            <input type="hidden" name="signature_data" id="dsi-sig-data" />
            <p className="texte-explication">
              Cette signature est apposée dans le cadre <strong>« Visa de la DSI »</strong> des bons
              générés par <strong>ce compte</strong>. Elle est copiée dans chaque bon au moment de
              la génération (un bon déjà émis ne change jamais).
            </p>
            <div id="sig-current" className="signature-actuelle">
              <img id="sig-current-img" src="data:," alt="Signature actuelle" />
              <button
                type="submit"
                name="delete_signature"
                value="1"
                className="btn-secondary txt-danger"
                data-confirmer="Supprimer cette signature ?"
              >
                <i className="bi bi-trash3" /> Supprimer cette signature
              </button>
            </div>
            <label id="sig-canvas-label" htmlFor="dsiSigCanvas">
              Dessiner la signature
            </label>
            <div className="cadre-signature">
              <canvas id="dsiSigCanvas" height={140} suppressHydrationWarning />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" data-action="signature-effacer">
                <i className="bi bi-trash3" /> Effacer le cadre
              </button>
              <button type="submit" className="btn-primary" id="dsi-sig-save" disabled>
                <i className="bi bi-save" /> Enregistrer la signature
              </button>
            </div>
          </form>
        </Modale>
      ) : null}
      {onglet === "admins" ? <ScriptsApres srcs={["/js/signature-dsi.js"]} /> : null}

      {onglet !== "admins" || user.isSuperAdmin ? (
        <FormulairesEntite
          ent={def.ent}
          action={action}
          csrf={csrf}
          champs={champs(
            onglet,
            operateurs.map((o) => ({ value: String(o.id), label: o.name ?? "" })),
            user.isSuperAdmin,
          )}
          champsModif={
            onglet === "admins"
              ? champs(onglet, [], user.isSuperAdmin).map((c) =>
                  c.type === "password"
                    ? { ...c, libelle: "Mot de passe (Laissez vide pour ne pas modifier)" }
                    : c,
                )
              : undefined
          }
        />
      ) : (
        <FormulairesEntite
          ent="admin"
          action={action}
          csrf={csrf}
          champs={[]}
          champsModif={champs("admins", [], false).map((c) =>
            c.type === "password"
              ? { ...c, libelle: "Mot de passe (Laissez vide pour ne pas modifier)" }
              : c,
          )}
        />
      )}
    </>
  );
}
