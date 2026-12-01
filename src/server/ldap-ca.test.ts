import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  certificatsDuFichier,
  chargerCa,
  cheminsCandidats,
  expliquerErreurTls,
  listeCa,
} from "@/server/ldap-ca";

const dossier = path.join(process.cwd(), "tests/fixtures/ca");

describe("certificats de la CA interne", () => {
  it("lit un PEM et un DER (.cer Windows)", () => {
    const pem = certificatsDuFichier(readFileSync(path.join(dossier, "racine.pem")));
    const der = certificatsDuFichier(readFileSync(path.join(dossier, "racine.cer")));
    expect(pem).toHaveLength(1);
    expect(der).toHaveLength(1);
    expect(der[0]).toContain("BEGIN CERTIFICATE");
  });

  it("lit plusieurs certificats d'un même fichier", () => {
    const pem = readFileSync(path.join(dossier, "racine.pem"), "utf8");
    expect(certificatsDuFichier(Buffer.from(pem + pem))).toHaveLength(2);
  });

  it("prend tout un dossier, en ignorant les autres fichiers", () => {
    const r = chargerCa(dossier);
    expect(r.erreur).toBeNull();
    expect(r.certificats).toHaveLength(2);
    expect(r.fichiers.map((f) => path.basename(f))).toEqual(["racine.cer", "racine.pem"]);
  });

  it("vide : dossier par défaut", () => {
    expect(chargerCa("", dossier).certificats).toHaveLength(2);
    const absent = chargerCa("", path.join(dossier, "absent"));
    expect(absent.erreur).toBeNull();
    expect(absent.certificats).toHaveLength(0);
  });

  it("retrouve un chemin relatif ou de l'hôte dans le dossier monté", () => {
    expect(cheminsCandidats("certs/ca.pem", "/certs")).toEqual(["certs/ca.pem", "/certs/ca.pem"]);
    expect(cheminsCandidats("/home/sysadmin/docker/ca_chatillon/ca.pem", "/certs")).toContain(
      "/certs/ca.pem",
    );
    expect(cheminsCandidats("/home/sysadmin/docker/ca_chatillon", "/certs")).toContain("/certs");
    expect(
      chargerCa("/hote/inconnu/racine.pem", dossier).fichiers.map((f) => path.basename(f)),
    ).toEqual(["racine.pem"]);
  });

  it("signale un chemin de l'hôte", () => {
    const r = chargerCa("/home/sysadmin/docker/ca_chatillon");
    expect(r.erreur).toContain("/certs");
  });

  it("signale un fichier sans certificat", () => {
    expect(chargerCa(path.join(dossier, "lisezmoi.txt")).erreur).toContain("aucun certificat");
  });

  it("garde les autorités publiques", () => {
    expect(listeCa(["x"]).length).toBeGreaterThan(1);
  });

  it("explique l'erreur de chaîne", () => {
    expect(expliquerErreurTls("unable to verify the first certificate")).toContain("/certs");
  });
});
