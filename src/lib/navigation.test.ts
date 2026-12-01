import { describe, expect, it } from "vitest";
import { entreeActive } from "@/lib/navigation";

describe("menu", () => {
  it("trouve la rubrique active", () => {
    expect(entreeActive("/")?.libelle).toBe("Tableau de bord");
    expect(entreeActive("/lignes")?.libelle).toBe("Lignes & SIM");
    expect(entreeActive("/lignes/12/edit")?.libelle).toBe("Lignes & SIM");
    expect(entreeActive("/referentiels/admins")?.libelle).toBe("Référentiels et Paramètres");
  });
  it("ne confond pas un préfixe de mot", () => {
    expect(entreeActive("/lignesxyz")).toBeUndefined();
    expect(entreeActive("/inconnu")).toBeUndefined();
  });
});
