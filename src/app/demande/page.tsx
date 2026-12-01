import { cookies } from "next/headers";
import { ScriptsApres } from "@/components/scripts-apres";
import { Csrf } from "@/components/ui";
import {
  COOKIE_SAISIE,
  MOTIFS_DEFAUT,
  motifs,
  type ValeursDemande,
} from "@/modules/demandes/server";
import { PagePublique } from "@/modules/demandes/vues";
import { getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";
import { ldapActif } from "@/server/ldap";
import { contexteAnonyme } from "@/server/page";

export const metadata = { title: "Demande de téléphone – SimCity", robots: { index: false } };

const TEXTES = {
  title: "Demande de téléphone portable",
  intro:
    "Attribution ou renouvellement — la demande suivra le circuit de validation habituel (Direction du service, D.S.I., D.G.A., D.G.S.).",
  motivation: "Motivation du besoin (astreinte, types de déplacement, fréquence d'utilisation…)",
  nota: "Nous vous rappelons que l'attribution d'un téléphone portable relève des avantages en nature susceptibles de demande de justificatif par la Chambre Régionale des Comptes. Il vous appartient de bien évaluer le besoin et d'en contrôler l'usage.",
  success:
    "Votre demande a bien été transmise à la DSI. Un accusé de réception vous a été envoyé par e-mail ; vous pourrez suivre son avancement via le lien ci-dessous.",
};

/** Étapes du formulaire (indicateur de progression). */
const ETAPES = ["Demandeur", "Bénéficiaire", "Besoin", "Justification", "Récapitulatif"];

/** Texte multiligne rendu avec ses retours à la ligne (nl2br). */
function Lignes({ texte }: { texte: string }) {
  const l = texte.split(/\r\n|\r|\n/);
  return l.map((x, i) => (
    <span key={i}>
      {x}
      {i < l.length - 1 ? <br /> : null}
    </span>
  ));
}

/** Saisie précédente et message d'erreur, après un refus du serveur (cookie de 2 minutes). */
async function saisiePrecedente(): Promise<{ erreur: string; valeurs: ValeursDemande } | null> {
  const brut = (await cookies()).get(COOKIE_SAISIE)?.value;
  if (!brut) return null;
  try {
    const v = JSON.parse(brut) as { erreur?: unknown; valeurs?: unknown };
    if (typeof v.erreur !== "string" || typeof v.valeurs !== "object" || !v.valeurs) return null;
    return { erreur: v.erreur, valeurs: v.valeurs as ValeursDemande };
  } catch {
    return null;
  }
}

/** GET /demande : formulaire public de demande de téléphone (port de ?page=demande). */
export default async function FormulaireDemande({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; t?: string }>;
}) {
  const sp = await searchParams;
  const { csrf } = await contexteAnonyme();
  const cfg = await getSettings();
  const t = (cle: string, defaut: string) => (cfg[cle] ?? "") || defaut;
  const titre = t("request_form_title", TEXTES.title);
  const okNumero = (sp.ok ?? "").trim().slice(0, 20);
  const okSuivi = (sp.t ?? "").replace(/[^a-zA-Z0-9]/g, "");

  if (okNumero) {
    return (
      <PagePublique>
        <div className="card">
          <div className="success-hero">
            <div className="check">✓</div>
            <h2>Demande enregistrée</h2>
            <p>
              Votre demande <strong>{okNumero}</strong> a bien été enregistrée.
              <br />
              <Lignes texte={t("request_form_success", TEXTES.success)} />
            </p>
            {okSuivi ? (
              <p className="actions">
                <a className="btn btn-inline" href={`/demande/suivi/${okSuivi}`}>
                  📍 Suivre ma demande
                </a>
              </p>
            ) : null}
            <p className="autre">
              <a href="/demande">Déposer une autre demande</a>
            </p>
          </div>
        </div>
      </PagePublique>
    );
  }

  const [services, saisie] = await Promise.all([
    prisma.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    saisiePrecedente(),
  ]);
  const v = saisie?.valeurs ?? {};
  const val = (k: string) => v[k] ?? "";
  const ldap = ldapActif(cfg);
  const listeMotifs = motifs(cfg.request_form_motifs || MOTIFS_DEFAUT);
  const nota = t("request_form_nota", TEXTES.nota);
  const remplAgent = val("replace_agent") !== "";
  const remplMateriel = val("replace_device") !== "";

  return (
    <PagePublique>
      <div className="card card-demande">
        <div className="card-head">
          <span className="ico">📱</span>
          <h2>{titre}</h2>
        </div>
        <div className="sub">
          <Lignes texte={t("request_form_intro", TEXTES.intro)} />
        </div>
        {saisie ? (
          <div className="error" id="erreur-serveur">
            <span>⚠️</span>
            <span>{saisie.erreur}</span>
          </div>
        ) : null}
        <form method="POST" action="/demande" autoComplete="off" id="form-demande">
          <Csrf jeton={csrf} />
          <input
            type="text"
            name="website"
            defaultValue=""
            style={{ display: "none" }}
            tabIndex={-1}
            aria-hidden="true"
          />

          {/* Progression : affichée par demande.js ; sans script, le formulaire tient en une page. */}
          <nav className="etapes" aria-label="Étapes de la demande" hidden>
            <ol>
              {ETAPES.map((e, i) => (
                <li key={e}>
                  <button type="button" data-action="aller-etape" data-etape={i}>
                    <span className="num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="lib">{e}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="etape-compteur" aria-live="polite" />
          </nav>

          {/* 1. Demandeur */}
          <section className="etape" data-etape="0" aria-labelledby="etape-titre-0">
            <h3 id="etape-titre-0" tabIndex={-1}>
              <span className="etape-num">1</span> Vous, le demandeur
            </h3>
            <p className="etape-aide">
              La personne qui dépose la demande : elle reçoit l'accusé de réception et le lien de
              suivi.
            </p>
            <div className="grille-2">
              <div className="champ">
                <label htmlFor="req-name">Vos prénom et nom (demandeur) *</label>
                <div className="relatif">
                  <input
                    type="text"
                    name="requester_name"
                    id="req-name"
                    required
                    placeholder="Prénom Nom"
                    autoComplete="off"
                    defaultValue={val("requester_name")}
                  />
                  <div id="req-suggest" className="suggest" />
                </div>
              </div>
              <div className="champ">
                <label htmlFor="req-email">Votre e-mail (demandeur) *</label>
                <input
                  type="email"
                  name="requester_email"
                  id="req-email"
                  required
                  placeholder="prenom.nom@collectivite.fr"
                  defaultValue={val("requester_email")}
                />
                <div className="field-hint">
                  Pour recevoir l'accusé de réception et le lien de suivi. N'intervient pas dans le
                  circuit de validation.
                </div>
              </div>
            </div>
            <div id="req-existing" style={{ display: "none" }} />
          </section>

          {/* 2. Bénéficiaire */}
          <section className="etape" data-etape="1" aria-labelledby="etape-titre-1">
            <h3 id="etape-titre-1" tabIndex={-1}>
              <span className="etape-num">2</span> Le bénéficiaire
            </h3>
            <p className="etape-aide">L'agent qui utilisera le téléphone, et son service.</p>
            <div className="champ">
              <label htmlFor="service_id">Service *</label>
              <select name="service_id" id="service_id" required defaultValue={val("service_id")}>
                <option value="">— Sélectionner le service —</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="champ">
              <label htmlFor="bene-last">Bénéficiaire *</label>
              {ldap ? (
                <div className="field-hint avant">
                  🔎 Commencez à taper le nom : l'annuaire propose l'agent et pré-remplit ses
                  coordonnées si l'agent est dans la base (modifiables).
                </div>
              ) : null}
              <div className="relatif">
                <div className="name-grid">
                  <input
                    type="text"
                    name="agent_first_name"
                    id="bene-first"
                    placeholder="Prénom"
                    aria-label="Prénom du bénéficiaire"
                    autoComplete="off"
                    defaultValue={val("agent_first_name")}
                  />
                  <input
                    type="text"
                    name="agent_last_name"
                    id="bene-last"
                    required
                    placeholder="Nom *"
                    aria-label="Nom du bénéficiaire"
                    autoComplete="off"
                    defaultValue={val("agent_last_name")}
                  />
                </div>
                <div id="bene-suggest" className="suggest" />
              </div>
            </div>
            <div className="grille-2">
              <div className="champ">
                <label htmlFor="bene-fonction">Fonction</label>
                <input
                  type="text"
                  name="agent_fonction"
                  id="bene-fonction"
                  placeholder="ex : Responsable voirie"
                  defaultValue={val("agent_fonction")}
                />
              </div>
              <div className="champ">
                <label htmlFor="bene-email">E-mail du bénéficiaire</label>
                <input
                  type="email"
                  name="agent_email"
                  id="bene-email"
                  placeholder="prenom.nom@collectivite.fr"
                  defaultValue={val("agent_email")}
                />
              </div>
            </div>
            <div id="bene-equip" className="equip-panel" style={{ display: "none" }} />
          </section>

          {/* 3. Besoin : remplacement d'un agent, d'un téléphone */}
          <section className="etape" data-etape="2" aria-labelledby="etape-titre-2">
            <h3 id="etape-titre-2" tabIndex={-1}>
              <span className="etape-num">3</span> Le besoin
            </h3>
            <p className="etape-aide">
              Nouvelle attribution, ou reprise d'un poste ou d'un téléphone existant ?
            </p>
            <div className="grille-2">
              <fieldset className="question">
                <legend>Remplacement d'un(e) agent sur ce poste ?</legend>
                <div className="radio-row">
                  <label>
                    <input
                      type="radio"
                      name="replace_agent"
                      id="replace_agent_oui"
                      value="1"
                      defaultChecked={remplAgent}
                      data-bascule="repl-agent-name"
                    />{" "}
                    Oui
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="replace_agent"
                      value=""
                      defaultChecked={!remplAgent}
                      data-bascule="repl-agent-name"
                    />{" "}
                    Non
                  </label>
                </div>
                <div id="repl-agent-name" style={{ display: remplAgent ? "block" : "none" }}>
                  <label htmlFor="repl-name">Nom de l'agent remplacé</label>
                  {ldap ? (
                    <div className="field-hint avant">
                      🔎 Commencez à taper le nom : l'annuaire propose l'agent remplacé.
                    </div>
                  ) : null}
                  <div className="relatif">
                    <input
                      type="text"
                      name="replaced_agent_name"
                      id="repl-name"
                      placeholder="Prénom Nom"
                      autoComplete="off"
                      defaultValue={val("replaced_agent_name")}
                    />
                    <div id="repl-suggest" className="suggest" />
                  </div>
                  <input
                    type="hidden"
                    name="replaced_agent_email"
                    id="repl-email"
                    defaultValue={val("replaced_agent_email")}
                  />
                  <div id="repl-equip" className="equip-panel" style={{ display: "none" }} />
                </div>
              </fieldset>

              <fieldset className="question">
                <legend>Remplacement d'un téléphone existant ?</legend>
                <div className="radio-row">
                  <label>
                    <input
                      type="radio"
                      name="replace_device"
                      id="replace_device_oui"
                      value="1"
                      defaultChecked={remplMateriel}
                      data-bascule="repl-motif"
                    />{" "}
                    Oui
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="replace_device"
                      value=""
                      defaultChecked={!remplMateriel}
                      data-bascule="repl-motif"
                    />{" "}
                    Non
                  </label>
                </div>
                <div id="repl-motif" style={{ display: remplMateriel ? "block" : "none" }}>
                  <label htmlFor="motif-0">Si oui, motif *</label>
                  <div className="radio-row">
                    {listeMotifs.map((m, i) => (
                      <label key={m}>
                        <input
                          type="radio"
                          name="replace_motif"
                          id={`motif-${i}`}
                          value={m}
                          defaultChecked={val("replace_motif") === m}
                        />{" "}
                        {m}
                      </label>
                    ))}
                  </div>
                </div>
              </fieldset>
            </div>
          </section>

          {/* 4. Justification */}
          <section className="etape" data-etape="3" aria-labelledby="etape-titre-3">
            <h3 id="etape-titre-3" tabIndex={-1}>
              <span className="etape-num">4</span> La justification
            </h3>
            <div className={nota.trim() ? "grille-justif" : undefined}>
              <div className="champ">
                <label htmlFor="motivation">
                  {t("request_form_motivation_label", TEXTES.motivation)} *
                </label>
                <textarea
                  name="motivation"
                  id="motivation"
                  rows={8}
                  required
                  placeholder="Décrivez précisément le besoin"
                  defaultValue={val("motivation")}
                />
              </div>
              {nota.trim() ? (
                <div className="nota">
                  <strong>Nota :</strong> <Lignes texte={nota} />
                </div>
              ) : null}
            </div>
          </section>

          {/* 5. Récapitulatif (rempli par demande.js) et envoi */}
          <section className="etape etape-recap" data-etape="4" aria-labelledby="etape-titre-4">
            <h3 id="etape-titre-4" tabIndex={-1}>
              <span className="etape-num">5</span> Récapitulatif
            </h3>
            <p className="etape-aide">
              Vérifiez votre demande avant de l'envoyer : elle suivra ensuite le circuit de
              validation.
            </p>
            <div id="recap" className="recap" />
            <button type="submit" className="btn btn-envoyer">
              📨 Envoyer la demande
            </button>
          </section>

          <div className="etapes-nav" hidden>
            <button type="button" className="btn-soft" data-action="etape-precedente">
              ← Précédent
            </button>
            <button type="button" className="btn btn-inline" data-action="etape-suivante">
              Suivant →
            </button>
          </div>
        </form>
      </div>
      <ScriptsApres srcs={["/js/demande.js"]} />
    </PagePublique>
  );
}
