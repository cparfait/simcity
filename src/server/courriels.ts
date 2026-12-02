/**
 * Gabarits d'e-mails (port de mailTemplates, mailRender, requestMailShell,
 * requestMailButton, mailBannerColors). Chaque gabarit est surchargeable par les
 * réglages mail_tpl_<clé>_subject / _title / _body / _enabled. Structure en tables
 * imbriquées : Outlook ignore le rendu HTML moderne.
 */
import { couleurValide, melangerCouleur } from "@/lib/theming";
import { getSettings } from "@/server/config-store";
import { urlPublique } from "@/server/url";

export function h(s: unknown): string {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

type Gabarit = { label: string; subject: string; title: string; body: string };

export const GABARITS: Record<string, Gabarit> = {
  test: {
    label: "E-mail de test SMTP",
    subject: "Test SMTP — SimCity",
    title: "E-mail de test",
    body: "<p>Ceci est un e-mail de test envoyé depuis <strong>SimCity</strong> pour vérifier la configuration SMTP.</p><p>Si vous recevez ce message, l'envoi d'e-mails fonctionne correctement.</p>",
  },
  accuse: {
    label: "Accusé de réception au demandeur",
    subject: "Demande de téléphone {numero} enregistrée",
    title: "Demande enregistrée",
    body: "<p>Bonjour,</p><p>Votre demande de téléphone <strong>{numero}</strong> pour <strong>{beneficiaire}</strong> a bien été enregistrée.</p><p>Elle va être examinée par la DSI puis suivre le circuit de validation. Vous pouvez suivre son avancement à tout moment :</p>{bouton}",
  },
  nouvelle: {
    label: "Nouvelle demande (notification DSI)",
    subject: "Nouvelle demande de téléphone {numero} — {beneficiaire}",
    title: "Nouvelle demande",
    body: "<p>Une nouvelle demande de téléphone vient d'être déposée :</p><p><strong>{numero}</strong> — {type}<br>Bénéficiaire : <strong>{beneficiaire}</strong>{fonction}{email_beneficiaire}<br>Service : {service}<br>Demandeur : <strong>{demandeur}</strong> ({email_demandeur})</p>{bouton}",
  },
  visa: {
    label: "Visa requis (valideur du circuit)",
    subject: "Visa requis — Demande de téléphone {numero}",
    title: "Visa requis",
    body: '<p>Bonjour{validateur},</p>{rappel}<p>La demande de téléphone <strong>{numero}</strong> ({type}) pour <strong>{beneficiaire}</strong>{service} attend votre visa <strong>« {etape} »</strong>.</p>{avis_precedents}{equipement}{bouton}<p style="font-size:13px;color:#666;">Ou copiez ce lien dans votre navigateur :<br><a href="{lien}" style="color:#4f46e5;">{lien}</a></p><p style="font-size:13px;color:#666;">Aucun compte n\'est nécessaire : ce lien vous est personnel.</p>',
  },
  validee: {
    label: "Demande validée (notification DSI)",
    subject: "Demande {numero} validée — à traiter",
    title: "Demande validée",
    body: '<p>La demande <strong>{numero}</strong> ({beneficiaire}) a terminé son circuit de validation.</p><p>Vous pouvez attribuer le matériel et générer le bon de remise.</p><p style="font-size:13px;color:#666;"><a href="{lien}" style="color:#4f46e5;">Ouvrir la demande dans SimCity</a></p>',
  },
  refusee: {
    label: "Demande refusée (notification DSI)",
    subject: "Demande {numero} refusée",
    title: "Demande refusée",
    body: '<p>La demande <strong>{numero}</strong> ({beneficiaire}) a été refusée au visa « {etape} »{valideur}.</p><p>Avis : {avis}</p><p style="font-size:13px;color:#666;"><a href="{lien}" style="color:#4f46e5;">Ouvrir la demande dans SimCity</a></p>',
  },
  suivi: {
    label: "Liens de suivi (rappel au demandeur)",
    subject: "Vos demandes de téléphone en cours",
    title: "Vos liens de suivi",
    body: '<p>Voici les demandes de téléphone en cours associées à votre adresse et leur lien de suivi :</p>{liste}<p style="font-size:13px;color:#666;">Ces liens sont personnels — ne les partagez pas.</p>',
  },
  bon: {
    label: "Signature d'un bon (remise/restitution)",
    subject: "Signature requise — Bon de {type_bon} {numero}",
    title: "Signature requise",
    body: '<p>Bonjour {prenom},</p><p>Le bon de <strong>{type_bon} de matériel</strong> n° <strong>{numero}</strong> vous attend pour signature électronique.</p>{bouton}<p style="font-size:13px;color:#666;">Ou copiez ce lien dans votre navigateur :<br><a href="{lien}" style="color:#4f46e5;">{lien}</a></p>{expiration}',
  },
};

type Reglages = Record<string, string>;

/** [couleur 1, couleur 2, dégradé ?] du bandeau et des boutons. */
export function couleursBandeau(cfg: Reglages): [string, string, boolean] {
  let c1 = "#4f46e5";
  let c2 = "#7c3aed";
  let degrade = true;
  const site = couleurValide(cfg.ui_primary_color);
  if (site) {
    c1 = site;
    c2 = melangerCouleur(site, 0.3);
  }
  if (couleurValide(cfg.mail_banner_color)) c1 = couleurValide(cfg.mail_banner_color);
  if (couleurValide(cfg.mail_banner_color2)) c2 = couleurValide(cfg.mail_banner_color2);
  if (cfg.mail_banner_gradient) degrade = cfg.mail_banner_gradient === "1";
  return [c1, c2, degrade];
}

export function boutonMail(url: string, libelle: string, couleur: string): string {
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:28px auto;"><tr>' +
    `<td style="background-color:${couleur};border-radius:8px;" bgcolor="${couleur}">` +
    `<a href="${h(url)}" style="display:inline-block;padding:14px 36px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">${libelle}</a>` +
    "</td></tr></table>"
  );
}

function coquille(titre: string, corps: string, cfg: Reglages, logo: string): string {
  const [c1, c2, degrade] = couleursBandeau(cfg);
  const fond = degrade
    ? `background:${c1};background:linear-gradient(135deg,${c1} 0%,${c2} 100%);`
    : `background-color:${c1};`;
  // Le logo des bons occupe sa propre rangée blanche au-dessus du bandeau.
  const rangeeLogo = logo
    ? `<tr><td bgcolor="#ffffff" align="center" style="background-color:#ffffff;border-radius:12px 12px 0 0;padding:18px 36px;"><img src="${h(logo)}" alt="" style="max-height:44px;display:block;margin:0 auto;"></td></tr>`
    : "";
  return (
    '<!DOCTYPE html><html lang="fr"><body style="margin:0;padding:0;background-color:#eef1f6;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f6"><tr><td align="center" style="padding:32px 12px;">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;">' +
    rangeeLogo +
    `<tr><td bgcolor="${c1}" style="${fond}${logo ? "" : "border-radius:12px 12px 0 0;"}padding:22px 36px;">` +
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:21px;font-weight:bold;color:#ffffff;">SimCity</div>' +
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:rgba(255,255,255,.75);letter-spacing:1px;text-transform:uppercase;margin-top:4px;">Gestion de la flotte mobile</div>' +
    "</td></tr>" +
    '<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:34px 36px;">' +
    `<h1 style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:19px;line-height:1.35;color:#111827;">${titre}</h1>` +
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#374151;">${corps}</div>` +
    "</td></tr>" +
    '<tr><td bgcolor="#f8fafc" style="background-color:#f8fafc;border-top:1px solid #e5e7eb;border-radius:0 0 12px 12px;padding:18px 36px;">' +
    '<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;">Message automatique envoyé par SimCity — merci de ne pas répondre.</p>' +
    "</td></tr></table></td></tr></table></body></html>"
  );
}

export async function gabaritActif(cle: string): Promise<boolean> {
  return (await getSettings())[`mail_tpl_${cle}_enabled`] !== "0";
}

/**
 * Rendu d'un gabarit : [sujet, HTML complet]. Les valeurs de `vars` arrivent déjà
 * échappées / en HTML ; une valeur « bouton » est une fonction de la couleur du bandeau.
 */
export async function rendreGabarit(
  cle: string,
  vars: Record<string, string | ((couleur: string) => string)>,
  /** Réglages non enregistrés (aperçu depuis le formulaire des gabarits). */
  surcharges: Record<string, string> = {},
): Promise<[string, string]> {
  const cfg = { ...(await getSettings()), ...surcharges };
  const g = GABARITS[cle];
  const couleur = couleursBandeau(cfg)[0];
  const sujet = (cfg[`mail_tpl_${cle}_subject`] ?? "").trim() || g.subject;
  const titre = (cfg[`mail_tpl_${cle}_title`] ?? "").trim() || g.title;
  const corps = (cfg[`mail_tpl_${cle}_body`] ?? "").trim() || g.body;
  const remplacer = (t: string) =>
    Object.entries(vars).reduce(
      (acc, [k, v]) => acc.replaceAll(`{${k}}`, typeof v === "function" ? v(couleur) : v),
      t,
    );
  // Les liens des gabarits par défaut sont violets : ils prennent la couleur du bandeau.
  return [
    remplacer(sujet),
    coquille(
      remplacer(titre),
      remplacer(corps).replaceAll("#4f46e5", couleur),
      cfg,
      /^pdf_logo_[0-9a-f]+\.(png|jpg|gif|webp)$/.test(cfg.pdf_logo_path ?? "")
        ? `${await urlPublique()}/logo-bons`
        : "",
    ),
  ];
}

/** Variables de chaque gabarit et leur description (Paramètres → Envoi d'e-mails). */
export const VARIABLES: Record<string, Record<string, string>> = {
  test: {},
  accuse: {
    numero: "n° de la demande",
    beneficiaire: "nom du bénéficiaire",
    bouton: "bouton « Suivre ma demande »",
  },
  nouvelle: {
    numero: "n° de la demande",
    type: "type de demande",
    beneficiaire: "nom du bénéficiaire",
    fonction: "fonction entre parenthèses (peut être vide)",
    email_beneficiaire: "ligne e-mail (peut être vide)",
    service: "service",
    demandeur: "nom du demandeur",
    email_demandeur: "e-mail du demandeur",
    bouton: "bouton « Qualifier la demande »",
  },
  visa: {
    validateur: "nom du valideur, précédé d'une espace (peut être vide)",
    rappel: "paragraphe de rappel (vide hors relance)",
    numero: "n° de la demande",
    type: "type de demande",
    beneficiaire: "nom du bénéficiaire",
    service: "service, précédé de « — service » (peut être vide)",
    etape: "libellé du visa",
    avis_precedents: "avis des visas déjà rendus (vide au premier visa)",
    equipement: "équipement actuel de l'agent (et de l'agent remplacé)",
    bouton: "bouton « Examiner et viser »",
    lien: "URL du lien de visa",
  },
  validee: {
    numero: "n° de la demande",
    beneficiaire: "nom du bénéficiaire",
    lien: "URL de la demande dans SimCity",
  },
  refusee: {
    numero: "n° de la demande",
    beneficiaire: "nom du bénéficiaire",
    etape: "libellé du visa",
    valideur: "nom du valideur, précédé de « par » (peut être vide)",
    avis: "avis motivé",
    lien: "URL de la demande dans SimCity",
  },
  suivi: { liste: "liste HTML des demandes en cours" },
  bon: {
    prenom: "prénom du signataire",
    type_bon: "« remise » ou « restitution »",
    numero: "n° du bon",
    bouton: "bouton « Signer le bon »",
    lien: "URL du lien de signature",
    expiration: "paragraphe de validité (peut être vide)",
  },
};
