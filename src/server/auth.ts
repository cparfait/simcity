import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import {
  ATTRIBUTS_COOKIE,
  alerteCookiesNonSecurises,
  cookiesSecurises,
} from "@/server/cookie-policy";
import { prisma } from "@/server/db";
import { consumeLdapToken } from "@/server/ldap-token";
import { hashPassword, LDAP_TOKEN_PREFIX, verifyPassword } from "@/server/password";

/**
 * Configuration Better Auth de SimCity (socle de sentinelle-next).
 *
 * - connexion par IDENTIFIANT (plugin `username`), jamais par adresse ;
 * - mots de passe : scrypt Better Auth, ou bcrypt de PHP (cf. server/password.ts) ;
 * - comptes Active Directory : la connexion passe par un jeton interne posé après
 *   le bind LDAP (cf. server/ldap-token.ts), Better Auth ouvrant ensuite la session ;
 * - pas de second facteur : SimCity n'en avait pas.
 * - durée de session = SESSION_LIFETIME_MINUTES (inactivité), 60 min comme en PHP.
 */

export const SESSION_LIFETIME_MINUTES =
  Number.parseInt(process.env.SESSION_LIFETIME_MINUTES ?? "60", 10) || 60;

if (alerteCookiesNonSecurises()) {
  console.warn(
    "[auth] ⚠️ ALLOW_INSECURE_COOKIES=true : le cookie de session part SANS l'attribut " +
      "Secure. À réserver à un accès en HTTP sur réseau de confiance.",
  );
}

export const auth = betterAuth({
  appName: "SimCity",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,

  trustedOrigins: (request?: Request) => {
    const list = (process.env.TRUSTED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (process.env.NODE_ENV === "development") {
      const origin = request?.headers.get("origin");
      if (origin && !list.includes(origin)) list.push(origin);
    }
    return list;
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    // La longueur minimale est appliquée par les écrans de l'application.
    minPasswordLength: 1,
    password: {
      hash: hashPassword,
      verify: async ({ hash, password }) => {
        if (password.startsWith(LDAP_TOKEN_PREFIX)) {
          // Jeton LDAP : il désigne l'utilisateur dont le hachage est examiné.
          const account = await prisma.authAccount.findFirst({
            where: { password: hash, providerId: "credential" },
            select: { userId: true },
          });
          return account ? consumeLdapToken(password, account.userId) : false;
        }
        return verifyPassword(hash, password);
      },
    },
  },

  session: {
    expiresIn: SESSION_LIFETIME_MINUTES * 60,
    updateAge: 60,
    freshAge: 15 * 60,
  },

  advanced: {
    useSecureCookies: cookiesSecurises(),
    defaultCookieAttributes: ATTRIBUTS_COOKIE,
  },

  // Quota par IP sur /api/auth/* (en base : survit aux redémarrages). Le blocage
  // métier (5 échecs / 15 min) est fait par server/connexion.ts.
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "authRateLimit",
    window: 60,
    max: 200,
    customRules: {
      "/sign-in/username": { window: 60, max: 20 },
    },
  },

  user: {
    modelName: "user",
    additionalFields: {
      isAdmin: { type: "boolean", required: false, defaultValue: false, input: false },
      active: { type: "boolean", required: false, defaultValue: true, input: false },
      authSource: { type: "string", required: false, defaultValue: "local", input: false },
    },
  },
  account: {
    modelName: "authAccount",
  },

  plugins: [
    username({
      minUsernameLength: 1,
      maxUsernameLength: 50,
      // Identifiants libres (« d.leger », « svc_simcity ») : ni normalisés ni filtrés.
      usernameNormalization: false,
      usernameValidator: () => true,
    }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
