/** Paramètres → Maintenance (port du sous-onglet maintenance de ?page=refs&tab=settings). */
import { Csrf, Modale } from "@/components/ui";
import { dateHeure } from "@/lib/libelles";
import {
  coherenceFichiers,
  journalAdministration,
  listerSauvegardes,
} from "@/modules/maintenance/server";
import {
  BlocImportCsv,
  BlocParc,
  ControleImport,
  ControleParc,
} from "@/modules/maintenance/vues-imports";
import { prisma } from "@/server/db";
import { dossierSauvegardes, dossierTeleversements } from "@/server/sauvegarde";

const ACTION = "/envoi/maintenance";

function taille(o: number): string {
  return o >= 1048576
    ? `${(o / 1048576).toFixed(1).replace(".", ",")} Mo`
    : `${Math.round(o / 1024)} Ko`;
}

const NATURES: Record<string, string> = {
  invoice: "Facture",
  attachment: "Document agent",
  logo: "Logo PDF",
};
const DOMAINES: Record<string, [string, string, string]> = {
  admin: ["Administration", "bi-shield-lock", "badge-muted"],
  invoice: ["Facturation", "bi-receipt", "badge-info"],
  import: ["Import", "bi-box-arrow-in-down", "badge-warning"],
};

export async function VueMaintenance({ csrf, search }: { csrf: string; search: URLSearchParams }) {
  const [sauvegardes, fichiers, journal, derniere] = await Promise.all([
    listerSauvegardes(),
    coherenceFichiers(),
    journalAdministration(),
    prisma.cronRun.findFirst({ where: { task: "sauvegarde" }, orderBy: { startedAt: "desc" } }),
  ]);
  const retention = Number.parseInt(process.env.BACKUP_RETENTION ?? "", 10) || 7;
  const retentionFichiers = Number.parseInt(process.env.BACKUP_FILES_RETENTION ?? "", 10) || 3;
  const octetsOrphelins = fichiers.orphelins.reduce((s, o) => s + o.taille, 0);

  return (
    <>
      <div className="card">
        <div className="card-header">
          <i className="bi bi-hdd" /> Sauvegardes de la base de données
        </div>
        <div className="card-corps">
          <p className="texte-import">
            Sauvegarde complète de la base (<code>pg_dump</code>, format custom) : lignes,
            matériels, agents, bons signés, signatures, historique, comptes… Les fichiers sont
            conservés en <strong>{retention} exemplaires glissants</strong> dans le dossier{" "}
            <code>{dossierSauvegardes()}</code> (hors du web). Chaque sauvegarde est accompagnée
            d'une <strong>archive des fichiers téléversés</strong> (PDF de factures, documents des
            fiches agents, logo) — {retentionFichiers} exemplaires conservés,{" "}
            {taille(fichiers.octets)} pour {fichiers.nbFichiers} fichier(s) aujourd'hui. Restaurer
            les deux ensemble est le seul moyen de retrouver un état réellement cohérent.
          </p>
          <div className={`statut-sauvegarde ${derniere?.status === "ok" ? "ok" : ""}`}>
            <span className="statut-icone">
              {derniere?.status === "ok" ? "🟢" : derniere ? "🟠" : "⚪"}
            </span>
            <div>
              <strong>Sauvegarde planifiée</strong>{" "}
              <span className="muted">
                — conteneur cron, chaque nuit à 2 h (POST /api/cron/sauvegarde).
              </span>
              <br />
              <span className="muted petit">
                Dernière exécution :{" "}
                <strong>
                  {derniere
                    ? `${dateHeure(derniere.startedAt)} — ${derniere.status}${derniere.message ? ` (${derniere.message})` : ""}`
                    : "aucune pour l'instant"}
                </strong>
              </span>
            </div>
          </div>
          <form method="POST" action={ACTION} className="marge-bas-l">
            <Csrf jeton={csrf} />
            <input type="hidden" name="_action" value="backup_run" />
            <button type="submit" className="btn-primary">
              <i className="bi bi-hdd-fill" /> Sauvegarder maintenant (serveur)
            </button>
          </form>

          <h4 className="titre-bloc">
            <i className="bi bi-folder2-open" /> Sauvegardes présentes sur le serveur
          </h4>
          {!sauvegardes.length ? (
            <div className="muted petit marge-bas">
              Aucune sauvegarde sur le serveur pour l'instant. Cliquez sur « Sauvegarder maintenant
              » ; la tâche planifiée en crée une chaque nuit.
            </div>
          ) : (
            <div className="defilement-x marge-bas">
              <table className="data-table petit-tableau">
                <thead>
                  <tr>
                    <th>Fichier</th>
                    <th>Date</th>
                    <th>Base</th>
                    <th>Fichiers téléversés</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sauvegardes.map((s) => (
                    <tr key={s.nom}>
                      <td>
                        <code className="petit">{s.nom}</code>
                      </td>
                      <td>{dateHeure(s.date)}</td>
                      <td>{taille(s.taille)}</td>
                      <td>
                        {s.archive ? (
                          <a
                            href={`/sauvegardes/${s.archive.nom}`}
                            title="Télécharger l'archive des fichiers"
                          >
                            📦 {taille(s.archive.taille)}
                          </a>
                        ) : (
                          <span
                            className="muted petit"
                            title="Restaurer cette sauvegarde ne remettra pas les fichiers en place"
                          >
                            — aucune
                          </span>
                        )}
                      </td>
                      <td className="actions nowrap">
                        <a
                          href={`/sauvegardes/${s.nom}`}
                          className="btn-icon"
                          title="Télécharger la sauvegarde"
                        >
                          ⬇️
                        </a>
                        <form
                          method="POST"
                          action={ACTION}
                          className="en-ligne"
                          data-confirm={
                            s.archive
                              ? "Restaurer cette sauvegarde ? La base ET les fichiers téléversés seront remplacés par ceux de l'archive (une sauvegarde de sécurité complète est créée avant)."
                              : "Restaurer cette sauvegarde ? La base sera écrasée, mais les fichiers téléversés ne seront PAS touchés (aucune archive pour cette date) : des documents risquent d'être orphelins ou manquants."
                          }
                        >
                          <Csrf jeton={csrf} />
                          <input type="hidden" name="_action" value="backup_restore" />
                          <input type="hidden" name="file" value={s.nom} />
                          <input type="hidden" name="confirm_word" value="RESTAURER" />
                          {s.archive ? (
                            <input type="hidden" name="restore_files" value="1" />
                          ) : null}
                          <button
                            type="submit"
                            className="btn-icon txt-warning"
                            title="Restaurer cette sauvegarde"
                          >
                            <i className="bi bi-arrow-counterclockwise" />
                          </button>
                        </form>
                        <form
                          method="POST"
                          action={ACTION}
                          className="en-ligne"
                          data-confirm={`Supprimer définitivement cette sauvegarde${s.archive ? " et son archive de fichiers" : ""} ?`}
                        >
                          <Csrf jeton={csrf} />
                          <input type="hidden" name="_action" value="backup_delete" />
                          <input type="hidden" name="file" value={s.nom} />
                          <button type="submit" className="btn-icon btn-del" title="Supprimer">
                            <i className="bi bi-trash3" />
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="encadre-alerte">
            <summary>♻️ Restaurer depuis un fichier .dump externe</summary>
            <form
              method="POST"
              action={ACTION}
              encType="multipart/form-data"
              data-confirm="Restaurer depuis ce fichier ? La base actuelle sera écrasée (une sauvegarde de sécurité est créée avant)."
            >
              <Csrf jeton={csrf} />
              <input type="hidden" name="_action" value="backup_restore" />
              <p className="muted petit">
                Envoyez un fichier <code>.dump</code> produit par SimCity. Tapez{" "}
                <strong>RESTAURER</strong> pour confirmer.
              </p>
              <div className="ligne-depot">
                <input
                  type="file"
                  name="dump_file"
                  accept=".dump"
                  required
                  className="champ-fichier"
                />
                <input
                  type="text"
                  name="confirm_word"
                  placeholder="RESTAURER"
                  autoComplete="off"
                  required
                  className="champ-confirmation"
                />
                <button type="submit" className="btn-secondary txt-warning">
                  ♻️ Restaurer
                </button>
              </div>
              <p className="muted petit marge-haut-s">
                Facultatif — l'archive <code>….uploads.tar.gz</code> du même horodatage. Sans elle,
                seule la base est restaurée : les documents du disque resteront ceux d'aujourd'hui.
              </p>
              <div className="ligne-depot">
                <input
                  type="file"
                  name="files_archive"
                  accept=".gz,.tgz,application/gzip"
                  className="champ-fichier"
                />
                <label className="case-ligne">
                  <input type="checkbox" name="restore_files" value="1" defaultChecked /> Remplacer
                  les fichiers téléversés par ceux de l'archive
                </label>
              </div>
            </form>
          </details>
          <p className="muted petit marge-haut-s">
            💡 Restauration en ligne de commande :{" "}
            <code>pg_restore --clean --if-exists --no-owner -d &lt;base&gt; fichier.dump</code>
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <i className="bi bi-link-45deg" /> Cohérence fichiers ↔ base
        </div>
        <div className="card-corps">
          <p className="texte-import">
            Les documents vivent sur le disque (<code>{dossierTeleversements()}</code>), leurs
            références en base. Une restauration sans archive de fichiers, une suppression manuelle
            sur le serveur ou un import interrompu peuvent désynchroniser les deux. Cet écran fait
            le rapprochement.
          </p>
          {!fichiers.orphelins.length && !fichiers.manquants.length ? (
            <div className="statut-sauvegarde ok">
              <span className="statut-icone">🟢</span>
              <div>
                <strong className="txt-success">Aucun écart</strong>{" "}
                <span className="muted">
                  — chaque fichier du disque est référencé, chaque référence pointe vers un fichier
                  existant.
                </span>
              </div>
            </div>
          ) : null}
          {fichiers.manquants.length ? (
            <>
              <h4 className="titre-bloc txt-danger">
                <i className="bi bi-exclamation-octagon" /> Références cassées (
                {fichiers.manquants.length})
              </h4>
              <p className="muted petit">
                La ligne existe en base, le fichier a disparu du disque. Aucune sauvegarde de la
                base ne le contient : seule une archive de fichiers du même horodatage, ou le
                document d'origine, permet de le retrouver. Un PDF de facture peut simplement être
                ré-importé (le numéro fait foi, aucun doublon possible).
              </p>
              <table className="data-table petit-tableau marge-bas-l">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Référence</th>
                    <th>Chemin attendu</th>
                  </tr>
                </thead>
                <tbody>
                  {fichiers.manquants.map((m) => (
                    <tr key={m.chemin}>
                      <td>{NATURES[m.nature] ?? m.nature}</td>
                      <td>{m.libelle}</td>
                      <td>
                        <code className="petit txt-danger">{m.chemin}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {fichiers.orphelins.length ? (
            <>
              <h4 className="titre-bloc txt-warning">
                <i className="bi bi-file-earmark-x" /> Fichiers orphelins (
                {fichiers.orphelins.length} — {taille(octetsOrphelins)})
              </h4>
              <p className="muted petit">
                Présents sur le disque, plus référencés par aucune ligne : invisibles dans
                l'application, mais toujours là.{" "}
                <strong>Avant de supprimer un PDF de facture</strong>, songez qu'il est
                ré-importable tel quel — c'est souvent la facture qu'il faut remettre en base, pas
                le fichier qu'il faut effacer.
              </p>
              <form
                method="POST"
                action={ACTION}
                data-confirm="Supprimer définitivement les fichiers sélectionnés ? Aucune sauvegarde de la base ne les contient."
              >
                <Csrf jeton={csrf} />
                <input type="hidden" name="_action" value="orphans" />
                <table className="data-table petit-tableau marge-bas">
                  <thead>
                    <tr>
                      <th className="col-poignee">
                        <input
                          type="checkbox"
                          data-tout-cocher="orphan-cb"
                          title="Tout sélectionner"
                        />
                      </th>
                      <th>Type</th>
                      <th>Fichier</th>
                      <th>Taille</th>
                      <th>Modifié le</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fichiers.orphelins.map((o) => (
                      <tr key={o.chemin}>
                        <td>
                          <input
                            type="checkbox"
                            className="orphan-cb"
                            name="orphan[]"
                            value={o.chemin}
                          />
                        </td>
                        <td>
                          {NATURES[o.nature] ?? o.nature}
                          {o.indice ? (
                            <>
                              <br />
                              <span className="muted tres-petit">
                                ré-importable — n° {o.indice}
                              </span>
                            </>
                          ) : null}
                        </td>
                        <td>
                          <code className="petit">{o.chemin}</code>
                        </td>
                        <td>{taille(o.taille)}</td>
                        <td>{dateHeure(o.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="submit" className="btn-secondary txt-danger">
                  <i className="bi bi-trash3" /> Supprimer les fichiers sélectionnés
                </button>
              </form>
            </>
          ) : null}
        </div>
      </div>

      <ControleImport csrf={csrf} search={search} />
      <BlocImportCsv csrf={csrf} />
      <BlocParc csrf={csrf} />
      <ControleParc csrf={csrf} search={search} />

      <div className="card marge-haut-l">
        <div className="card-header">
          <i className="bi bi-trash3" /> Vider les données (tests)
        </div>
        <form
          method="POST"
          action={ACTION}
          className="card-corps"
          data-confirm="Vider toutes les données (utilisateurs, lignes, matériels, bons, demandes, historiques, factures opérateur) ? Une sauvegarde de sécurité sera créée avant. Les paramètres, circuits de validation et comptes admin sont conservés."
        >
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="wipe" />
          <p className="texte-import">
            Repartez d'une base propre après une phase de tests : supprime les{" "}
            <strong>
              utilisateurs (agents), lignes &amp; SIM, matériels, bons et signatures, demandes de
              téléphone, pièces jointes et historiques
            </strong>{" "}
            — les numéros (bons, demandes) repartent de zéro.
            <br />
            Les <strong>factures opérateur</strong> sont comprises, PDF archivés inclus : elles
            décrivent le parc qu'on efface.
            <br />
            <strong>Sont toujours conservés :</strong> les paramètres (SMTP, LDAP, textes du
            formulaire, valideurs par défaut…), les circuits de validation et les comptes admin. Une{" "}
            <strong>sauvegarde de sécurité</strong> est créée automatiquement avant l'opération.
          </p>
          <label className="case-ligne marge-bas">
            <input type="checkbox" name="keep_refs" value="1" defaultChecked /> Conserver aussi les
            référentiels (services, modèles, forfaits, opérateurs, comptes de facturation)
          </label>
          <div className="ligne-depot separateur-haut">
            <input
              type="text"
              name="confirm_wipe"
              placeholder="Tapez VIDER pour confirmer"
              autoComplete="off"
              required
              className="champ-confirmation large"
            />
            <button type="submit" className="btn-secondary txt-danger">
              <i className="bi bi-trash3" /> Vider les données
            </button>
          </div>
        </form>
      </div>

      <div className="card marge-haut-l">
        <div className="card-header">
          <i className="bi bi-journal-text" /> Journal des opérations d'administration{" "}
          <span className="muted petit normal">50 dernières</span>
        </div>
        {!journal.length ? (
          <p className="muted note-vide">
            <i className="bi bi-info-circle" /> Aucune opération enregistrée pour l'instant. Les
            imports, les suppressions de factures, les purges et les effacements de secrets sont
            tracés ici.
          </p>
        ) : (
          <>
            <div className="defilement-journal">
              <table className="data-table petit-tableau">
                <thead>
                  <tr>
                    <th className="col-date">Date</th>
                    <th className="col-domaine">Domaine</th>
                    <th>Opération</th>
                    <th className="col-date">Auteur</th>
                  </tr>
                </thead>
                <tbody>
                  {journal.map((j) => {
                    const [lbl, ico, cls] = DOMAINES[j.entityType ?? ""] ?? DOMAINES.admin;
                    return (
                      <tr key={j.id}>
                        <td className="muted nowrap">{dateHeure(j.actionDate)}</td>
                        <td>
                          <span className={`badge badge-mini ${cls}`}>
                            <i className={`bi ${ico}`} /> {lbl}
                          </span>
                        </td>
                        <td>{j.actionDesc}</td>
                        <td className="muted">{j.author || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted note-vide petit">
              <i className="bi bi-shield-check" /> Les valeurs sensibles ne sont jamais consignées :
              un effacement de secret note la clé, un import de codes SIM note un décompte. Ce
              journal est vidé avec les données (il vit dans <code>history_logs</code>).
            </p>
          </>
        )}
      </div>

      <div className="card marge-haut-l zone-danger">
        <div className="card-header txt-danger">⚠️ Zone dangereuse</div>
        <div className="card-corps">
          <p className="texte-import">
            Supprime <strong>toutes les données</strong> (lignes, matériels, agents, historique,
            référentiels, paramètres…) et remet les paramètres par défaut.
            <br />
            <strong className="txt-danger">
              Cette action est irréversible. Une sauvegarde de sécurité est créée avant, mais
              vérifiez d'abord qu'une sauvegarde récente existe.
            </strong>
          </p>
          <button
            type="button"
            className="btn-primary btn-danger-plein"
            data-action="modal-open"
            data-modal="modal-db-reset"
          >
            🗑️ Réinitialiser la base de données
          </button>
        </div>
      </div>
      <Modale
        id="modal-db-reset"
        classe="modale-danger"
        titre={
          <span className="txt-danger">
            <i className="bi bi-exclamation-triangle" /> Confirmer la réinitialisation
          </span>
        }
      >
        <form method="POST" action={ACTION} className="card-corps">
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="db_reset" />
          <p className="texte-import">
            Toutes les données seront supprimées et les paramètres remis par défaut. Les comptes
            d'administration et les circuits de validation sont conservés ; une sauvegarde de
            sécurité est créée avant la purge.
            <br />
            <br />
            <strong>
              Tapez <span className="txt-danger mono">SUPPRIMER</span> pour confirmer :
            </strong>
          </p>
          <div className="form-group form-full">
            <input
              type="text"
              name="confirm_word"
              autoComplete="off"
              placeholder="SUPPRIMER"
              required
              className="mono"
            />
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              data-action="modal-close"
              data-modal="modal-db-reset"
            >
              Annuler
            </button>
            <button type="submit" className="btn-primary btn-danger-plein">
              Supprimer toutes les données
            </button>
          </div>
        </form>
      </Modale>
    </>
  );
}
