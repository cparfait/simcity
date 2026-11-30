import { notFound } from "next/navigation";
import { APorter } from "@/components/a-porter";
import { entreeActive } from "@/lib/navigation";

/** Les rubriques du menu pas encore portées : un écran d'attente plutôt qu'une 404. */
export default async function Module({ params }: { params: Promise<{ module: string[] }> }) {
  const { module } = await params;
  const entree = entreeActive(`/${module.join("/")}`);
  if (!entree || entree.href === "/") notFound();
  return <APorter titre={entree.titre} />;
}
