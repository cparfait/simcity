import {
  BadgeStatut,
  BarreMasse,
  BoutonHistorique,
  ChampAgent,
  ModaleHistorique,
  ModaleProposition,
} from "@/components/parc";
import { ScriptsApres } from "@/components/scripts-apres";
import { Csrf, Modale, Onglets, type Option } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import { statut } from "@/lib/libelles";
import {
  type Filtres,
  lireFiltres,
  listeMateriels,
  listesMateriels,
  ONGLETS_MATERIELS,
  type OngletMateriels,
  ongletMateriels,
} from "@/modules/parc/materiels";
import { contextePage } from "@/server/page";

export const metadata = { title: "Matériels – SimCity" };

function Liste({
  nom,
  valeur,
  vide,
  options,
}: {
  nom: string;
  valeur: string;
  vide: string;
  options: Option[];
}) {
  return (
    <select name={nom} defaultValue={valeur}>
      <option value="">{vide}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function RechercheAvancee({
  onglet,
  f,
  actifs,
  nb,
  listes,
}: {
  onglet: OngletMateriels;
  f: Filtres;
  actifs: number;
  nb: number;
  listes: Awaited<ReturnType<typeof listesMateriels>>;
}) {
  const simples = (v: string[]) => v.map((x) => ({ value: x, label: x }));
  return (
    <div className={`card recherche-avancee ${actifs ? "" : "masque"}`} id="adv-search">
      <form method="GET" action="/materiels" className="form-grid">
        <input type="hidden" name="tab" value={onglet} />
        <div className="form-group form-full">
          <label htmlFor="f_q">
            Texte libre{" "}
            <span className="label-normal">
              (IMEI, n° de série, libellé d'inventaire, notes, marque, modèle, agent, service)
            </span>
          </label>
          <input
            type="text"
            id="f_q"
            name="f_q"
            defaultValue={f.q}
            placeholder="Ex : 35693803564, MOB-0042, Dupont..."
          />
        </div>
        <div className="form-group">
          <label>Marque</label>
          <Liste
            nom="f_brand"
            valeur={f.brand}
            vide="-- Toutes --"
            options={simples(listes.marques)}
          />
        </div>
        <div className="form-group">
          <label>Modèle</label>
          <Liste nom="f_model" valeur={f.model} vide="-- Tous --" options={listes.modeles} />
        </div>
        <div className="form-group">
          <label>Type de matériel</label>
          <Liste
            nom="f_category"
            valeur={f.category}
            vide="-- Tous --"
            options={simples(listes.categories)}
          />
        </div>
        <div className="form-group">
          <label>Statut</label>
          <Liste
            nom="f_status"
            valeur={f.status}
            vide="-- Tous --"
            options={listes.statuts.map((s) => ({ value: s, label: statut(s)[0] }))}
          />
        </div>
        <div className="form-group">
          <label>Service / Direction</label>
          <Liste
            nom="f_service"
            valeur={f.service}
            vide="-- Tous --"
            options={[{ value: "0", label: "— Sans service —" }, ...listes.services]}
          />
        </div>
        <div className="form-group">
          <label>
            <i className="bi bi-shield-check" /> MDM
          </label>
          <Liste
            nom="f_mdm"
            valeur={f.mdm}
            vide="-- Tous --"
            options={[
              { value: "1", label: "Piloté par le MDM" },
              { value: "0", label: "Hors MDM" },
            ]}
          />
        </div>
        <div className="form-group">
          <label>Affectation</label>
          <Liste
            nom="f_agent"
            valeur={f.agent}
            vide="-- Peu importe --"
            options={[
              { value: "yes", label: "Affecté à un utilisateur" },
              { value: "no", label: "Non affecté" },
            ]}
          />
        </div>
        <div className="form-group">
          <label>Ligne associée</label>
          <Liste
            nom="f_line"
            valeur={f.line}
            vide="-- Peu importe --"
            options={[
              { value: "yes", label: "Avec une ligne" },
              { value: "no", label: "Sans ligne" },
            ]}
          />
        </div>
        <div className="form-group">
          <label htmlFor="f_from">Acheté à partir du</label>
          <input type="date" id="f_from" name="f_from" defaultValue={f.from} />
        </div>
        <div className="form-group">
          <label htmlFor="f_to">Acheté jusqu'au</label>
          <input type="date" id="f_to" name="f_to" defaultValue={f.to} />
        </div>
        <div className="form-group form-full ligne-boutons">
          <button type="submit" className="btn-primary">
            <i className="bi bi-search" /> Rechercher
          </button>
          <a href={`/materiels?tab=${onglet}`} className="btn-secondary">
            <i className="bi bi-x-lg" /> Réinitialiser
          </a>
          {actifs ? <span className="muted">{nb} matériel(s) trouvé(s)</span> : null}
        </div>
      </form>
    </div>
  );
}

function FormulaireMateriel({
  act,
  action,
  csrf,
  listes,
}: {
  act: "add" | "edit";
  action: string;
  csrf: string;
  listes: Awaited<ReturnType<typeof listesMateriels>>;
}) {
  const id = (n: string) => `${act}-${n}`;
  return (
    <Modale
      id={`modal-${act}-device`}
      titre={`${act === "add" ? "Ajouter" : "Modifier"} un Matériel`}
    >
      <form method="POST" action={action} data-controle="materiel" data-act={act}>
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value={act} />
        {act === "edit" ? <input type="hidden" name="_id" id="edit-id-device" /> : null}
        <div className="form-grid">
          <div className="form-group form-full">
            <label htmlFor={id("model_id")}>Modèle *</label>
            <div className="qa-row">
              <select name="model_id" id={id("model_id")} required>
                <option value="">-- Choisir le modèle --</option>
                {listes.modeles.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-quickadd"
                data-action="ajout-rapide"
                data-entite="model"
                data-cible={id("model_id")}
                title="Ajouter un modèle"
              >
                <i className="bi bi-plus-lg" />
              </button>
            </div>
          </div>
          <div className="form-group">
            <label htmlFor={id("imei")}>IMEI 1 *</label>
            <input type="text" name="imei" id={id("imei")} required />
          </div>
          <div className="form-group">
            <label htmlFor={id("imei2")}>IMEI 2</label>
            <input type="text" name="imei2" id={id("imei2")} />
          </div>
          <div className="form-group">
            <label htmlFor={id("serial_number")}>Numéro de série</label>
            <input type="text" name="serial_number" id={id("serial_number")} />
          </div>
          <div className="form-group">
            <label htmlFor={id("inventory_label")}>
              <i className="bi bi-tag" /> Libellé d'inventaire
            </label>
            <input
              type="text"
              name="inventory_label"
              id={id("inventory_label")}
              placeholder="Ex: MOB-0042, IT-2024-001..."
            />
          </div>
          <div className="form-group">
            <label htmlFor={id("purchase_date")}>Date d'achat</label>
            <input type="date" name="purchase_date" id={id("purchase_date")} />
          </div>
          <div className="form-group">
            <label htmlFor={id("status")}>Statut</label>
            <select name="status" id={id("status")}>
              <option value="Stock">En Stock</option>
              <option value="Deployed">Déployé</option>
              <option value="Repair">En réparation</option>
            </select>
          </div>
          <ChampAgent act={act} />
          <div className="form-group form-full">
            <label htmlFor={id("service_id")}>Service</label>
            <div className="qa-row">
              <select name="service_id" id={id("service_id")}>
                <option value="">-- Sélectionner --</option>
                {listes.services.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-quickadd"
                data-action="ajout-rapide"
                data-entite="service"
                data-cible={id("service_id")}
                title="Ajouter un service"
              >
                <i className="bi bi-plus-lg" />
              </button>
            </div>
          </div>
          <div className="form-group form-full">
            <label className="case-encadree case-mdm">
              <input type="checkbox" name="mdm" id={id("mdm")} value="1" />
              <span>
                <strong className="txt-success">
                  <i className="bi bi-shield-check" /> Piloté par le MDM
                </strong>
                <span className="case-aide">
                  {" "}
                  — l'appareil est enrôlé dans la solution de gestion de flotte
                </span>
              </span>
            </label>
          </div>
          <div className="form-group form-full">
            <label htmlFor={id("notes")}>Notes</label>
            <textarea name="notes" id={id("notes")} rows={2} />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            data-action="modal-close"
            data-modal={`modal-${act}-device`}
          >
            Annuler
          </button>
          <button type="submit" className="btn-primary">
            Enregistrer
          </button>
        </div>
      </form>
    </Modale>
  );
}

export default async function Materiels({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { csrf } = await contextePage();
  const sp = await searchParams;
  const onglet = ongletMateriels(sp.tab);
  const f = lireFiltres(sp);
  const actifs = Object.values(f).filter(Boolean).length;
  const archive = onglet === "archive";
  const action = `/materiels?tab=${onglet}`;
  const [materiels, listes] = await Promise.all([
    listeMateriels(onglet, f),
    listesMateriels(onglet),
  ]);

  return (
    <>
      {!archive ? (
        <div className="page-header">
          <button
            type="button"
            className="btn-primary"
            data-action="modal-open"
            data-modal="modal-add-device"
          >
            + Ajouter un équipement
          </button>
        </div>
      ) : null}

      <Onglets
        onglets={(Object.keys(ONGLETS_MATERIELS) as OngletMateriels[]).map((k) => ({
          href: `/materiels?tab=${k}`,
          libelle: ONGLETS_MATERIELS[k].libelle,
          icone: ONGLETS_MATERIELS[k].icone,
          actif: k === onglet,
        }))}
      />

      <div className="search-bar-wrap search-bar-inline">
        <div className="search-bar recherche-large">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Rechercher IMEI, Modèle, Agent..."
            data-table-search="tbody-dev"
            data-count="count"
          />
        </div>
        <button
          type="button"
          className="btn-secondary nowrap"
          data-action="bascule"
          data-cible="adv-search"
        >
          <i className="bi bi-sliders" /> Recherche avancée
          {actifs ? <span className="badge badge-info badge-mini">{actifs}</span> : null}
        </button>
        <div className="search-count" id="count" />
      </div>

      <RechercheAvancee
        onglet={onglet}
        f={f}
        actifs={actifs}
        nb={materiels.length}
        listes={listes}
      />

      <BarreMasse type="device" archive={archive} action={action} csrf={csrf} />

      <div className="card carte-defilante">
        <table className="data-table">
          <thead>
            <tr>
              <th className="col-case">
                <input
                  type="checkbox"
                  id="chk-all-device"
                  title="Tout sélectionner"
                  data-masse-tout="device"
                />
              </th>
              <th>Modèle</th>
              <th>Type</th>
              <th>Identifiants</th>
              <th>Affectation</th>
              <th>Statut</th>
              <th title="Périphérique piloté par le MDM">MDM</th>
              <th>Date d'achat</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-dev">
            {materiels.length === 0 ? (
              <tr>
                <td colSpan={9} className="empty-cell">
                  {actifs
                    ? "Aucun matériel ne correspond à la recherche"
                    : "Aucun équipement dans cet onglet"}
                </td>
              </tr>
            ) : null}
            {materiels.map(
              ({
                ligne: d,
                marque,
                modele,
                categorie,
                serviceName,
                ligneAssociee,
                achat,
                historique,
              }) => {
                const [libelleStatut, classeStatut] = statut(d.status);
                return (
                  <tr key={d.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="bulk-chk-device"
                        value={d.id}
                        data-masse="device"
                      />
                    </td>
                    <td>
                      <strong>
                        {marque} {modele}
                      </strong>
                    </td>
                    <td>
                      <span className="badge badge-muted">{categorie || "N/A"}</span>
                    </td>
                    <td>
                      IMEI: <code className="ref">{d.imei}</code>
                      <br />
                      <span className="muted">S/N: {d.serial_number || "-"}</span>
                      {d.inventory_label ? (
                        <>
                          <br />
                          <span className="badge badge-muted badge-inventaire">
                            <i className="bi bi-tag" /> {d.inventory_label}
                          </span>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {d.agent_id ? (
                        <a
                          data-action="voir-agent"
                          data-id={d.agent_id ?? ""}
                          data-nom={`${d.first_name} ${d.last_name}`.trim()}
                          href={`/utilisateurs/${d.agent_id}`}
                          className="cell-link lien-agent"
                          title="Ouvrir la fiche utilisateur"
                        >
                          <strong>{`${d.first_name} ${d.last_name}`.trim()}</strong>
                        </a>
                      ) : (
                        <strong className="muted">Non affecté</strong>
                      )}
                      <br />
                      <span className="muted">
                        <i className="bi bi-building" /> {serviceName || "-"}
                      </span>
                    </td>
                    <td>
                      <BadgeStatut libelle={libelleStatut} classe={classeStatut} />
                    </td>
                    <td>
                      {d.mdm ? (
                        <span className="badge badge-success" title="Piloté par le MDM">
                          <i className="bi bi-shield-check" /> MDM
                        </span>
                      ) : (
                        <span className="muted" title="Non piloté par le MDM">
                          —
                        </span>
                      )}
                    </td>
                    <td>{achat ? achat.toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "-"}</td>
                    <td className="actions">
                      {!archive ? (
                        <>
                          <button
                            type="button"
                            className="btn-icon btn-edit"
                            title="Modifier"
                            data-action="edit"
                            data-ent="device"
                            data-ligne={JSON.stringify(d)}
                          >
                            <i className="bi bi-pencil" />
                          </button>
                          <BoutonHistorique historique={historique} />
                          <button
                            type="button"
                            className="btn-icon btn-del"
                            title="Archiver (Casse, Perte...)"
                            data-action="archiver-materiel"
                            data-id={d.id}
                            data-line={ligneAssociee?.id ?? ""}
                            data-libelle={
                              ligneAssociee ? formatPhone(ligneAssociee.phoneNumber) : ""
                            }
                          >
                            <i className="bi bi-archive" />
                          </button>
                        </>
                      ) : (
                        <>
                          <BoutonHistorique historique={historique} />
                          <form method="POST" action={action} className="form-inline">
                            <Csrf jeton={csrf} />
                            <input type="hidden" name="_action" value="restore" />
                            <input type="hidden" name="_id" value={d.id} />
                            <button
                              type="submit"
                              className="btn-icon txt-success"
                              title="Restaurer au Stock"
                            >
                              <i className="bi bi-arrow-counterclockwise" />
                            </button>
                          </form>
                        </>
                      )}
                    </td>
                  </tr>
                );
              },
            )}
          </tbody>
        </table>
      </div>

      <Modale
        id="modal-archive-device"
        classe="modal-moyenne"
        titre={
          <>
            <i className="bi bi-archive" /> Archiver un matériel
          </>
        }
      >
        <form method="POST" action={action} className="modal-corps">
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="archive" />
          <input type="hidden" name="_id" id="archive-device-id" />
          <input type="hidden" name="archive_also_line_id" id="archive-device-line-id" />
          <div className="form-grid">
            <div className="form-group form-full">
              <label htmlFor="archive-device-reason">Motif de l'archivage *</label>
              <select name="archive_reason" id="archive-device-reason" required>
                <option value="">-- Sélectionner --</option>
                <option value="Perdu">📵 Perdu</option>
                <option value="Volé">🚨 Volé</option>
                <option value="Cassé">💥 Cassé / HS</option>
                <option value="Obsolète">⚡ Obsolète / Réformé</option>
              </select>
            </div>
            <div className="form-group form-full">
              <label htmlFor="archive-device-comment">
                Commentaire <span className="label-normal">(optionnel)</span>
              </label>
              <textarea
                name="archive_comment"
                id="archive-device-comment"
                rows={2}
                placeholder="Informations complémentaires..."
              />
            </div>
            <div
              id="archive-device-line-section"
              className="form-group form-full"
              style={{ display: "none" }}
            >
              <label className="case-encadree">
                <input
                  type="checkbox"
                  name="archive_also_line"
                  id="archive-device-also-line"
                  value="1"
                />
                <span>
                  <strong>Archiver aussi la ligne associée</strong>
                  <span id="archive-device-line-label" className="case-detail" />
                </span>
              </label>
            </div>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              data-action="modal-close"
              data-modal="modal-archive-device"
            >
              Annuler
            </button>
            <button type="submit" className="btn-primary btn-danger-plein">
              <i className="bi bi-archive" /> Archiver
            </button>
          </div>
        </form>
      </Modale>

      <FormulaireMateriel act="add" action={action} csrf={csrf} listes={listes} />
      <FormulaireMateriel act="edit" action={action} csrf={csrf} listes={listes} />
      <ModaleHistorique />
      <ModaleProposition />
      <ScriptsApres srcs={["/js/parc.js"]} />
    </>
  );
}
