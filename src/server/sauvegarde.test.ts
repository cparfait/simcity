import { describe, expect, it } from "vitest";
import { aPurger, horodatage, urlPourPg } from "@/server/sauvegarde";

describe("sauvegarde", () => {
  it("horodate à l'heure de Paris", () => {
    expect(horodatage(new Date("2026-11-30T01:00:00Z"))).toBe("20261130-020000");
    expect(horodatage(new Date("2026-07-01T00:30:05Z"))).toBe("20260701-023005");
  });
  it("retire le paramètre schema de Prisma pour pg_dump", () => {
    expect(urlPourPg("postgresql://u:p@db:5432/simcity?schema=public")).toBe(
      "postgresql://u:p@db:5432/simcity",
    );
  });
  it("ne garde que les copies les plus récentes", () => {
    const noms = [
      "simcity-20261127-020000.dump",
      "simcity-20261128-020000.dump",
      "simcity-20261129-020000.dump",
      "simcity-20261129-020000.uploads.tar.gz",
      "autre-fichier.dump",
    ];
    expect(aPurger(noms, ".dump", 2)).toEqual(["simcity-20261127-020000.dump"]);
    expect(aPurger(noms, ".uploads.tar.gz", 3)).toEqual([]);
  });
});
