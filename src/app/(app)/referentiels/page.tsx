import { redirect } from "next/navigation";

/** « Référentiels et Paramètres » s'ouvre sur l'onglet Services, comme le menu de SimCity. */
export default function Referentiels() {
  redirect("/referentiels/services");
}
