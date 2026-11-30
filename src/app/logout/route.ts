import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { redirection } from "@/server/http";

/** GET /logout */
export async function GET() {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // session déjà close
  }
  return redirection("/login");
}
