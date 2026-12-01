# SimCity

Gestion du parc mobile de la DSI : lignes, cartes SIM, terminaux, agents et attributions,
bons de remise / restitution signés électroniquement, demandes de téléphone avec circuit de
validation, contrôle des factures opérateur.

Next.js 16, React 19, TypeScript, Prisma 7, PostgreSQL 18, Better Auth. C'est le portage à
l'identique de l'application PHP d'origine : mêmes écrans, mêmes options, mêmes règles
(inventaire et écarts assumés dans [docs/PORTAGE.md](docs/PORTAGE.md)). La version PHP est
conservée dans la branche `archive/php` et l'étiquette `php-final`.

## Fonctions

| Module                     | Contenu                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Tableau de bord            | Indicateurs, alertes de stock, graphiques                                                 |
| Parc                       | Lignes, SIM, terminaux, attributions, changement de SIM, historique                       |
| Agents                     | Fiches, équipements détenus, recherche annuaire (AD)                                      |
| Bons                       | Remise / restitution, signature à l'écran, PDF                                            |
| Demandes                   | Formulaire public `/demande`, validation par lien (`/valider/…`), suivi, relances         |
| Facturation                | Import des PDF SFR, tableau de bord, consommations, alertes, rapprochement avec le parc   |
| Référentiels et paramètres | Modèles, forfaits, services, LDAP, SMTP, logo, comptes                                    |
| Maintenance                | Sauvegardes et restauration, import état de parc SFR / CSV, cohérence des fichiers, purge |
| API chatIA                 | Lecture seule, clé Bearer, filtrage IP (super-admin)                                      |

## Développement

```powershell
pnpm install
```

```powershell
Copy-Item .env.example .env
```

Renseigner au moins `DATABASE_URL`, `BETTER_AUTH_SECRET` et `CRON_SECRET`, puis :

```powershell
pnpm db:migrate
```

```powershell
pnpm dev
```

Au premier démarrage, le compte `admin` est créé avec le mot de passe
`ADMIN_INITIAL_PASSWORD`, ou un mot de passe aléatoire affiché une fois dans le journal.

Contrôles : `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. L'analyse des
factures appelle `pdftotext` (poppler) : il doit être dans le `PATH`, ou désigné par
`SIMCITY_PDFTOTEXT`.

## Production avec Portainer

[portainer-stack.yml](portainer-stack.yml) suit la convention des autres piles du serveur :

- `/home/sysadmin/docker/simcity/app` : clone du dépôt, les images se construisent depuis là ;
- `/home/sysadmin/docker/simcity/data` : `uploads`, `backups`, `db` ;
- images locales `simcity:local` et `simcity-cron:local` (`pull_policy: never`) ;
- réseau externe `containers-lan` : Nginx Proxy Manager joint l'application par
  `http://simcity:3000`, aucun port publié ; la base reste sur le réseau interne de la pile ;
- CA interne montée en lecture seule dans `/certs` (LDAPS).

### Premier déploiement

Sur le serveur :

```bash
git clone https://github.com/cparfait/simcity.git /home/sysadmin/docker/simcity/app
mkdir -p /home/sysadmin/docker/simcity/data/{uploads,backups,db}
chown -R 10001:10001 /home/sysadmin/docker/simcity/data/{uploads,backups}
cd /home/sysadmin/docker/simcity/app
docker build -t simcity:local .
docker build -t simcity-cron:local cron
```

L'application tourne sous l'UID 10001 : sans le `chown`, elle ne peut écrire ni les pièces
jointes ni les sauvegardes. Ensuite : Portainer → Stacks → Add stack → Web editor, coller
`portainer-stack.yml` et renseigner les variables ci-dessous. Les migrations de la base
sont appliquées au démarrage du conteneur `simcity`.

### Variables de la pile

Obligatoires (le déploiement échoue avec un message clair s'il en manque une) :

| Variable             | Rôle                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`  | Mot de passe de la base, sans `@ : / ? # %` (`openssl rand -hex 32`)                                                        |
| `BETTER_AUTH_SECRET` | 32 caractères minimum, à ne **jamais** changer : il signe les sessions et chiffre les secrets SMTP / AD enregistrés en base |
| `CRON_SECRET`        | Secret partagé entre l'application et le conteneur cron                                                                     |
| `APP_URL`            | Adresse publique exacte, en `https://`                                                                                      |

Facultatives :

| Variable                                      | Rôle                                                                                                                                                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_INITIAL_PASSWORD`                      | Mot de passe du compte `admin` à sa création ; sinon affiché une fois dans les journaux du conteneur `simcity`                                                                                                        |
| `BACKUP_RETENTION` / `BACKUP_FILES_RETENTION` | Sauvegardes de la base (7) et archives de fichiers (3) conservées                                                                                                                                                     |
| `ALLOW_INSECURE_COOKIES`                      | `true` seulement pour un accès en HTTP clair ; vide derrière NPM en HTTPS                                                                                                                                             |
| `LDAP_*` / `MAIL_*`                           | De préférence dans Référentiels et Paramètres → Paramètres. Définies dans la pile, elles priment et verrouillent le champ. `LDAP_CA_CERT` vaut `/certs` par défaut : tous les certificats du dossier de la CA interne |

### Nginx Proxy Manager

Proxy host : nom de domaine public, schéma `http`, hôte `simcity`, port `3000`, certificat
SSL dans l'onglet SSL (Force SSL). Ajouter une _custom location_ `/api/cron/` qui refuse
tout (`deny all;` dans la configuration avancée) : ces routes ne servent qu'au conteneur
cron, par le réseau interne.

### Tâches planifiées et supervision

Le conteneur `simcity-cron` lit [cron/crontab](cron/crontab), une ligne par tâche, qui
appelle `POST /api/cron/<tâche>` :

- `sauvegarde` à 2 h : dump de la base + archive des fichiers, avec rotation ;
- `relances` à 8 h les jours ouvrés : relance des valideurs muets.

Chaque exécution est inscrite dans la table `cron_runs` et dans les journaux du conteneur.
Lancer une tâche à la main : `docker exec simcity-cron run-task sauvegarde`.

`GET /health` répond 200 si l'application, la base et la dernière sauvegarde (moins de 26 h)
sont en ordre, 503 sinon.

### Sauvegarde et restauration

Les sauvegardes sont écrites dans `data/backups` ; la pièce à copier hors du serveur est
tout le dossier `data` (sauf `db`, que les dumps couvrent). Maintenance → Sauvegardes
permet de télécharger, restaurer (base et fichiers) ou supprimer une sauvegarde.

### Mise à jour et correctifs de sécurité

La détection des vulnérabilités relève de Cyberwatch : aucune reconstruction automatique.
Pour une nouvelle version, ou une alerte sur les images (Alpine, Node, OpenSSL, poppler,
client PostgreSQL…) :

```bash
cd /home/sysadmin/docker/simcity/app && git pull
docker build --pull --no-cache -t simcity:local .
docker build --pull --no-cache -t simcity-cron:local cron
docker pull postgres:18.6-alpine
```

puis dans Portainer « Update the stack » **sans** « Re-pull image and redeploy » (les images
sont locales). Les Dockerfiles exécutent `apk upgrade` : la reconstruction embarque les
correctifs Alpine même si l'image de base n'a pas été republiée. Une construction en échec
ne touche pas aux conteneurs en service.

Après une mise à jour de l'analyseur de factures, Facturation → Factures → « Ré-analyser toutes les factures »
relit les PDF déjà importés.

## Alternative : docker compose

[docker-compose.yml](docker-compose.yml) lance la même chose depuis le dossier du dépôt
(`app` publié sur `127.0.0.1:3000`, `db`, `cron`, volumes `./uploads` et `./backups`) :

```bash
docker compose up -d --build
```
