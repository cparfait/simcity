/**
 * Fiche agent (port de ajax_agent_details, quick_assign et de l'entité attachment).
 */
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatPhone } from "@/lib/format";
import { dateHeure } from "@/lib/libelles";
import { cycleClos, instantane } from "@/modules/bons/server";
import { annulerBons, journal, nomAgent } from "@/modules/parc/commun";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { dossierTeleversements } from "@/server/sauvegarde";

export async function ficheAgent(id: number) {
  const agt = await prisma.agent.findUnique({ where: { id }, include: { service: true } });
  if (!agt) return null;
  const nom = `${agt.firstName ?? ""} ${agt.lastName ?? ""}`.trim();
  const [lignes, materiels, stockLignes, stockMateriels, pieces, bons] = await Promise.all([
    prisma.mobileLine.findMany({
      where: { agentId: id, archived: false },
      include: { plan: { select: { name: true } } },
      orderBy: { id: "asc" },
    }),
    prisma.device.findMany({
      where: { archived: false, OR: [{ agentId: id }, { lines: { some: { agentId: id } } }] },
      include: { model: true },
      orderBy: { id: "asc" },
    }),
    prisma.mobileLine.findMany({
      where: { archived: false, agentId: null, simVierge: false },
      include: { plan: { select: { name: true } } },
      orderBy: { phoneNumber: "asc" },
    }),
    prisma.device.findMany({
      where: {
        archived: false,
        agentId: null,
        status: "Stock",
        lines: { none: { archived: false } },
      },
      include: { model: true },
      orderBy: { id: "asc" },
    }),
    prisma.attachment.findMany({
      where: { entityType: "agent", entityId: id },
      orderBy: { uploadedAt: "desc" },
    }),
    prisma.bon.findMany({
      where: { agentId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 40,
    }),
  ]);

  // Journal : entrées de l'agent, de ses lignes et de ses matériels, ou qui le citent.
  const idsLignes = (
    await prisma.mobileLine.findMany({ where: { agentId: id }, select: { id: true } })
  ).map((l) => l.id);
  const idsMateriels = materiels.map((d) => d.id);
  const journalRows = await prisma.historyLog.findMany({
    where: {
      OR: [
        { agentId: id },
        ...(nom ? [{ actionDesc: { contains: nom } }] : []),
        { entityType: "line", entityId: { in: idsLignes } },
        { entityType: "device", entityId: { in: idsMateriels } },
      ],
    },
    orderBy: { actionDate: "desc" },
  });
  const nomsAgents = new Map(
    (
      await prisma.agent.findMany({
        where: {
          id: {
            in: [
              ...new Set(journalRows.map((r) => r.agentId).filter((x): x is number => x !== null)),
            ],
          },
        },
        select: { id: true, firstName: true, lastName: true },
      })
    ).map((a) => [a.id, `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim()]),
  );
  const historique = journalRows.map((r) => {
    let desc = (r.actionDesc ?? "").trim();
    const n = r.agentId ? (nomsAgents.get(r.agentId) ?? "") : "";
    if (/(attribuée? à|affectée? à)\s*$/u.test(desc)) desc += ` ${n || "Utilisateur inconnu"}`;
    return {
      icone:
        r.entityType === "line"
          ? "📞 Ligne"
          : r.entityType === "device"
            ? "📱 Matériel"
            : "👤 Utilisateur",
      dt: dateHeure(r.actionDate),
      desc,
      auteur: r.author || "Système",
    };
  });

  // Bons : dernier cycle (remise non annulée et sa restitution).
  const derniereRemise = bons.find((b) => b.type === "remise" && b.status !== "cancelled") ?? null;
  const derniereRestit = derniereRemise
    ? (bons.find(
        (b) =>
          b.type === "restitution" && b.parentId === derniereRemise.id && b.status !== "cancelled",
      ) ?? null)
    : null;
  const clos = derniereRemise ? await cycleClos(prisma, derniereRemise) : false;
  const dotation = await prisma.$transaction((tx) => instantane(tx, id));

  // Paires remise / restitution (la restitution non annulée en priorité).
  const enfants = new Map<number, typeof bons>();
  for (const b of bons) {
    if (b.type === "restitution" && b.parentId)
      enfants.set(b.parentId, [...(enfants.get(b.parentId) ?? []), b]);
  }
  const paires: {
    remise: (typeof bons)[number] | null;
    restitution: (typeof bons)[number] | null;
  }[] = [];
  for (const b of bons) {
    if (b.type === "remise") {
      const e = enfants.get(b.id) ?? [];
      paires.push({
        remise: b,
        restitution: e.find((c) => c.status !== "cancelled") ?? e[0] ?? null,
      });
    } else if (!b.parentId) {
      paires.push({ remise: null, restitution: b });
    }
  }

  return {
    agt,
    nom,
    lignes,
    materiels,
    stockLignes,
    stockMateriels,
    pieces,
    historique,
    derniereRemise,
    derniereRestit,
    clos,
    enAttente: bons.some((b) => b.status === "pending"),
    dotation,
    paires,
  };
}

export type Resultat = { message: string; categorie: "success" | "danger" };

/** Attribution rapide d'une ligne ou d'un matériel du stock (quick_assign). */
export async function attribuer(
  agentId: number,
  form: FormData,
  user: CurrentUser,
): Promise<Resultat> {
  const ligneId = Number.parseInt(String(form.get("line_id") ?? ""), 10) || 0;
  const materielId = Number.parseInt(String(form.get("device_id") ?? ""), 10) || 0;
  const auteur = user.username;
  return prisma.$transaction(async (tx): Promise<Resultat> => {
    const log = journal(tx, auteur);
    const agt = await tx.agent.findUnique({ where: { id: agentId } });
    if (!agt || agt.archived)
      return { message: "Utilisateur introuvable ou archivé.", categorie: "danger" };
    const svc = agt.serviceId;
    if (ligneId) {
      const ligne = await tx.mobileLine.findFirst({
        where: { id: ligneId, archived: false, agentId: null, simVierge: false },
      });
      if (!ligne)
        return { message: "Cette ligne n'est plus disponible en stock.", categorie: "danger" };
      await tx.mobileLine.update({
        where: { id: ligneId },
        data: { agentId, serviceId: svc, status: "Active" },
      });
      await log("line", ligneId, `Ligne/SIM attribuée à ${await nomAgent(tx, agentId)}`, agentId);
      if (ligne.deviceId) {
        await tx.device.update({
          where: { id: ligne.deviceId },
          data: { status: "Deployed", agentId, serviceId: svc },
        });
        await log("device", ligne.deviceId, "Déployé et associé à la ligne", agentId);
      } else if (!ligne.personalDevice) {
        // La ligne n'a pas de mobile : elle prend celui de l'agent qui n'a pas encore de ligne.
        const libre = await tx.device.findFirst({
          where: { agentId, archived: false, lines: { none: { archived: false } } },
          orderBy: { id: "asc" },
        });
        if (libre) {
          await tx.mobileLine.update({ where: { id: ligneId }, data: { deviceId: libre.id } });
          await tx.device.updateMany({
            where: { id: libre.id, status: "Stock" },
            data: { status: "Deployed" },
          });
          await log(
            "line",
            ligneId,
            `Associée automatiquement au mobile en dotation (IMEI ${libre.imei ?? ""})`,
            agentId,
          );
        }
      }
      await annulerBons(tx, auteur, agentId, "Nouvelle ligne attribuée");
      return { message: "Attribution enregistrée.", categorie: "success" };
    }
    if (materielId) {
      const dispo = await tx.device.findFirst({
        where: { id: materielId, archived: false, agentId: null, status: "Stock" },
      });
      if (!dispo)
        return { message: "Ce matériel n'est plus disponible en stock.", categorie: "danger" };
      await tx.device.update({
        where: { id: materielId },
        data: { status: "Deployed", agentId, serviceId: svc },
      });
      await log("device", materielId, `Matériel affecté à ${await nomAgent(tx, agentId)}`, agentId);
      // Une ligne « en attente de mobile » de l'agent prend ce matériel.
      const enAttente = await tx.mobileLine.findFirst({
        where: {
          agentId,
          archived: false,
          simVierge: false,
          personalDevice: false,
          deviceId: null,
        },
        orderBy: { id: "asc" },
      });
      if (enAttente) {
        await tx.mobileLine.update({ where: { id: enAttente.id }, data: { deviceId: materielId } });
        await log(
          "device",
          materielId,
          `Associé automatiquement à la ligne ${formatPhone(enAttente.phoneNumber)}`,
          agentId,
        );
      }
      await annulerBons(tx, auteur, agentId, "Nouveau matériel affecté");
      return { message: "Attribution enregistrée.", categorie: "success" };
    }
    return { message: "Aucun élément sélectionné.", categorie: "danger" };
  });
}

// ── Pièces jointes ───────────────────────────────────────────
export const TAILLE_MAX_PIECE = 1024 * 1024;
const EXTENSIONS_BLOQUEES = new Set([
  "php",
  "phtml",
  "phar",
  "php3",
  "php4",
  "php5",
  "php7",
  "phps",
  "cgi",
  "pl",
  "py",
  "sh",
  "rb",
  "exe",
  "html",
  "htm",
  "svg",
  "js",
]);

/** Type réel d'après les premiers octets (pas l'extension), comme finfo en PHP. */
export function typeReel(o: Uint8Array, extension: string): string | null {
  const debut = (...sig: number[]) => sig.every((b, i) => o[i] === b);
  if (debut(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (debut(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (debut(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (
    debut(0x52, 0x49, 0x46, 0x46) &&
    o[8] === 0x57 &&
    o[9] === 0x45 &&
    o[10] === 0x42 &&
    o[11] === 0x50
  )
    return "image/webp";
  if (debut(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (debut(0xd0, 0xcf, 0x11, 0xe0)) return "application/msword";
  if (debut(0x50, 0x4b, 0x03, 0x04) && extension === "docx") {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  // Texte : aucun octet nul dans le début du fichier.
  if ((extension === "txt" || extension === "csv") && !o.slice(0, 4096).includes(0)) {
    return extension === "csv" ? "text/csv" : "text/plain";
  }
  return null;
}

export async function ajouterPiece(agentId: number, fichier: File): Promise<Resultat> {
  if (!fichier || fichier.size === 0)
    return { message: "Aucun fichier reçu.", categorie: "danger" };
  if (fichier.size > TAILLE_MAX_PIECE)
    return { message: "Fichier trop volumineux (max 1 Mo).", categorie: "danger" };
  const nomOrigine = path.basename(fichier.name || "document");
  const extension = (nomOrigine.split(".").pop() ?? "").toLowerCase();
  if (EXTENSIONS_BLOQUEES.has(extension))
    return { message: "Extension de fichier non autorisée.", categorie: "danger" };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  if (!typeReel(octets, extension))
    return { message: "Type de fichier non autorisé.", categorie: "danger" };
  const nomSur = nomOrigine.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  // Préfixe aléatoire (non énumérable) ; le fichier n'est servi qu'après contrôle de session.
  const relatif = `${randomBytes(16).toString("hex")}_${nomSur}`;
  const dossier = dossierTeleversements();
  await mkdir(dossier, { recursive: true });
  await writeFile(path.join(dossier, relatif), octets);
  await prisma.attachment.create({
    data: { entityType: "agent", entityId: agentId, fileName: nomSur, filePath: relatif },
  });
  return { message: "Document ajouté.", categorie: "success" };
}
