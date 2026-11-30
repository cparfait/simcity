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
  listeLignes,
  listesFormulaireLigne,
  ONGLETS_LIGNES,
  type OngletLignes,
  ongletLignes,
} from "@/modules/parc/lignes";
import { contextePage } from "@/server/page";

export const metadata = { title: "Lignes & SIM – SimCity" };

function Select({
  act,
  nom,
  options,
  ajout,
}: {
  act: string;
  nom: string;
  options: Option[];
  ajout?: { entite: string; titre: string };
}) {
  const select = (
    <select name={nom} id={`${act}-${nom}`}>
      <option value="">-- Sélectionner --</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  if (!ajout) return select;
  return (
    <div className="qa-row">
      {select}
      <button
        type="button"
        className="btn-quickadd"
        data-action="ajout-rapide"
        data-entite={ajout.entite}
        data-cible={`${act}-${nom}`}
        title={ajout.titre}
      >
        <i className="bi bi-plus-lg" />
      </button>
    </div>
  );
}

function FormulaireLigne({
  act,
  action,
  csrf,
  listes,
}: {
  act: "add" | "edit";
  action: string;
  csrf: string;
  listes: Awaited<ReturnType<typeof listesFormulaireLigne>>;
}) {
  const id = (n: string) => `${act}-${n}`;
  return (
    <Modale
      id={`modal-${act}-line`}
      titre={act === "add" ? "Nouvelle Ligne / SIM" : "Modifier"}
      classe="modal-lg"
    >
      <form method="POST" action={action} data-controle="ligne" data-act={act}>
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value={act} />
        {act === "edit" ? <input type="hidden" name="_id" id="edit-id-line" /> : null}
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor={id("phone_number")}>Numéro de Ligne</label>
            <div id={id("phone-wrapper")}>
              <input
                type="text"
                name="phone_number"
                id={id("phone_number")}
                placeholder="06 xx xx xx xx"
              />
            </div>
            {act === "add" ? (
              <label className="case-option">
                <input
                  type="checkbox"
                  name="sim_vierge"
                  id={id("sim_vierge")}
                  value="1"
                  data-bascule="sim_vierge"
                  data-act={act}
                />
                <span className="case-sim-vierge">
                  <i className="bi bi-box-seam" /> SIM vierge
                </span>
                <span className="case-aide">— pas de numéro pour le moment</span>
              </label>
            ) : null}
          </div>
          <ChampAgent act={act} />
          <div className="form-group">
            <label htmlFor={id("billing_id")}>Compte de Facturation</label>
            <Select
              act={act}
              nom="billing_id"
              options={listes.comptes}
              ajout={{ entite: "billing", titre: "Ajouter un compte de facturation" }}
            />
          </div>
          <div className="form-group">
            <label htmlFor={id("plan_id")}>Forfait</label>
            <Select
              act={act}
              nom="plan_id"
              options={listes.forfaits}
              ajout={{ entite: "plan", titre: "Ajouter un forfait" }}
            />
          </div>
          <div className="form-group">
            <label htmlFor={id("service_id")}>Service / Direction</label>
            <Select
              act={act}
              nom="service_id"
              options={listes.services}
              ajout={{ entite: "service", titre: "Ajouter un service" }}
            />
          </div>
          <div className="form-group">
            <label htmlFor={id("status")}>Statut de la ligne</label>
            <div id={id("status-wrapper")}>
              <select name="status" id={id("status")}>
                <option value="Active">Active</option>
                <option value="Stock">En Stock (Non activée)</option>
                <option value="Suspended">Suspendue</option>
              </select>
            </div>
          </div>
          <div className="form-group form-full">
            <span className="titre-section">
              <i className="bi bi-sim" /> Informations SIM
            </span>
          </div>
          <div className="form-group form-full">
            <label className="case-option">
              <input
                type="checkbox"
                name="esim"
                id={id("esim")}
                value="1"
                data-bascule="esim"
                data-act={act}
              />
              <span className="case-esim">
                <i className="bi bi-sim" /> eSIM
              </span>
              <span className="case-aide">— profil opérateur embarqué dans l'appareil</span>
            </label>
          </div>
          <div className="form-group">
            <label htmlFor={id("iccid")}>N° SIM (ICCID)</label>
            <input type="text" name="iccid" id={id("iccid")} placeholder="893310..." />
          </div>
          <div className="form-group">
            <div className="deux-champs">
              <div>
                <label htmlFor={id("pin")}>Code PIN</label>
                <input type="text" name="pin" id={id("pin")} />
              </div>
              <div>
                <label htmlFor={id("puk")}>Code PUK</label>
                <input type="text" name="puk" id={id("puk")} />
              </div>
            </div>
          </div>
          <div className="form-group">
            <div className="deux-champs">
              <div>
                <label htmlFor={id("pin2")}>Code PIN 2</label>
                <input type="text" name="pin2" id={id("pin2")} />
              </div>
              <div>
                <label htmlFor={id("puk2")}>Code PUK 2</label>
                <input type="text" name="puk2" id={id("puk2")} />
              </div>
            </div>
          </div>
          <div className="form-group">
            <label htmlFor={id("rio")}>
              RIO <span className="label-normal">(portabilité)</span>
            </label>
            <input type="text" name="rio" id={id("rio")} maxLength={20} />
          </div>
          <div className="form-group" style={{ display: "none" }} id={id("esim-fields")}>
            <label htmlFor={id("eid")}>
              EID{" "}
              <span className="label-normal">
                (identifiant du composant eSIM, propre à l'appareil)
              </span>
            </label>
            <input type="text" name="eid" id={id("eid")} placeholder="89049032..." />
          </div>
          <div className="form-group form-full" style={{ display: "none" }} id={id("esim-code")}>
            <label htmlFor={id("activation_code")}>
              Code d'activation opérateur{" "}
              <span className="label-normal">(QR code ou code alphanumérique)</span>
            </label>
            <textarea
              name="activation_code"
              id={id("activation_code")}
              rows={2}
              placeholder="LPA:1$..."
            />
          </div>
          <div className="form-group form-full">
            <span className="titre-section">
              <i className="bi bi-phone" /> Matériel & Notes
            </span>
          </div>
          <div className="form-group form-full">
            <label className="case-encadree">
              <input
                type="checkbox"
                name="personal_device"
                id={id("personal_device")}
                value="1"
                data-bascule="personal_device"
                data-act={act}
              />
              <span>
                <strong className="txt-info">
                  <i className="bi bi-phone" /> Téléphone personnel
                </strong>
                <span className="case-aide"> — L'agent utilise son propre appareil (BYOD)</span>
              </span>
            </label>
          </div>
          <div className="form-group" id={id("device-wrapper")}>
            <label htmlFor={id("device_id")}>Téléphone associé</label>
            <select name="device_id" id={id("device_id")}>
              <option value="">-- Actuellement aucun ou Conserver le même --</option>
              {listes.materiels.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor={id("activation_date")}>Date d'activation</label>
            <input type="date" name="activation_date" id={id("activation_date")} />
          </div>
          <div className="form-group form-full">
            <label htmlFor={id("options_details")}>Options / Détails forfait</label>
            <textarea
              name="options_details"
              id={id("options_details")}
              rows={2}
              placeholder="Ex: Option international, roaming..."
            />
          </div>
          <div className="form-group form-full">
            <label htmlFor={id("notes")}>Notes internes</label>
            <textarea name="notes" id={id("notes")} rows={2} />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            data-action="modal-close"
            data-modal={`modal-${act}-line`}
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

export default async function Lignes({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { csrf } = await contextePage();
  const onglet = ongletLignes((await searchParams).tab);
  const archive = onglet === "archive";
  const action = `/lignes?tab=${onglet}`;
  const [lignes, listes] = await Promise.all([listeLignes(onglet), listesFormulaireLigne()]);

  return (
    <>
      {!archive ? (
        <div className="page-header">
          <button
            type="button"
            className="btn-primary"
            data-action="modal-open"
            data-modal="modal-add-line"
          >
            + Ajouter une Ligne / SIM
          </button>
        </div>
      ) : null}

      <Onglets
        onglets={(Object.keys(ONGLETS_LIGNES) as OngletLignes[]).map((k) => ({
          href: `/lignes?tab=${k}`,
          libelle: ONGLETS_LIGNES[k].libelle,
          icone: ONGLETS_LIGNES[k].icone,
          actif: k === onglet,
        }))}
      />

      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Rechercher numéro, nom, ICCID, compte de facturation..."
            data-table-search="tbody-data"
            data-count="count"
          />
        </div>
        <div className="search-count" id="count" />
      </div>

      <BarreMasse type="line" archive={archive} action={action} csrf={csrf} />

      <div className="card carte-defilante">
        <table className="data-table">
          <thead>
            <tr>
              <th className="col-case">
                <input
                  type="checkbox"
                  id="chk-all-line"
                  title="Tout sélectionner"
                  data-masse-tout="line"
                />
              </th>
              <th>Ligne & SIM</th>
              <th>Utilisateur & Service</th>
              <th>Facturation & Forfait</th>
              <th>Matériel Associé</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-data">
            {lignes.length === 0 ? (
              <tr>
                <td colSpan={7} className="empty-cell">
                  Aucune ligne dans cet onglet
                </td>
              </tr>
            ) : null}
            {lignes.map(
              ({ ligne: l, serviceName, compte, forfait, operateur, canon, historique }) => {
                const [libelleStatut, classeStatut] = statut(l.status);
                const nomAgent = `${l.first_name} ${l.last_name}`.trim();
                const libelleMateriel = l.device_id
                  ? `${l.brand} ${l.model_name} — S/N: ${l.serial_number || l.imei || "—"}`
                  : "";
                return (
                  <tr key={l.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="bulk-chk-line"
                        value={l.id}
                        data-masse="line"
                      />
                    </td>
                    <td>
                      <strong
                        className="cell-link numero-ligne"
                        data-action="ouvrir-ligne"
                        title="Ouvrir la fiche de la ligne"
                      >
                        {l.sim_vierge ? (
                          <span className="sans-numero">Sans numéro</span>
                        ) : (
                          formatPhone(l.phone_number)
                        )}
                      </strong>
                      <br />
                      {l.sim_vierge ? (
                        <span className="badge badge-sim-vierge">
                          <i className="bi bi-box-seam" /> SIM Vierge
                        </span>
                      ) : l.esim ? (
                        <span className="badge badge-esim">
                          <i className="bi bi-sim" /> eSIM
                        </span>
                      ) : null}{" "}
                      <code className="ref" title="ICCID">
                        {l.iccid || "Pas de SIM"}
                      </code>
                      {l.eid ? (
                        <>
                          <br />
                          <span className="muted petit">EID: {l.eid}</span>
                        </>
                      ) : null}
                      <br />
                      <span className="muted">
                        PIN: {l.pin || "-"} | PUK: {l.puk || "-"}
                        {l.pin2 || l.puk2 ? (
                          <>
                            <br />
                            PIN 2: {l.pin2 || "-"} | PUK 2: {l.puk2 || "-"}
                          </>
                        ) : null}
                        {l.rio ? (
                          <>
                            <br />
                            RIO: {l.rio}
                          </>
                        ) : null}
                      </span>
                    </td>
                    <td>
                      {l.agent_id ? (
                        <a
                          data-action="voir-agent"
                          data-id={l.agent_id}
                          data-nom={nomAgent}
                          href={`/utilisateurs/${l.agent_id}`}
                          className="lien-agent"
                          title="👁️ Voir la fiche de cet utilisateur"
                        >
                          <strong>{nomAgent}</strong>
                        </a>
                      ) : (
                        <strong>{nomAgent}</strong>
                      )}
                      <br />
                      <span className="muted">
                        <i className="bi bi-building" /> {serviceName || "Aucun service"}
                      </span>
                    </td>
                    <td>
                      CF: <strong className="muted">{compte || "-"}</strong>
                      <br />
                      {operateur ? (
                        <>
                          <span className="muted petit">
                            <i className="bi bi-broadcast" /> {operateur}
                          </span>
                          <br />
                        </>
                      ) : null}
                      <span className="badge badge-muted">{forfait || "Aucun forfait"}</span>
                    </td>
                    <td>
                      {l.personal_device ? (
                        <span className="badge badge-perso">
                          <i className="bi bi-phone" /> Téléphone perso
                        </span>
                      ) : l.imei ? (
                        <>
                          <strong>
                            {l.brand} {l.model_name}
                          </strong>
                          <br />
                          <span className="muted">IMEI: {l.imei}</span>
                        </>
                      ) : l.status === "Active" ? (
                        <span className="badge badge-attente">
                          <i className="bi bi-exclamation-triangle" /> En attente de mobile
                        </span>
                      ) : (
                        <span className="muted">Aucun appareil</span>
                      )}
                    </td>
                    <td>
                      <BadgeStatut libelle={libelleStatut} classe={classeStatut} />
                    </td>
                    <td className="actions">
                      {!archive ? (
                        <>
                          <button
                            type="button"
                            className="btn-icon btn-edit"
                            data-line-id={l.id}
                            title="Modifier"
                            data-action="edit"
                            data-ent="line"
                            data-ligne={JSON.stringify(l)}
                          >
                            <i className="bi bi-pencil" />
                          </button>
                          <BoutonHistorique historique={historique} />
                          <a
                            href={`/facturation/consommations?line=${canon}`}
                            className="btn-icon"
                            title="Consommations facturées de cette ligne"
                          >
                            <i className="bi bi-bar-chart-line" />
                          </a>
                          {l.agent_id ? (
                            <a
                              href={`/bon?agent_id=${l.agent_id}`}
                              target="_blank"
                              rel="noopener"
                              className="btn-icon"
                              title="Voir / générer le bon de remise"
                            >
                              <i className="bi bi-printer" />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            className="btn-icon txt-warning"
                            title="Changer la SIM (garder le numéro)"
                            data-action="sim-swap"
                            data-id={l.id}
                            data-phone={l.phone_number}
                            data-iccid={l.iccid}
                            data-esim={l.esim ? "1" : "0"}
                          >
                            <i className="bi bi-arrow-repeat" />
                          </button>
                          <button
                            type="button"
                            className="btn-icon btn-del"
                            title="Résilier / Archiver"
                            data-action="archiver-ligne"
                            data-id={l.id}
                            data-device={l.device_id ?? ""}
                            data-libelle={libelleMateriel}
                          >
                            <i className="bi bi-archive" />
                          </button>
                        </>
                      ) : (
                        <>
                          <BoutonHistorique historique={historique} />
                          <a
                            href={`/facturation/consommations?line=${canon}`}
                            className="btn-icon"
                            title="Consommations facturées de cette ligne"
                          >
                            <i className="bi bi-bar-chart-line" />
                          </a>
                          <form method="POST" action={action} className="form-inline">
                            <Csrf jeton={csrf} />
                            <input type="hidden" name="_action" value="restore" />
                            <input type="hidden" name="_id" value={l.id} />
                            <button
                              type="submit"
                              className="btn-icon txt-success"
                              title="Restaurer"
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

      <FormulaireLigne act="add" action={action} csrf={csrf} listes={listes} />
      <FormulaireLigne act="edit" action={action} csrf={csrf} listes={listes} />

      <Modale
        id="modal-sim-swap"
        titre={
          <>
            <i className="bi bi-arrow-repeat" /> Changement de Carte SIM
          </>
        }
      >
        <form method="POST" action={action} className="modal-corps">
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="swap" />
          <input type="hidden" name="line_id" id="swap-line-id" />
          <input type="hidden" name="stock_sim_id" id="swap-stock-sim-id" />
          <div className="encadre">
            <div className="encadre-titre">Ligne concernée</div>
            <div className="encadre-ligne">
              <div>
                <strong id="swap-phone" className="numero-ligne" />
                <span id="swap-esim-badge" className="badge badge-esim" style={{ display: "none" }}>
                  <i className="bi bi-sim" /> eSIM
                </span>
              </div>
              <span className="petit">
                SIM actuelle : <code id="swap-old-iccid" className="txt-warning" />
              </span>
            </div>
          </div>
          <div className="aligne-droite">
            <button type="button" className="lien-bouton" data-action="historique-sim">
              <i className="bi bi-clock-history" /> Voir l'historique des SIM précédentes
            </button>
          </div>
          <div id="sim-history-panel" className="encadre defilant" style={{ display: "none" }} />
          <div className="form-grid">
            <div className="form-group form-full">
              <label htmlFor="swap-reason">Motif du changement *</label>
              <select name="reason" id="swap-reason" required>
                <option value="">-- Sélectionner --</option>
                <option value="Perte du téléphone">📵 Perte du téléphone</option>
                <option value="Vol du téléphone">🚨 Vol du téléphone</option>
                <option value="Casse du téléphone">💥 Casse du téléphone</option>
                <option value="SIM défectueuse">⚠️ SIM défectueuse</option>
                <option value="Changement de format SIM">📐 Changement de format SIM</option>
                <option value="Migration eSIM">📲 Migration eSIM</option>
                <option value="Autre">✏️ Autre</option>
              </select>
            </div>
            <div className="form-group form-full">
              <label htmlFor="swap-sim-stock">Choisir une SIM en stock</label>
              <select id="swap-sim-stock" data-action-change="sim-stock">
                <option value="">
                  --{" "}
                  {listes.simStock.length > 0
                    ? `${listes.simStock.length} SIM(s) disponible(s) en stock`
                    : "Aucune SIM en stock"}{" "}
                  --
                </option>
                {listes.simStock.map((s) => (
                  <option
                    key={s.id}
                    value={s.iccid ?? ""}
                    data-pin={s.pin ?? ""}
                    data-puk={s.puk ?? ""}
                    data-id={s.id}
                    data-esim={s.esim ? "1" : "0"}
                  >
                    {s.esim ? "📲 SIM vierge eSIM" : "💳 SIM vierge"}
                    {s.iccid ? ` — ICCID: ${s.iccid}` : " — Sans ICCID"}
                    {s.pin ? ` — PIN: ${s.pin}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div id="swap-manual-iccid-sep" className="form-group form-full separateur-manuel">
              <span className="muted">— ou saisir manuellement l'IMEI / ICCID —</span>
            </div>
            <div className="form-group form-full" id="swap-iccid-row">
              <label htmlFor="swap-new-iccid">Nouvel IMEI / ICCID *</label>
              <input
                type="text"
                name="new_iccid"
                id="swap-new-iccid"
                placeholder="893310..."
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="swap-new-pin">Nouveau code PIN</label>
              <input type="text" name="new_pin" id="swap-new-pin" placeholder="0000" />
            </div>
            <div className="form-group">
              <label htmlFor="swap-new-puk">Nouveau code PUK</label>
              <input type="text" name="new_puk" id="swap-new-puk" placeholder="12345678" />
            </div>
            <div className="form-group form-full" style={{ display: "none" }} id="swap-eid-row">
              <label htmlFor="swap-new-eid">
                Nouvel EID <span className="label-normal">(si l'appareil change)</span>
              </label>
              <input type="text" name="new_eid" id="swap-new-eid" placeholder="89049032..." />
            </div>
            <div className="form-group form-full" style={{ display: "none" }} id="swap-code-row">
              <label htmlFor="swap-new-code">Nouveau code d'activation opérateur</label>
              <textarea
                name="new_activation_code"
                id="swap-new-code"
                rows={2}
                placeholder="LPA:1$..."
              />
            </div>
          </div>
          <div className="alerte-attention">
            ⚠️ L'ancien IMEI/ICCID <strong id="swap-old-iccid-confirm" /> sera archivé dans
            l'historique. Cette action est irréversible.
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              data-action="modal-close"
              data-modal="modal-sim-swap"
            >
              Annuler
            </button>
            <button type="submit" className="btn-primary">
              <i className="bi bi-arrow-repeat" /> Confirmer le changement
            </button>
          </div>
        </form>
      </Modale>

      <Modale
        id="modal-archive-line"
        classe="modal-moyenne"
        titre={
          <>
            <i className="bi bi-archive" /> Archiver / Résilier une ligne
          </>
        }
      >
        <form method="POST" action={action} className="modal-corps">
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="archive" />
          <input type="hidden" name="_id" id="archive-line-id" />
          <input type="hidden" name="archive_also_device_id" id="archive-line-device-id" />
          <div className="form-grid">
            <div className="form-group form-full">
              <label htmlFor="archive-line-reason">Motif *</label>
              <select name="archive_reason" id="archive-line-reason" required>
                <option value="">-- Sélectionner --</option>
                <option value="Perte">📵 Perte du téléphone / SIM</option>
                <option value="HS">⚠️ Hors service / Dysfonctionnement</option>
                <option value="Résiliation">✂️ Résiliation du contrat</option>
                <option value="Départ agent">👤 Départ de l'agent</option>
              </select>
            </div>
            <div className="form-group form-full">
              <label htmlFor="archive-line-comment">
                Commentaire <span className="label-normal">(optionnel)</span>
              </label>
              <textarea
                name="archive_comment"
                id="archive-line-comment"
                rows={2}
                placeholder="Informations complémentaires..."
              />
            </div>
            <div
              id="archive-line-device-section"
              className="form-group form-full"
              style={{ display: "none" }}
            >
              <label className="case-encadree">
                <input
                  type="checkbox"
                  name="archive_also_device"
                  id="archive-line-also-device"
                  value="1"
                />
                <span>
                  <strong>Archiver aussi le téléphone associé</strong>
                  <span id="archive-line-device-label" className="case-detail" />
                </span>
              </label>
            </div>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              data-action="modal-close"
              data-modal="modal-archive-line"
            >
              Annuler
            </button>
            <button type="submit" className="btn-primary btn-danger-plein">
              <i className="bi bi-archive" /> Archiver
            </button>
          </div>
        </form>
      </Modale>

      <ModaleHistorique />
      <ModaleProposition />
      <ScriptsApres srcs={["/js/parc.js"]} />
    </>
  );
}
