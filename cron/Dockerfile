# Conteneur cron : busybox crond + curl. Chaque ligne de la crontab appelle UNE
# tâche à SON heure (POST /api/cron/<tâche>) ; l'application ne décide rien de
# l'horaire. Lancer une tâche à la main :
#   docker compose exec cron run-task sauvegarde
FROM alpine:3.24
RUN apk upgrade --no-cache && apk add --no-cache curl tzdata
ENV TZ=Europe/Paris
COPY crontab /etc/crontabs/root
COPY run-task /usr/local/bin/run-task
RUN chmod +x /usr/local/bin/run-task
CMD ["crond", "-f", "-l", "2"]
