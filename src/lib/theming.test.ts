import { describe, expect, it } from "vitest";
import {
  couleurValide,
  cssCouleurPrincipale,
  LOGO_SVG,
  logoTeinte,
  melangerCouleur,
} from "@/lib/theming";

describe("couleur du site", () => {
  it("n'accepte qu'un #rrggbb", () => {
    expect(couleurValide("#ABCDEF")).toBe("#abcdef");
    expect(couleurValide("red")).toBe("");
    expect(couleurValide("#abc")).toBe("");
    expect(couleurValide("#abcdef;}body{")).toBe("");
  });
  it("mélange avec du blanc ou du noir comme uiColorMix", () => {
    expect(melangerCouleur("#000000", 0.5)).toBe("#808080");
    expect(melangerCouleur("#ffffff", -0.5)).toBe("#808080");
    expect(melangerCouleur("#4f46e5", 0)).toBe("#4f46e5");
  });
  it("ne surcharge rien sans couleur", () => {
    expect(cssCouleurPrincipale("")).toBe("");
    expect(cssCouleurPrincipale("#4f46e5")).toContain("--primary:#4f46e5");
  });
  it("teinte le logo", () => {
    expect(logoTeinte("")).toBe(LOGO_SVG);
    const svg = logoTeinte("#059669");
    expect(svg).toContain("#059669");
    expect(svg).not.toContain("#6366f1");
  });
});
