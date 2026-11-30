import { describe, expect, it } from "vitest";
import { typeReel } from "@/modules/agents/fiche";
import { type ContenuBon, contenu, etat, idsEquipements } from "@/modules/bons/server";

const items: ContenuBon = {
  agent: { name: "Marie DUPONT", service: "DSI", email: "" },
  devices: [
    {
      device_id: 3,
      imei: "35",
      serial_number: "",
      inventory_label: "",
      brand: "APPLE",
      name: "IPHONE",
      category: "",
    },
  ],
  lines: [
    {
      line_id: 5,
      phone_number: "0612345678",
      iccid: "",
      eid: "",
      activation_code: "",
      plan_name: "",
      personal_device: false,
      esim: false,
    },
  ],
};

describe("bons", () => {
  it("liste les équipements d'un bon (d<id>, l<id>)", () => {
    expect(idsEquipements(items)).toEqual(["d3", "l5"]);
    expect(idsEquipements(null)).toBeNull();
  });
  it("relit le contenu figé, null s'il est absent ou illisible", () => {
    expect(contenu({ items: JSON.stringify(items) })?.lines[0].line_id).toBe(5);
    expect(contenu({ items: null })).toBeNull();
    expect(contenu({ items: "{" })).toBeNull();
  });
  it("calcule l'état d'un bon, expiration comprise", () => {
    const hier = new Date(Date.now() - 86_400_000);
    const demain = new Date(Date.now() + 86_400_000);
    expect(etat({ status: "pending", expiresAt: demain })).toBe("pending");
    expect(etat({ status: "pending", expiresAt: hier })).toBe("expired");
    expect(etat({ status: "pending", expiresAt: null })).toBe("pending");
    expect(etat({ status: "signed", expiresAt: hier })).toBe("signed");
  });
});

describe("pièces jointes : type réel", () => {
  const octets = (...v: number[]) => new Uint8Array([...v, ...new Array(16).fill(0x20)]);
  it("reconnaît les signatures de fichiers", () => {
    expect(typeReel(octets(0x89, 0x50, 0x4e, 0x47), "png")).toBe("image/png");
    expect(typeReel(octets(0x25, 0x50, 0x44, 0x46), "pdf")).toBe("application/pdf");
    expect(typeReel(octets(0xff, 0xd8, 0xff), "jpg")).toBe("image/jpeg");
  });
  it("ne se fie pas à l'extension", () => {
    expect(typeReel(octets(0x4d, 0x5a), "pdf")).toBeNull();
    expect(typeReel(new Uint8Array([0x61, 0x00, 0x62]), "txt")).toBeNull();
    expect(typeReel(new TextEncoder().encode("bonjour"), "txt")).toBe("text/plain");
  });
});
