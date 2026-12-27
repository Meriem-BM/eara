# Copies the database to a private bucket once a day: docs/DEPLOY.md.
# The same major version as the database, or pg_dump refuses to read it.
FROM postgres:18-alpine
RUN apk add --no-cache rclone
COPY docker/backup/backup.sh /backup.sh
# It has its settings from the environment, and says so on every call.
ENV RCLONE_LOG_LEVEL=ERROR
USER postgres
CMD ["sh", "/backup.sh"]
