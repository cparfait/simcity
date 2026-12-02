import { describe, expect, it } from "vitest";
import {
  avisPrecedentsMail,
  type Etape,
  emailValide,
  etapeActive,
  etapesDuFormulaire,
  motifs,
  statutDemande,
  typeDemande,
} from "@/modules/demandes/server";

function formulaire(etapes: [string, string, string][]): FormData {
  const f = new FormData();
  for (const [l, n, e] of etapes) {
    f.append("step_label[]", l);
    f.append("step_name[]", n);
    f.append("step_email[]", e);
  }
  return f;
}

describe("circuit saisi", () => {
  it("ignore les lignes vides et nettoie les libellés", () => {
    const e = etapesDuFormulaire(
      formulaire([
        ["<b>D.S.I.</b>", "Jean DSI", "dsi@exemple.fr"],
        ["", "", ""],
      ]),
    );
    expect(e).toEqual([{ label: "D.S.I.", name: "Jean DSI", email: "dsi@exemple.fr" }]);
  });
  it("refuse une étape sans e-mail valide ou sans libellé", () => {
    expect(etapesDuFormulaire(formulaire([["D.G.S.", "", "pas-un-mail"]]))).toBeNull();
    expect(etapesDuFormulaire(formulaire([["", "X", "x@exemple.fr"]]))).toBeNull();
    expect(etapesDuFormulaire(formulaire([]))).toBeNull();
  });
});

describe("visa actif", () => {
  const req = { status: "en_validation", currentStep: 2 } as never;
  const etape = (o: Record<string, unknown>) =>
    ({ ordre: 2, decision: null, expiresAt: null, ...o }) as never;
  it("seule l'étape courante, non décidée et non expirée est active", () => {
    expect(etapeActive(etape({}), req)).toBe(true);
    expect(etapeActive(etape({ ordre: 3 }), req)).toBe(false);
    expect(etapeActive(etape({ decision: "approuve" }), req)).toBe(false);
    expect(etapeActive(etape({ expiresAt: new Date(Date.now() - 1000) }), req)).toBe(false);
    expect(etapeActive(etape({}), { status: "refusee", currentStep: 2 } as never)).toBe(false);
  });
});

describe("libellés", () => {
  it("statuts, types et motifs", () => {
    expect(statutDemande("validee")).toEqual(["✅ Validée", "badge-success"]);
    expect(statutDemande("inconnu")[1]).toBe("badge-muted");
    expect(typeDemande("renouvellement")).toBe("Renouvellement / remplacement");
    expect(typeDemande("attribution")).toBe("Première attribution");
    expect(motifs("Panne\r\n\n Vol ")).toEqual(["Panne", "Vol"]);
    expect(motifs("")).toContain("Obsolescence");
    expect(emailValide("a@b.fr")).toBe(true);
    expect(emailValide("a@b")).toBe(false);
  });
});

describe("avisPrecedentsMail", () => {
  const etape = (o: Partial<Etape>) =>
    ({
      id: 1,
      label: "D.S.I.",
      validatorName: null,
      decision: "approuve",
      avis: null,
      ...o,
    }) as Etape;

  it("est vide au premier visa", () => {
    expect(avisPrecedentsMail([])).toBe("");
  });

  it("reprend chaque visa rendu et échappe l'avis", () => {
    const html = avisPrecedentsMail([
      etape({ validatorName: "Paul", avis: "OK <b>urgent</b>" }),
      etape({ id: 2, label: "D.G.S.", decision: "refuse" }),
    ]);
    expect(html).toContain("Paul");
    expect(html).toContain("&lt;b&gt;urgent&lt;/b&gt;");
    expect(html).toContain("défavorable");
    expect(html).toContain("Aucun avis rédigé.");
  });
});
