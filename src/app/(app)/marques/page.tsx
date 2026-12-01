import { parcParMarque } from "@/modules/tableau/server";
import { contextePage } from "@/server/page";

export const metadata = { title: "Parc par marque – SimCity" };

const tiret = (n: number) => (n ? n : "—");

/** Synthèse du parc actif par marque puis modèle (port de ?page=brands). */
export default async function Marques() {
  await contextePage();
  const p = await parcParMarque();
  return (
    <>
      <p className="muted petit-texte marge-bas">
        <i className="bi bi-info-circle" /> Matériels <strong>actifs</strong> (archives exclues),
        regroupés par marque puis modèle. Cliquez sur un modèle pour ouvrir la liste des matériels
        correspondants ; cette page s'ouvre pré-filtrée depuis les graphiques « Répartition par
        marque » du tableau de bord et des statistiques.
      </p>
      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Filtrer par marque, modèle, catégorie..."
            data-table-search="tbody-brands"
            data-count="count-brands"
          />
        </div>
        <div className="search-count" id="count-brands" />
      </div>
      <div className="card defilement-x">
        <table className="data-table table-marques">
          <thead>
            <tr>
              <th>Marque</th>
              <th>Modèle</th>
              <th>Catégorie</th>
              <th className="droite">Déployés</th>
              <th className="droite">En stock</th>
              <th className="droite">Réparation</th>
              <th className="droite">Total</th>
              <th className="col-action" />
            </tr>
          </thead>
          <tbody id="tbody-brands">
            {!p.marques.length ? (
              <tr>
                <td colSpan={8} className="empty-cell">
                  Aucun matériel actif au parc
                </td>
              </tr>
            ) : null}
            {p.marques.flatMap((m) => [
              <tr key={`m-${m.marque}`} className="ligne-marque">
                <td>{m.marque}</td>
                <td className="muted normal">{m.modeles.length} modèle(s)</td>
                <td />
                <td className="droite">{m.deployes}</td>
                <td className="droite">{m.stock}</td>
                <td className="droite">{m.reparation}</td>
                <td className="droite">{m.total}</td>
                <td />
              </tr>,
              ...m.modeles.map((x) => {
                const lien = `/materiels?q=${encodeURIComponent(x.modele !== "—" ? x.modele : m.marque)}`;
                return (
                  <tr key={`${m.marque}-${x.modele}-${x.categorie}`}>
                    <td className="muted petit">{m.marque}</td>
                    <td>
                      <a href={lien} title="Voir ces matériels dans le parc">
                        {x.modele}
                      </a>
                    </td>
                    <td className="muted">{x.categorie || "—"}</td>
                    <td className="droite">{tiret(x.deployes)}</td>
                    <td className="droite">{tiret(x.stock)}</td>
                    <td className="droite">{tiret(x.reparation)}</td>
                    <td className="droite gras">{x.total}</td>
                    <td className="actions">
                      <a className="btn-icon" href={lien} title="Voir dans le parc matériel">
                        <i className="bi bi-box-arrow-up-right" />
                      </a>
                    </td>
                  </tr>
                );
              }),
            ])}
          </tbody>
          {p.marques.length ? (
            <tfoot>
              <tr className="ligne-total">
                <td colSpan={3}>
                  Total du parc actif — {p.marques.length} marque(s), {p.nbModeles} modèle(s)
                </td>
                <td className="droite">{p.deployes}</td>
                <td className="droite">{p.stock}</td>
                <td className="droite">{p.reparation}</td>
                <td className="droite">{p.total}</td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </>
  );
}
