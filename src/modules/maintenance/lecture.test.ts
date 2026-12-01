import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  analyserParc,
  categorieDevinee,
  chiffres,
  codeSim,
  dateParc,
  enregistrementsCsv,
  indexColonne,
  lignesCsv,
  normEnTete,
  scinderModele,
  statutParc,
} from "@/modules/maintenance/lecture";

/** Archive ZIP minimale (entrées compressées, répertoire central), sans CRC vérifié. */
function zip(fichiers: Record<string, string>): Buffer {
  const locaux: Buffer[] = [];
  const centraux: Buffer[] = [];
  let decalage = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const n = Buffer.from(nom);
    const donnees = deflateRawSync(Buffer.from(contenu));
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(donnees.length, 18);
    l.writeUInt32LE(Buffer.byteLength(contenu), 22);
    l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(donnees.length, 20);
    c.writeUInt32LE(Buffer.byteLength(contenu), 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(decalage, 42);
    locaux.push(l, n, donnees);
    centraux.push(c, n);
    decalage += 30 + n.length + donnees.length;
  }
  const cd = Buffer.concat(centraux);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(fichiers).length, 8);
  fin.writeUInt16LE(Object.keys(fichiers).length, 10);
  fin.writeUInt32LE(cd.length, 12);
  fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, cd, fin]);
}

const cellule = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;

describe("export de parc SFR (.xlsx)", () => {
  const classeur = zip({
    "xl/workbook.xml":
      '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="EdP" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/sharedStrings.xml": "<sst><si><t>Forfait 20 Go</t></si></sst>",
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>
      <row r="1">${cellule("A1", "Référence")}${cellule("B1", "Nom")}${cellule("C1", "Prénom")}${cellule("D1", "Statut ligne")}<c r="E1" t="inlineStr"><is><t>Forfait</t></is></c>${cellule("F1", "PIN 1")}${cellule("G1", "N° de CSIM")}</row>
      <row r="2">${cellule("A2", "06.11.22.33.44")}${cellule("B2", "durand")}${cellule("C2", "jean-pierre")}${cellule("D2", "Actif")}<c r="E2" t="s"><v>0</v></c>${cellule("F2", "-")}${cellule("G2", "8.93E+19")}</row>
      <row r="3">${cellule("A3", "total")}</row>
    </sheetData></worksheet>`,
  });
  it("repère les colonnes par en-tête et normalise les valeurs", () => {
    const r = analyserParc(classeur);
    expect(r.ignorees).toBe(1);
    expect(r.records).toHaveLength(1);
    const e = r.records[0];
    expect(e.phone).toBe("0611223344");
    expect(e.last_name).toBe("DURAND");
    expect(e.first_name).toBe("Jean-Pierre");
    expect(e.status).toBe("Actif");
    expect(e.plan).toBe("Forfait 20 Go");
    expect(e.pin).toBe(""); // « - » de remplissage écarté
    expect(e.iccid).toBe(""); // notation scientifique : identifiant perdu, écarté
  });
  it("refuse un classeur sans colonne Référence", () => {
    const sans = zip({
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row>${cellule("A1", "X")}</row><row>${cellule("A2", "Y")}</row></sheetData></worksheet>`,
    });
    expect(() => analyserParc(sans)).toThrow(/Référence/);
  });
});

describe("CSV d'inventaire", () => {
  it("détecte le séparateur, l'encodage et l'en-tête LIGNE", () => {
    const texte =
      "Titre;export\r\nLIGNE;x;NOM;PRENOM;NOTES;CF;SERVICE;OPT;x;DATE;IMEI;MODELE;FORFAIT;ICCID;PIN;PUK\r\n" +
      '06 12 34 56 78;;dupont;marie;"note; avec séparateur";CF 1;DSI;;;01/09/2024;356789104563218;APPLE IPHONE 13;Forfait 20 Go;8933 0126;0000;12345678\r\n';
    const octets = new Uint8Array(Buffer.from(texte, "latin1"));
    const e = enregistrementsCsv(octets);
    expect(e).toHaveLength(1);
    expect(e[0].phone).toBe("0612345678");
    expect(e[0].last_name).toBe("DUPONT");
    expect(e[0].billing_acct).toBe("CF1");
    expect(e[0].activation).toBe("2024-09-01");
    expect(e[0].pin).toBe("0000");
    expect(e[0].puk).toBe("12345678");
    expect(lignesCsv(octets)[2][4]).toBe("note; avec séparateur");
  });
  it("lit un CSV à virgules en UTF-8 avec BOM", () => {
    const l = lignesCsv(new Uint8Array(Buffer.from("﻿a,é,c\n1,2,3", "utf8")));
    expect(l).toEqual([
      ["a", "é", "c"],
      ["1", "2", "3"],
    ]);
  });
});

describe("normalisations", () => {
  it("dates, codes, statuts, colonnes, modèles", () => {
    expect(dateParc("18/06/2019")).toBe("2019-06-18");
    expect(dateParc("31/02/2019")).toBeNull();
    expect(dateParc("45000")).toBe("2023-03-15");
    expect(codeSim("12 34", 4, 8)).toBe("1234");
    expect(codeSim("12", 4, 8)).toBe("");
    expect(chiffres("3569 3803")).toBe("35693803");
    expect(statutParc("Résiliée")).toBe("Resiliated");
    expect(statutParc("Suspendue")).toBe("Suspended");
    expect(statutParc("Actif")).toBe("Active");
    expect(normEnTete("N° de CSIM")).toBe("n de csim");
    expect(indexColonne("AB12")).toBe(27);
    expect(scinderModele("APPLE IPHONE 13")).toEqual(["APPLE", "IPHONE 13"]);
    expect(scinderModele("Modèle X")).toEqual(["Inconnu", "Modèle X"]);
    expect(categorieDevinee("APPLE", "IPAD AIR")).toBe("Tablette");
    expect(categorieDevinee("HUAWEI", "AIRBOX 4G")).toBe("Borne 4G");
  });
});
