/** Maintenance : import CSV et import depuis SFR (contrôle avant écriture). */
import { Csrf } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import {
  type Comparaison,
  comparer,
  type Ecart,
  enAttente,
  utilisateursCsv,
} from "@/modules/maintenance/imports";
import { analyserParc, enregistrementsCsv } from "@/modules/maintenance/lecture";

const ACTION = "/envoi/maintenance";
const BASE = "/referentiels/parametres?sub=maintenance";

const ECARTS: Record<Ecart, [string, string, string]> = {
  unknown: ["Ligne inconnue de SimCity", "badge-danger", "bi-question-circle"],
  name: ["Titulaire différent", "badge-warning", "bi-person-exclamation"],
  plan: ["Forfait différent", "badge-warning", "bi-globe2"],
  status: ["Statut différent", "badge-warning", "bi-toggle-off"],
  billing: ["Compte de facturation différent", "badge-info", "bi-cash-coin"],
  iccid: ["Carte SIM différente", "badge-info", "bi-sim"],
  imei: ["IMEI différent du matériel associé", "badge-warning", "bi-phone"],
  codes: ["Codes SIM à compléter ou corriger", "badge-info", "bi-key"],
  device_swap: ["Terminal utilisé ≠ terminal acheté", "badge-muted", "bi-arrow-left-right"],
  imei_absent: ["IMEI utilisé absent du parc", "badge-danger", "bi-exclamation-triangle"],
};

/** Rapport de comparaison, commun aux deux sources : mêmes écarts, mêmes règles. */
function Rapport({
  cmp,
  source,
  param,
  ancre,
  filtre,
}: {
  cmp: Comparaison;
  source: string;
  param: string;
  ancre: string;
  filtre: string;
}) {
  const c = cmp.counts;
  const f = filtre in ECARTS ? (filtre as Ecart) : "";
  const ecarts = cmp.rows
    .filter((r) => r.issues.length)
    .sort((x, y) => y.issues.length - x.issues.length);
  const visibles = ecarts.filter((r) => !f || r.issues.includes(f));
  return (
    <>
      <div className="kpi-factures marge-bas">
        <div>
          <div className="kpi-titre">Lignes dans le fichier</div>
          <div className="kpi-valeur txt-primary">{c.total}</div>
          <div className="muted">{source}</div>
        </div>
        <div>
          <div className="kpi-titre">Concordantes</div>
          <div className="kpi-valeur txt-success">{c.ok}</div>
          <div className="muted">aucun écart détecté</div>
        </div>
        <div>
          <div className="kpi-titre">Inconnues de SimCity</div>
          <div className={`kpi-valeur ${c.unknown ? "txt-danger" : "txt-success"}`}>
            {c.unknown}
          </div>
          <div className="muted">seraient des créations</div>
        </div>
        <div>
          <div className="kpi-titre">Absentes du fichier</div>
          <div className={`kpi-valeur ${c.missing ? "txt-warning" : "txt-success"}`}>
            {c.missing}
          </div>
          <div className="muted">actives dans SimCity</div>
        </div>
      </div>
      <div className="filtres-badges">
        <a href={`${BASE}#${ancre}`} className={`badge ${f === "" ? "badge-info" : "badge-muted"}`}>
          Tous les écarts ({ecarts.length})
        </a>
        {(Object.keys(ECARTS) as Ecart[])
          .filter((k) => c[k])
          .map((k) => (
            <a
              key={k}
              href={`${BASE}&${param}=${k}#${ancre}`}
              className={`badge ${f === k ? ECARTS[k][1] : "badge-muted"}`}
            >
              <i className={`bi ${ECARTS[k][2]}`} /> {ECARTS[k][0]} ({c[k]})
            </a>
          ))}
      </div>
      <div className="defilement-controle">
        <table className="data-table petit-tableau">
          <thead>
            <tr>
              <th>Ligne</th>
              <th>Dans le fichier</th>
              <th>Dans SimCity</th>
              <th>Écarts constatés</th>
            </tr>
          </thead>
          <tbody>
            {!visibles.length ? (
              <tr>
                <td colSpan={4} className="empty-cell">
                  Aucun écart pour ce filtre
                </td>
              </tr>
            ) : null}
            {visibles.slice(0, 400).map((r) => (
              <tr key={r.rec.phone}>
                <td className="mono nowrap">{formatPhone(r.rec.phone)}</td>
                <td className="petit">
                  {`${r.rec.last_name} ${r.rec.first_name}`.trim() || "—"}
                  <br />
                  <span className="muted">
                    {r.rec.plan || "—"}
                    {r.rec.status ? ` · ${r.rec.status}` : ""}
                    {r.rec.billing_acct ? ` · ${r.rec.billing_acct}` : ""}
                  </span>
                  <br />
                  <span className="muted">{r.rec.device_used || "terminal non renseigné"}</span>
                </td>
                <td className="petit">
                  {!r.app ? (
                    <span className="badge badge-danger badge-mini">absente du référentiel</span>
                  ) : (
                    <>
                      {`${r.app.ln} ${r.app.fn}`.trim() || "sans utilisateur"}
                      <br />
                      <span className="muted">
                        {r.app.planName || "—"} · {r.app.status}
                        {r.app.acct ? ` · ${r.app.acct}` : " · sans compte"}
                      </span>
                      <br />
                      <span className="muted">
                        {`${r.app.brand} ${r.app.model}`.trim() || "aucun matériel associé"}
                      </span>
                    </>
                  )}
                </td>
                <td>
                  {r.issues.map((i) => (
                    <span key={i} className={`badge badge-mini ${ECARTS[i][1]}`}>
                      <i className={`bi ${ECARTS[i][2]}`} /> {ECARTS[i][0]}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
            {visibles.length > 400 ? (
              <tr>
                <td colSpan={4} className="muted">
                  Affichage limité aux 400 premiers écarts.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {cmp.missing.length ? (
        <>
          <h4 className="titre-bloc txt-warning">
            <i className="bi bi-eye-slash" /> Dans SimCity mais absentes du fichier (
            {cmp.missing.length})
          </h4>
          <p className="muted petit">
            Lignes actives au référentiel qui ne figurent pas dans le fichier déposé — à vérifier
            (résiliation non enregistrée, ou fichier partiel).
          </p>
          <div className="defilement-manquantes">
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th>Ligne</th>
                  <th>Utilisateur</th>
                  <th>Statut SimCity</th>
                </tr>
              </thead>
              <tbody>
                {cmp.missing.map((m) => (
                  <tr key={m.id}>
                    <td className="mono nowrap">{formatPhone(m.phone)}</td>
                    <td>{`${m.ln} ${m.fn}`.trim() || "—"}</td>
                    <td>{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}

/** Contrôle d'un CSV analysé : utilisateurs à rapprocher, comparaison des lignes. */
export async function ControleImport({ csrf, search }: { csrf: string; search: URLSearchParams }) {
  const p = await enAttente("import");
  if (!p) return null;
  const purge = Boolean(p.attente.purge);
  const scan = await utilisateursCsv(p.octets).catch(() => ({ matched: [], unmatched: [] }));
  const cmp = purge ? null : await comparer(enregistrementsCsv(p.octets)).catch(() => null);
  return (
    <div className="card marge-haut-l carte-controle" id="import-review">
      <div className="card-header">
        <i className="bi bi-person-check" /> Contrôle avant importation — {p.attente.nom}
      </div>
      <form method="POST" action={ACTION} className="card-corps">
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value="import_run" />
        <input type="hidden" name="pend_sha1" value={p.attente.sha1} />
        {purge ? (
          <p className="alerte-purge">
            <strong className="txt-danger">
              <i className="bi bi-exclamation-triangle-fill" /> Purge activée :
            </strong>{" "}
            la base sera vidée avant l'import — les {scan.matched.length + scan.unmatched.length}{" "}
            utilisateur(s) du fichier seront tous créés (aucun rapprochement possible).
          </p>
        ) : (
          <>
            <p className="texte-import">
              <strong>{scan.matched.length}</strong> utilisateur(s) du fichier correspondent déjà au
              référentiel, <strong>{scan.unmatched.length}</strong> sans correspondance. Pour un
              import propre, associez les non-correspondances à un utilisateur existant (recherche
              ci-dessous) ou laissez vide pour les créer.
            </p>
            {cmp ? (
              <>
                <h4 className="titre-bloc">
                  <i className="bi bi-clipboard-check" /> Comparaison des lignes avec le référentiel
                </h4>
                <p className="muted petit">
                  Même contrôle que l'export SFR : ce que le CSV apporte, ce que SimCity contient
                  déjà, et les écarts entre les deux. L'import ne crée que ce qui manque (les
                  doublons de numéro et d'IMEI sont ignorés).
                </p>
                <Rapport
                  cmp={cmp}
                  source="fichier CSV déposé"
                  param="cissue"
                  ancre="import-review"
                  filtre={search.get("cissue") ?? ""}
                />
              </>
            ) : null}
            {scan.unmatched.length ? (
              <>
                <h4 className="titre-bloc txt-warning">
                  <i className="bi bi-person-plus" /> Sans correspondance ({scan.unmatched.length})
                </h4>
                <div className="defilement-controle">
                  <table className="data-table petit-tableau">
                    <thead>
                      <tr>
                        <th>Utilisateur du fichier</th>
                        <th>Service (CSV)</th>
                        <th>Lignes CSV</th>
                        <th>Associer à un utilisateur existant</th>
                        <th>Résultat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scan.unmatched.map((u) => (
                        <tr key={u.key} className="imp-map">
                          <td>
                            <strong>
                              {u.nom} {u.prenom}
                            </strong>
                          </td>
                          <td className="muted">{u.service || "—"}</td>
                          <td>{u.nb}</td>
                          <td className="min-220">
                            <div className="relatif">
                              <input
                                type="text"
                                className="imp-map-search"
                                placeholder="🔎 Rechercher (vide = créer)"
                                autoComplete="off"
                              />
                              <input type="hidden" name={`agent_map[${u.key}]`} defaultValue="" />
                              <div className="adp-box" />
                            </div>
                          </td>
                          <td>
                            <span className="imp-map-state badge badge-warning">sera créé</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            {scan.matched.length ? (
              <>
                <h4 className="titre-bloc txt-success">
                  <i className="bi bi-check-circle" /> Correspondances trouvées (
                  {scan.matched.length})
                </h4>
                <div className="defilement-manquantes">
                  <table className="data-table petit-tableau">
                    <thead>
                      <tr>
                        <th>Utilisateur du fichier</th>
                        <th>Service (CSV)</th>
                        <th>Lignes CSV</th>
                        <th>Utilisateur du référentiel</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scan.matched.map((u) => (
                        <tr key={u.key}>
                          <td>
                            <strong>
                              {u.nom} {u.prenom}
                            </strong>
                          </td>
                          <td className="muted">{u.service || "—"}</td>
                          <td>{u.nb}</td>
                          <td>
                            <span className="badge badge-success">
                              <i className="bi bi-link-45deg" /> {u.agent?.nom}
                            </span>{" "}
                            <span className="muted tres-petit">{u.agent?.detail}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </>
        )}
        <div className="ligne-depot separateur-haut">
          <button type="submit" className="btn-primary">
            <i className="bi bi-check-lg" /> Confirmer l'importation
          </button>
          <button
            type="submit"
            name="_action"
            value="import_cancel"
            className="btn-secondary"
            formNoValidate
          >
            Annuler
          </button>
        </div>
      </form>
    </div>
  );
}

export function BlocImportCsv({ csrf }: { csrf: string }) {
  return (
    <div className="card marge-haut-l">
      <div className="card-header">
        <i className="bi bi-filetype-csv" /> Importation CSV
      </div>
      <form
        method="POST"
        action={ACTION}
        encType="multipart/form-data"
        className="card-corps"
        id="form-import-csv"
      >
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value="import_preview" />
        <p className="texte-import">
          Reprise d'inventaire depuis un export CSV : lignes, cartes SIM, matériels, utilisateurs,
          services, modèles, forfaits et opérateurs sont créés en une passe. Les doublons (numéro de
          ligne, IMEI) sont ignorés, l'import est donc rejouable sans risque de duplicatas.
          <br />
          Après analyse, une <strong>étape de contrôle des utilisateurs</strong> vous est proposée :
          correspondances avec le référentiel, rapprochements manuels, créations — rien n'est écrit
          avant votre confirmation.
        </p>
        <div className="form-group form-full">
          <label htmlFor="imp-fichier">Fichier d'inventaire (.csv)</label>
          <input
            type="file"
            id="imp-fichier"
            name="file_data"
            accept=".csv,text/csv"
            required
            className="champ-fichier"
          />
        </div>
        <p className="muted petit">
          Séparateur <code>;</code> ou <code>,</code>, UTF-8 ou Windows-1252, 10 Mo maximum. Les
          lignes situées avant l'en-tête <code>LIGNE</code> sont ignorées.
          <br />
          <strong>Colonnes attendues :</strong> [0] Ligne, [2] Nom, [3] Prénom, [4] Notes, [5] CF
          Facturation, [6] Service, [7] Options, [9] Date activation, [10] IMEI, [11] Modèle, [12]
          Forfait, [13] ICCID, [14] PIN, [15] PUK, [16] Opérateur (optionnel).
        </p>
        <p className="marge-bas">
          <a href="/maintenance/modele-csv" className="btn-secondary btn-petit sans-soulignement">
            <i className="bi bi-download" /> Télécharger le modèle CSV
          </a>{" "}
          <span className="muted petit">En-tête au bon format + deux lignes d'exemple.</span>
        </p>
        <div className="alerte-purge">
          <label className="case-ligne">
            <input
              type="checkbox"
              name="truncate"
              value="1"
              id="imp-trunc"
              data-bascule-affiche="imp-purge-confirm"
            />
            <span>
              <strong className="txt-danger">
                <i className="bi bi-exclamation-triangle-fill" /> Vider toute la base avant l'import
              </strong>
              <span className="bloc muted">
                Lignes, matériels, utilisateurs, bons signés, historique, demandes de téléphone et
                paramètres (SMTP, logo, URL) sont supprimés définitivement. Les comptes
                d'administration sont conservés. Une sauvegarde de sécurité est créée
                automatiquement avant la purge.
              </span>
            </span>
          </label>
          <div id="imp-purge-confirm" style={{ display: "none" }} className="marge-haut-s">
            <label htmlFor="confirm_purge" className="txt-danger petit">
              Tapez <strong>PURGER</strong> pour confirmer :
            </label>
            <input
              type="text"
              id="confirm_purge"
              name="confirm_purge"
              placeholder="PURGER"
              autoComplete="off"
              className="mono"
            />
          </div>
        </div>
        <div className="separateur-haut">
          <button type="submit" className="btn-primary">
            <i className="bi bi-search" /> Analyser le fichier
          </button>
        </div>
      </form>
    </div>
  );
}

export function BlocParc({ csrf }: { csrf: string }) {
  return (
    <div className="card marge-haut-l">
      <div className="card-header">
        <i className="bi bi-broadcast" /> Import depuis SFR — état de parc
      </div>
      <form method="POST" action={ACTION} encType="multipart/form-data" className="card-corps">
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value="parc_preview" />
        <p className="texte-import">
          Déposez l'export « <strong>État de parc</strong> » de l'espace client SFR Business
          (fichier <code>EdP_….xlsx</code>). Il sert d'abord de <strong>contrôle</strong> : l'écran
          suivant compare ligne par ligne l'état réel chez l'opérateur avec le référentiel SimCity —
          titulaires, forfaits, statuts, comptes de facturation, cartes SIM et terminaux.
          <br />
          <strong>Rien n'est écrit sans votre validation</strong>, et vous choisissez alors poste
          par poste ce qui est mis à jour. Vous pouvez aussi ne rien appliquer et n'utiliser que le
          rapport.
        </p>
        <div className="form-group form-full">
          <label htmlFor="parc-fichier">Export de parc (.xlsx)</label>
          <input
            type="file"
            id="parc-fichier"
            name="file_data"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            className="champ-fichier"
          />
        </div>
        <p className="muted petit">
          15 Mo maximum. Les colonnes sont reconnues par leur en-tête, l'ordre du portail peut donc
          changer sans casser la lecture.
          <br />
          Les <strong>codes SIM (PIN 1/2, PUK 1/2)</strong> sont repris si vous cochez le poste
          correspondant à l'étape de contrôle. Ils sont alors stockés en clair, comme ceux saisis à
          la main ou importés par CSV : restreignez l'accès à la base et aux sauvegardes en
          conséquence. Le RIO n'est pas dans ce fichier (le portail y renvoie vers un export dédié).
        </p>
        <p className="muted petit">
          <i className="bi bi-arrow-right-circle" /> Cet écran contrôle ce que l'opérateur a{" "}
          <strong>en parc</strong>. Pour contrôler ce qui est <strong>payé</strong>, voir{" "}
          <a href="/facturation?tab=reconcile">Facturation / Contrôle → Rapprochement des noms</a>.
        </p>
        <div className="separateur-haut">
          <button type="submit" className="btn-primary">
            <i className="bi bi-search" /> Analyser et contrôler
          </button>
        </div>
      </form>
    </div>
  );
}

const POSTES: [string, string, Ecart | null, string][] = [
  [
    "apply_billing",
    "Comptes de facturation",
    "billing",
    "Rattache chaque ligne à son compte, et crée les comptes absents du référentiel.",
  ],
  [
    "apply_plan",
    "Forfaits",
    "plan",
    "Aligne le forfait sur celui de l'opérateur, et crée les forfaits inconnus.",
  ],
  [
    "apply_status",
    "Statuts",
    "status",
    "Actif / Suspendue. Les lignes en stock ne sont pas touchées.",
  ],
  [
    "apply_iccid",
    "Cartes SIM",
    "iccid",
    "Complète l'ICCID uniquement si le champ est vide dans SimCity.",
  ],
  [
    "apply_codes",
    "Codes SIM (PIN, PUK, RIO)",
    "codes",
    "PIN 1/2, PUK 1/2 tels que l'opérateur les publie. Ils sont stockés en clair : l'accès à la base et aux sauvegardes doit être restreint en conséquence.",
  ],
  [
    "apply_create",
    "Créer les lignes inconnues",
    "unknown",
    "Créées en stock, sans utilisateur : l'affectation reste manuelle.",
  ],
];

/** Contrôle d'un export SFR analysé : rapport puis choix des postes à appliquer. */
export async function ControleParc({ csrf, search }: { csrf: string; search: URLSearchParams }) {
  const p = await enAttente("parc");
  if (!p) return null;
  let cmp: Comparaison;
  try {
    cmp = await comparer(analyserParc(Buffer.from(p.octets)).records);
  } catch (e) {
    return (
      <div className="card marge-haut-l" id="parc-review">
        <p className="note-vide txt-danger">
          Lecture de l'export impossible : {e instanceof Error ? e.message : String(e)}
        </p>
      </div>
    );
  }
  const c = cmp.counts;
  return (
    <div className="card marge-haut-l carte-controle" id="parc-review">
      <div className="card-header">
        <i className="bi bi-clipboard-check" /> Contrôle de l'état de parc — {p.attente.nom}
      </div>
      <div className="card-corps">
        <Rapport
          cmp={cmp}
          source="export SFR"
          param="pissue"
          ancre="parc-review"
          filtre={search.get("pissue") ?? ""}
        />
        <form
          method="POST"
          action={ACTION}
          data-confirm="Appliquer les postes cochés au référentiel SimCity ?"
        >
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="parc_run" />
          <input type="hidden" name="pend_sha1" value={p.attente.sha1} />
          <h4 className="titre-bloc">
            <i className="bi bi-sliders" /> Que voulez-vous mettre à jour ?
          </h4>
          <p className="muted petit">
            Ne cochez que ce que vous voulez laisser l'export écraser. Les titulaires ne sont jamais
            modifiés automatiquement : un nom qui diffère se corrige à la main, sur la fiche de la
            ligne ou chez l'opérateur.
          </p>
          <div className="grille-postes">
            {POSTES.map(([nom, titre, ecart, aide]) => (
              <label key={nom} className="poste">
                <input type="checkbox" name={nom} value="1" />
                <span>
                  <strong>{titre}</strong>{" "}
                  <span className="badge badge-muted badge-mini">
                    {ecart ? c[ecart] : 0}
                    {ecart === "unknown" ? "" : " écart(s)"}
                  </span>
                  <span className="bloc muted">{aide}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="ligne-depot separateur-haut">
            <button type="submit" className="btn-primary">
              <i className="bi bi-check-lg" /> Appliquer les postes cochés
            </button>
            <button
              type="submit"
              name="_action"
              value="parc_cancel"
              className="btn-secondary"
              formNoValidate
            >
              <i className="bi bi-x-lg" /> Fermer sans rien modifier
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
