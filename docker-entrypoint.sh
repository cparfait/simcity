#!/bin/sh
set -e

# Applique les migrations Prisma au démarrage (idempotent).
echo "→ prisma migrate deploy"
node_modules/.bin/prisma migrate deploy

echo "→ démarrage de SimCity"
exec "$@"
