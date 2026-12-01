import { ContenuFiche } from "@/components/fiche-agent";
import { ScriptsApres } from "@/components/scripts-apres";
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
          <ScriptsApres srcs={["/js/flash-clear.js"]} />
        </div>
      ) : null}
      <ContenuFiche id={id} csrf={csrf} cadre />
      <ScriptsApres srcs={["/js/simcity.js"]} />
      <ScriptsApres srcs={["/js/bon.js"]} />
    </div>
  );
}
