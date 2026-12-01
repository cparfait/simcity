// Port de tests/api_test.php (fonctions pures de l'API chatIA, sans base).
import { describe, expect, it } from "vitest";
import {
  adresseAutorisee,
  analyserAdresses,
  analyserRequete,
  cleValide,
  dansReseau,
  empreinteCle,
  jsonSur,
  type LigneSource,
  mots,
  nouvelleCle,
  porteur,
  vueBon,
  vueLigne,
} from "@/modules/api/lib";

const CLE = "ab12".repeat(16);

describe("authentification", () => {
  it("lit la clé Bearer et refuse le reste", () => {
    expect(porteur(`Bearer ${CLE}`)).toBe(CLE);
    expect(porteur(`bearer  ${CLE} `)).toBe(CLE);
    expect(porteur(`Basic ${Buffer.from("admin:admin").toString("base64")}`)).toBe("");
    expect(porteur("Bearer abc")).toBe("");
    expect(porteur(`Bearer ${CLE}\r\nX-Injecte: 1`)).toBe("");
    expect(porteur(null)).toBe("");
  });
  it("compare la clé à son empreinte", () => {
    const e = empreinteCle(CLE);
    expect(e).toHaveLength(64);
    expect(e).not.toBe(CLE);
    expect(cleValide(e, CLE)).toBe(true);
    expect(cleValide(e, "cd34".repeat(16))).toBe(false);
    expect(cleValide(e, "")).toBe(false);
    expect(cleValide("", CLE)).toBe(false);
    const k1 = nouvelleCle();
    expect(k1).toMatch(/^[0-9a-f]{64}$/);
    expect(nouvelleCle()).not.toBe(k1);
    expect(porteur(`Bearer ${k1}`)).toBe(k1);
  });
});

describe("adresses autorisées", () => {
  it("IPv4, IPv6, préfixes", () => {
    expect(dansReseau("10.0.12.40", "10.0.12.40")).toBe(true);
    expect(dansReseau("10.0.12.200", "10.0.12.0/24")).toBe(true);
    expect(dansReseau("10.0.13.1", "10.0.12.0/24")).toBe(false);
    expect(dansReseau("172.18.15.3", "172.18.0.0/20")).toBe(true);
    expect(dansReseau("172.18.16.3", "172.18.0.0/20")).toBe(false);
    expect(dansReseau("fd00:1::25", "fd00:1::/64")).toBe(true);
    expect(dansReseau("10.0.0.1", "fd00::/8")).toBe(false);
    expect(dansReseau("10.0.0.1", "10.0.0.0/33")).toBe(false);
    expect(dansReseau("::ffff:10.0.12.40", "10.0.12.0/24")).toBe(true);
  });
  it("liste saisie", () => {
    const [ok, ko] = analyserAdresses("10.0.12.40, 172.18.0.0/16\nfd00::/8 pas-une-ip;10.0.0.0/40");
    expect(ok).toEqual(["10.0.12.40", "172.18.0.0/16", "fd00::/8"]);
    expect(ko).toEqual(["pas-une-ip", "10.0.0.0/40"]);
    expect(adresseAutorisee("203.0.113.9", "")).toBe(true);
    expect(adresseAutorisee("172.18.0.5", "10.0.12.40, 172.18.0.0/16")).toBe(true);
    expect(adresseAutorisee("203.0.113.9", "10.0.12.40, 172.18.0.0/16")).toBe(false);
    expect(adresseAutorisee("203.0.113.9", "n-importe-quoi")).toBe(false);
  });
});

const ligne: LigneSource = {
  phoneNumber: "+33 6 00 00 00 01",
  iccid: "8933000000000000017",
  status: "Active",
  archived: false,
  esim: false,
  simVierge: false,
  personalDevice: false,
  activationDate: new Date("2025-03-01T00:00:00Z"),
  service: null,
  agent: { firstName: "Paul", lastName: "ESSAI", service: { name: "Service fictif" } },
  plan: {
    name: "Forfait fictif 50 Go",
    dataLimit: "50 Go",
    operator: { name: "Opérateur fictif" },
  },
  billing: { accountNumber: "CF-FICTIF", name: "Compte fictif" },
  device: {
    id: 1,
    imei: "350000000000001",
    serialNumber: "SN-FICTIF",
    inventoryLabel: "INV-FICTIF",
    status: "Deployed",
    mdm: true,
    archived: false,
    model: { brand: "Marque", name: "Modèle X", category: "Smartphone" },
  },
};

describe("liste blanche", () => {
  it("met en forme une ligne", () => {
    const v = vueLigne(ligne, true);
    expect(v.numero).toBe("0600000001");
    expect(v.numero_affiche).toBe("06 00 00 00 01");
    expect([v.statut, v.statut_libelle]).toEqual(["Active", "Active"]);
    expect(v.agent).toEqual({ nom: "ESSAI", prenom: "Paul", service: "Service fictif" });
    expect(v.service).toBe("Service fictif");
    expect(v.operateur).toBe("Opérateur fictif");
    expect(v.forfait).toEqual({ nom: "Forfait fictif 50 Go", data: "50 Go" });
    expect(v.sim).toEqual({ type: "physique", vierge: false, iccid: "8933000000000000017" });
    expect(v.terminal?.modele).toBe("Marque Modèle X");
    expect(v.terminal?.imei).toBe("350000000000001");
  });
  it("retient les identifiants techniques quand ils ne sont pas transmis", () => {
    const json = JSON.stringify(vueLigne(ligne, false));
    for (const id of ["8933000000000000017", "350000000000001", "SN-FICTIF", "INV-FICTIF"]) {
      expect(json).not.toContain(id);
    }
  });
  it("met en forme un bon sans jeton ni signature", () => {
    const maintenant = new Date("2026-11-01T00:00:00Z");
    const bon = {
      numero: "BR-2026-0001",
      type: "remise",
      status: "pending",
      expiresAt: new Date("2026-12-01T00:00:00Z"),
      createdAt: new Date("2026-10-01T00:00:00Z"),
      signedAt: null,
    };
    const b = vueBon(bon, maintenant);
    expect([b.statut, b.statut_libelle]).toEqual(["en_attente", "En attente de signature"]);
    expect(Object.keys(b)).toEqual([
      "numero",
      "type",
      "statut",
      "statut_libelle",
      "cree_le",
      "signe_le",
    ]);
    expect(vueBon({ ...bon, expiresAt: new Date("2026-10-15T00:00:00Z") }, maintenant).statut).toBe(
      "expire",
    );
    expect(vueBon({ ...bon, status: "cancelled" }, maintenant).statut).toBe("annule");
    expect(vueBon({ ...bon, type: "restitution" }, maintenant).type).toBe("restitution");
  });
});

describe("paramètres", () => {
  const p = (o: Record<string, string | string[]>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) u.append(k, x);
    return analyserRequete(u);
  };
  it("valide ressources et critères", () => {
    expect(p({ ressource: "factures" })).toMatchObject({ code: 404 });
    expect(p({})).toMatchObject({ code: 404 });
    expect(p({ ressource: "ligne" })).toMatchObject({ code: 400 });
    expect(p({ ressource: "ligne", numero: "abc" })).toMatchObject({ code: 400 });
    expect(p({ ressource: "ligne", numero: "+33 6 00 00 00 01" })).toEqual({
      ressource: "ligne",
      critere: { numero: "0600000001" },
    });
    expect(p({ ressource: "ligne", numero: ["06", "07"] })).toMatchObject({ code: 400 });
    expect(p({ ressource: "ligne", agent: "<b>Essai</b>" })).toEqual({
      ressource: "ligne",
      critere: { agent: "Essai" },
    });
    expect(p({ ressource: "ligne", service: "x" })).toMatchObject({ code: 400 });
    expect(p({ ressource: "agent" })).toMatchObject({ code: 400 });
    const long = p({ ressource: "agent", nom: "é".repeat(300) });
    expect("critere" in long && long.critere.nom?.length).toBe(100);
    expect(p({ ressource: "STOCK" })).toEqual({ ressource: "stock", critere: {} });
  });
  it("mots d'un nom et JSON sûr", () => {
    expect(mots("Mme Jean-Pierre ESSAI")).toEqual(["Jean", "Pierre", "ESSAI"]);
    expect(mots("M.")).toEqual([]);
    expect(jsonSur({ x: "<script>" })).not.toContain("<script>");
    expect(jsonSur({ x: "Résiliée" })).toContain("Résiliée");
  });
});
