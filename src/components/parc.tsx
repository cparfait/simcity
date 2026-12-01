/**
 * Éléments d'écran du parc (lignes, matériels) : historique, proposition de statut,
 * sélecteur d'utilisateur, barre d'actions en masse. Comportements : public/js/parc.js.
 */
import { Csrf, Modale } from "@/components/ui";
import type { EntreeHistorique } from "@/modules/parc/commun";

export function ModaleHistorique() {
  return (
    <Modale
      id="modal-history"
      titre={
        <>
          <i className="bi bi-clock-history" /> Historique des affectations
        </>
      }
    >
      <div className="modal-corps" id="history-content" />
    </Modale>
  );
}

export function BoutonHistorique({ historique }: { historique: EntreeHistorique[] }) {
  return (
    <button
      type="button"
      className="btn-icon"
      title="Historique"
      data-action="historique"
      data-historique={JSON.stringify(historique)}
    >
      <i className="bi bi-clock-history" />
    </button>
  );
}

/** Proposition de passer en Active / Déployé un élément affecté resté « En Stock ». */
export function ModaleProposition() {
  return (
    <div className="modal-overlay" id="modal-status-proposal">
      <div className="modal modal-proposition">
        <div className="modal-header">
          <h3 id="sp-title">
            <i className="bi bi-arrow-up-circle" /> Changer le statut ?
          </h3>
          <button
            type="button"
            className="modal-close"
            data-action="proposition"
            data-choix="cancel"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div className="modal-corps">
          <div className="proposition">
            <div className="proposition-icone">
              <i id="sp-icon" className="bi bi-arrow-up-circle" />
            </div>
            <p id="sp-message" />
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              id="sp-keep"
              data-action="proposition"
              data-choix="keep"
            >
              Garder en stock
            </button>
            <button
              type="button"
              className="btn-primary"
              id="sp-activate"
              data-action="proposition"
              data-choix="activate"
            >
              Activer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Utilisateur affecté : recherche dans le référentiel (vide = aucun). */
export function ChampAgent({ act }: { act: "add" | "edit" }) {
  return (
    <div className="form-group">
      <label htmlFor={`${act}-agent_search`}>Utilisateur affecté</label>
      <div className="relatif">
        <input
          type="text"
          id={`${act}-agent_search`}
          placeholder="🔎 Nom, prénom ou e-mail (vide = aucun)"
          autoComplete="off"
          data-agent-picker={act}
        />
        <input type="hidden" name="agent_id" id={`${act}-agent_id`} />
        <div className="adp-box" id={`${act}-agent_suggest`} />
      </div>
    </div>
  );
}

/** Barre d'actions en masse (cachée tant que rien n'est coché). */
export function BarreMasse({
  type,
  archive,
  action,
  csrf,
}: {
  type: "line" | "device";
  archive: boolean;
  action: string;
  csrf: string;
}) {
  return (
    <div id={`bulk-bar-${type}`} className="barre-masse">
      <span id={`bulk-count-${type}`} className="barre-masse-compte" />
      <form method="POST" action={action} id={`bulk-form-${type}`} className="barre-masse-form">
        <Csrf jeton={csrf} />
        <input type="hidden" name="_action" value="bulk" />
        <div id={`bulk-ids-${type}`} />
        <select name="bulk_action">
          <option value="">-- Choisir une action --</option>
          {!archive ? <option value="archive">🗄️ Archiver la sélection</option> : null}
          {archive ? <option value="restore">♻️ Restaurer la sélection</option> : null}
        </select>
        <button
          type="button"
          className="btn-primary"
          data-action="masse-appliquer"
          data-type={type}
        >
          Appliquer
        </button>
        <button
          type="button"
          className="btn-secondary"
          data-action="masse-annuler"
          data-type={type}
        >
          <i className="bi bi-x-lg" /> Annuler
        </button>
      </form>
    </div>
  );
}

export function BadgeStatut({ libelle, classe }: { libelle: string; classe: string }) {
  return <span className={`badge ${classe}`}>{libelle}</span>;
}
