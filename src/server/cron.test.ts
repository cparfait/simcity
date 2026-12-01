import { describe, expect, it } from "vitest";
import { autoriseCron } from "@/server/cron";

const avec = (v?: string) => new Headers(v === undefined ? {} : { "x-cron-secret": v });

describe("autorisation des routes /api/cron", () => {
  it("refuse tout sans secret configuré", () => {
    expect(autoriseCron(avec(""), {})).toBe(false);
    expect(autoriseCron(avec("x"), {})).toBe(false);
  });
  it("n'accepte que le bon secret", () => {
    const env = { CRON_SECRET: "un-secret-de-test" };
    expect(autoriseCron(avec("un-secret-de-test"), env)).toBe(true);
    expect(autoriseCron(avec("un-secret-de-tesT"), env)).toBe(false);
    expect(autoriseCron(avec("court"), env)).toBe(false);
    expect(autoriseCron(avec(), env)).toBe(false);
  });
});
