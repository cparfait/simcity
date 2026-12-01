import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { estHachageAncien, hashPassword, verifyPassword } from "@/server/password";

describe("mots de passe", () => {
  it("vérifie un hachage Better Auth", async () => {
    const h = await hashPassword("Secret-123");
    expect(estHachageAncien(h)).toBe(false);
    expect(await verifyPassword(h, "Secret-123")).toBe(true);
    expect(await verifyPassword(h, "secret-123")).toBe(false);
  });
  it("accepte le bcrypt $2y$ de password_hash() (PHP)", async () => {
    // $2y$ (PHP) et $2b$ : même algorithme, seul le préfixe change.
    const php = `$2y$${bcrypt.hashSync("Secret-123", 10).slice(4)}`;
    expect(estHachageAncien(php)).toBe(true);
    expect(await verifyPassword(php, "Secret-123")).toBe(true);
    expect(await verifyPassword(php, "Secret-124")).toBe(false);
  });
  it("refuse un mot de passe ou un hachage vide", async () => {
    expect(await verifyPassword("", "x")).toBe(false);
    expect(await verifyPassword(await hashPassword("x"), "")).toBe(false);
  });
});
