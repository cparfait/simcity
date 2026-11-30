/**
 * Référentiels et comptes d'administration (port des onglets de `?page=refs` et des
 * entités service / model / operator / plan / billing / admin du traitement POST).
 */
import { fmtEmail, fmtFirstName, fmtLastName } from "@/lib/format";
import { adresseWeb, coche, entierOuNull, motDePasse, texte, texteOuNull } from "@/lib/formulaire";
import { creerCompte, poserMotDePasse } from "@/server/comptes";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";

export const ONGLETS = {
  services: {
    ent: "service",
    libelle: "Services",
    icone: "bi-building",
    ajout: "Ajouter un service",
  },
  modeles: { ent: "model", libelle: "Modèles", icone: "bi-list-ul", ajout: "Ajouter un modèle" },
  forfaits: { ent: "plan", libelle: "Forfaits", icone: "bi-globe2", ajout: "Ajouter un forfait" },
  operateurs: {
    ent: "operator",
    libelle: "Opérateurs",
    icone: "bi-broadcast",
    ajout: "Ajouter un opérateur",
  },
  facturation: {
    ent: "billing",
    libelle: "Facturation",
    icone: "bi-cash-coin",
    ajout: "Ajouter un compte de facturation",
  },
  admins: {
    ent: "admin",
    libelle: "Comptes Admin",
    icone: "bi-shield-lock",
    ajout: "Ajouter un compte admin",
  },
  parametres: { ent: "settings", libelle: "Paramètres", icone: "bi-gear", ajout: "" },
} as const;

export type CleOnglet = keyof typeof ONGLETS;

export function estOnglet(v: string): v is CleOnglet {
  return v in ONGLETS;
}

export const CATEGORIES_MODELE = ["Smartphone", "Tablette", "Borne 4G"];

export type Ligne = Record<string, string | number | boolean | null>;

/** Les lignes d'un onglet, avec les clés de l'application PHP (snake_case). */
export async function lignesOnglet(onglet: CleOnglet): Promise<Ligne[]> {
  switch (onglet) {
    case "services": {
      const rows = await prisma.service.findMany({
        orderBy: { name: "asc" },
        include: {
          _count: {
            select: {
              lines: { where: { archived: false } },
              devices: { where: { archived: false } },
            },
          },
        },
      });
      return rows.map((s) => ({
        id: s.id,
        name: s.name,
        direction: s.direction,
        nb_lines: s._count.lines,
        nb_devices: s._count.devices,
        chef_name: s.chefName,
        chef_email: s.chefEmail,
        dga_name: s.dgaName,
        dga_email: s.dgaEmail,
        notes: s.notes,
      }));
    }
    case "modeles":
      return (await prisma.model.findMany({ orderBy: [{ brand: "asc" }, { name: "asc" }] })).map(
        (m) => ({ id: m.id, brand: m.brand, name: m.name, category: m.category }),
      );
    case "forfaits": {
      const rows = await prisma.planType.findMany({ include: { operator: true } });
      return rows
        .map((p) => ({
          id: p.id,
          operator_name: p.operator?.name ?? "—",
          operator_id: p.operatorId,
          name: p.name,
          data_limit: p.dataLimit,
          notes: p.notes,
        }))
        .sort(
          (a, b) =>
            String(a.operator_name).localeCompare(String(b.operator_name), "fr") ||
            String(a.name ?? "").localeCompare(String(b.name ?? ""), "fr"),
        );
    }
    case "operateurs":
      return (await prisma.operator.findMany({ orderBy: { name: "asc" } })).map((o) => ({
        id: o.id,
        name: o.name,
        website: o.website,
        notes: o.notes,
      }));
    case "facturation":
      return (await prisma.billingAccount.findMany({ orderBy: { name: "asc" } })).map((b) => ({
        id: b.id,
        account_number: b.accountNumber,
        name: b.name,
        notes: b.notes,
      }));
    case "admins":
      return (await prisma.user.findMany({ orderBy: { createdAt: "asc" } })).map((u) => ({
        id: u.id,
        username: u.username,
        active: u.active,
        first_name: u.firstName ?? "",
        last_name: u.lastName ?? "",
        email: u.contactEmail ?? "",
        auth_source: u.authSource,
        is_admin: u.isAdmin,
        signature: u.signatureData ?? "",
        created_at: u.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }),
      }));
    case "parametres":
      return [];
  }
}

export type Resultat = { message: string; categorie: "success" | "danger" | "warning" };

const OK: Resultat = { message: "Opération réussie.", categorie: "success" };
const erreur = (message: string): Resultat => ({ message, categorie: "danger" });

/** Traitement d'un formulaire d'onglet (port du bloc POST `_entity` = service, model…). */
export async function traiterOnglet(
  onglet: CleOnglet,
  form: FormData,
  user: CurrentUser,
): Promise<Resultat> {
  const act = texte(form, "_action");
  const id = entierOuNull(form, "_id");
  if (act !== "add" && !(act === "edit" && id) && onglet !== "admins") {
    return erreur("Action inconnue.");
  }
  switch (onglet) {
    case "services": {
      const data = {
        name: texte(form, "name"),
        direction: texte(form, "direction"),
        notes: texte(form, "notes"),
        chefName: texteOuNull(form, "chef_name"),
        chefEmail: fmtEmail(texteOuNull(form, "chef_email")),
        dgaName: texteOuNull(form, "dga_name"),
        dgaEmail: fmtEmail(texteOuNull(form, "dga_email")),
      };
      if (act === "add") await prisma.service.create({ data });
      else await prisma.service.update({ where: { id: id as number }, data });
      return OK;
    }
    case "modeles": {
      const data = {
        brand: texte(form, "brand"),
        name: texte(form, "name"),
        category: texte(form, "category"),
      };
      if (act === "add") await prisma.model.create({ data });
      else await prisma.model.update({ where: { id: id as number }, data });
      return OK;
    }
    case "forfaits": {
      const data = {
        name: texte(form, "name"),
        dataLimit: texte(form, "data_limit"),
        notes: texte(form, "notes"),
        operatorId: entierOuNull(form, "operator_id"),
      };
      if (act === "add") await prisma.planType.create({ data });
      else await prisma.planType.update({ where: { id: id as number }, data });
      return OK;
    }
    case "operateurs": {
      // Le site nourrit un href (barre latérale) : tout schéma autre que http(s) est refusé.
      const [website, refuse] = adresseWeb(texteOuNull(form, "website"));
      const data = { name: texte(form, "name"), website, notes: texte(form, "notes") };
      if (act === "add") await prisma.operator.create({ data });
      else await prisma.operator.update({ where: { id: id as number }, data });
      return refuse
        ? {
            message:
              "Adresse de site ignorée : seules les adresses http:// et https:// sont acceptées.",
            categorie: "warning",
          }
        : OK;
    }
    case "facturation": {
      const data = {
        accountNumber: texte(form, "account_number"),
        name: texte(form, "name"),
        notes: texte(form, "notes"),
      };
      if (act === "add") await prisma.billingAccount.create({ data });
      else await prisma.billingAccount.update({ where: { id: id as number }, data });
      return OK;
    }
    case "admins":
      return traiterAdmin(act, form, user);
    case "parametres":
      return erreur("Paramètres : écran pas encore porté.");
  }
}

/** Comptes d'administration : mêmes garde-fous que l'application PHP. */
async function traiterAdmin(act: string, form: FormData, user: CurrentUser): Promise<Resultat> {
  const id = texte(form, "_id");
  const estSoi = id === user.id;
  // La gestion d'un compte AUTRE que le sien est réservée aux super-administrateurs ;
  // un admin simple ne peut modifier que son propre profil.
  const autreCompte = !((act === "edit" || act === "signature") && estSoi);
  if (autreCompte && !user.isSuperAdmin)
    return erreur("Action réservée aux super-administrateurs.");

  const cible = act !== "add" && id ? await prisma.user.findUnique({ where: { id } }) : null;
  if (act !== "add" && !cible) return erreur("Compte introuvable.");
  const nbSuper = await prisma.user.count({ where: { isAdmin: true } });
  const nbActifs = await prisma.user.count({ where: { active: true } });
  const isAdminVal = user.isSuperAdmin ? coche(form, "is_admin") : null;
  const auteur = user.username;

  if (act === "add") {
    const username = texte(form, "username");
    if (!username) return erreur("L'identifiant est obligatoire.");
    if (await prisma.user.findUnique({ where: { username } })) {
      return erreur(`L'identifiant « ${username} » est déjà utilisé.`);
    }
    const u = await creerCompte({
      username,
      motDePasse: motDePasse(form),
      firstName: fmtFirstName(texteOuNull(form, "first_name")),
      lastName: fmtLastName(texteOuNull(form, "last_name")),
      contactEmail: fmtEmail(texteOuNull(form, "email")),
      isAdmin: Boolean(isAdminVal),
    });
    await logHistory("admin", 0, `Création de l'administrateur ${u.username}`, auteur);
    return { message: "Compte créé.", categorie: "success" };
  }

  if (!cible) return erreur("Compte introuvable.");

  if (act === "edit") {
    if (cible.isAdmin && isAdminVal === false && nbSuper <= 1) {
      return erreur("Impossible : ce compte est le dernier super-administrateur.");
    }
    const username = texte(form, "username");
    if (!username) return erreur("L'identifiant est obligatoire.");
    const homonyme = await prisma.user.findUnique({ where: { username } });
    if (homonyme && homonyme.id !== cible.id) {
      return erreur(`L'identifiant « ${username} » est déjà utilisé.`);
    }
    const firstName = fmtFirstName(texteOuNull(form, "first_name"));
    const lastName = fmtLastName(texteOuNull(form, "last_name"));
    await prisma.user.update({
      where: { id: cible.id },
      data: {
        username,
        displayUsername: username,
        firstName,
        lastName,
        name: [firstName, lastName].filter(Boolean).join(" ") || username,
        contactEmail: fmtEmail(texteOuNull(form, "email")),
        ...(isAdminVal !== null ? { isAdmin: isAdminVal } : {}),
      },
    });
    // Compte provisionné depuis l'AD : pas de mot de passe local (le champ est ignoré).
    const mdp = motDePasse(form);
    if (mdp && cible.authSource !== "ldap") await poserMotDePasse(cible.id, mdp);
    await logHistory("admin", 0, `Modification du compte administrateur ${username}`, auteur);
    return { message: "Compte mis à jour.", categorie: "success" };
  }

  if (act === "disable") {
    if (estSoi) return erreur("Vous ne pouvez pas désactiver votre propre compte.");
    if (cible.isAdmin && nbSuper <= 1) {
      return erreur("Impossible : ce compte est le dernier super-administrateur.");
    }
    if (nbActifs <= 1) return erreur("Impossible : ce compte est le dernier compte actif.");
    await prisma.user.update({ where: { id: cible.id }, data: { active: false } });
    await prisma.session.deleteMany({ where: { userId: cible.id } });
    await logHistory("admin", 0, `Compte désactivé : ${cible.username}`, auteur);
    return { message: "Compte désactivé.", categorie: "success" };
  }

  if (act === "enable") {
    await prisma.user.update({ where: { id: cible.id }, data: { active: true } });
    await logHistory("admin", 0, `Compte réactivé : ${cible.username}`, auteur);
    return { message: "Compte réactivé.", categorie: "success" };
  }

  if (act === "signature") {
    // Visa DSI dessiné : chacun gère le sien, un super-admin ceux des autres
    // (contrôlé plus haut). Une image PNG en data URL, bornée à 1 Mo.
    if (coche(form, "delete_signature")) {
      await prisma.user.update({ where: { id: cible.id }, data: { signatureData: null } });
      return { message: "Signature supprimée.", categorie: "success" };
    }
    const sig = String(form.get("signature_data") ?? "");
    if (!sig.startsWith("data:image/png;base64,") || sig.length > 1_000_000) {
      return erreur("Signature invalide — dessinez dans le cadre avant d'enregistrer.");
    }
    await prisma.user.update({ where: { id: cible.id }, data: { signatureData: sig } });
    return {
      message:
        "Signature enregistrée — elle sera apposée en visa DSI sur les prochains bons générés par ce compte.",
      categorie: "success",
    };
  }

  if (act === "delete") {
    if (estSoi) return erreur("Vous ne pouvez pas supprimer votre propre compte.");
    if (cible.isAdmin && nbSuper <= 1) {
      return erreur("Impossible : ce compte est le dernier super-administrateur.");
    }
    if (cible.active && nbActifs <= 1) {
      return erreur("Impossible : ce compte est le dernier compte actif.");
    }
    await prisma.user.delete({ where: { id: cible.id } });
    return { message: "Compte supprimé.", categorie: "success" };
  }

  return erreur("Action inconnue.");
}
