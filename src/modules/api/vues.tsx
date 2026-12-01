/** Paramètres → API chatIA (port du sous-onglet api de ?page=refs&tab=settings). */
import { cookies } from "next/headers";
import { Csrf } from "@/components/ui";
import { reglagesApi, usage } from "@/modules/api/server";
import { urlPublique } from "@/server/url";

const ACTION = "/parametres-api";
export const COOKIE_CLE = "simcity_cle_api";

const dateFr = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]} à ${m[4]}:${m[5]}` : s;
};

export async function VueApi({ csrf }: { csrf: string }) {
  const [cfg, u, base] = await Promise.all([reglagesApi(), usage(), urlPublique()]);
  // Nouvelle clé : montrée une seule fois (cookie effacé avec les messages affichés).
  const nouvelle = (await cookies()).get(COOKIE_CLE)?.value ?? "";
  const [dernierLe, dernierIp, derniereRes] = [...cfg.lastCall.split("|", 3), "", "", ""];
  return (
    <div className="colonnes-parametres">
      <div className="card">
        <div className="card-header">
          <i className="bi bi-plug" /> Accès de chatIA (API en lecture seule)
        </div>
        <form method="POST" action={ACTION} className="card-corps">
          <Csrf jeton={csrf} />
          <input type="hidden" name="_action" value="save" />
          <p className="texte-import">
            <strong>chatIA</strong>, l'assistant de la ville, interroge <code>/api/chatia</code>{" "}
            avec la clé ci-contre pour répondre sur le parc mobile. <strong>Lecture seule</strong> :
            aucune modification possible.
          </p>
          <div className="form-grid">
            <div className="form-group form-full">
              <label className="case-ligne">
                <input
                  type="checkbox"
                  name="api_chatia_enabled"
                  value="1"
                  defaultChecked={cfg.enabled}
                />{" "}
                <strong>Activer l'API pour chatIA</strong>
              </label>
            </div>
            <div className="form-group">
              <label htmlFor="api_chatia_rate">Appels maximum par minute</label>
              <input
                type="number"
                id="api_chatia_rate"
                name="api_chatia_rate"
                defaultValue={cfg.rate}
                min={1}
                max={1000}
              />
              <small className="muted petit">Par adresse ; une question en fait jusqu'à 8.</small>
            </div>
            <div className="form-group">
              <label className="case-ligne marge-haut-s">
                <input
                  type="checkbox"
                  name="api_chatia_identifiers"
                  value="1"
                  defaultChecked={cfg.identifiers}
                />{" "}
                <span>
                  Transmettre les identifiants techniques{" "}
                  <small className="muted">(ICCID, IMEI, n° de série et d'inventaire)</small>
                </span>
              </label>
            </div>
            <div className="form-group form-full">
              <label htmlFor="api_chatia_ip_allow">
                Adresses autorisées <span className="normal">(facultatif)</span>
              </label>
              <input
                type="text"
                id="api_chatia_ip_allow"
                name="api_chatia_ip_allow"
                defaultValue={cfg.ipAllow}
                placeholder="ex. 10.0.12.40 ou 10.0.12.0/24 — vide : toutes"
                className="mono petit"
              />
              <small className="muted petit">
                Serveur de chatIA vu par SimCity (derrière un proxy : celle du proxy).
              </small>
            </div>
          </div>
          <div className="separateur-haut">
            <button type="submit" className="btn-primary">
              <i className="bi bi-save" /> Enregistrer
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <i className="bi bi-key" /> Clé d'API de chatIA
        </div>
        <div className="card-corps">
          {nouvelle ? (
            <div className="nouvelle-cle">
              <strong className="txt-success">
                <i className="bi bi-key" /> Nouvelle clé — copiez-la maintenant
              </strong>
              <p className="muted">
                Elle ne sera plus jamais affichée (SimCity n'en garde que l'empreinte). À coller
                dans chatIA : Administration › Applications › SimCity › Connexion.
              </p>
              <div className="ligne-depot">
                <input
                  type="text"
                  id="api-chatia-cle"
                  defaultValue={nouvelle}
                  readOnly
                  className="mono petit flex-1"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  data-action="copier-lien"
                  data-url={nouvelle}
                >
                  <i className="bi bi-clipboard" /> Copier
                </button>
              </div>
            </div>
          ) : null}
          <p className="texte-import">
            {cfg.keyHash ? (
              <>
                ✅ Clé en service, se terminant par <code>…{cfg.keyHint}</code> — générée le{" "}
                {cfg.keyDate ? dateFr(cfg.keyDate) : "?"}
                {cfg.keyBy ? ` par ${cfg.keyBy}` : ""}.
              </>
            ) : (
              "Aucune clé : chatIA ne peut pas encore interroger SimCity."
            )}
          </p>
          <div className="ligne-depot">
            <form
              method="POST"
              action={ACTION}
              data-confirm={
                cfg.keyHash
                  ? "Générer une nouvelle clé ? L'ancienne cessera aussitôt de fonctionner : il faudra coller la nouvelle dans chatIA."
                  : undefined
              }
            >
              <Csrf jeton={csrf} />
              <input type="hidden" name="_action" value="generate" />
              <button type="submit" className="btn-secondary">
                <i className="bi bi-key" />{" "}
                {cfg.keyHash ? "Générer une nouvelle clé" : "Générer une clé"}
              </button>
            </form>
            {cfg.keyHash ? (
              <form
                method="POST"
                action={ACTION}
                data-confirm="Révoquer la clé ? chatIA ne pourra plus interroger SimCity."
              >
                <Csrf jeton={csrf} />
                <input type="hidden" name="_action" value="revoke" />
                <button type="submit" className="btn-secondary txt-danger">
                  <i className="bi bi-x-circle" /> Révoquer la clé
                </button>
              </form>
            ) : null}
          </div>
        </div>
        <div className="encart-api">
          <div>
            <strong>Adresse à indiquer dans chatIA :</strong> <code>{base}/api/chatia</code>{" "}
            <span className="muted">(réglez l'URL publique dans Général si elle diffère)</span>
          </div>
          <div>
            <strong>Dernier appel accepté :</strong>{" "}
            {dernierLe ? (
              <>
                {dateFr(dernierLe)} depuis <code>{dernierIp}</code> ({derniereRes})
              </>
            ) : (
              "aucun"
            )}
          </div>
          <div>
            <strong>Sur 24 h :</strong> {u.acceptes} appel(s) accepté(s), {u.refuses} refusé(s){" "}
            <span className="muted">(clé absente ou fausse, adresse non autorisée)</span>.
          </div>
          <div>
            <strong>Jamais transmis :</strong> codes PIN/PUK, RIO, code d'activation eSIM, e-mails,
            notes, signatures et liens de signature.
          </div>
        </div>
      </div>
    </div>
  );
}
