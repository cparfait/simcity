// Port de tests/invoice_parse_test.php : facture SYNTHÉTIQUE (aucune donnée réelle) au
// format texte de « pdftotext -layout ».
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyserBloc,
  analyserFacture,
  analyserMateriels,
  dateFacture,
  fusionnerLignes,
  type LigneFacture,
  libelleForfait,
  memesNoms,
  nomTrouveDans,
  normaliserNom,
} from "@/modules/facturation/analyse";

const texte = readFileSync(
  path.join(process.cwd(), "tests/fixtures/facture_9a_synthetique.txt"),
  "utf8",
);
const p = analyserFacture(texte);

describe("en-tête", () => {
  it("extrait numéro, type, compte, dates et totaux", () => {
    expect(p.header.invoice_number).toBe("9A0000000001");
    expect(p.header.invoice_type).toBe("lines");
    expect(p.header.billing_account).toBe("1234567H01");
    expect(p.header.invoice_date).toBe("2026-06-01");
    expect(p.header.month_key).toBe("2026-05");
    expect(p.header.total_ht).toBeCloseTo(123.45);
    expect(p.header.total_ttc).toBeCloseTo(148.14);
  });
});

describe("lignes", () => {
  it("détaille chaque numéro", () => {
    expect(p.lines).toHaveLength(2);
    const [l1, l2] = p.lines;
    expect(l1.phone_number).toBe("0611223344");
    expect(l1.sfr_user).toBe("M. DURAND Paul");
    expect(l1.plan_name).toBe("Forfait Mobile 5G Eco 1Go");
    expect(l1.abo_ht).toBeCloseTo(0.8);
    expect(l1.total_ht).toBeCloseTo(0.8);
    expect(l1.calls_count).toBe(22);
    expect(l1.calls_seconds).toBe(1292);
    expect(l1.sms_count).toBe(8);
    expect(l1.mms_count).toBe(1);
    expect(l1.data_ko).toBe(2486);
    expect(l1.hf_ht).toBeCloseTo(0);

    expect(l2.phone_number).toBe("0655667788");
    expect(l2.sfr_user).toBe("Autr ASTREINTE TECHNIQUE");
    expect(l2.surtaxe_ht).toBeCloseTo(0.62);
    expect(l2.surtaxe_count).toBe(4);
    expect(l2.surtaxe_seconds).toBe(428);
    expect(l2.intl_ht).toBeCloseTo(1.5);
    expect(l2.intl_count).toBe(2);
    expect(l2.hf_ht).toBeCloseTo(2.12);
    expect(l2.data_ko).toBe(575601);
    expect(l2.total_ht).toBeCloseTo(3.37);
  });
});

describe("libellés de forfait", () => {
  it("retire les périodes de prorata", () => {
    expect(libelleForfait("Forfait Mobile 5G+ Eco Illimité du 02/06/2026 au 30/06/2026")).toBe(
      "Forfait Mobile 5G+ Eco Illimité",
    );
    expect(libelleForfait("Forfait Mobile Eco 5Go du 2/6/26")).toBe("Forfait Mobile Eco 5Go");
    expect(libelleForfait("Forfait Mobile Eco 5Go au 30/06/2026")).toBe("Forfait Mobile Eco 5Go");
    expect(libelleForfait("Forfait Mobile 5G Eco 1Go")).toBe("Forfait Mobile 5G Eco 1Go");
  });
});

describe("noms", () => {
  it("normalise et rapproche", () => {
    expect(normaliserNom("Mme CAZAUX RIBEIRE Anaïs")).toBe("CAZAUX RIBEIRE ANAIS");
    expect(dateFacture("30/03/26")).toBe("2026-03-30");
    expect(memesNoms("DURAND Paul", "Paul Durand")).toBe(true);
    expect(memesNoms("DURAND Paul", "DURANT Paul")).toBe(true);
    expect(memesNoms("CAZAUX RIBEIRE Anaïs", "CAZAUX RIBEIRE Bertrand")).toBe(false);
    expect(nomTrouveDans("M. LAINEE Martin", "IPAD Lainee", "Benjamin")).toBe(true);
    expect(nomTrouveDans("M. MARTIN Paul", "Lainee", "Paul")).toBe(false);
  });
});

describe("fusion des blocs d'un même numéro", () => {
  const zl = (o: Partial<LigneFacture>): LigneFacture => ({
    phone_number: "0611223344",
    sfr_user: "",
    plan_name: null,
    abo_ht: 0,
    conso_ht: 0,
    total_ht: 0,
    calls_count: 0,
    calls_seconds: 0,
    sms_count: 0,
    mms_count: 0,
    data_ko: 0,
    surtaxe_count: 0,
    surtaxe_seconds: 0,
    surtaxe_ht: 0,
    intl_count: 0,
    intl_seconds: 0,
    intl_ht: 0,
    hf_ht: 0,
    catalog_ht: null,
    remise_pct: null,
    period_start: null,
    period_end: null,
    ...o,
  });
  it("somme montants et compteurs", () => {
    const m = fusionnerLignes([
      zl({
        sfr_user: "DURAND Jean",
        plan_name: "Forfait A",
        abo_ht: 10,
        total_ht: 12.5,
        calls_count: 3,
      }),
      zl({ abo_ht: 5, total_ht: 5, calls_count: 2, data_ko: 100 }),
      zl({ phone_number: "0655667788", total_ht: 7 }),
    ]);
    expect(m).toHaveLength(2);
    expect(m[0].total_ht).toBeCloseTo(17.5);
    expect(m[0].abo_ht).toBeCloseTo(15);
    expect(m[0].calls_count).toBe(5);
    expect(m[0].sfr_user).toBe("DURAND Jean");
  });
});

describe("9T et rubriques", () => {
  it("une ligne par IMEI d'un article multi-quantité", () => {
    const d = analyserMateriels(
      "  558160 - MARQUE MODELE X 128GO     2      799,00     1 598,00\n" +
        "  IMEI 350000000000011 Garantie 12 mois\n" +
        "  IMEI 350000000000012 Garantie 12 mois\n",
    );
    expect(d).toHaveLength(2);
    expect(d[0].total_ht + d[1].total_ht).toBeCloseTo(1598);
    expect(d[0].imei).toBe("350000000000011");
    expect(d[1].imei).toBe("350000000000012");
  });
  it("libellé avec chiffre et pluriel « internationaux »", () => {
    const r = analyserBloc(
      "Référence : 06.11.22.33.44\nUtilisateur : DURAND Jean          Vos abonnements\n" +
        "   Au-delà ou hors forfait\n" +
        "   Appels internationaux Zone 2      4   00:12:00      3,50\n",
    );
    expect(r?.intl_count).toBe(4);
    expect(r?.intl_ht).toBeCloseTo(3.5);
    expect(r?.hf_ht).toBeCloseTo(3.5);
  });
});
