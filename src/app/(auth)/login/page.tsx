import { redirect } from "next/navigation";
import { ScriptsApres } from "@/components/scripts-apres";
import { fondConnexion } from "@/lib/theming";
import { getSetting } from "@/server/config-store";
import { getCurrentUser } from "@/server/guards";
import { contexteAnonyme } from "@/server/page";

export const metadata = { title: "Connexion – SimCity" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getCurrentUser()) redirect("/");
  const { csrf, flashes } = await contexteAnonyme();
  const next = (await searchParams).next ?? "";
  const fond = fondConnexion(await getSetting("ui_primary_color", ""));
  return (
    <>
      <link href="/css/connexion.css" rel="stylesheet" />
      <div className="connexion" style={{ background: fond }}>
        <div className="login-box">
          <img src="/logo.svg" alt="SimCity" className="login-logo" />
          <h2>SimCity</h2>
          <p className="login-tagline">Gestion du Parc Mobile — DSI</p>
          {flashes.map(([categorie, message], i) => (
            <div key={i} className={categorie === "danger" ? "login-erreur" : "login-info"}>
              {message}
            </div>
          ))}
          {flashes.length ? <ScriptsApres srcs={["/js/flash-clear.js"]} /> : null}
          <form
            method="POST"
            action={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
            autoComplete="off"
          >
            <input type="hidden" name="csrf_token" value={csrf} />
            <div className="login-champ">
              <label htmlFor="login-username">Nom d'utilisateur</label>
              <input
                type="text"
                id="login-username"
                name="username"
                required
                autoFocus
                autoComplete="username"
              />
            </div>
            <div>
              <label htmlFor="login-password">Mot de passe</label>
              <input
                type="password"
                id="login-password"
                name="password"
                required
                autoComplete="current-password"
              />
            </div>
            <button type="submit">Se connecter</button>
          </form>
        </div>
      </div>
    </>
  );
}
