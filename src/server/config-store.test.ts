import { describe, expect, it } from "vitest";
import { estVerrouille, estVrai, REGLAGES, valeurEnv } from "@/server/config-store";

describe("réglages : priorité de l'environnement", () => {
  it("une variable LDAP_* / MAIL_* prime et verrouille le champ", () => {
    const env = { LDAP_SERVER: "dc.exemple.lan", MAIL_PASSWORD: "x" };
    expect(valeurEnv("ldap_server", env)).toBe("dc.exemple.lan");
    expect(estVerrouille("ldap_server", env)).toBe(true);
    expect(estVerrouille("smtp_pass", env)).toBe(true);
    expect(estVerrouille("ldap_domain", env)).toBe(false);
  });
  it("une variable vide ne verrouille rien", () => {
    expect(estVerrouille("ldap_server", { LDAP_SERVER: "" })).toBe(false);
  });
  it("MAIL_USE_TLS pilote smtp_secure à défaut de MAIL_SECURE", () => {
    expect(valeurEnv("smtp_secure", { MAIL_USE_TLS: "true" })).toBe("tls");
    expect(valeurEnv("smtp_secure", { MAIL_USE_TLS: "false" })).toBe("none");
    expect(valeurEnv("smtp_secure", { MAIL_SECURE: "ssl", MAIL_USE_TLS: "true" })).toBe("ssl");
  });
  it("un réglage sans variable n'est jamais verrouillé", () => {
    expect(estVerrouille("sim_stock_alert", { SIM_STOCK_ALERT: "9" })).toBe(false);
  });
  it("les secrets sont marqués", () => {
    const secrets = REGLAGES.filter((r) => r.secret).map((r) => r.cle);
    expect(secrets.sort()).toEqual(["ldap_bind_password", "smtp_pass"]);
  });
  it("lit les booléens comme PHP", () => {
    expect(estVrai("1")).toBe(true);
    expect(estVrai("true")).toBe(true);
    expect(estVrai("0")).toBe(false);
    expect(estVrai("")).toBe(false);
  });
});
