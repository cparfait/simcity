/**
 * Éléments d'écran communs (port du balisage répété d'index.php) : onglets, barre de
 * recherche, modales, formulaires d'ajout / modification, petits formulaires d'action.
 * Les comportements (ouvrir une modale, remplir le formulaire de modification,
 * filtrer un tableau, confirmer) sont dans public/js/simcity.js, par `data-action`.
 */

export type Option = { value: string; label: string };

export type Champ =
  | {
      type: "text" | "email" | "url" | "password";
      nom: string;
      libelle: string;
      requis?: boolean;
      /** Requis à l'ajout seulement (mot de passe d'un compte). */
      requisAjout?: boolean;
      pleine?: boolean;
      placeholder?: string;
      aide?: string;
      autocomplete?: string;
      /** Suggestions de l'annuaire (AD + agents) qui pré-remplissent le formulaire. */
      annuaire?: boolean;
    }
  | {
      type: "textarea";
      nom: string;
      libelle: string;
      lignes?: number;
      pleine?: boolean;
      placeholder?: string;
    }
  | {
      type: "select";
      nom: string;
      libelle: string;
      options: Option[];
      /** Libellé de l'option vide ; absente si undefined. */
      vide?: string;
      requis?: boolean;
      pleine?: boolean;
      /** Bouton « + » : référentiel créé sans quitter le formulaire. */
      ajoutRapide?: { entite: string; titre: string };
    }
  | { type: "case"; nom: string; libelle: string; aide?: string }
  | { type: "note"; texte: string };

export function Csrf({ jeton }: { jeton: string }) {
  return <input type="hidden" name="csrf_token" value={jeton} />;
}

export type Onglet = {
  href: string;
  libelle: string;
  icone: string;
  actif: boolean;
  badge?: number;
};

export function Onglets({ onglets }: { onglets: Onglet[] }) {
  return (
    <div className="onglets">
      {onglets.map((o) => (
        <a key={o.href} href={o.href} className={`tab-btn ${o.actif ? "active" : ""}`}>
          <i className={`bi ${o.icone}`} /> {o.libelle}
          {o.badge !== undefined ? (
            <>
              {" "}
              <span className="badge badge-muted badge-onglet">{o.badge}</span>
            </>
          ) : null}
        </a>
      ))}
    </div>
  );
}

/** Recherche compacte et bouton d'ajout sur la même ligne (filtre côté navigateur). */
export function BarreRecherche({
  tbody,
  compteur,
  ajout,
}: {
  tbody: string;
  compteur: string;
  ajout?: { modale: string; libelle: string };
}) {
  return (
    <div className="search-bar-wrap search-bar-inline">
      <div className="search-bar">
        <span className="search-bar-icon">
          <i className="bi bi-search" />
        </span>
        <input
          type="text"
          placeholder="Filtrer..."
          data-table-search={tbody}
          data-count={compteur}
        />
      </div>
      <div className="search-count" id={compteur} />
      {ajout ? (
        <button
          type="button"
          className="btn-primary nowrap"
          data-action="modal-open"
          data-modal={ajout.modale}
        >
          <i className="bi bi-plus-lg" /> {ajout.libelle}
        </button>
      ) : null}
    </div>
  );
}

export function Modale({
  id,
  titre,
  children,
  classe,
}: {
  id: string;
  titre: React.ReactNode;
  children: React.ReactNode;
  classe?: string;
}) {
  return (
    <div className="modal-overlay" id={id}>
      <div className={`modal ${classe ?? ""}`}>
        <div className="modal-header">
          <h3>{titre}</h3>
          <button type="button" className="modal-close" data-action="modal-close" data-modal={id}>
            <i className="bi bi-x-lg" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ChampFormulaire({ champ, act }: { champ: Champ; act: "add" | "edit" }) {
  if (champ.type === "note") {
    return (
      <div className="form-group form-full form-note">
        <span className="muted">{champ.texte}</span>
      </div>
    );
  }
  const id = `${act}-${champ.nom}`;
  if (champ.type === "case") {
    return (
      <div className="form-group form-full">
        <label className="label-case">
          <input type="checkbox" name={champ.nom} id={id} value="1" />
          <span>
            {champ.libelle} {champ.aide ? <small className="muted">({champ.aide})</small> : null}
          </span>
        </label>
      </div>
    );
  }
  const classe = `form-group${champ.pleine ? " form-full" : ""}`;
  if (champ.type === "textarea") {
    return (
      <div className={classe}>
        <label htmlFor={id}>{champ.libelle}</label>
        <textarea
          name={champ.nom}
          id={id}
          rows={champ.lignes ?? 2}
          placeholder={champ.placeholder}
        />
      </div>
    );
  }
  if (champ.type === "select") {
    const select = (
      <select name={champ.nom} id={id} required={champ.requis}>
        {champ.vide !== undefined ? <option value="">{champ.vide}</option> : null}
        {champ.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
    return (
      <div className={classe}>
        <label htmlFor={id}>{champ.libelle}</label>
        {champ.ajoutRapide ? (
          <div className="qa-row">
            {select}
            <button
              type="button"
              className="btn-quickadd"
              data-action="ajout-rapide"
              data-entite={champ.ajoutRapide.entite}
              data-cible={id}
              title={champ.ajoutRapide.titre}
            >
              <i className="bi bi-plus-lg" />
            </button>
          </div>
        ) : (
          select
        )}
      </div>
    );
  }
  const requis = champ.requis || (champ.requisAjout && act === "add");
  return (
    <div className={`${classe}${champ.annuaire ? " champ-annuaire" : ""}`}>
      <label htmlFor={id}>
        {champ.libelle}
        {champ.annuaire ? (
          <span className="label-normal muted" title="Recherche dans l'annuaire (AD) en tapant">
            {" "}
            <i className="bi bi-search" />
          </span>
        ) : null}
      </label>
      <input
        type={champ.type}
        name={champ.nom}
        id={id}
        required={requis}
        placeholder={champ.placeholder}
        autoComplete={champ.autocomplete ?? (champ.type === "password" ? "new-password" : "off")}
        data-annuaire={champ.annuaire ? "1" : undefined}
      />
      {champ.annuaire ? <div className="adp-box" /> : null}
      {champ.aide ? <small className="aide-champ">{champ.aide}</small> : null}
    </div>
  );
}

/**
 * Les deux modales « Ajouter » / « Modifier » d'une entité, comme la boucle
 * `foreach(['add'=>'Ajouter','edit'=>'Modifier'])` d'index.php : ids `modal-<act>-<ent>`,
 * champs `<act>-<nom>`, identifiant `edit-id-<ent>` rempli par le bouton « Modifier ».
 */
export function FormulairesEntite({
  ent,
  action,
  csrf,
  champs,
  champsModif,
}: {
  ent: string;
  action: string;
  csrf: string;
  champs: Champ[];
  /** Champs du formulaire de modification, s'ils diffèrent. */
  champsModif?: Champ[];
}) {
  return (
    <>
      {(["add", "edit"] as const).map((act) => (
        <Modale key={act} id={`modal-${act}-${ent}`} titre={act === "add" ? "Ajouter" : "Modifier"}>
          <form method="POST" action={action}>
            <Csrf jeton={csrf} />
            <input type="hidden" name="_action" value={act} />
            {act === "edit" ? <input type="hidden" name="_id" id={`edit-id-${ent}`} /> : null}
            <div className="form-grid">
              {(act === "edit" && champsModif ? champsModif : champs).map((c, i) => (
                <ChampFormulaire key={i} champ={c} act={act} />
              ))}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                data-action="modal-close"
                data-modal={`modal-${act}-${ent}`}
              >
                Annuler
              </button>
              <button type="submit" className="btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </Modale>
      ))}
    </>
  );
}

/** Bouton « Modifier » : remplit la modale de modification avec la ligne. */
export function BoutonModifier({ ent, ligne }: { ent: string; ligne: Record<string, unknown> }) {
  return (
    <button
      type="button"
      className="btn-icon btn-edit"
      title="Modifier"
      data-action="edit"
      data-ent={ent}
      data-ligne={JSON.stringify(ligne)}
    >
      <i className="bi bi-pencil" />
    </button>
  );
}

/** Petit formulaire POST d'une action de ligne (archiver, supprimer…), avec confirmation. */
export function FormAction({
  action,
  csrf,
  valeurs,
  confirmation,
  titre,
  icone,
  classe,
  couleur,
}: {
  action: string;
  csrf: string;
  valeurs: Record<string, string | number>;
  confirmation?: string;
  titre: string;
  icone: string;
  classe?: string;
  couleur?: "success" | "warning" | "danger";
}) {
  return (
    <form method="POST" action={action} className="form-inline" data-confirm={confirmation}>
      <Csrf jeton={csrf} />
      {Object.entries(valeurs).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={String(v)} />
      ))}
      <button
        type="submit"
        className={`btn-icon ${classe ?? ""} ${couleur ? `txt-${couleur}` : ""}`}
        title={titre}
      >
        <i className={`bi ${icone}`} />
      </button>
    </form>
  );
}

/** Configuration des modales « + » (ajout rapide), lue par simcity.js. */
export function ConfigAjoutRapide({
  services,
  operateurs,
}: {
  services: Option[];
  operateurs: Option[];
}) {
  return (
    <script
      type="application/json"
      id="qa-options"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON sérialisé côté serveur, « < » échappé.
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ services, operateurs }).replace(/</g, "\\u003c"),
      }}
    />
  );
}
