import { describe, expect, it } from "vitest";
import { fmtEmail, fmtFirstName, fmtLastName, formatPhone, phoneCanon } from "@/lib/format";

describe("normalisation des noms (lib_format.php)", () => {
  it("met le nom en majuscules, accents compris", () => {
    expect(fmtLastName("  martin-dupont ")).toBe("MARTIN-DUPONT");
    expect(fmtLastName("de la tour")).toBe("DE LA TOUR");
    expect(fmtLastName("éloïse")).toBe("ÉLOÏSE");
    expect(fmtLastName("   ")).toBeNull();
  });
  it("capitalise chaque partie du prénom", () => {
    expect(fmtFirstName("jean-pierre")).toBe("Jean-Pierre");
    expect(fmtFirstName("MARIE CLAIRE")).toBe("Marie Claire");
    expect(fmtFirstName("d'artagnan")).toBe("D'Artagnan");
    expect(fmtFirstName("élodie")).toBe("Élodie");
    expect(fmtFirstName(null)).toBeNull();
  });
  it("met l'e-mail en minuscules", () => {
    expect(fmtEmail(" Jean.Dupont@Exemple.FR ")).toBe("jean.dupont@exemple.fr");
    expect(fmtEmail("")).toBeNull();
  });
});

describe("numéros de ligne", () => {
  it("ramène le préfixe international à 0", () => {
    expect(phoneCanon("+33 6 12 34 56 78")).toBe("0612345678");
    expect(phoneCanon("06.12.34.56.78")).toBe("0612345678");
    expect(phoneCanon("33612345678")).toBe("0612345678");
  });
  it("affiche par paires comme formatPhone()", () => {
    expect(formatPhone("0612345678")).toBe("06 12 34 56 78");
    expect(formatPhone("06-12-34-56-78")).toBe("06 12 34 56 78");
    expect(formatPhone("")).toBe("");
  });
});
