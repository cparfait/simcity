import { describe, expect, it } from "vitest";
import {
  adresseWeb,
  coche,
  entierOuNull,
  motDePasse,
  sansBalises,
  texte,
  texteOuNull,
} from "@/lib/formulaire";

function form(v: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
}

describe("lecture des formulaires (S / NV / IV / RAWPASS)", () => {
  it("nettoie le texte comme strip_tags + trim", () => {
    expect(texte(form({ a: "  <b>Voirie</b> " }), "a")).toBe("Voirie");
    expect(texte(form({}), "a")).toBe("");
    expect(sansBalises("a<script>x</script>b")).toBe("axb");
  });
  it("rend null pour un texte vide", () => {
    expect(texteOuNull(form({ a: "   " }), "a")).toBeNull();
    expect(texteOuNull(form({ a: "x" }), "a")).toBe("x");
  });
  it("ne lit que les entiers strictement positifs", () => {
    expect(entierOuNull(form({ a: "12" }), "a")).toBe(12);
    expect(entierOuNull(form({ a: "0" }), "a")).toBeNull();
    expect(entierOuNull(form({ a: "" }), "a")).toBeNull();
    expect(entierOuNull(form({ a: "abc" }), "a")).toBeNull();
  });
  it("ne touche jamais au mot de passe (un « < » l'amputerait)", () => {
    expect(motDePasse(form({ password: " zsA$E<i/f2VU4W " }))).toBe(" zsA$E<i/f2VU4W ");
  });
  it("lit une case cochée", () => {
    expect(coche(form({ a: "1" }), "a")).toBe(true);
    expect(coche(form({ a: "0" }), "a")).toBe(false);
    expect(coche(form({}), "a")).toBe(false);
  });
});

describe("adresse d'un site d'opérateur", () => {
  it("accepte http(s) et complète une adresse sans schéma", () => {
    expect(adresseWeb("https://espace-client.sfr.fr")).toEqual([
      "https://espace-client.sfr.fr",
      false,
    ]);
    expect(adresseWeb("sfr.fr/factures")).toEqual(["https://sfr.fr/factures", false]);
    expect(adresseWeb("")).toEqual([null, false]);
  });
  it("refuse tout autre schéma (XSS stocké dans un href)", () => {
    expect(adresseWeb("javascript:alert(1)")).toEqual([null, true]);
    expect(adresseWeb("data:text/html,x")).toEqual([null, true]);
  });
});
