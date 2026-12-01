/**
 * Envoi d'e-mails (remplace le client SMTP écrit à la main, smtpSendMail) :
 * réglages smtp_* de la table settings, variables MAIL_* prioritaires.
 * Retourne true, ou un message d'erreur lisible.
 */
import nodemailer from "nodemailer";
import { getSettings } from "@/server/config-store";
import { journal } from "@/server/log";

export async function smtpConfigure(): Promise<boolean> {
  return Boolean((await getSettings()).smtp_host?.trim());
}

export async function envoyerMail(a: string, sujet: string, html: string): Promise<true | string> {
  const cfg = await getSettings();
  const host = (cfg.smtp_host ?? "").trim();
  const user = cfg.smtp_user ?? "";
  const from = (cfg.smtp_from ?? "").trim() || user;
  if (!host || !from) return "SMTP non configuré — renseignez Paramètres → Envoi d'e-mails.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) return `Adresse destinataire invalide : ${a}`;
  const securite = (cfg.smtp_secure ?? "tls").trim().toLowerCase();
  const transport = nodemailer.createTransport({
    host,
    port: Number.parseInt(cfg.smtp_port ?? "587", 10) || 587,
    secure: securite === "ssl",
    requireTLS: securite === "tls",
    ignoreTLS: securite === "none",
    auth: user ? { user, pass: cfg.smtp_pass ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });
  try {
    await transport.sendMail({
      from: { name: cfg.smtp_from_name || "SimCity", address: from },
      to: a,
      subject: sujet,
      html,
    });
    return true;
  } catch (e) {
    journal.avert("mail", "Envoi d'e-mail en échec", { destinataire: a, erreur: e });
    return e instanceof Error ? e.message : String(e);
  }
}
