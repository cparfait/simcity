import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Indispensable pour l'image Docker minimale (cf. Dockerfile)
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Driver Postgres de Prisma 7 (pg : require dynamique) et client LDAP gardés hors
  // bundle serveur.
  serverExternalPackages: ["@prisma/adapter-pg", "pg", "ldapts"],
  // Ce que le traçage du build standalone ne doit JAMAIS embarquer : fichiers .env,
  // sauvegardes, fichiers téléversés, sources des scripts, docs.
  outputFileTracingExcludes: {
    "*": [
      "./backups/**",
      "./uploads/**",
      "./docs/**",
      "./.env",
      "./.env*",
      "./scripts/**",
      "./*.tsbuildinfo",
      "./**/*.test.ts",
    ],
  },
  devIndicators: {
    position: "bottom-right",
  },
  // En-têtes de sécurité posés PAR L'APP (ceux du htaccess de l'application PHP, plus
  // Permissions-Policy). HSTS est l'affaire du reverse proxy TLS.
  // La CSP porte un nonce par réponse et se construit dans le middleware (src/proxy.ts).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // SAMEORIGIN (et non DENY) : la fiche agent s'affiche dans un cadre de l'application.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      // APP_DOMAIN peut lister plusieurs origines séparées par des virgules.
      allowedOrigins: process.env.APP_DOMAIN
        ? process.env.APP_DOMAIN.split(",")
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined,
      // Dépôt groupé de factures PDF : même plafond que post_max_size de l'image PHP.
      bodySizeLimit: "64mb",
    },
  },
};

export default nextConfig;
