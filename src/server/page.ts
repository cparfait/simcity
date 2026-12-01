/**
 * Le contexte d'une page : utilisateur, messages flash, jeton CSRF, nonce CSP,
 * chemin courant.
 */
import { headers } from "next/headers";
import { cache } from "react";
import { type Flash, readFlashes } from "@/server/flash";
import { type CurrentUser, requireUser } from "@/server/guards";
import { csrfToken } from "@/server/http";

export type Page = {
  user: CurrentUser;
  flashes: Flash[];
  csrf: string;
  nonce: string | undefined;
  pathname: string;
  search: URLSearchParams;
};

export const contextePage = cache(async (): Promise<Page> => {
  const user = await requireUser();
  const h = await headers();
  const [flashes, csrf] = await Promise.all([readFlashes(), csrfToken()]);
  return {
    user,
    flashes,
    csrf,
    nonce: h.get("x-nonce") ?? undefined,
    pathname: h.get("x-pathname") ?? "/",
    search: new URLSearchParams(h.get("x-search") ?? ""),
  };
});

/** Le nonce, le jeton CSRF et les messages d'une page sans session (connexion). */
export async function contexteAnonyme(): Promise<{
  nonce: string | undefined;
  csrf: string;
  flashes: Flash[];
}> {
  const h = await headers();
  const [csrf, flashes] = await Promise.all([csrfToken(), readFlashes()]);
  return { nonce: h.get("x-nonce") ?? undefined, csrf, flashes };
}
