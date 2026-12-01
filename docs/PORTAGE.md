# Portage SimCity (PHP / MySQL) → simcity-next (Next.js / PostgreSQL)

Inventaire de l'application d'origine (`simcity`, commit `ce754e6`) et liste de contrôle du
clone. Même méthode que `sentinelle-next/docs/PORTAGE.md` : chaque ligne est cochée quand
l'élément est porté **à l'identique** (même écran, mêmes options, mêmes règles) et vérifié côte
à côte. Ce fichier vit dans `simcity-next/docs/PORTAGE.md` ; la copie du dépôt PHP est la version initiale.

Légende : `[x]` porté et vérifié · `[~]` porté, à vérifier côte à côte · `[ ]` à faire.

Les numéros de ligne renvoient à `index.php` sauf mention contraire.

## 0. Décisions (arrêtées le 30/11/2026)

- [x] **Apparence** : interface SimCity portée à l'identique (CSS maison, IBM Plex, Bootstrap
  Icons, sans Bootstrap) ; l'harmonisation visuelle avec sentinelle-next viendra dans un second
  temps.
- [x] **Fichiers téléversés** (pièces jointes, PDF de factures jusqu'à 30 Mo, logo) : sur disque,
  volume `uploads/` comme aujourd'hui (pas en base comme `document_content` de sentinelle-next).
- [x] **Anciennes adresses** : non conservées. L'application en production est vide : pas de
  script de reprise MySQL, pas de redirection de `index.php?page=…` ni de `api.php`. Les
  nouvelles routes sont libres ; chatIA sera reconfiguré sur la nouvelle adresse de l'API.
- [x] **Mots de passe** : un hachage bcrypt `$2y$` (`password_hash()`) est accepté à la
  connexion puis re-haché au format de Better Auth.
- [x] **Anciennes sauvegardes `.sql` MySQL** : pas de restauration ni de transition prévue.
- [x] **Tâches planifiées** : de vrais crons, une ligne de crontab par tâche à son heure
  (voir § 3). Pas de déclenchement à la visite d'une page, et pas non plus le modèle de
  sentinelle-next (un appel `/api/cron/tous` toutes les 5 minutes, l'application décidant
  quoi lancer).

## 1. Socle technique (identique à sentinelle-next)

- [x] Next.js 16 App Router, `output: "standalone"`, en-têtes de sécurité, CSP par nonce
  (`src/proxy.ts`, `src/lib/csp.ts`). Aujourd'hui : CSP `unsafe-inline` (`htaccess`) et
  nombreux `onclick=` en ligne, à convertir en gestionnaires délégués (`dom-actions.js`)
- [x] Prisma 7 + `@prisma/adapter-pg`, client dans `src/generated/prisma`, `prisma.config.ts`
- [x] Better Auth 1.7 (emailAndPassword + plugin `username`, nextCookies, rateLimit en base)
- [~] Zod 4, Nodemailer 10 installés ; qrcode.react, chart.js, exceljs (lecture xlsx) arrivent avec
  leurs modules ; archive des fichiers par `tar` (busybox dans l'image)
- [x] Biome 2, Vitest 4, pnpm 11, Node ≥ 22, TypeScript strict
- [~] Dockerfile multi-stage node:22-alpine (pas encore construit : sur le poste de développement,
  `apk` refuse le certificat TLS du miroir Alpine ; la CI le construit) (`poppler-utils` pour `pdftotext`,
  `postgresql18-client` pour `pg_dump`, uid 10001), `docker-entrypoint.sh` (migrate deploy)
- [~] docker-compose : `app` + `db` (postgres:18.6-alpine) + `cron` (busybox crond, une ligne
  par tâche → `/api/cron/<tâche>`, voir § 3) + profil `init` ; volume `uploads` et `backups` ; montage CA (`/certs:ro`)
- [x] `portainer-stack.yml` (convention des autres piles : `simcity/app` pour le clone,
  `simcity/data` pour les données, images locales, `containers-lan`, CA). `rebuild-image.sh` non repris (décision du 01/12/2026) : détection
  par Cyberwatch, reconstruction manuelle `--pull --no-cache` sur alerte (README), `apk upgrade`
  dans les Dockerfiles
- [~] CI GitHub (lint / typecheck / test / audit / docker build ; test:integration sur PostgreSQL
  à ajouter avec les premiers écrans),
  `codeql.yml`, `dependabot.yml` ; cron hebdomadaire du lundi 5 h conservé
- [x] Actifs statiques : `assets/logo.svg`, polices IBM Plex (`vendor/fonts`, `plex.css`),
  Bootstrap Icons 1.x, Chart.js (aujourd'hui `vendor/`, verrouillés par `vendor.lock.json` et
  `tests/vendor_test.php` → passent en dépendances npm)
- [~] `qrcode-generator` (`js/`) → `qrcode.react` (ou `qrcode` côté serveur)

## 2. Modèle de données (`schema.php` → `prisma/schema.prisma`)

Tables reprises nom pour nom (`@@map`), colonnes `snake_case` (`@map`), identifiants entiers
`autoincrement()` conservés (les jetons et numéros de bon y font référence). `TINYINT(1)` →
`Boolean`, `MEDIUMTEXT` → `Text`, `DECIMAL` → `Decimal`, `DATETIME` → `Timestamptz` en UTC.

Référentiels :
- [x] `models` (brand, name, category « Smartphone » par défaut)
- [x] `services` (name, direction, notes, chef_name/email, dga_name/email — visas du circuit)
- [x] `operators` (name, website, notes)
- [x] `plan_types` (name, data_limit, notes, operator_id)
- [x] `billing_accounts` (account_number, name, notes)

Parc :
- [x] `agents` (first_name, last_name, fonction, email, service_id, archived)
- [x] `devices` (imei unique, imei2, serial_number, inventory_label, model_id, status
  Stock/Deployed/Repair/HS/Lost, agent_id, service_id, purchase_date, mdm, notes, archived)
- [x] `mobile_lines` (phone_number unique, iccid, pin, pin2, puk, puk2, rio, agent_id,
  billing_id, plan_id, service_id, device_id, activation_date, options_details, status
  Active/Stock/Suspended/Resiliated, personal_device, sim_vierge, esim, eid, activation_code,
  notes, archived)
- [x] `sim_history` (changements de SIM : ancien/nouveau ICCID, PIN, PUK, motif, auteur)
- [x] `history_logs` (entity_type, entity_id, agent_id, action_desc, author) — journal unique
- [x] `attachments` (entity_type, entity_id, file_name, file_path)

Bons et signatures :
- [x] `bons` (numero BR-AAAA-NNNN / BT-AAAA-NNNN, type remise/restitution, agent_id,
  parent_id, items JSON, status pending/signed/cancelled, cancel_reason, token, expires_at,
  created_by, dsi_name, signer_name, signature_data, dsi_signature_data, ip)
- `sign_tokens`, `signatures` : tables de l'ancien système, migrées vers `bons` au démarrage
  (`schema.php` l. 399-439). **Non portées** (application vide)

Demandes de téléphone :
- [x] `requests` (numero, type attribution/renouvellement, agent_*, service_*, replace_agent,
  replaced_agent_name/email, replace_device, replace_motif, motivation, requester_name/email,
  track_token, status, current_step, refusal_reason, device_id, line_id, bon_id, dates)
- [x] `request_steps` (ordre, label, validator_name/email, token, expires_at, decision, avis,
  decided_at, ip, notified_at, reminded_at)
- [x] `request_circuits` (circuits enregistrés : name, steps JSON)

Facturation :
- [x] `invoices` (invoice_number unique, invoice_type lines/devices/manual/credit/other,
  billing_account, dates, month_key, totaux, nb_lines, pdf_path, file_name, imported_by/at)
- [x] `invoice_lines` (une ligne par numéro et facture : forfait, abo/conso/total HT, appels,
  SMS/MMS, data Ko, surtaxés, international, hors-forfait, catalog_ht, remise_pct)
- [x] `invoice_devices` (terminaux et accessoires facturés, IMEI)

Comptes, sécurité, réglages :
- [x] `users` (username, password, first/last_name, email, active, is_admin = super-admin,
  e-mail réel dans `contact_email`, `email` = adresse technique exigée par Better Auth,
  auth_source local/ad, signature_data = visa DSI) → table `user` de Better Auth + champs métier
  (+ `session`, `auth_account`, `verification`, `rate_limits`)
- [x] `login_attempts` (limitation par identifiant OU adresse, 15 min, purge à 1 jour)
- [x] `rate_limits` (pages publiques et API chatIA, par bucket + adresse)
- [x] `cron_runs` (nouvelle : task, started_at, finished_at, status, message) — journal des
  tâches planifiées, voir § 3 ; remplace `last_auto_backup` et `request_last_reminder_check`
- [x] `settings` (setting_key, setting_value TEXT, label) → table `setting` + `config-store`
  avec repli `.env` (voir § 4)

Migrations au démarrage (`schema.php`) à convertir en migration Prisma initiale (aucune
reprise de données : l'application est vide) :
- [x] colonnes ajoutées au fil de l'eau (l. 315-398) : sans objet, le schéma Prisma est d'emblée complet
- [x] compte initial `admin` : mot de passe aléatoire en console ou `ADMIN_INITIAL_PASSWORD`
  (l. 440-452) → `pnpm db:init`
- [x] réglages par défaut `INSERT IGNORE` (l. 453-506, `SIMCITY_API_SETTINGS`) → seed
- nettoyage des libellés de forfait facturés `inv_plan_labels_v1` (l. 508-520) et
  normalisation des noms / e-mails `names_normalized_v1` (l. 522-536) : rattrapages de données
  anciennes, sans objet sur une base vide (la normalisation à l'écriture, elle, est portée § 4)

## 3. Démarrage, tâches planifiées et configuration

- [~] `config.php` : `DB_*` (repli local refusé en conteneur), `SESSION_LIFETIME` 3600 s,
  `APP_TIMEZONE` Europe/Paris, `FORCE_HTTPS`, `APP_DEBUG`, `UPLOAD_MAX_BYTES` 1 Mo
  (images PNG/JPEG/GIF/WEBP), `BACKUP_*` → `.env.example` + `DATABASE_URL`
- [ ] `requestHost()` / `isHttps()` (l. 28-60) : liste blanche d'hôte, `X-Forwarded-Proto`
- [x] Supprimer les deux déclenchements à la visite d'une page : sauvegarde automatique
  (l. 112-127, verrou `last_auto_backup`, `BACKUP_AUTO_INTERVAL` 24 h) et relances des
  valideurs (`requestProcessReminders`, l. 767-787, verrou `request_last_reminder_check` 6 h)
- [x] Une route par tâche, `POST /api/cron/<tâche>`, en-tête `x-cron-secret` comparé à temps
  constant à `CRON_SECRET`, réponse JSON (`ok`, durée, résumé), code HTTP ≠ 200 en cas d'échec ;
  chaque exécution est inscrite dans un journal `cron_runs` (tâche, début, fin, statut, message).
  La dernière exécution de la sauvegarde s'affiche dans Paramètres → Maintenance ; la tâche
  `relances` relance les valideurs restés sans réponse depuis `request_reminder_days` jours.
  `/health` signale une
  sauvegarde réussie depuis plus de 26 h
- [x] Une seule exécution en cours par tâche : index unique partiel sur `cron_runs`
  (`status = 'en_cours'`), une exécution concurrente répond 409 ; une ligne restée en cours
  plus de 2 h est close en erreur. L'horaire, lui, ne vit que dans la crontab
- [~] Conteneur `cron` (alpine + busybox crond + curl, lecture seule, `TZ=Europe/Paris`),
  `cron/crontab` avec une ligne par tâche :

  ```
  # Sauvegarde : pg_dump + archive des fichiers téléversés, rotation BACKUP_RETENTION
  0 2 * * *     curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" http://app:3000/api/cron/sauvegarde >/proc/1/fd/1 2>&1
  # Relance des valideurs muets depuis request_reminder_days jours (jours ouvrés)
  0 8 * * 1-5   curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" http://app:3000/api/cron/relances >/proc/1/fd/1 2>&1
  ```

  La sortie de `curl` est renvoyée vers le processus 1 du conteneur, donc visible dans
  `docker compose logs cron` (busybox crond l'avalerait sinon) : un échec se voit, au lieu d'être avalé comme aujourd'hui (`error_log` silencieux)
- [x] Les mêmes tâches restent lançables à la main : `docker compose exec cron run-task sauvegarde`
  (petit script qui fait le même appel), et bouton « Sauvegarder maintenant » dans Maintenance
- [x] `backup.php` (CLI ou HTTP avec `BACKUP_TOKEN`) : remplacé par `/api/cron/sauvegarde`
- [x] `reset.php` (bloqué par `htaccess`) : sans objet

## 4. Transversal

- [x] Session PHP 1 h, `session_regenerate_id` à la connexion → session Better Auth
- [x] CSRF sur tout POST sauf login (`csrf_verify`, `csrf_field`, l. 2706-2716 ; injection JS
  `injectCsrf` l. 11348) → jeton du proxy, comme sentinelle-next
- [x] Messages flash (`flash`, `getFlashes`) → cookie + alertes
- [~] Rôles : super-administrateur (`is_admin`) / administrateur ; seul le super-admin voit
  Paramètres → API chatIA et Maintenance, gère les comptes admin ; garde « dernier
  super-administrateur actif » (l. 4639-4680) → `src/server/guards.ts`
- [ ] Helpers de formulaire `S`, `IV`, `NV`, `RAWPASS`, `h`, `jsArg` → Zod + rendu React
- [x] `lib_format.php` : `fmtLastName` (MAJUSCULES), `fmtFirstName` (Capitalisé, tirets),
  `fmtEmail` (minuscules), `simcity_phone_canon`, `SIMCITY_SQL_PHONE_CANON`, `formatPhone`
  → `src/lib/format.ts` + tests
- [~] `logHistory` porté ; `fetchEntityHistory` / `simcity_line_periods` / `simcity_duree_depuis`
  (l. 2724-2787) → `src/server/historique.ts`
- [~] `statusBadge`, `requestStatusInfo`, `requestTypeLabel` → `src/lib/libelles.ts`
- [x] `getSetting` + clés `LDAP_*` / `MAIL_*` verrouillées 🔒 quand la variable
  d'environnement est définie (`ldap_env_locked`, `smtp_env_locked`) → `config-store`
- [x] Couleur principale du site (`uiPrimaryColor`, `uiColorMix`, `uiPrimaryCssOverride`,
  l. 792-823) et logo SVG teinté (`?logo`, l. 2489) → `theming.ts`, `/logo.svg`
- [x] Thème clair / sombre (`applyTheme`, `toggleTheme`)
- [~] Limitation des pages publiques `publicRateAllow` (rafale 20 / 5 min, 150 / jour, l. 915-950)
- [x] Chiffrement en transit vers MySQL : sans objet (PostgreSQL dans le réseau Docker)

## 5. Authentification (`index.php` § 4, `ldap_auth.php`)

- [~] Connexion identifiant + mot de passe (l. 2517-2640, `src/server/connexion.ts` ; compte
  local vérifié dans le navigateur, branche AD non testée faute d'annuaire) : local puis LDAP, un compte = une
  source (`auth_source`), compte local homonyme d'un compte AD refusé, compte désactivé refusé
- [x] Limitation `login_attempts` (identifiant ou adresse, 15 min) et purge à 1 jour
- [x] Déconnexion (`?action=logout`)
- [~] LDAP : bind UPN `utilisateur@domaine`, LDAPS + validation de certificat + CA (PEM),
  port auto 389/636, groupe requis (groupes imbriqués inclus), groupe des super-admins piloté
  depuis l'AD (accordé / retiré à chaque connexion, épargne le dernier super-admin),
  provisionnement automatique (jamais super-admin) → `ldapts`, repris du module de sentinelle-next
- [~] `ldap_search_people` (recherche d'agents dans l'annuaire, `adlookup`, `bindAgentAd`)
- [~] `ldap_test_connection` (bouton « Tester la connexion », compte de service)

## 6. Pages publiques (sans session, par jeton)

- [~] **Signature mobile** `?page=sign&token=` (l. 130-452) : affichage du bon, canevas de
  signature tactile, envoi PNG base64, effets de la signature (remise : matériels → Deployed,
  lignes → Active ; restitution : matériels et lignes → Stock, déliaison), bon expiré / annulé /
  déjà signé, restitution bloquée tant que la remise n'est pas signée, `localStorage`
  `simcity_bon_signed` pour rafraîchir l'écran admin
- [~] **Formulaire de demande** `?page=demande` (l. 1062-1477) : champ piège `website`,
  recherche d'agent et de son équipement (`ajax_request_lookup`, `ajax_request_equipment`,
  `ajax_request_has`), motifs de remplacement paramétrables, renvoi des liens de suivi par e-mail
  (`ajax_request_send_links`), numéro de demande (`requestNumero`), accusé de réception
- [~] **Suivi** `?page=demande_suivi&t=` (l. 1479-1536) : état et frise des visas
- [~] **Visa d'un valideur** `?page=valider&token=` (l. 1538-1755) : favorable / défavorable
  (avis obligatoire si défavorable), avancement du circuit (`requestAdvance`), liste des autres
  demandes du même valideur, états « close », « pas encore votre tour », « à qualifier »
- [~] Gabarit public commun (`requestPublicCss`, `requestPublicBrand`, `requestLogoUrl`)

## 7. Écrans de l'application (`index.php` § 7)

### Coque
- [~] Barre latérale (mobile : `openSidebar` / `closeSidebar`) portée (`src/components/coque.tsx`,
  `public/js/coque.js`) ; reste la recherche globale
  (`ajax_global_search`, `doGlobalSearch`), thème, modales (`openModal`, `closeModal`,
  `openEditModal`), recherche dans les tableaux (`tableSearch`, `toggleAdvSearch`)
- [~] Ajout rapide depuis un formulaire (`/api/ajout-rapide`, `public/js/simcity.js` ; ex-`ajax_quickadd`, `quickAddOpen`, `quickAddSave`,
  `qaBindLookup`) : service, modèle, forfait, opérateur, compte de facturation, agent
- [~] Fiche agent en modale (`ajax_agent_details`, l. 3070-3394) : lignes, matériels, bons
  (paires remise / restitution), pièces jointes, historique

### Tableau de bord (`dashboard`, l. 4969-5306)
- [~] Compteurs utilisateurs / lignes / mobiles déployés et en stock + boutons « Nouveau »
- [~] Points d'attention (seuils `sim_stock_alert`, `device_stock_alert`, demandes en retard)
- [~] Bons en attente de signature ; demandes de téléphone en cours
- [~] Répartition par marque, Top 5 services, dernières lignes enregistrées

### Lignes (`lines`, onglets active / stock / suspended / archive, l. 5309-5663)
- [~] Liste avec recherche, sélection multiple (`bulk` archive / restaurer) — `src/modules/parc/lignes.ts`,
  `src/app/(app)/lignes/page.tsx`, `public/js/parc.js`. Restent : lien vers la fiche agent et
  icône 🖨️ du bon (modules Fiche agent et Bons)
- [~] Formulaire ajout / modification (`line` add / edit, l. 4860-4940) : numéro, agent
  (`bindAgentPicker`, `ajax_agent_search`), compte de facturation, forfait, service, statut,
  ICCID, PIN/PUK 1 et 2, RIO, eSIM (EID, code d'activation), SIM vierge, appareil personnel,
  matériel associé, options, contrôles (`lineFormCheck`, `statusFormCheck`, proposition de
  statut `openStatusProposal`)
- [~] Changement de carte SIM (`sim_swap`, l. 4820) : motifs, SIM prise en stock
  (`fillSwapFromStock`), historique (`ajax_sim_history`)
- [~] Archiver / résilier une ligne (motifs, matériel associé) ; restaurer

### Matériels (`devices`, onglets active / stock / archive, l. 5666-5932)
- [~] Liste, recherche avancée (filtres serveur), sélection multiple, formulaire (`device` add / edit / archive / restore,
  `src/modules/parc/materiels.ts` ; reste le lien vers la fiche agent,
  l. 4773-4819) : IMEI 1 et 2, n° de série, n° d'inventaire, modèle, statut, agent, service,
  date d'achat, MDM ; archivage (perdu, volé, cassé, obsolète) avec ligne associée
- [~] Attribution rapide agent ↔ matériel / ligne (`quick_assign`, l. 4718, réponse AJAX)

### Parc par marque et modèle (`brands`, l. 5935-6004)

### Facturation / Contrôle (`invoices`, l. 6007-8085)
- [~] Tableau de bord : évolution du coût et du parc, Top 10 des lignes, historique mensuel,
  répartition par forfait, remise marché, répartition par service, terminaux et accessoires
  facturés, régularisations et avoirs, activité du parc
- [~] Factures : dépôt groupé de PDF (`invoice` upload, super-admin), suppression, ré-analyse
  (`reparse`), téléchargement du PDF (`?page=invoice_pdf`)
- [~] Consommations : filtres (hors-forfait, international, surtaxés, sans conso, inconnue,
  sans service), tris, totaux
- [~] Alertes : facture manquante, ligne sans consommation, hors-forfait, surtaxé,
  international, remise marché, variation de conso, alertes globales ; seuils `inv_alert_*`
  (`thresholds`)
- [~] Rapprochement des noms (utilisateur SFR ↔ agent SimCity, `simcity_name_matches`,
  `simcity_name_found_in`) ; lignes facturées inconnues de SimCity

### Référentiels et paramètres (`refs`, l. 8088-10104)
- [~] Onglets Utilisateurs (actifs / partis, `/utilisateurs`), Services (+ visas chef et D.G.A., nombre de
  lignes et matériels), Modèles, Forfaits, Opérateurs, Comptes de facturation, Comptes admin
  (activer / désactiver / supprimer, source 🌐 AD, visa DSI dessiné : `admin_signature`)
- [~] Paramètres → Général : logo des bons PDF (upload 1 Mo), URL publique du site, couleur
  du site, seuils d'alerte stock, purge d'un secret stocké (`secret_purge`)
- [~] Paramètres → Envoi d'e-mails : SMTP (hôte, port, tls/ssl/none, identifiants,
  expéditeur), test (`smtp_test`), personnalisation des 8 modèles (`mail_tpl` : test, accusé,
  nouvelle, visa, validée, refusée, suivi, bon ; sujet, titre, corps, activé), couleurs du
  bandeau, aperçu (`ajax_mail_preview`)
- [~] Paramètres → Demandes de téléphone : adresse notifiée, délai de relance, visas DSI et
  DGS par défaut, textes du formulaire public, circuits enregistrés (`req_circuit` save /
  delete, `presetAddRow`, `circuitSortable`)
- [~] Paramètres → Sécurité (AD/LDAP) : tous les champs `LDAP_*`, verrous 🔒, test
- [~] Paramètres → API chatIA (super-admin) : activation, génération / révocation de la clé
  (empreinte seule stockée), débit, adresses autorisées, identifiants techniques, dernier appel,
  usage
- [~] Paramètres → Maintenance (super-admin) : sauvegardes (liste, créer, télécharger,
  supprimer, restaurer avec ou sans fichiers, restaurer un `.sql` externe), planification,
  cohérence fichiers ↔ base (références cassées, orphelins à supprimer), import CSV (aperçu,
  rapprochement des utilisateurs, purge optionnelle, modèle `?page=import_template`), import
  de l'état de parc SFR (aperçu, contrôle poste par poste, application), vider les données
  (`wipe_data`), réinitialisation de la base (`db_reset`), journal des opérations
  d'administration

### Bons de remise / restitution (`history`, l. 10107-10338, et entité `bon`, l. 3657-3826)
- [~] Historique : paires remise / restitution, états, recherche, filtre par état
- [~] Actions : générer une remise (instantané des équipements `bonSnapshotItems`), générer une
  restitution, annuler les bons en attente (`cancelPendingBons`), envoyer le lien par e-mail,
  supprimer une signature, copier le lien (`copySignLink`), clôture de cycle (`bonCycleClosed`)
- [~] Bon imprimable `?page=pdf_bon` (l. 2044-2367) : HTML + `window.print()`, logo, QR code
  du lien de signature, signatures agent et DSI — **pas** de PDF serveur, Puppeteer inutile

### Demandes de téléphone (`requests`, l. 10341-10754, et entité `request`, l. 3827-3934)
- [~] Liste (filtres par statut, ouvertes / closes) et fiche : la demande, agent au
  référentiel et équipement actuel, circuit de validation éditable (`circuitAddRow`,
  `circuitPrependDirection`), actions, historique
- [~] Actions : lier à un agent, lancer le circuit (e-mails aux valideurs), relancer, refuser,
  annuler, générer le bon de remise, marquer livrée
- [~] Récapitulatif imprimable `?page=pdf_demande` (l. 1759-1832)

### Statistiques (`stats`, l. 10757-11030)
- [~] 11 graphiques Chart.js : marques, statuts matériels, opérateurs, forfaits, services,
  demandes par mois / statut / type / motif, facturation par mois / service ; clic → liste filtrée

### Téléchargements protégés
- [~] `?page=attachment` → `/pieces-jointes/<id>`, `?page=backup_download` → `/sauvegardes/<nom>`,
  `?page=invoice_pdf` → `/facture-pdf/<id>`. `?page=backup_sql` (export à la volée) non repris :
  « Sauvegarder maintenant » puis téléchargement du fichier produit

## 8. Bibliothèques métier (logique pure → `src/lib`, `src/server`, testées)

- [~] `invoice_lib.php` (648 l.) : validation, `pdftotext -layout` (`SIMCITY_PDFTOTEXT`,
  délai 60 s), en-tête 9A / 9T / 9AF / 9AA, regroupement des lignes, blocs par numéro,
  consommations, terminaux, libellés de forfait, import et ré-analyse → `child_process.execFile`
- [~] `sfr_parc_lib.php` (543 l.) : lecture xlsx (zip + XML, toujours sans dépendance : `src/modules/maintenance/lecture.ts`),
  correspondance des 23 colonnes, normalisation (chiffres, codes, dates, statuts), comparaison,
  application poste par poste ; codes PIN/PUK jamais journalisés
- [~] `import_lib.php` (396 l.) : CSV (séparateur et encodage détectés), marques reconnues,
  catégorie devinée, création à la volée des référentiels, doublons ignorés, purge
- [~] `files_lib.php` (354 l.) : archive tar.gz de `uploads/` (écrite à la main), extraction
  sûre (chemins, extensions bloquées), rapprochement disque ↔ base, suppression des orphelins
- [~] `backup_lib.php` (204 l.) : dump SQL en PHP, rotation, liste, restauration → `pg_dump` /
  `pg_restore` (voir § 9)
- [~] `api_lib.php` (570 l.) + `api.php` : API chatIA en lecture seule, ressources `etat`,
  `ligne`, `agent`, `stock`, `synthese`, clé Bearer comparée à temps constant, filtrage IPv4 /
  IPv6 / CIDR, débit par adresse, refus après 20 échecs en 15 min, HTTPS exigé, liste blanche
  des colonnes (jamais PIN/PUK, RIO, EID, code eSIM, e-mails, notes, signatures, jetons)
  → `src/app/api/chatia/…` (nouvelle adresse, chatIA à reconfigurer)
- [~] Envoi d'e-mails : client SMTP écrit à la main (`smtpSendMail`, l. 1971-2032) → Nodemailer ;
  gabarit `requestMailShell`, `requestMailButton` (tables compatibles Outlook), `mailRender`,
  `mailDemoVars`, `mailTplEnabled`
- [~] Circuit de validation : `requestDefaultSteps` (chef de service, DSI, DGA, DGS),
  `requestSendStepEmail`, `requestAdvance`, `requestMatchAgent`, `requestOpenByEmail`
- [~] Bons : `bonNumero`, `bonSnapshotItems`, `bonItemIds`, `bonCycleClosed`, `createBon`
  (numéro unique, nouvel essai sur doublon)

## 9. Écarts prévisibles (à confirmer)

Constatés pendant le portage (corrections volontaires d'anomalies de l'application PHP) :
- Ajout rapide d'un opérateur : l'adresse du site est contrôlée (http/https) comme dans le
  référentiel ; en PHP, l'ajout rapide l'enregistrait sans contrôle (XSS stocké possible dans
  la barre latérale).
- Modifier une SIM vierge sans saisir de numéro la laisse vierge ; en PHP, elle perdait ce
  statut et recevait un numéro vide (le formulaire de modification n'a pas la case).
- Un numéro de ligne ou un IMEI en double donne un message explicite (« existe déjà ») au lieu
  du message générique d'échec.
- Liste de SIM du changement de SIM : libellé « ICCID » au lieu de « IMEI ».
- Comptes admin : les entrées de journal portent l'identifiant du compte dans le libellé
  (l'identifiant interne n'est plus un entier). Un administrateur simple ne voit plus les
  boutons qu'il ne peut pas utiliser (ajout, modification des autres comptes).
- Recherche d'agent : « Prénom Nom » et « Nom Prénom » trouvés mot par mot, sans tenir compte
  de la casse.
- Formulaire public de demande (`/demande`), repensé à la demande pour le poste de travail :
  colonne élargie (980 px), parcours en cinq étapes (demandeur → bénéficiaire → besoin →
  justification → récapitulatif et envoi) avec indicateur de progression, validation de chaque
  étape avant la suivante, retour en arrière sans perte de saisie et récapitulatif modifiable
  bloc par bloc ; après un refus du serveur, reprise sur la première étape incomplète. Mêmes
  champs, mêmes règles et même route POST ; sans JavaScript, les étapes s'affichent les unes
  sous les autres. Reste utilisable sur mobile (une colonne, compteur « Étape n sur 5 »).

- Bons et fiche agent : la page de signature est `/signer/<jeton>` (au lieu de
  `index.php?page=sign&token=`), le bon imprimable `/bon?bon_id=` ; le QR code est un SVG produit
  côté serveur ; la fiche agent s'ouvre, comme en PHP, dans une fenêtre par-dessus la liste : la
  fenêtre contient un cadre (`/fiche/<id>`, la fiche sans la coque) où les formulaires reviennent,
  au lieu d'un fragment HTML chargé en AJAX ; la même fiche existe en page (`/utilisateurs/<id>`)
  pour un lien direct. CSP `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN` en
  conséquence. Les liens envoyés
  s'appuient sur `site_url` puis `APP_URL`, jamais sur l'en-tête Host.
- Pièces jointes : le type réel est lu dans les premiers octets ; `.html`, `.svg` et `.js` sont
  refusés en plus des extensions de script de l'application PHP.

Prévus :

- Sauvegardes au format `pg_dump --format=custom` au lieu d'un `.sql` MySQL.
- Les tâches déclenchées par une visite (sauvegarde, relances) passent à de vrais crons : la
  sauvegarde a lieu à 2 h au lieu de « à la première visite après 24 h », les relances partent
  à 8 h les jours ouvrés au lieu de « à la première visite après 6 h ».
- Les secrets SMTP et LDAP sont chiffrés en base (config-store) au lieu d'être en clair.
- Les codes PIN / PUK restent en clair en base comme aujourd'hui (à discuter : chiffrement
  applicatif possible, au prix de la recherche sur ces champs).
- Les règles d'accès de `htaccess` (dossiers `backups/`, `uploads/invoices/`, extensions)
  deviennent sans objet : rien n'est servi en statique hors `public/`.

## 10. Tests (`tests/` → Vitest)

- [x] `invoice_parse_test.php` → `src/modules/facturation/analyse.test.ts` (même jeu synthétique)
- [~] `parc_import_test.php` → `src/modules/maintenance/lecture.test.ts` (classeur construit en mémoire)
- [ ] `files_backup_test.php` (25 vérifications)
- [x] `api_test.php` → `src/modules/api/lib.test.ts` (clé, adresses, liste blanche, paramètres)
- [x] `vendor_test.php` : sans objet (dépendances npm + `pnpm audit`)
- [ ] `smoke.sh` (recette HTTP : agent, ligne, matériel, API) → tests d'intégration sur
  PostgreSQL de test
- [ ] Nouveaux tests : formats de noms / téléphones, cycle d'un bon, circuit de validation,
  droits super-admin / admin, pages publiques par jeton

## Reste à faire

Tous les écrans et modules de l'application PHP sont portés (1er/12/2026) et vérifiés dans le
navigateur sur la base de test : référentiels, utilisateurs, lignes, matériels, fiche agent, bons
et signature, demandes de téléphone (formulaire public, suivi, visas, relances), tableau de bord,
recherche globale, parc par marque, statistiques, facturation (import des 27 factures PDF locales,
tous les onglets), maintenance (sauvegarde, vidage puis restauration complète base + fichiers,
imports CSV et SFR), API chatIA. `pnpm lint`, `pnpm typecheck`, `pnpm test` (62 tests) et
`pnpm build` passent.

Points à vérifier :

1. **Comparaison côte à côte** des deux applications sur un même jeu de données (les cases `[~]`).
2. **Facturation, écart volontaire avec le PHP (1er/12/2026)** : sur les duplicatas SFR,
   `pdftotext -layout` décale les colonnes. Le PHP (et le premier portage, identique) lisait
   le total HT **avant remise** dans l'en-tête et ne trouvait les consommations que sur une
   dizaine de lignes sur 350 (324 lignes « sans consommation », à tort). Le parseur lit
   désormais aussi `pdftotext -raw`, qui fait foi pour les consommations et les totaux de
   l'en-tête ; la structure (blocs, utilisateur, forfait, montants des blocs) reste lue en mode
   mis en page. Sur les 27 factures locales : écart détail ↔ total de 0 à 65 € (contre jusqu'à
   12 772 €), consommations trouvées sur 215 à 315 lignes par mois. Les petits écarts restants
   viennent probablement de frais portés au niveau du compte (hors blocs par ligne), à confirmer.
3. **Ajouts demandés par la DSI, absents du PHP (1er/12/2026)** : bloc « Données à vérifier »
   du tableau de bord (`src/modules/tableau/verifications.ts` : matériel rattaché à plusieurs
   lignes, ligne et matériel attribués à deux personnes, ligne active sans utilisateur, notes
   « à vérifier », SIM incomplète, ligne sans forfait, marque « Inconnu »), recalculé à chaque
   visite. Le champ Nom des agents et des comptes admin interroge l'annuaire (la recherche AD
   de la modale agent du PHP, perdue au premier portage). Compte de service LDAP saisi par son
   seul nom (le domaine est ajouté) ; CA LDAPS lue dans `/certs` (fichier ou dossier).
4. Après mise à jour d'une installation existante : « Ré-analyser toutes les factures »
   (onglet Factures) pour reconstruire le détail avec le nouveau parseur.
5. **Non vérifiés ici** : envoi réel d'e-mails (pas de SMTP), connexion AD, image Docker (le
   build local échoue sur le proxy TLS de l'`apk`, à valider en CI), export SFR réel (testé sur
   un classeur synthétique).
