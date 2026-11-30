import { ContenuFiche } from "@/components/fiche-agent";
import { idDeRoute } from "@/server/guards";
import { contextePage } from "@/server/page";

export const metadata = { title: "Fiche utilisateur – SimCity" };

/** GET /utilisateurs/<id> : fiche d'un agent en page entière (lien direct, favori). */
export default async function FicheAgent({ params }: { params: Promise<{ id: string }> }) {
  const id = idDeRoute((await params).id);
  const { csrf, nonce } = await contextePage();
  return (
    <>
      <ContenuFiche id={id} csrf={csrf} cadre={false} />
      <script src="/js/bon.js" nonce={nonce} />
    </>
  );
}
