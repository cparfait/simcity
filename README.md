# SimCity (Next.js)

Gestion du parc mobile de la DSI : lignes, cartes SIM, terminaux, agents et attributions,
bons de remise / restitution signés électroniquement, demandes de téléphone, contrôle des
factures opérateur.

Portage de l'application PHP SimCity sur la pile de sentinelle-next : Next.js 16, React 19,
TypeScript, Prisma 7, PostgreSQL 18, Better Auth. **Portage en cours** : l'avancement est
suivi dans [docs/PORTAGE.md](docs/PORTAGE.md).

## Développement

```powershell
pnpm install
Copy-Item .env.example .env   # puis renseigner DATABASE_URL, BETTER_AUTH_SECRET, CRON_SECRET
pnpm db:migrate
pnpm dev
```

Au premier démarrage, le compte `admin` est créé : son mot de passe est celui de
`ADMIN_INITIAL_PASSWORD`, ou un mot de passe aléatoire affiché une fois dans le journal.

## Production (Docker)

```powershell
docker compose up -d --build
```

- `app` : l'application (HTTP sur 127.0.0.1:3000, à placer derrière un proxy TLS).
  Les migrations sont appliquées au démarrage.
- `db` : PostgreSQL 18 (volume `pgdata18`).
- `cron` : tâches planifiées, une ligne par tâche dans [cron/crontab](cron/crontab) :
  sauvegarde à 2 h (base + fichiers téléversés, rotation), relance des valideurs à 8 h
  les jours ouvrés. Lancer une tâche à la main : `docker compose exec cron run-task sauvegarde`.
  Chaque exécution est inscrite dans la table `cron_runs` et dans `docker compose logs cron`.

Le reverse proxy ne doit pas exposer `/api/cron/`. Volumes à sauvegarder sur l'hôte :
`./uploads` (fichiers téléversés) et `./backups` (copies produites par la tâche de sauvegarde).

Supervision : `GET /health` répond 200 si l'application, la base et la dernière sauvegarde
(moins de 26 h) sont en ordre, 503 sinon.

### Déploiement avec Portainer

[portainer-stack.yml](portainer-stack.yml) reprend les conventions de l'ancienne stack PHP :
images construites sur l'hôte (`pull_policy: never`), dossiers sous
`/home/sysadmin/docker/simcity-next`, réseau externe `containers-lan` pour le reverse proxy,
CA interne montée dans `/certs`. Les secrets (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`,
`CRON_SECRET`, `APP_URL`…) se saisissent dans les variables d'environnement de la stack, jamais
dans le fichier. Étapes détaillées en tête du fichier. Les conteneurs (`simcity_next_*`) et les
dossiers sont distincts de ceux de l'application PHP : les deux peuvent tourner côte à côte
pendant la recette.

### Correctifs de sécurité des images

La détection des vulnérabilités relève de Cyberwatch : aucune reconstruction automatique.
Quand une alerte porte sur les images (Alpine, Node, OpenSSL, poppler, client PostgreSQL…),
reconstruire sans cache, en re-tirant les images de base, puis recréer les conteneurs :

```powershell
docker compose build --pull --no-cache
```

(Portainer : `docker build --pull --no-cache -t simcity-next:local .` et
`docker build --pull --no-cache -t simcity-next-cron:local cron`, puis « Update the stack » sans
« Re-pull image ».)

```powershell
docker compose pull db
```

```powershell
docker compose up -d
```

Les Dockerfiles exécutent `apk upgrade` : la reconstruction embarque les derniers correctifs
Alpine même si l'image de base n'a pas encore été republiée. Une construction en échec ne
touche pas aux conteneurs en service. La CI construit aussi les images chaque lundi : un
build qui casse est ainsi repéré avant d'en avoir besoin.
