/**
 * Ajout rapide (+) depuis un formulaire (port de `ajax_quickadd`) : crée l'entité
 * liée sans quitter le formulaire, avec les mêmes champs que le référentiel complet.
 */
import { fmtEmail, fmtFirstName, fmtLastName } from "@/lib/format";
import { adresseWeb, sansBalises } from "@/lib/formulaire";
import { prisma } from "@/server/db";
import { logHistory } from "@/server/historique";

export type ReponseAjout = { ok: true; id: number; label: string } | { ok: false; error: string };

function entier(v: string): number | null {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function ajoutRapide(
  corps: Record<string, unknown>,
  auteur: string,
): Promise<ReponseAjout> {
  const g = (k: string) =>
    sansBalises(typeof corps[k] === "string" ? (corps[k] as string) : "").trim();
  const ent = g("_entity");
  let id: number;
  let label: string;
  switch (ent) {
    case "service": {
      if (!g("name")) return { ok: false, error: "Le nom du service est obligatoire." };
      id = (
        await prisma.service.create({
          data: {
            name: g("name"),
            direction: g("direction"),
            notes: g("notes"),
            chefName: g("chef_name") || null,
            chefEmail: fmtEmail(g("chef_email")),
            dgaName: g("dga_name") || null,
            dgaEmail: fmtEmail(g("dga_email")),
          },
        })
      ).id;
      label = g("name");
      break;
    }
    case "model": {
      if (!g("brand") || !g("name"))
        return { ok: false, error: "Marque et modèle sont obligatoires." };
      id = (
        await prisma.model.create({
          data: { brand: g("brand"), name: g("name"), category: g("category") || "Smartphone" },
        })
      ).id;
      label = `${g("brand")} ${g("name")}`;
      break;
    }
    case "agent": {
      if (!g("last_name")) return { ok: false, error: "Le nom est obligatoire." };
      const fn = fmtFirstName(g("first_name"));
      const ln = fmtLastName(g("last_name"));
      id = (
        await prisma.agent.create({
          data: {
            firstName: fn,
            lastName: ln,
            fonction: g("fonction") || null,
            email: fmtEmail(g("email")),
            serviceId: entier(g("service_id")),
          },
        })
      ).id;
      label = `${ln ?? ""} ${fn ?? ""}`.trim();
      break;
    }
    case "plan": {
      if (!g("name")) return { ok: false, error: "Le nom du forfait est obligatoire." };
      id = (
        await prisma.planType.create({
          data: {
            name: g("name"),
            dataLimit: g("data_limit"),
            notes: g("notes"),
            operatorId: entier(g("operator_id")),
          },
        })
      ).id;
      label = g("name");
      break;
    }
    case "billing": {
      if (!g("account_number")) return { ok: false, error: "Le numéro de compte est obligatoire." };
      id = (
        await prisma.billingAccount.create({
          data: { accountNumber: g("account_number"), name: g("name"), notes: g("notes") },
        })
      ).id;
      label = `${g("account_number")} ${g("name") ? `— ${g("name")}` : ""}`.trim();
      break;
    }
    case "operator": {
      if (!g("name")) return { ok: false, error: "Le nom de l'opérateur est obligatoire." };
      // Même contrôle que le référentiel : l'adresse finit dans un href (barre latérale).
      // L'application PHP ne le faisait pas ici.
      const [website, refuse] = adresseWeb(g("website"));
      if (refuse) {
        return { ok: false, error: "Seules les adresses http:// et https:// sont acceptées." };
      }
      id = (await prisma.operator.create({ data: { name: g("name"), website, notes: g("notes") } }))
        .id;
      label = g("name");
      break;
    }
    default:
      return { ok: false, error: "Type non pris en charge." };
  }
  await logHistory(ent, id, `Ajout rapide depuis un formulaire : ${label}`, auteur);
  return { ok: true, id, label };
}
