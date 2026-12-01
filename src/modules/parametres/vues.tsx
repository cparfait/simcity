/**
 * Écrans de Référentiels et Paramètres → Paramètres (port des sous-onglets general,
 * email, requests, security d'index.php).
 */
import { ScriptsApres } from "@/components/scripts-apres";
import { Csrf, Onglets } from "@/components/ui";
import { couleurValide } from "@/lib/theming";
import { estVerrouille, estVrai, getSettings, REGLAGES } from "@/server/config-store";
import { couleursBandeau, GABARITS, VARIABLES } from "@/server/courriels";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { urlPublique } from "@/server/url";
import { fichierLogo, SOUS_ONGLETS, type SousOnglet, secretStocke } from "./server";

const ENV: Record<string, string> = Object.fromEntries(
  REGLAGES.filter((r) => r.env).map((r) => [r.cle, r.env as string]),
);

function Carte({
  titre,
  icone,
  children,
}: {
  titre: string;
  icone: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card carte-parametres">
      <div className="card-header">
        <i className={`bi ${icone}`} /> {titre}
      </div>
      {children}
    </div>
  );
}

function Verrou({ cle }: { cle: string }) {
  return estVerrouille(cle) ? <span className="verrou-env"> 🔒 env</span> : null;
}

/** Champ verrouillé 🔒 quand une variable d'environnement l'impose. */
function attrVerrou(cle: string) {
  return estVerrouille(cle)
    ? {
        disabled: true,
        title: `Imposé par la variable d'environnement ${ENV[cle]} — modifiable uniquement côté serveur`,
      }
    : {};
}

function Pied({ libelle = "Enregistrer" }: { libelle?: string }) {
  return (
    <div className="pied-carte">
      <button type="submit" className="btn-primary">
        <i className="bi bi-save" /> {libelle}
      </button>
    </div>
  );
}

function Formulaire({
  csrf,
  sub,
  action,
  children,
  multipart,
  confirmation,
}: {
  csrf: string;
  sub: SousOnglet;
  action: string;
  children: React.ReactNode;
  multipart?: boolean;
  confirmation?: string;
}) {
  return (
    <form
      method="POST"
      action={`/referentiels/parametres?sub=${sub}`}
      encType={multipart ? "multipart/form-data" : undefined}
      className="corps-carte"
      data-confirm={confirmation}
    >
      <Csrf jeton={csrf} />
      <input type="hidden" name="_action" value={action} />
      {children}
    </form>
  );
}

/** Secret encore stocké en base : proposition d'effacement (super-admins). */
async function EffacerSecret({
  csrf,
  sub,
  cle,
  env,
  libelle,
  user,
}: {
  csrf: string;
  sub: SousOnglet;
  cle: string;
  env: string;
  libelle: string;
  user: CurrentUser;
}) {
  if (!user.isSuperAdmin || !(await secretStocke(cle))) return null;
  const parEnv = Boolean(process.env[env]);
  return (
    <div className={`bloc-secret ${parEnv ? "en-double" : ""}`}>
      <strong>
        <i className="bi bi-shield-exclamation" />{" "}
        {parEnv ? "Valeur en double" : "Secret stocké en base"}
      </strong>
      <p>
        {parEnv ? (
          <>
            Le {libelle} est fourni par la variable d'environnement <code>{env}</code>, qui prime —
            mais une valeur reste enregistrée (chiffrée) dans la base. Elle n'est plus utilisée et
            part dans chaque sauvegarde. Autant l'effacer.
          </>
        ) : (
          <>
            Le {libelle} est enregistré dans la table <code>settings</code> (chiffré) : il figure
            donc dans chaque sauvegarde. Pour l'éviter, fournissez-le par la variable
            d'environnement <code>{env}</code> (elle prime sur la base et verrouille le champ), puis
            effacez la valeur stockée ici.
          </>
        )}
      </p>
      <Formulaire
        csrf={csrf}
        sub={sub}
        action="secret_purge"
        confirmation={`Effacer le ${libelle} enregistré en base ?${parEnv ? "" : "\n\nL'envoi se fera sans authentification tant qu'aucune variable d'environnement ne le fournit."}`}
      >
        <input type="hidden" name="setting_key" value={cle} />
        <button type="submit" className="btn-secondary petit">
          <i className="bi bi-eraser" /> Effacer la valeur stockée
        </button>
      </Formulaire>
    </div>
  );
}

async function General({ csrf, cfg }: { csrf: string; cfg: Record<string, string> }) {
  const logo = await fichierLogo();
  const couleur = couleurValide(cfg.ui_primary_color);
  return (
    <div className="colonnes-parametres">
      <Carte titre="Logo des bons de remise PDF" icone="bi-image">
        <Formulaire csrf={csrf} sub="general" action="general" multipart>
          <p className="texte-explication">
            Le logo apparaîtra en haut à gauche de chaque bon de remise imprimé.
            <br />
            <strong>Formats acceptés :</strong> PNG, JPG, GIF, WEBP —{" "}
            <strong>Taille max : 1 Mo</strong>.
            <br />
            Il sera affiché avec une hauteur maximale de 60 px sur le document.
          </p>
          {logo ? (
            <div className="logo-actuel">
              <img src="/logo-bons" alt="Logo actuel" />
              <div>
                <div className="logo-actuel-titre">Logo actuel</div>
                <label className="case-suppression">
                  <input type="checkbox" name="delete_logo" value="1" /> Supprimer ce logo
                </label>
              </div>
            </div>
          ) : (
            <div className="logo-absent">Aucun logo configuré</div>
          )}
          <div className="form-group form-full">
            <label htmlFor="pdf_logo">{logo ? "Remplacer le logo" : "Choisir un logo"}</label>
            <input
              type="file"
              id="pdf_logo"
              name="pdf_logo"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="champ-fichier"
            />
          </div>
          <Pied />
        </Formulaire>
      </Carte>

      <Carte titre="URL publique du site" icone="bi-link-45deg">
        <Formulaire csrf={csrf} sub="general" action="general">
          <p className="texte-explication">
            L'URL de base utilisée pour générer les liens des <strong>QR codes de signature</strong>{" "}
            et des e-mails.
            <br />
            Laissez vide pour utiliser l'adresse déclarée au déploiement (<code>APP_URL</code>).
            <br />
            <strong>Exemple :</strong> <code>https://simcity.monentreprise.fr</code>
          </p>
          <div className="form-group form-full">
            <label htmlFor="site_url">URL du site</label>
            <input
              type="url"
              id="site_url"
              name="site_url"
              defaultValue={cfg.site_url}
              placeholder="https://simcity.monentreprise.fr"
              className="mono"
            />
          </div>
          {cfg.site_url ? (
            <p className="petit txt-success">
              ✅ URL active — les QR codes pointent vers : <code>{cfg.site_url}/signer/…</code>
            </p>
          ) : (
            <p className="petit muted">⚙️ Adresse du déploiement : {await urlPublique()}</p>
          )}
          <Pied />
        </Formulaire>
      </Carte>

      <Carte titre="Couleur du site" icone="bi-palette">
        <Formulaire csrf={csrf} sub="general" action="general">
          <input type="hidden" name="ui_color_form" value="1" />
          <p className="texte-explication">
            Couleur principale de l'interface (boutons, onglets, liens, logo embarqué). Elle
            s'applique aussi au thème sombre (déclinaison éclaircie) et aux pages publiques.
          </p>
          <div className="ligne-couleur">
            <label className="case-option">
              <input
                type="checkbox"
                name="ui_primary_color_enabled"
                value="1"
                defaultChecked={Boolean(couleur)}
              />
              Couleur personnalisée
            </label>
            <input
              type="color"
              name="ui_primary_color"
              defaultValue={couleur || "#4f46e5"}
              className="choix-couleur"
            />
            <span className="muted petit">
              Décochée : palette d'origine (indigo). Choisissez une couleur foncée, le texte posé
              dessus est blanc.
            </span>
          </div>
          <Pied />
        </Formulaire>
      </Carte>

      <Carte titre="Seuils d'alerte Stock" icone="bi-bell">
        <Formulaire csrf={csrf} sub="general" action="general">
          <p className="texte-explication">
            Quand le stock descend <strong>en-dessous ou à égalité</strong> du seuil configuré, une
            alerte s'affiche sur le tableau de bord.
          </p>
          {(["sim_stock_alert", "device_stock_alert"] as const).map((k) => (
            <div key={k} className="form-group form-full">
              <label htmlFor={k}>{REGLAGES.find((r) => r.cle === k)?.libelle}</label>
              <div className="ligne-seuil">
                <input type="number" id={k} name={k} defaultValue={cfg[k]} min={0} max={999} />
                <span className="muted petit">unité(s)</span>
              </div>
            </div>
          ))}
          <Pied libelle="Enregistrer les seuils" />
        </Formulaire>
      </Carte>
    </div>
  );
}

async function Email({
  csrf,
  cfg,
  user,
}: {
  csrf: string;
  cfg: Record<string, string>;
  user: CurrentUser;
}) {
  const [c1, c2, degrade] = couleursBandeau(cfg);
  const moi = await prisma.user.findUnique({
    where: { id: user.id },
    select: { contactEmail: true },
  });
  return (
    <div className="colonnes-parametres">
      <Carte titre="Envoi d'e-mails (liens de signature)" icone="bi-envelope">
        {!user.isSuperAdmin ? (
          <p className="corps-carte texte-explication">
            Configuration du serveur SMTP réservée aux super-administrateurs
            {cfg.smtp_host ? (
              <>
                {" "}
                (serveur actuel : <code>{cfg.smtp_host}</code>)
              </>
            ) : null}
            .
          </p>
        ) : (
          <Formulaire csrf={csrf} sub="email" action="smtp">
            <p className="texte-explication">
              Permet d'envoyer le lien de signature d'un bon directement à l'agent (bouton 📧), et
              les e-mails des demandes de téléphone.
              <br />
              Laissez le serveur vide pour désactiver l'envoi d'e-mails. Marqué 🔒 env : valeur
              imposée par l'environnement (variables <code>MAIL_*</code>, comme Sentinelle).
            </p>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="smtp_host">
                  Serveur SMTP
                  <Verrou cle="smtp_host" />
                </label>
                <input
                  type="text"
                  id="smtp_host"
                  name="smtp_host"
                  defaultValue={cfg.smtp_host}
                  placeholder="smtp.monentreprise.fr"
                  {...attrVerrou("smtp_host")}
                />
              </div>
              <div className="form-group">
                <label htmlFor="smtp_port">
                  Port
                  <Verrou cle="smtp_port" />
                </label>
                <input
                  type="number"
                  id="smtp_port"
                  name="smtp_port"
                  defaultValue={cfg.smtp_port || "587"}
                  min={1}
                  max={65535}
                  {...attrVerrou("smtp_port")}
                />
              </div>
              <div className="form-group">
                <label htmlFor="smtp_secure">
                  Chiffrement
                  <Verrou cle="smtp_secure" />
                </label>
                <select
                  id="smtp_secure"
                  name="smtp_secure"
                  defaultValue={cfg.smtp_secure || "tls"}
                  {...attrVerrou("smtp_secure")}
                >
                  <option value="tls">STARTTLS (port 587)</option>
                  <option value="ssl">SSL/TLS (port 465)</option>
                  <option value="none">Aucun (interne uniquement)</option>
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="smtp_user">
                  Identifiant
                  <Verrou cle="smtp_user" />
                </label>
                <input
                  type="text"
                  id="smtp_user"
                  name="smtp_user"
                  defaultValue={cfg.smtp_user}
                  autoComplete="off"
                  placeholder="Vide si serveur sans authentification"
                  {...attrVerrou("smtp_user")}
                />
              </div>
              <div className="form-group">
                <label htmlFor="smtp_pass">
                  Mot de passe <span className="label-normal">(vide = inchangé)</span>
                  <Verrou cle="smtp_pass" />
                </label>
                <input
                  type="password"
                  id="smtp_pass"
                  name="smtp_pass"
                  autoComplete="new-password"
                  {...attrVerrou("smtp_pass")}
                />
              </div>
              <div className="form-group">
                <label htmlFor="smtp_from">
                  Adresse expéditrice
                  <Verrou cle="smtp_from" />
                </label>
                <input
                  type="email"
                  id="smtp_from"
                  name="smtp_from"
                  defaultValue={cfg.smtp_from}
                  placeholder="dsi@monentreprise.fr"
                  {...attrVerrou("smtp_from")}
                />
              </div>
              <div className="form-group form-full">
                <label htmlFor="smtp_from_name">
                  Nom de l'expéditeur
                  <Verrou cle="smtp_from_name" />
                </label>
                <input
                  type="text"
                  id="smtp_from_name"
                  name="smtp_from_name"
                  defaultValue={cfg.smtp_from_name}
                  {...attrVerrou("smtp_from_name")}
                />
              </div>
            </div>
            <Pied />
          </Formulaire>
        )}
        <EffacerSecret
          csrf={csrf}
          sub="email"
          cle="smtp_pass"
          env="MAIL_PASSWORD"
          libelle="mot de passe SMTP"
          user={user}
        />
        <Formulaire csrf={csrf} sub="email" action="smtp_test">
          <span className="titre-petit">Tester l'envoi</span>
          <div className="grille-cases">
            {Object.entries(GABARITS).map(([k, g]) => (
              <label key={k} className="case-option">
                <input type="checkbox" name="tpl[]" value={k} defaultChecked={k === "test"} />
                <span>{g.label}</span>
              </label>
            ))}
          </div>
          <div className="ligne-test">
            <input
              type="email"
              name="test_email"
              placeholder="destinataire@exemple.fr"
              required
              defaultValue={moi?.contactEmail ?? ""}
            />
            <button type="submit" className="btn-secondary">
              📧 Envoyer les e-mails cochés
            </button>
          </div>
          <small className="muted">
            Utilise la configuration <strong>enregistrée</strong> (enregistrez d'abord vos
            modifications). Chaque e-mail part avec des données fictives, sujet préfixé [DÉMO].
          </small>
        </Formulaire>
      </Carte>

      <Carte titre="Personnalisation des e-mails" icone="bi-envelope-paper">
        <Formulaire csrf={csrf} sub="email" action="mail_tpl">
          <p className="texte-explication">
            Sujet, titre et corps (HTML) de chaque e-mail. Effacer un champ (ou le laisser identique
            au défaut) reprend le gabarit standard. Les variables <code>{"{xxx}"}</code> sont
            remplacées à l'envoi.
          </p>
          <div className="bandeau-mail">
            <span className="titre-petit">Bandeau :</span>
            <label className="case-option">
              Couleur{" "}
              <input
                type="color"
                name="banner_color"
                id="mail-banner-c1"
                defaultValue={c1}
                className="choix-couleur"
              />
            </label>
            <label className="case-option">
              <input
                type="checkbox"
                name="banner_gradient"
                id="mail-banner-grad"
                value="1"
                defaultChecked={degrade}
              />
              Dégradé vers{" "}
              <input
                type="color"
                name="banner_color2"
                id="mail-banner-c2"
                defaultValue={c2}
                className="choix-couleur"
              />
            </label>
            <span className="muted petit">
              Choisissez des couleurs foncées : le texte du bandeau est blanc. S'applique aussi aux
              boutons (1re couleur).
            </span>
          </div>
          {Object.entries(GABARITS).map(([k, g]) => {
            const s = (cfg[`mail_tpl_${k}_subject`] ?? "").trim();
            const t = (cfg[`mail_tpl_${k}_title`] ?? "").trim();
            const b = (cfg[`mail_tpl_${k}_body`] ?? "").trim();
            const actif = cfg[`mail_tpl_${k}_enabled`] !== "0";
            return (
              <details key={k} className={`gabarit ${actif ? "" : "inactif"}`} data-tpl={k}>
                <summary>
                  {g.label}
                  {s || t || b ? (
                    <span className="badge badge-info badge-mini">personnalisé</span>
                  ) : null}
                  {actif ? null : <span className="badge badge-danger badge-mini">désactivé</span>}
                </summary>
                <div className="gabarit-corps">
                  {k !== "test" ? (
                    <label className="case-option">
                      <input
                        type="checkbox"
                        name={`tpl_enabled[${k}]`}
                        value="1"
                        defaultChecked={actif}
                      />
                      <span>Envoi activé — décochez pour que cet e-mail ne parte plus jamais.</span>
                    </label>
                  ) : null}
                  <div className="form-group form-full">
                    <label>Sujet</label>
                    <input type="text" name={`tpl_subject[${k}]`} defaultValue={s || g.subject} />
                  </div>
                  <div className="form-group form-full">
                    <label>Titre (bandeau du message)</label>
                    <input type="text" name={`tpl_title[${k}]`} defaultValue={t || g.title} />
                  </div>
                  <div className="form-group form-full">
                    <label>Corps (HTML)</label>
                    <textarea
                      name={`tpl_body[${k}]`}
                      rows={6}
                      className="mono petit"
                      defaultValue={b || g.body}
                      data-editeur={k}
                      data-variables={JSON.stringify(VARIABLES[k] ?? {})}
                    />
                  </div>
                  <div className="aligne-droite">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      data-action="apercu-gabarit"
                      data-tpl={k}
                      data-libelle={g.label}
                    >
                      <i className="bi bi-eye" /> Aperçu
                    </button>
                  </div>
                  {Object.keys(VARIABLES[k] ?? {}).length ? (
                    <div className="muted petit">
                      <strong>Variables :</strong>{" "}
                      {Object.entries(VARIABLES[k]).map(([v, d]) => (
                        <span key={v}>
                          <code>{`{${v}}`}</code> {d} ·{" "}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </details>
            );
          })}
          <div className="aligne-droite">
            <button type="submit" className="btn-primary">
              💾 Enregistrer les gabarits
            </button>
          </div>
        </Formulaire>
      </Carte>

      <div className="modal-overlay" id="modal-mail-preview">
        <div className="modal modal-apercu">
          <div className="modal-header">
            <h3>
              <i className="bi bi-envelope-open" /> Aperçu — <span id="mail-preview-label" />
            </h3>
            <button
              type="button"
              className="modal-close"
              data-action="modal-close"
              data-modal="modal-mail-preview"
            >
              <i className="bi bi-x-lg" />
            </button>
          </div>
          <div className="modal-corps">
            <div className="petit">
              <strong>Sujet :</strong> <span id="mail-preview-subject" className="muted" />
            </div>
            <iframe
              id="mail-preview-frame"
              sandbox=""
              title="Aperçu de l'e-mail"
              className="cadre-apercu"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

async function Demandes({ csrf, cfg }: { csrf: string; cfg: Record<string, string> }) {
  const lien = `${await urlPublique()}/demande`;
  const circuits = await prisma.requestCircuit.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="colonnes-parametres">
      <Carte titre="Demandes de téléphone (formulaire public & circuit)" icone="bi-inbox">
        <Formulaire csrf={csrf} sub="requests" action="demandes">
          <input type="hidden" name="request_form" value="1" />
          <p className="texte-explication">
            Les demandes d'attribution / renouvellement arrivent par un{" "}
            <strong>formulaire public</strong> (sans compte), puis suivent un circuit de visas par{" "}
            <strong>liens e-mail personnels</strong>. Les valideurs variables (chef de service,
            D.G.A. de secteur) se paramètrent sur chaque{" "}
            <a href="/referentiels/services">service</a>.
          </p>
          <div className="lien-public">
            🔗 <code>{lien}</code>
            <button
              type="button"
              className="btn-secondary petit"
              data-action="copier-lien"
              data-url={lien}
            >
              📋 Copier
            </button>
          </div>
          <div className="form-grid">
            {(
              [
                [
                  "request_notify_email",
                  "E-mail notifié à chaque nouvelle demande",
                  "email",
                  "dsi@collectivite.fr",
                ],
                ["request_dsi_name", "Visa D.S.I. — nom par défaut", "text", "M. DUPONT"],
                [
                  "request_dsi_email",
                  "Visa D.S.I. — e-mail par défaut",
                  "email",
                  "dsi@collectivite.fr",
                ],
                ["request_dgs_name", "Visa D.G.S. — nom par défaut", "text", "M. MARTIN"],
                [
                  "request_dgs_email",
                  "Visa D.G.S. — e-mail par défaut",
                  "email",
                  "dgs@collectivite.fr",
                ],
              ] as const
            ).map(([k, l, type, ph]) => (
              <div key={k} className="form-group">
                <label htmlFor={k}>{l}</label>
                <input type={type} id={k} name={k} defaultValue={cfg[k]} placeholder={ph} />
              </div>
            ))}
            <div className="form-group">
              <label htmlFor="request_reminder_days">Relance des valideurs après (jours)</label>
              <input
                type="number"
                id="request_reminder_days"
                name="request_reminder_days"
                defaultValue={cfg.request_reminder_days}
                min={1}
                max={60}
                className="champ-court"
              />
            </div>
          </div>
          <Pied />
        </Formulaire>
      </Carte>

      <Carte titre="Personnalisation du formulaire de demande" icone="bi-pencil-square">
        <Formulaire csrf={csrf} sub="requests" action="demandes">
          <input type="hidden" name="request_form_texts" value="1" />
          <p className="texte-explication">
            Adaptez les textes affichés sur le{" "}
            <a href={lien} target="_blank" rel="noopener">
              formulaire public
            </a>
            . Le <strong>logo</strong> affiché en tête est celui des bons (Général) ; à défaut, le
            logo de l'application.
          </p>
          <div className="form-grid">
            <div className="form-group form-full">
              <label htmlFor="request_form_title">Titre du formulaire</label>
              <input
                type="text"
                id="request_form_title"
                name="request_form_title"
                defaultValue={cfg.request_form_title}
              />
            </div>
            <div className="form-group form-full">
              <label htmlFor="request_form_intro">Texte d'introduction</label>
              <textarea
                id="request_form_intro"
                name="request_form_intro"
                rows={2}
                defaultValue={cfg.request_form_intro}
              />
            </div>
            <div className="form-group form-full">
              <label htmlFor="request_form_motivation_label">Libellé du champ « Motivation »</label>
              <input
                type="text"
                id="request_form_motivation_label"
                name="request_form_motivation_label"
                defaultValue={cfg.request_form_motivation_label}
              />
            </div>
            <div className="form-group">
              <label htmlFor="request_form_motifs">
                Motifs de remplacement <span className="label-normal">(un par ligne)</span>
              </label>
              <textarea
                id="request_form_motifs"
                name="request_form_motifs"
                rows={5}
                defaultValue={cfg.request_form_motifs}
              />
            </div>
            <div className="form-group">
              <label htmlFor="request_form_nota">
                Nota (bas du formulaire) <span className="label-normal">(vide = masqué)</span>
              </label>
              <textarea
                id="request_form_nota"
                name="request_form_nota"
                rows={5}
                defaultValue={cfg.request_form_nota}
              />
            </div>
            <div className="form-group form-full">
              <label htmlFor="request_form_success">
                Message de confirmation <span className="label-normal">(après envoi)</span>
              </label>
              <textarea
                id="request_form_success"
                name="request_form_success"
                rows={2}
                defaultValue={cfg.request_form_success}
              />
            </div>
          </div>
          <div className="pied-carte ligne-boutons">
            <button type="submit" className="btn-primary">
              <i className="bi bi-save" /> Enregistrer
            </button>
            <a href={lien} target="_blank" rel="noopener" className="btn-secondary">
              <i className="bi bi-eye" /> Prévisualiser
            </a>
          </div>
        </Formulaire>
      </Carte>

      <Carte titre="Circuits de validation enregistrés" icone="bi-diagram-3">
        <div className="corps-carte">
          <p className="texte-explication">
            Enregistrez ici vos circuits types (étapes + valideurs) : ils sont ensuite{" "}
            <strong>proposés à la qualification</strong> de chaque demande pour pré-remplir le
            circuit en un clic — qui reste ajustable au cas par cas. Modifier ou supprimer un
            circuit ne touche pas les demandes déjà lancées.
          </p>
          {circuits.length ? (
            <table className="data-table table-compacte">
              <thead>
                <tr>
                  <th>Nom</th>
                  <th>Étapes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {circuits.map((c) => {
                  const etapes = JSON.parse(c.steps || "[]") as { label: string }[];
                  return (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      <td className="muted petit">
                        {etapes.map((e) => e.label).join(" → ") || "—"}
                      </td>
                      <td className="nowrap">
                        <button
                          type="button"
                          className="btn-icon txt-primary"
                          title="Modifier ce circuit"
                          data-action="circuit-modifier"
                          data-circuit={JSON.stringify({ id: c.id, name: c.name, steps: etapes })}
                        >
                          <i className="bi bi-pencil" />
                        </button>
                        <form
                          method="POST"
                          action="/referentiels/parametres?sub=requests"
                          className="form-inline"
                          data-confirm={`Supprimer le circuit « ${c.name} » ? Les demandes déjà lancées ne sont pas modifiées.`}
                        >
                          <Csrf jeton={csrf} />
                          <input type="hidden" name="_action" value="circuit_delete" />
                          <input type="hidden" name="_id" value={c.id} />
                          <button type="submit" className="btn-icon btn-del" title="Supprimer">
                            <i className="bi bi-trash" />
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="logo-absent">
              Aucun circuit enregistré pour l'instant — créez le premier ci-dessous.
            </div>
          )}
          <form
            method="POST"
            action="/referentiels/parametres?sub=requests"
            id="circuit-preset-form"
          >
            <Csrf jeton={csrf} />
            <input type="hidden" name="_action" value="circuit_save" />
            <input type="hidden" name="_id" id="cp-id" />
            <div className="form-group form-full">
              <label htmlFor="cp-name" id="cp-form-title">
                Nouveau circuit
              </label>
              <input
                type="text"
                name="circuit_name"
                id="cp-name"
                placeholder="ex : Circuit standard, Direction générale…"
                required
              />
            </div>
            <table className="data-table table-compacte" id="preset-table">
              <thead>
                <tr>
                  <th />
                  <th>Visa (libellé)</th>
                  <th>Valideur</th>
                  <th>E-mail</th>
                  <th />
                </tr>
              </thead>
              <tbody />
            </table>
            <div className="ligne-boutons marge-haut">
              <button type="button" className="btn-secondary" data-action="circuit-ajouter">
                ➕ Ajouter une étape
              </button>
              <button type="submit" className="btn-primary">
                <i className="bi bi-save" />{" "}
                <span id="cp-submit-label">Enregistrer le circuit</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                id="cp-cancel"
                style={{ display: "none" }}
                data-action="circuit-annuler"
              >
                Annuler la modification
              </button>
            </div>
          </form>
        </div>
      </Carte>
    </div>
  );
}

async function Securite({
  csrf,
  cfg,
  user,
}: {
  csrf: string;
  cfg: Record<string, string>;
  user: CurrentUser;
}) {
  if (!user.isSuperAdmin) {
    return (
      <Carte titre="Authentification Active Directory (LDAP)" icone="bi-globe2">
        <p className="corps-carte texte-explication">
          Configuration réservée aux super-administrateurs.
        </p>
      </Carte>
    );
  }
  const port = Number.parseInt(cfg.ldap_port, 10) || (estVrai(cfg.ldap_use_ssl) ? 636 : 389);
  const caseLdap = (cle: string, libelle: React.ReactNode, id?: string) => (
    <label className="case-option">
      <input
        type="checkbox"
        id={id}
        name={cle}
        value="1"
        defaultChecked={estVrai(cfg[cle])}
        {...attrVerrou(cle)}
      />
      <span>
        {libelle}
        <Verrou cle={cle} />
      </span>
    </label>
  );
  const texteLdap = (cle: string, libelle: React.ReactNode, ph: string, pleine = false) => (
    <div className={`form-group${pleine ? " form-full" : ""}`}>
      <label htmlFor={cle}>
        {libelle}
        <Verrou cle={cle} />
      </label>
      <input
        type="text"
        id={cle}
        name={cle}
        defaultValue={cfg[cle]}
        placeholder={ph}
        autoComplete="off"
        {...attrVerrou(cle)}
      />
    </div>
  );
  return (
    <div className="colonnes-parametres">
      <Carte titre="Authentification Active Directory (LDAP)" icone="bi-globe2">
        <Formulaire csrf={csrf} sub="security" action="ldap">
          <p className="texte-explication">
            Les administrateurs se connectent avec leur <strong>compte Active Directory</strong>, en
            complément des comptes locaux. Un utilisateur AD valide et inconnu est{" "}
            <strong>provisionné automatiquement</strong> (sans droits de super-administrateur, sauf
            s'il appartient au groupe ci-dessous). Marqué 🔒 env : valeur imposée par
            l'environnement (Docker).
          </p>
          <div className="form-grid">
            <div className="form-group form-full">
              {caseLdap(
                "ldap_enabled",
                <strong>Activer l'authentification Active Directory</strong>,
              )}
            </div>
            {texteLdap("ldap_server", "Serveur LDAP", "dc.exemple.lan ou ldaps://dc.exemple.lan")}
            <div className="form-group">
              <label htmlFor="ldap-port">
                Port
                <Verrou cle="ldap_port" />
              </label>
              <input
                type="number"
                id="ldap-port"
                name="ldap_port"
                defaultValue={port}
                min={0}
                max={65535}
                {...attrVerrou("ldap_port")}
              />
              <small className="muted petit">
                389 en clair, 636 en LDAPS. Suit automatiquement la case LDAPS.
              </small>
            </div>
            <div className="form-group">
              {caseLdap("ldap_use_ssl", "LDAPS — connexion chiffrée (TLS)", "ldap-use-ssl")}
            </div>
            <div className="form-group">
              {caseLdap(
                "ldap_validate_cert",
                <>
                  Valider le certificat serveur{" "}
                  <small className="muted">(décocher si CA interne/auto-signée)</small>
                </>,
              )}
            </div>
            {texteLdap(
              "ldap_domain",
              "Domaine AD (bind UPN)",
              "exemple.lan → utilisateur@exemple.lan",
            )}
            {texteLdap("ldap_base_dn", "Base DN", "DC=exemple,DC=lan")}
            <div className="form-group form-full champ-annuaire">
              <label htmlFor="ldap_required_group">
                Groupe AD requis{" "}
                <span className="label-normal txt-warning">— fortement conseillé</span>
                <Verrou cle="ldap_required_group" />
              </label>
              <input
                type="text"
                id="ldap_required_group"
                name="ldap_required_group"
                defaultValue={cfg.ldap_required_group}
                placeholder="Tapez une partie du nom pour chercher dans l'AD (ou un DN complet)"
                autoComplete="off"
                data-groupes-ad="1"
                {...attrVerrou("ldap_required_group")}
              />
              <div className="adp-box" />
              <small className="muted petit">
                Sans groupe, <strong>tout compte AD valide</strong> accède à l'application. Les
                groupes imbriqués sont pris en compte.
              </small>
            </div>
            <div className="form-group form-full champ-annuaire">
              <label htmlFor="ldap_admin_group">
                Groupe AD des super-administrateurs
                <Verrou cle="ldap_admin_group" />
              </label>
              <input
                type="text"
                id="ldap_admin_group"
                name="ldap_admin_group"
                defaultValue={cfg.ldap_admin_group}
                placeholder="Tapez une partie du nom pour chercher dans l'AD"
                autoComplete="off"
                data-groupes-ad="1"
                {...attrVerrou("ldap_admin_group")}
              />
              <div className="adp-box" />
              <small className="muted petit">
                Membre de ce groupe = <strong>super-administrateur</strong>, appliqué à chaque
                connexion. Sorti du groupe, le statut est retiré à la connexion suivante —
                uniquement pour les comptes AD, et jamais pour le dernier super-administrateur.
                Laissé vide, les droits restent gérés à la main.
              </small>
            </div>
            {texteLdap(
              "ldap_ca_cert",
              <>
                Fichier ou dossier CA{" "}
                <span className="label-normal">
                  (chemin dans le conteneur ; vide = tous les certificats de /certs)
                </span>
              </>,
              "/certs",
              true,
            )}
            {texteLdap(
              "ldap_bind_user",
              <>
                Compte de service{" "}
                <span className="label-normal">
                  (nom du compte, le domaine est ajouté ; bouton Tester, recherche annuaire)
                </span>
              </>,
              "svc-simcity@exemple.lan",
            )}
            <div className="form-group">
              <label htmlFor="ldap_bind_password">
                Mot de passe <span className="label-normal">(vide = inchangé)</span>
                <Verrou cle="ldap_bind_password" />
              </label>
              <input
                type="password"
                id="ldap_bind_password"
                name="ldap_bind_password"
                autoComplete="new-password"
                {...attrVerrou("ldap_bind_password")}
              />
            </div>
          </div>
          <Pied />
        </Formulaire>
        <Formulaire csrf={csrf} sub="security" action="ldap_test">
          <button type="submit" className="btn-secondary">
            🔌 Tester la connexion
          </button>{" "}
          <small className="muted">
            Teste la configuration <strong>enregistrée</strong> (enregistrez d'abord vos
            modifications).
          </small>
        </Formulaire>
        <EffacerSecret
          csrf={csrf}
          sub="security"
          cle="ldap_bind_password"
          env="LDAP_BIND_PASSWORD"
          libelle="mot de passe du compte de service AD"
          user={user}
        />
      </Carte>
    </div>
  );
}

/** L'onglet Paramètres : sous-menu et sous-onglet courant. */
export async function VueParametres({
  sub,
  user,
  csrf,
  extra,
}: {
  sub: SousOnglet;
  user: CurrentUser;
  csrf: string;
  /** Contenu des sous-onglets portés ailleurs (API, Maintenance). */
  extra?: React.ReactNode;
}) {
  const cfg = await getSettings();
  return (
    <>
      <Onglets
        onglets={(Object.keys(SOUS_ONGLETS) as SousOnglet[])
          .filter((k) => !SOUS_ONGLETS[k].superAdmin || user.isSuperAdmin)
          .map((k) => ({
            href: `/referentiels/parametres?sub=${k}`,
            libelle: SOUS_ONGLETS[k].libelle,
            icone: SOUS_ONGLETS[k].icone,
            actif: k === sub,
          }))}
      />
      {sub === "general" ? <General csrf={csrf} cfg={cfg} /> : null}
      {sub === "email" ? <Email csrf={csrf} cfg={cfg} user={user} /> : null}
      {sub === "requests" ? <Demandes csrf={csrf} cfg={cfg} /> : null}
      {sub === "security" ? <Securite csrf={csrf} cfg={cfg} user={user} /> : null}
      {sub === "api" || sub === "maintenance" ? extra : null}
      <ScriptsApres srcs={["/js/parametres.js"]} />
      <ScriptsApres srcs={["/js/bon.js"]} />
    </>
  );
}
