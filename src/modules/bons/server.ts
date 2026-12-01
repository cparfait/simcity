/**
 * Bons de remise / restitution (port de bonNumero, bonSnapshotItems, bonItemIds,
 * bonCycleClosed, createBon, des actions `bon` et de la signature publique).
 *
 * Un bon fige le contenu de la dotation au moment de sa génération (`items`, JSON) :
 * il ne change jamais ensuite. La signature d'une remise met les équipements listés en
 * service ; celle d'une restitution les rend au stock.
 */
import { randomBytes } from "node:crypto";
import { annulerBons, estDoublon, journal, type Tx } from "@/modules/parc/commun";
import { boutonMail, gabaritActif, h, rendreGabarit } from "@/server/courriels";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { envoyerMail } from "@/server/mailer";
import { lienSignature } from "@/server/url";

export type MaterielBon = {
  device_id: number;
  imei: string;
  serial_number: string;
  inventory_label: string;
  brand: string;
  name: string;
  category: string;
};
export type LigneBon = {
  line_id: number;
  phone_number: string;
  iccid: string;
  eid: string;
  activation_code: string;
  plan_name: string;
  personal_device: boolean;
  esim: boolean;
};
export type ContenuBon = {
  agent: { name: string; service: string; email: string };
  devices: MaterielBon[];
  lines: LigneBon[];
};

type Bon = NonNullable<Awaited<ReturnType<typeof prisma.bon.findUnique>>>;

const VALIDITE_JOURS = 30;

export function contenu(b: { items: string | null }): ContenuBon | null {
  if (!b.items) return null;
  try {
    return JSON.parse(b.items) as ContenuBon;
  } catch {
    return null;
  }
}

/** pending | signed | cancelled | expired */
export function etat(b: Pick<Bon, "status" | "expiresAt">, maintenant = new Date()): string {
  if (b.status === "pending" && b.expiresAt && b.expiresAt < maintenant) return "expired";
  return b.status;
}

export function signable(b: Pick<Bon, "status" | "expiresAt">): boolean {
  return etat(b) === "pending";
}

/** Photographie la dotation actuelle d'un agent : contenu figé du bon. */
export async function instantane(tx: Tx, agentId: number): Promise<ContenuBon> {
  const agt = await tx.agent.findUnique({ where: { id: agentId }, include: { service: true } });
  const lignes = await tx.mobileLine.findMany({
    where: { agentId, archived: false },
    include: { plan: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  const materiels = await tx.device.findMany({
    where: {
      archived: false,
      OR: [{ agentId }, { lines: { some: { agentId } } }],
    },
    include: { model: true },
    orderBy: { id: "asc" },
  });
  return {
    agent: {
      name: `${agt?.firstName ?? ""} ${agt?.lastName ?? ""}`.trim(),
      service: agt?.service?.name ?? "",
      email: agt?.email ?? "",
    },
    devices: materiels.map((d) => ({
      device_id: d.id,
      imei: d.imei ?? "",
      serial_number: d.serialNumber ?? "",
      inventory_label: d.inventoryLabel ?? "",
      brand: d.model?.brand ?? "",
      name: d.model?.name ?? "",
      category: d.model?.category ?? "",
    })),
    lines: lignes.map((l) => ({
      line_id: l.id,
      phone_number: l.phoneNumber ?? "",
      iccid: l.iccid ?? "",
      eid: l.eid ?? "",
      activation_code: l.activationCode ?? "",
      plan_name: l.plan?.name ?? "",
      personal_device: l.personalDevice,
      esim: l.esim,
    })),
  };
}

/** Identifiants d'équipements d'un bon (« d3 », « l5 »…) ; null sans contenu enregistré. */
export function idsEquipements(c: ContenuBon | null): string[] | null {
  if (!c) return null;
  return [
    ...(c.devices ?? []).map((d) => `d${d.device_id}`),
    ...(c.lines ?? []).map((l) => `l${l.line_id}`),
  ];
}

/** Une remise signée est-elle entièrement restituée (restitutions signées cumulées) ? */
export async function cycleClos(tx: Tx | typeof prisma, remise: Bon): Promise<boolean> {
  const restits = await tx.bon.findMany({
    where: { parentId: remise.id, type: "restitution", status: "signed" },
  });
  if (!restits.length) return false;
  const ids = idsEquipements(contenu(remise));
  if (ids === null) return true;
  const rendus = new Set<string>();
  for (const r of restits) {
    const ri = idsEquipements(contenu(r));
    if (ri === null) return true;
    for (const x of ri) rendus.add(x);
  }
  return ids.every((x) => rendus.has(x));
}

function annee(): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric" }).format(
    new Date(),
  );
}

async function numero(tx: Tx, type: string): Promise<string> {
  const prefixe = `${type === "remise" ? "BR" : "BT"}-${annee()}-`;
  const existants = await tx.bon.findMany({
    where: { numero: { startsWith: prefixe } },
    select: { numero: true },
  });
  const max = existants.reduce(
    (m, b) => Math.max(m, Number.parseInt((b.numero ?? "").slice(prefixe.length), 10) || 0),
    0,
  );
  return `${prefixe}${String(max + 1).padStart(4, "0")}`;
}

/**
 * Crée un bon en attente (lien valable 30 jours). Le visa DSI (signature du compte
 * connecté) est copié dans le bon : il reste immuable si le compte change sa signature.
 */
async function creerBon(
  tx: Tx,
  user: CurrentUser,
  type: "remise" | "restitution",
  agentId: number,
  items: ContenuBon,
  parentId: number | null = null,
): Promise<Bon> {
  const compte = await tx.user.findUnique({
    where: { id: user.id },
    select: { signatureData: true },
  });
  return tx.bon.create({
    data: {
      numero: await numero(tx, type),
      type,
      agentId,
      parentId,
      items: JSON.stringify(items),
      status: "pending",
      token: randomBytes(32).toString("hex"),
      expiresAt: new Date(Date.now() + VALIDITE_JOURS * 86_400_000),
      createdBy: user.username,
      dsiName: user.nomAffiche,
      dsiSignatureData: compte?.signatureData ?? null,
    },
  });
}

/** Deux générations simultanées peuvent viser le même numéro : on réessaie. */
async function avecReessai<T>(fn: () => Promise<T>): Promise<T> {
  for (let essai = 0; ; essai++) {
    try {
      return await fn();
    } catch (e) {
      if (estDoublon(e) && essai < 5) continue;
      throw e;
    }
  }
}

export type Issue = {
  vers: string;
  message?: string;
  categorie?: "success" | "danger" | "warning";
};

function filtrer(items: ContenuBon, materiels: number[], lignes: number[]): ContenuBon {
  return {
    agent: items.agent,
    devices: items.devices.filter((d) => materiels.includes(d.device_id)),
    lines: items.lines.filter((l) => lignes.includes(l.line_id)),
  };
}

const vide = (c: ContenuBon) => !c.devices.length && !c.lines.length;

/** Génère le bon de remise de la dotation (ou d'une sélection d'équipements). */
export async function genererRemise(
  agentId: number,
  selection: { materiels: number[]; lignes: number[] } | null,
  user: CurrentUser,
): Promise<Issue> {
  const fiche = `/utilisateurs/${agentId}`;
  return avecReessai(() =>
    prisma.$transaction(async (tx): Promise<Issue> => {
      const agt = await tx.agent.findUnique({ where: { id: agentId } });
      if (!agt || agt.archived) {
        return {
          vers: "/utilisateurs",
          message: "Agent introuvable ou archivé.",
          categorie: "danger",
        };
      }
      let items = await instantane(tx, agentId);
      if (selection) {
        items = filtrer(items, selection.materiels, selection.lignes);
        if (vide(items)) {
          return {
            vers: fiche,
            message: "Sélectionnez au moins un équipement à remettre.",
            categorie: "danger",
          };
        }
      }
      if (vide(items)) {
        return {
          vers: `/bon?agent_id=${agentId}`,
          message: "Aucun équipement attribué à cet agent — rien à remettre.",
          categorie: "danger",
        };
      }

      // Couverture : un équipement déjà listé, à l'identique, sur une remise SIGNÉE (et non
      // restitué depuis) est exclu. Les bons signés sont rejoués dans l'ordre : une remise
      // couvre l'équipement, une restitution signée lève la couverture.
      const couverture = new Map<string, { json: string; numero: string }>();
      const signes = await tx.bon.findMany({
        where: { agentId, status: "signed" },
        orderBy: [{ signedAt: "asc" }, { id: "asc" }],
      });
      for (const b of signes) {
        const c = contenu(b);
        if (!c) continue;
        const entrees: [string, unknown][] = [
          ...c.devices.map((d) => [`d${d.device_id}`, d] as [string, unknown]),
          ...c.lines.map((l) => [`l${l.line_id}`, l] as [string, unknown]),
        ];
        for (const [cle, it] of entrees) {
          if (b.type === "remise")
            couverture.set(cle, { json: JSON.stringify(it), numero: b.numero ?? "" });
          else couverture.delete(cle);
        }
      }
      // Un contenu qui a changé (nouvelle SIM…) justifie un nouveau bon.
      const couvertsPar = new Set<string>();
      let exclus = 0;
      const garder = <T>(liste: T[], cle: (x: T) => string): T[] =>
        liste.filter((it) => {
          const cv = couverture.get(cle(it));
          if (cv && cv.json === JSON.stringify(it)) {
            exclus++;
            couvertsPar.add(cv.numero);
            return false;
          }
          return true;
        });
      items = {
        agent: items.agent,
        devices: garder(items.devices, (d) => `d${d.device_id}`),
        lines: garder(items.lines, (l) => `l${l.line_id}`),
      };
      if (vide(items)) {
        const dernier = await tx.bon.findFirst({
          where: { agentId, type: "remise", status: "signed" },
          orderBy: [{ signedAt: "desc" }, { id: "desc" }],
        });
        return {
          vers: dernier ? `/bon?bon_id=${dernier.id}` : `/bon?agent_id=${agentId}`,
          message: `Toute la dotation est déjà couverte par le(s) bon(s) signé(s) ${[...couvertsPar].join(", ")} — aucun nouveau bon nécessaire.`,
          categorie: "success",
        };
      }
      const message =
        exclus > 0
          ? `${exclus} équipement(s) déjà couvert(s) par un bon signé (${[...couvertsPar].join(", ")}) — le nouveau bon ne liste que le reste.`
          : undefined;

      // Un bon en attente identique à la dotation est réutilisé.
      const json = JSON.stringify(items);
      const enAttente = await tx.bon.findFirst({
        where: {
          agentId,
          type: "remise",
          status: "pending",
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (enAttente && enAttente.items === json) {
        return {
          vers: `/bon?bon_id=${enAttente.id}`,
          message,
          categorie: message ? "success" : undefined,
        };
      }
      await annulerBons(tx, user.username, agentId, "Nouveau bon de remise généré");
      const bon = await creerBon(tx, user, "remise", agentId, items);
      await journal(tx, user.username)(
        "agent",
        agentId,
        `📄 Bon de remise ${bon.numero} généré`,
        agentId,
      );
      return { vers: `/bon?bon_id=${bon.id}`, message, categorie: message ? "success" : undefined };
    }),
  );
}

/** Génère le bon de restitution (tout ou sélection), lié à la dernière remise signée. */
export async function genererRestitution(
  agentId: number,
  selection: { materiels: number[]; lignes: number[] } | "tout",
  user: CurrentUser,
): Promise<Issue> {
  const fiche = `/utilisateurs/${agentId}`;
  return avecReessai(() =>
    prisma.$transaction(async (tx): Promise<Issue> => {
      const parent = await tx.bon.findFirst({
        where: { agentId, type: "remise", status: "signed" },
        orderBy: [{ signedAt: "desc" }, { id: "desc" }],
      });
      if (!parent) {
        return {
          vers: fiche,
          message: "Impossible : aucun bon de remise signé pour cet agent.",
          categorie: "danger",
        };
      }
      if (await cycleClos(tx, parent)) {
        return {
          vers: fiche,
          message: `Impossible : le bon de remise ${parent.numero} est déjà entièrement restitué. Générez et faites signer un bon de remise pour la dotation actuelle avant de créer une restitution.`,
          categorie: "danger",
        };
      }
      const complet = await instantane(tx, agentId);
      const items =
        selection === "tout" ? complet : filtrer(complet, selection.materiels, selection.lignes);
      if (vide(items)) {
        return {
          vers: fiche,
          message: "Sélectionnez au moins un équipement à restituer.",
          categorie: "danger",
        };
      }
      // Une restitution en attente est remplacée par celle-ci.
      await tx.bon.updateMany({
        where: { agentId, type: "restitution", status: "pending" },
        data: { status: "cancelled", cancelReason: "Remplacé par un nouveau bon de restitution" },
      });
      const bon = await creerBon(tx, user, "restitution", agentId, items, parent.id);
      await journal(tx, user.username)(
        "agent",
        agentId,
        `📤 Bon de restitution ${bon.numero} généré (${items.devices.length} matériel(s), ${items.lines.length} ligne(s))`,
        agentId,
      );
      return { vers: `/bon?bon_id=${bon.id}` };
    }),
  );
}

export async function annulerEnAttente(agentId: number, user: CurrentUser): Promise<Issue> {
  await prisma.$transaction((tx) =>
    annulerBons(tx, user.username, agentId, "Annulation manuelle par l'administrateur"),
  );
  return {
    vers: `/utilisateurs/${agentId}`,
    message: "Bons en attente annulés. Générez un nouveau bon si nécessaire.",
    categorie: "success",
  };
}

/** Envoi du lien de signature à l'agent par e-mail. */
export async function envoyerLien(bonId: number, user: CurrentUser): Promise<Issue> {
  const vers = `/bon?bon_id=${bonId}`;
  const b = await prisma.bon.findUnique({ where: { id: bonId }, include: { agent: true } });
  if (!b) return { vers: "/bons", message: "Bon introuvable.", categorie: "danger" };
  if (!signable(b)) {
    return {
      vers,
      message: "Ce bon n'est plus signable (signé, annulé ou expiré) — rien à envoyer.",
      categorie: "danger",
    };
  }
  if (!b.agent.email) {
    return {
      vers,
      message: "Cet agent n'a pas d'adresse e-mail. Renseignez-la dans sa fiche.",
      categorie: "danger",
    };
  }
  if (!(await gabaritActif("bon"))) {
    return {
      vers,
      message:
        "L'envoi des e-mails « Signature d'un bon » est désactivé (Paramètres → Envoi d'e-mails).",
      categorie: "danger",
    };
  }
  const url = await lienSignature(b.token ?? "");
  const expiration = b.expiresAt
    ? `<p style="font-size:13px;color:#666;">Ce lien est valable jusqu'au <strong>${b.expiresAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</strong>.</p>`
    : "";
  const [sujet, html] = await rendreGabarit("bon", {
    prenom: h(b.agent.firstName),
    type_bon: b.type === "remise" ? "remise" : "restitution",
    numero: h(b.numero),
    bouton: (c) => boutonMail(url, "Signer le bon", c),
    lien: h(url),
    expiration,
  });
  const res = await envoyerMail(b.agent.email, sujet, html);
  if (res !== true) return { vers, message: `Échec de l'envoi : ${res}`, categorie: "danger" };
  await prisma.historyLog.create({
    data: {
      entityType: "agent",
      entityId: b.agentId,
      agentId: b.agentId,
      actionDesc: `📧 Lien de signature du bon ${b.numero} envoyé à ${b.agent.email}`,
      author: user.username,
    },
  });
  return { vers, message: `Lien de signature envoyé à ${b.agent.email}.`, categorie: "success" };
}

/**
 * Signature publique d'un bon. Le bon est verrouillé et revérifié dans la transaction :
 * il ne peut être signé qu'une fois. Retourne true si la signature vient d'aboutir.
 */
export async function signer(
  jeton: string,
  nom: string,
  signature: string,
  ip: string,
): Promise<boolean> {
  if (!signature.startsWith("data:image/png;base64,") || signature.length > 2_000_000) return false;
  return prisma.$transaction(async (tx) => {
    const verrou = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM bons WHERE token = ${jeton} AND status = 'pending'
        AND (expires_at IS NULL OR expires_at >= now()) FOR UPDATE`;
    if (!verrou.length) return false;
    const bon = await tx.bon.update({
      where: { id: verrou[0].id },
      data: {
        status: "signed",
        signedAt: new Date(),
        signerName: nom,
        signatureData: signature,
        ip,
      },
    });
    const agentId = bon.agentId;
    const items = contenu(bon);
    const log = journal(tx, "Système");
    await log(
      "agent",
      agentId,
      `✍️ Bon de ${bon.type} ${bon.numero} signé électroniquement par ${nom}`,
      agentId,
    );

    if (bon.type === "remise") {
      // Mise en service des équipements listés sur le bon (le téléphone lié seulement
      // par la ligne compte aussi).
      for (const it of items?.devices ?? []) {
        const { count } = await tx.device.updateMany({
          where: {
            id: it.device_id,
            archived: false,
            status: { not: "Deployed" },
            OR: [{ agentId }, { agentId: null, lines: { some: { agentId, archived: false } } }],
          },
          data: { status: "Deployed", agentId },
        });
        if (count)
          await log(
            "device",
            it.device_id,
            `✅ Matériel mis en service — bon ${bon.numero} signé par ${nom}`,
            agentId,
          );
      }
      for (const it of items?.lines ?? []) {
        const { count } = await tx.mobileLine.updateMany({
          where: {
            id: it.line_id,
            agentId,
            archived: false,
            simVierge: false,
            status: { not: "Active" },
          },
          data: { status: "Active" },
        });
        if (count)
          await log(
            "line",
            it.line_id,
            `✅ Ligne activée — bon ${bon.numero} signé par ${nom}`,
            agentId,
          );
      }
      // Demande de téléphone liée : la signature de la remise la clôt (« livrée »).
      await tx.request.updateMany({
        where: { bonId: bon.id, status: "validee" },
        data: { status: "livree", deliveredAt: new Date() },
      });
    } else {
      // Restitution : retour en stock des seuls équipements du bon.
      for (const it of items?.devices ?? []) {
        const { count } = await tx.device.updateMany({
          where: {
            id: it.device_id,
            archived: false,
            OR: [{ agentId }, { lines: { some: { agentId, archived: false } } }],
          },
          data: { status: "Stock", agentId: null, serviceId: null },
        });
        if (!count) continue;
        await log(
          "device",
          it.device_id,
          `📦 Retour en stock — bon ${bon.numero} signé par ${nom}`,
          agentId,
        );
        const liees = await tx.mobileLine.findMany({
          where: { deviceId: it.device_id, archived: false },
          select: { id: true },
        });
        for (const l of liees) {
          await tx.mobileLine.update({ where: { id: l.id }, data: { deviceId: null } });
          await log(
            "line",
            l.id,
            `Téléphone dissocié — restitué via le bon ${bon.numero}`,
            agentId,
          );
        }
      }
      for (const it of items?.lines ?? []) {
        const { count } = await tx.mobileLine.updateMany({
          where: { id: it.line_id, agentId, archived: false },
          data: { agentId: null, serviceId: null, deviceId: null, status: "Stock" },
        });
        if (count)
          await log(
            "line",
            it.line_id,
            `📦 SIM remise en stock — bon ${bon.numero} signé par ${nom}`,
            agentId,
          );
      }
    }
    return true;
  });
}

/** Libellé d'état affiché à la place du QR code (bonStatusLabel). */
export function libelleEtat(b: Bon): string {
  const e = etat(b);
  if (e === "signed" && b.signedAt) {
    return `✅ Signé le ${b.signedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
  }
  if (e === "cancelled") return "🚫 Annulé";
  if (e === "expired") return "⏰ Lien de signature expiré";
  return "⏳ En attente de signature";
}
