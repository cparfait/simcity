import { ContenuFiche } from "@/components/fiche-agent";
import { ScriptsApres } from "@/components/scripts-apres";
import { idDeRoute } from "@/server/guards";
import { contextePage } from "@/server/page";

export const metadata = { title: "Fiche utilisateur – SimCity" };

/** GET /utilisateurs/<id> : fiche d'un agent en page entière (lien direct, favori). */
export default async function FicheAgent({ params }: { params: Promise<{ id: string }> }) {
  const id = idDeRoute((await params).id);
  const { csrf } = await contextePage();
  return (
    <>
      <ContenuFiche id={id} csrf={csrf} cadre={false} />
      <ScriptsApres srcs={["/js/bon.js"]} />
    </>
  );
}
