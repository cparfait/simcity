import { notFound } from "next/navigation";
import { BadgeStatut } from "@/components/parc";
import { Csrf } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import { dateHeure, statut } from "@/lib/libelles";
import { ficheAgent } from "@/modules/agents/fiche";
import { etat } from "@/modules/bons/server";
import { smtpConfigure } from "@/server/mailer";
import { lienSignature } from "@/server/url";

type Fiche = NonNullable<Awaited<ReturnType<typeof ficheAgent>>>;
type Bon = Fiche["paires"][number]["remise"];

function Statut({ s }: { s: string | null }) {
  const [l, c] = statut(s);
  return <BadgeStatut libelle={l} classe={c} />;
}

const ETAT_BON: Record<string, [string, string]> = {
  signed: ["✅ Signé", "etat-signe"],
  cancelled: ["🚫 Annulé", "etat-annule"],
  expired: ["⏰ Expiré", "etat-expire"],
  pending: ["⏳ En attente", "etat-attente"],
};

/** Choix des équipements d'un bon (remise partielle ou restitution). */
function Selection({ f, couleur }: { f: Fiche; couleur: "primary" | "warning" }) {
  return (
    <>
      {f.dotation.devices.map((it) => (
        <label key={`d${it.device_id}`} className={`case-equipement case-${couleur}`}>
          <input type="checkbox" name="ret_devices[]" value={it.device_id} defaultChecked />📱{" "}
          {`${it.brand} ${it.name}`.trim()} <span className="muted petit">IMEI {it.imei}</span>
        </label>
      ))}
      {f.dotation.lines.map((it) => (
        <label key={`l${it.line_id}`} className={`case-equipement case-${couleur}`}>
          <input type="checkbox" name="ret_lines[]" value={it.line_id} defaultChecked />📞{" "}
          {formatPhone(it.phone_number)}
          {it.esim ? " (eSIM)" : it.personal_device ? " (BYOD)" : ""}{" "}
          <span className="muted petit">{it.plan_name}</span>
        </label>
      ))}
    </>
  );
}

/**
 * Contenu de la fiche d'un agent (port de ajax_agent_details) : affiché en page
 * (/utilisateurs/<id>) ou dans la fenêtre des listes (/fiche/<id>, cadre intégré).
 * Dans le cadre, les formulaires portent `_cadre` pour revenir dans la fenêtre.
 */
export async function ContenuFiche({
  id,
  csrf,
  cadre,
}: {
  id: number;
  csrf: string;
  cadre: boolean;
}) {
  const f = await ficheAgent(id);
  if (!f) notFound();
  const smtp = await smtpConfigure();
  const action = `/utilisateurs/${id}`;
  const nbItems = f.dotation.devices.length + f.dotation.lines.length;
  const actif = !f.agt.archived;
  const liens = new Map<number, string>();
  for (const p of f.paires) {
    for (const b of [p.remise, p.restitution]) {
      if (b && etat(b) === "pending" && b.token) liens.set(b.id, await lienSignature(b.token));
    }
  }

  const etatCycle = (lib: string, b: Bon) => {
    if (b?.status === "signed") {
      return (
        <span className="txt-success">
          ✅ {lib} {b.numero} signé — {b.signerName} le {b.signedAt ? dateHeure(b.signedAt) : ""}
        </span>
      );
    }
    if (b && etat(b) === "pending")
      return (
        <span className="txt-warning">
          ⏳ {lib} {b.numero} — en attente de signature
        </span>
      );
    if (b)
      return (
        <span className="muted">
          ⏰ {lib} {b.numero} — lien de signature expiré
        </span>
      );
    return <span className="muted">— {lib} : aucun bon</span>;
  };

  return (
    <>
      {cadre ? null : (
        <div className="fiche-titre">
          <a href="/utilisateurs" className="btn-secondary">
            <i className="bi bi-arrow-left" /> Utilisateurs
          </a>
          <h2>
            👤 {f.nom}
            {f.agt.archived ? (
              <span className="badge badge-danger badge-mini">
                <i className="bi bi-archive" /> Parti
              </span>
            ) : null}
          </h2>
        </div>
      )}

      <div className="fiche-bons">
        <div className="fiche-bons-actions">
          <form method="POST" action="/bons" target="_blank" className="form-inline" rel="noopener">
            <Csrf jeton={csrf} />
            {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
            <input type="hidden" name="_action" value="generate_remise" />
            <input type="hidden" name="agent_id" value={id} />
            <button type="submit" className="btn-primary">
              <i className="bi bi-file-earmark-arrow-down" /> Générer le bon de remise
            </button>
          </form>
          {f.derniereRemise && !f.clos ? (
            <a
              href={`/bon?bon_id=${f.derniereRemise.id}`}
              target="_blank"
              rel="noopener"
              className="btn-secondary"
            >
              🖨️ Voir le bon actuel
            </a>
          ) : null}
        </div>
        <div className="fiche-bons-etat">
          {f.clos && f.derniereRemise ? (
            <>
              <span className="muted">
                📦 Matériel restitué — cycle {f.derniereRemise.numero} clôturé
                {f.derniereRestit?.signedAt ? ` le ${dateHeure(f.derniereRestit.signedAt)}` : ""}
              </span>
              <span className="muted petit">
                Les bons signés restent consultables dans l'historique ci-dessous.
              </span>
            </>
          ) : (
            <>
              {etatCycle("📥 Remise", f.derniereRemise)}
              {etatCycle("📤 Restitution", f.derniereRestit)}
            </>
          )}
        </div>
        {f.enAttente ? (
          <form
            method="POST"
            action="/bons"
            className="form-inline"
            data-confirm="Annuler les bons en attente ? Un nouveau bon devra être généré et signé."
          >
            <Csrf jeton={csrf} />
            {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
            <input type="hidden" name="_action" value="cancel_pending" />
            <input type="hidden" name="agent_id" value={id} />
            <button
              type="submit"
              className="btn-secondary txt-warning"
              title="Annuler les bons non signés (les bons signés sont conservés)"
            >
              🚫 Annuler les bons en attente
            </button>
          </form>
        ) : null}
      </div>

      {actif && nbItems > 1 ? (
        <details className="repli">
          <summary>📄 Remise partielle — choisir les équipements du bon</summary>
          <div className="muted petit repli-aide">
            Par défaut, le bouton « Générer le bon de remise » couvre toute la dotation. Ici, vous
            pouvez générer un bon ne listant que certains équipements (ex. : nouvel appareil remis
            séparément).
          </div>
          <form method="POST" action="/bons" target="_blank" rel="noopener">
            <Csrf jeton={csrf} />
            {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
            <input type="hidden" name="_action" value="generate_remise" />
            <input type="hidden" name="items_selection" value="1" />
            <input type="hidden" name="agent_id" value={id} />
            <Selection f={f} couleur="primary" />
            <button type="submit" className="btn-secondary">
              📄 Générer le bon avec la sélection
            </button>
          </form>
        </details>
      ) : null}

      {f.derniereRemise?.status === "signed" && !f.clos && nbItems > 0 && actif ? (
        <details className="repli repli-restitution">
          <summary>📤 Générer un bon de restitution — choisir les équipements restitués</summary>
          <div className="muted petit repli-aide">
            Cochez les équipements restitués (restitution partielle possible). Le bon sera lié au
            bon de remise {f.derniereRemise.numero}. À la signature, les équipements cochés
            retournent automatiquement en stock.
          </div>
          <form method="POST" action="/bons" target="_blank" rel="noopener">
            <Csrf jeton={csrf} />
            {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
            <input type="hidden" name="_action" value="generate_restitution" />
            <input type="hidden" name="agent_id" value={id} />
            <Selection f={f} couleur="warning" />
            <button type="submit" className="btn-secondary txt-warning">
              📤 Générer le bon de restitution
            </button>
          </form>
        </details>
      ) : null}

      <div className="fiche-colonnes">
        <div className="fiche-colonne">
          <div className="encadre">
            <h4>
              <i className="bi bi-envelope" /> Coordonnées
            </h4>
            <div>
              <strong>Email :</strong> {f.agt.email || "Non renseigné"}
            </div>
            <div>
              <strong>Service :</strong> {f.agt.service?.name || "Aucun"}
            </div>
          </div>

          <h4 className="titre-bloc">
            <i className="bi bi-telephone" /> Lignes attribuées
          </h4>
          {!f.lignes.length ? <div className="muted">Aucune ligne active.</div> : null}
          {f.lignes.map((l) => (
            <div key={l.id} className="bloc-equipement">
              <strong className="numero-fiche">{formatPhone(l.phoneNumber)}</strong>{" "}
              <Statut s={l.status} />
              {l.personalDevice ? (
                <span className="badge badge-perso badge-mini">
                  <i className="bi bi-phone" /> Tél. perso (BYOD)
                </span>
              ) : null}
              {l.esim ? (
                <span className="badge badge-esim badge-mini">
                  <i className="bi bi-sim" /> eSIM
                </span>
              ) : null}
              <br />
              <span className="muted">
                {l.plan?.name || "Forfait inconnu"} (SIM: {l.iccid})
              </span>
              {l.esim && l.eid ? (
                <>
                  <br />
                  <span className="muted petit">EID: {l.eid}</span>
                </>
              ) : null}
              {l.esim && l.activationCode ? (
                <>
                  <br />
                  <span className="muted petit">
                    Code activation : <code className="code-coupe">{l.activationCode}</code>
                  </span>
                </>
              ) : null}
            </div>
          ))}
          {actif ? (
            f.stockLignes.length ? (
              <form method="POST" action={action} className="attribution">
                <Csrf jeton={csrf} />
                {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
                <input type="hidden" name="_action" value="quick_assign" />
                <select name="line_id" required>
                  <option value="">
                    ➕ Attribuer une ligne du stock ({f.stockLignes.length} disponible
                    {f.stockLignes.length > 1 ? "s" : ""})…
                  </option>
                  {f.stockLignes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatPhone(s.phoneNumber)}
                      {s.esim ? " (eSIM)" : ""}
                      {s.plan?.name ? ` — ${s.plan.name}` : ""} — SIM {s.iccid}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-primary">
                  Attribuer
                </button>
              </form>
            ) : (
              <div className="muted petit marge-bas">
                Aucune ligne disponible en stock pour attribution.
              </div>
            )
          ) : null}

          <h4 className="titre-bloc">
            <i className="bi bi-phone" /> Matériels attribués
          </h4>
          {!f.materiels.length && !f.lignes.some((l) => l.personalDevice) ? (
            <div className="muted">Aucun matériel.</div>
          ) : null}
          {f.materiels.map((d) => (
            <div key={d.id} className="bloc-equipement">
              <strong>{`${d.model?.brand ?? ""} ${d.model?.name ?? ""}`}</strong>{" "}
              <Statut s={d.status} />
              {d.mdm ? (
                <span className="badge badge-success badge-mini" title="Piloté par le MDM">
                  <i className="bi bi-shield-check" /> MDM
                </span>
              ) : null}
              <br />
              <span className="muted">IMEI: {d.imei}</span>
            </div>
          ))}
          {f.lignes
            .filter((l) => l.personalDevice)
            .map((l) => (
              <div key={`b${l.id}`} className="bloc-equipement bloc-byod">
                <strong className="txt-info">
                  <i className="bi bi-phone" /> Téléphone personnel (BYOD)
                </strong>
                <br />
                <span className="muted">
                  Ligne : {formatPhone(l.phoneNumber)} — l'agent utilise son propre appareil
                </span>
              </div>
            ))}
          {actif ? (
            f.stockMateriels.length ? (
              <form method="POST" action={action} className="attribution">
                <Csrf jeton={csrf} />
                {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
                <input type="hidden" name="_action" value="quick_assign" />
                <select name="device_id" required>
                  <option value="">
                    ➕ Attribuer un matériel du stock ({f.stockMateriels.length} disponible
                    {f.stockMateriels.length > 1 ? "s" : ""})…
                  </option>
                  {f.stockMateriels.map((d) => (
                    <option key={d.id} value={d.id}>
                      {`${d.model?.brand ?? ""} ${d.model?.name ?? ""}`.trim() || "Modèle inconnu"}{" "}
                      — {d.serialNumber ? `S/N ${d.serialNumber}` : `IMEI ${d.imei}`}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-primary">
                  Attribuer
                </button>
              </form>
            ) : (
              <div className="muted petit marge-bas">
                Aucun matériel disponible en stock pour attribution.
              </div>
            )
          ) : null}
        </div>

        <div className="fiche-colonne fiche-colonne-droite">
          <h4>
            <i className="bi bi-paperclip" /> Pièces jointes
          </h4>
          <form method="POST" action={action} encType="multipart/form-data" className="attribution">
            <Csrf jeton={csrf} />
            {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
            <input type="hidden" name="_action" value="attachment" />
            <input type="file" name="file" required className="champ-fichier" />
            <button type="submit" className="btn-primary">
              Uploader
            </button>
          </form>
          {f.pieces.length ? (
            <ul className="liste-pieces">
              {f.pieces.map((p) => (
                <li key={p.id}>
                  <a href={`/pieces-jointes/${p.id}`} target="_blank" rel="noopener">
                    {p.fileName}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="muted marge-bas">Aucun document.</div>
          )}

          <h4>
            <i className="bi bi-clock-history" /> Journal des affectations
          </h4>
          {!f.historique.length ? (
            <div className="muted">Aucun historique pour cet utilisateur.</div>
          ) : null}
          <ul className="liste-historique" id="journal-agent">
            {f.historique.map((h, i) => (
              <li
                key={i}
                className={i >= 10 ? "plus" : undefined}
                style={i >= 10 ? { display: "none" } : undefined}
              >
                <strong className="txt-primary petit">
                  {h.icone} - {h.dt}
                </strong>
                <br />
                <span>{h.desc}</span>
                <br />
                <span className="muted petit">Par : {h.auteur}</span>
              </li>
            ))}
          </ul>
          {f.historique.length > 10 ? (
            <button
              type="button"
              className="btn-secondary petit"
              data-action="afficher-plus"
              data-cible="journal-agent"
            >
              ⏬ Afficher les {f.historique.length - 10} entrées plus anciennes
            </button>
          ) : null}
        </div>
      </div>

      {f.paires.length ? (
        <div className="fiche-historique-bons" id="bons-agent">
          <h4 className="titre-bloc">
            <i className="bi bi-file-earmark-text" /> Historique des bons de remise / restitution
          </h4>
          {f.paires.map((p, i) => (
            <div
              key={i}
              className={`cycle-agent-bloc couleur-${i % 4} ${i >= 4 ? "plus" : ""}`}
              style={i >= 4 ? { display: "none" } : undefined}
            >
              {(
                [
                  ["remise", "📥", "Bon de Remise", "txt-success"],
                  ["restitution", "📤", "Bon de Restitution", "txt-warning"],
                ] as const
              ).map(([type, icone, titre, couleur]) => {
                const b = p[type];
                if (!b) return null;
                const e = etat(b);
                const [lib, cls] = ETAT_BON[e] ?? ETAT_BON.pending;
                return (
                  <div key={type}>
                    <div className="ligne-bon">
                      <span className={`nom-bon ${couleur}`}>
                        {icone} {titre} <span className="petit">{b.numero}</span>
                      </span>
                      <span className={`pastille ${cls}`} title={b.cancelReason ?? undefined}>
                        {lib}
                      </span>
                      <span className="muted petit ligne-bon-droite">
                        Créé le {dateHeure(b.createdAt)} — par {b.dsiName || b.createdBy || "—"}
                      </span>
                      <a
                        href={`/bon?bon_id=${b.id}`}
                        target="_blank"
                        rel="noopener"
                        title="Voir / imprimer ce bon"
                      >
                        🖨️
                      </a>
                      {liens.has(b.id) ? (
                        <button
                          type="button"
                          className="btn-icon"
                          title="Copier le lien de signature"
                          data-action="copier-lien"
                          data-url={liens.get(b.id)}
                        >
                          <i className="bi bi-link-45deg" />
                        </button>
                      ) : null}
                      {liens.has(b.id) && smtp && f.agt.email ? (
                        <form
                          method="POST"
                          action="/bons"
                          target="_blank"
                          className="form-inline"
                          rel="noopener"
                        >
                          <Csrf jeton={csrf} />
                          {cadre ? <input type="hidden" name="_cadre" value="1" /> : null}
                          <input type="hidden" name="_action" value="send_mail" />
                          <input type="hidden" name="bon_id" value={b.id} />
                          <button
                            type="submit"
                            className="btn-icon"
                            title={`Envoyer le lien de signature à ${f.agt.email}`}
                          >
                            <i className="bi bi-envelope" />
                          </button>
                        </form>
                      ) : null}
                    </div>
                    {b.status === "signed" && b.signerName ? (
                      <div className="petit txt-success decale">
                        ✍️ {b.signerName} — le {b.signedAt ? dateHeure(b.signedAt) : ""}
                      </div>
                    ) : null}
                    {b.status === "cancelled" && b.cancelReason ? (
                      <div className="petit muted decale">Motif : {b.cancelReason}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
          {f.paires.length > 4 ? (
            <button
              type="button"
              className="btn-secondary petit"
              data-action="afficher-plus"
              data-cible="bons-agent"
            >
              ⏬ Afficher les {f.paires.length - 4} cycles précédents
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
