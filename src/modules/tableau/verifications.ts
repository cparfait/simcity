/**
 * « Données à vérifier » du tableau de bord : incohérences du référentiel, calculées à
 * chaque affichage depuis la base (rien n'est stocké). Utile après une reprise
 * d'inventaire : matériel partagé par deux lignes (IMEI en double), ligne et matériel
 * attribués à deux personnes, ligne sans utilisateur, codes SIM manquants…
 *
 * Écart assumé avec l'application PHP, qui n'avait pas ce bloc (demande de la DSI).
 */
import { formatPhone } from "@/lib/format";
import { prisma } from "@/server/db";

export type ElementAVerifier = { libelle: string; detail: string; lien: string };
export type GroupeAVerifier = {
  cle: string;
  titre: string;
  aide: string;
  total: number;
  elements: ElementAVerifier[];
};

const MAX = 50;
const LIGNE_ACTIVE = { archived: false, status: "Active" } as const;

type Personne = { firstName: string | null; lastName: string | null } | null;
const nom = (a: Personne) => (a ? `${a.lastName ?? ""} ${a.firstName ?? ""}`.trim() : "");

const ongletLigne = (statut: string | null) =>
  statut === "Stock" ? "stock" : statut === "Suspended" ? "suspended" : "active";

export function lienLigne(l: { id: number; phoneNumber: string | null; status: string | null }) {
  const q = encodeURIComponent((l.phoneNumber ?? "").replace(/\s+/g, ""));
  return `/lignes?tab=${ongletLigne(l.status)}&q=${q}&open_line=${l.id}`;
}

const lienMateriel = (imei: string | null, statut: string | null = null) =>
  `/materiels?tab=${statut === "Stock" ? "stock" : "active"}&f_q=${encodeURIComponent(imei ?? "")}`;

type LigneBrute = {
  id: number;
  phoneNumber: string | null;
  status: string | null;
  notes?: string | null;
  agent: Personne;
  device?: {
    imei: string | null;
    model: { brand: string | null; name: string | null } | null;
  } | null;
};

function elementLigne(l: LigneBrute, detail: string): ElementAVerifier {
  return {
    libelle: `${formatPhone(l.phoneNumber)}${l.agent ? ` — ${nom(l.agent)}` : ""}`,
    detail,
    lien: lienLigne(l),
  };
}

export async function donneesAVerifier(): Promise<GroupeAVerifier[]> {
  const [partages, croises, sansUtilisateur, notes, simIncompletes, sansForfait, inconnus] =
    await Promise.all([
      // Un même matériel rattaché à plusieurs lignes actives : IMEI en double à l'import.
      prisma.$queryRaw<
        { id: number; imei: string | null; modele: string | null; lignes: string }[]
      >`
        SELECT d.id, d.imei, TRIM(CONCAT(m.brand, ' ', m.name)) AS modele,
               STRING_AGG(l.phone_number, ', ' ORDER BY l.phone_number) AS lignes
        FROM devices d
        JOIN mobile_lines l ON l.device_id = d.id AND l.archived = false AND l.status = 'Active'
        LEFT JOIN models m ON m.id = d.model_id
        WHERE d.archived = false
        GROUP BY d.id, d.imei, m.brand, m.name
        HAVING COUNT(l.id) > 1
        ORDER BY d.imei`,
      // Ligne et matériel attribués à deux personnes différentes.
      prisma.mobileLine.findMany({
        where: {
          ...LIGNE_ACTIVE,
          agentId: { not: null },
          device: { agentId: { not: null } },
        },
        include: { agent: true, device: { include: { agent: true, model: true } } },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.mobileLine.findMany({
        where: { ...LIGNE_ACTIVE, agentId: null },
        include: { agent: true, device: { include: { model: true } } },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.mobileLine.findMany({
        where: {
          archived: false,
          OR: [
            { notes: { contains: "vérifier", mode: "insensitive" } },
            { notes: { contains: "verifier", mode: "insensitive" } },
          ],
        },
        include: { agent: true },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.mobileLine.findMany({
        where: {
          ...LIGNE_ACTIVE,
          esim: false,
          simVierge: false,
          OR: [
            { iccid: null },
            { iccid: "" },
            { pin: null },
            { pin: "" },
            { puk: null },
            { puk: "" },
          ],
        },
        include: { agent: true },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.mobileLine.findMany({
        where: { ...LIGNE_ACTIVE, planId: null },
        include: { agent: true },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.device.findMany({
        where: { archived: false, model: { brand: "Inconnu" } },
        include: { model: true, agent: true },
        orderBy: { imei: "asc" },
      }),
    ]);

  const croisesReels = croises.filter(
    (l) => l.device?.agentId !== null && l.device?.agentId !== l.agentId,
  );
  const modele = (d: LigneBrute["device"]) =>
    d ? `${d.model?.brand ?? ""} ${d.model?.name ?? ""}`.trim() || "matériel" : "aucun matériel";

  const groupes: GroupeAVerifier[] = [
    {
      cle: "partages",
      titre: "Matériel rattaché à plusieurs lignes",
      aide: "Même IMEI sur plusieurs lignes actives : un seul téléphone ne peut servir qu'une ligne.",
      total: partages.length,
      elements: partages.slice(0, MAX).map((d) => ({
        libelle: `${d.modele || "Matériel"} — IMEI ${d.imei ?? "?"}`,
        detail: `Lignes : ${d.lignes
          .split(", ")
          .map((p) => formatPhone(p))
          .join(", ")}`,
        lien: lienMateriel(d.imei),
      })),
    },
    {
      cle: "croises",
      titre: "Ligne et matériel attribués à deux personnes",
      aide: "Le titulaire de la ligne n'est pas celui du téléphone associé.",
      total: croisesReels.length,
      elements: croisesReels
        .slice(0, MAX)
        .map((l) =>
          elementLigne(l, `${modele(l.device)} attribué à ${nom(l.device?.agent ?? null) || "?"}`),
        ),
    },
    {
      cle: "sans-utilisateur",
      titre: "Lignes actives sans utilisateur",
      aide: "Ligne en service attribuée à personne : à attribuer, ou à passer en stock.",
      total: sansUtilisateur.length,
      elements: sansUtilisateur.slice(0, MAX).map((l) => elementLigne(l, modele(l.device))),
    },
    {
      cle: "notes",
      titre: "Lignes notées « à vérifier »",
      aide: "Mention « à vérifier » dans les notes (reprise d'inventaire notamment).",
      total: notes.length,
      elements: notes.slice(0, MAX).map((l) => elementLigne(l, l.notes ?? "")),
    },
    {
      cle: "sim",
      titre: "Cartes SIM incomplètes",
      aide: "ICCID, PIN ou PUK manquant sur une ligne active (hors eSIM).",
      total: simIncompletes.length,
      elements: simIncompletes
        .slice(0, MAX)
        .map((l) =>
          elementLigne(
            l,
            `Manque : ${[!l.iccid && "ICCID", !l.pin && "PIN", !l.puk && "PUK"].filter(Boolean).join(", ")}`,
          ),
        ),
    },
    {
      cle: "sans-forfait",
      titre: "Lignes actives sans forfait",
      aide: "Aucun forfait renseigné : le contrôle de facturation ne peut pas s'appliquer.",
      total: sansForfait.length,
      elements: sansForfait.slice(0, MAX).map((l) => elementLigne(l, "Forfait non renseigné")),
    },
    {
      cle: "marque-inconnue",
      titre: "Matériels de marque « Inconnu »",
      aide: "Marque non reconnue à l'import : corrigez le modèle dans Référentiels → Modèles.",
      total: inconnus.length,
      elements: inconnus.slice(0, MAX).map((d) => ({
        libelle: `${d.model?.name ?? "Modèle ?"} — IMEI ${d.imei ?? "?"}`,
        detail: nom(d.agent) || (d.status === "Stock" ? "en stock" : ""),
        lien: lienMateriel(d.imei, d.status),
      })),
    },
  ];
  return groupes.filter((g) => g.total > 0);
}
