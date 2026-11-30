# CLAUDE.md

« simcity-next » : portage de l'application PHP « SimCity » (`../simcity`, gestion du parc
mobile de la DSI) vers Next.js 16 + PostgreSQL, sur le socle technique de « sentinelle-next ».
L'inventaire du portage et sa liste de contrôle vivent dans `docs/PORTAGE.md`.

## Commandes

```powershell
pnpm dev                 # serveur de développement (port 3000)
pnpm lint ; pnpm typecheck ; pnpm test
pnpm build
pnpm db:migrate          # migrations Prisma (dev)
pnpm db:init             # réglages par défaut + compte admin (aussi fait au démarrage du serveur)
```

## Conventions

- UI et messages en français. Mêmes écrans, mêmes options, mêmes règles que l'application PHP
  (portage à l'identique, cf. docs/PORTAGE.md § 0). Apparence : `public/css/simcity.css`,
  extraite telle quelle d'`index.php` ; les ajouts vont dans sa section « Ajouts simcity-next ».
- Pas de JavaScript en ligne ni d'attribut `onclick` (CSP par nonce) : délégation par
  `data-action` dans `public/js/*.js`, scripts posés avec le nonce de la page.
- Toute écriture passe par une route POST (`src/app/envoi/...`, réécriture du proxy) ou une
  Server Action : session requise (`requireUser`), et `requireSuperAdmin` pour API chatIA,
  Maintenance et comptes admin (`src/server/guards.ts`).
- Réglages : table `settings` via `src/server/config-store.ts`. Une variable LDAP_* / MAIL_*
  prime et verrouille le champ ; les secrets sont chiffrés en base.
- Schéma : `prisma/schema.prisma` garde les noms de tables et de colonnes de SimCity
  (`@@map` / `@map`). Toute évolution passe par une migration Prisma.
- Tâches planifiées : UNE ligne par tâche dans `cron/crontab`, qui appelle
  `POST /api/cron/<tâche>` ; l'horaire ne vit que là. Une tâche s'ajoute dans
  `src/server/taches.ts` (journal `cron_runs`, une seule exécution en cours à la fois).
  Jamais de traitement déclenché par la visite d'une page.
- Normalisation à l'écriture : `fmtLastName` / `fmtFirstName` / `fmtEmail` / `phoneCanon`
  (`src/lib/format.ts`).
- Compte admin initial : mot de passe aléatoire affiché une fois dans le journal, jamais de
  mot de passe par défaut.
