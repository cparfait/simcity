import { headers } from "next/headers";
import { ContenuFiche } from "@/components/fiche-agent";
import { readFlashes } from "@/server/flash";
import { idDeRoute, requireUser } from "@/server/guards";
import { csrfToken } from "@/server/http";

export const metadata = { title: "Fiche utilisateur – SimCity" };

/**
 * GET /fiche/<id> : la fiche sans la coque, chargée dans la fenêtre « Fiche Utilisateur »
 * des listes (cadre intégré). Ses formulaires reviennent ici : la fenêtre reste ouverte.
 */
export default async function FicheCadre({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = idDeRoute((await params).id);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const [csrf, flashes] = await Promise.all([csrfToken(), readFlashes()]);
  return (
    <div className="cadre-fiche" data-csrf={csrf}>
      {flashes.length ? (
        <div className="flashes flashes-cadre">
          {flashes.map(([c, m], i) => (
            <div key={i} className={`flash flash-${c}`}>
              <div>{m}</div>
            </div>
          ))}
          <script src="/js/flash-clear.js" nonce={nonce} />
        </div>
      ) : null}
      <ContenuFiche id={id} csrf={csrf} cadre />
      <script src="/js/simcity.js" nonce={nonce} />
      <script src="/js/bon.js" nonce={nonce} />
    </div>
  );
}
