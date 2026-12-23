#!/usr/bin/env bash
# Vom eigenen Computer aus: legt die Zugangsdaten der Schnittstelle (api/config.php) auf den Webserver und das gemeinsame Geheimnis auf beide Server.
#   betrieb/konten.sh zu      niemand kann sich neu registrieren. Wer schon ein Konto hat, spielt weiter
#   betrieb/konten.sh offen   Alle können sich registrieren. Vorher muss die Seite zum Datenschutz stehen
# Mehrmals ausführen schadet nicht. In .deploy.env (nicht im Repo) stehen zusätzlich zu einrichten.sh:
#   DB_HOST, DB_NAME, DB_USER, MAIL_SERVER, MAIL_VON
#   ADMIN_MAILS: wer auf skarvar.com/admin darf, mehrere mit Komma. Es sind Adressen von ganz normalen Konten
# Kennwörter liegen als einzelne Dateien in ~/.skarvar: db, mail. Das Geheimnis entsteht dort beim ersten Mal selbst.
set -euo pipefail
cd "$(dirname "$0")/.."; source .deploy.env
case "${1:-}" in offen) OFFEN=1 ;; zu) OFFEN=0 ;; *) echo "betrieb/konten.sh offen oder betrieb/konten.sh zu" >&2; exit 1 ;; esac
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_PATH:?}" "${DEPLOY_KEY:?}" "${DEPLOY_KNOWN_HOSTS:?}" "${SERVER_SSH:?}" "${DB_HOST:?}" "${DB_NAME:?}" "${DB_USER:?}" "${MAIL_SERVER:?}" "${MAIL_VON:?}" "${ADMIN_MAILS:?}"
case "$DEPLOY_PATH" in */skarvar.com) ;; *) echo "DEPLOY_PATH muss auf /skarvar.com enden" >&2; exit 1 ;; esac
umask 077; H="$HOME/.skarvar"; [ -s "$H/db" ] && [ -s "$H/mail" ] || { echo "In ~/.skarvar fehlt db oder mail" >&2; exit 1; }
[ -s "$H/geheim" ] || openssl rand -hex 32 > "$H/geheim"
web() { ssh -o BatchMode=yes -o IdentitiesOnly=yes -o UserKnownHostsFile="$DEPLOY_KNOWN_HOSTS" -i "${DEPLOY_KEY/#\~/$HOME}" "$DEPLOY_USER@$DEPLOY_HOST" "$@"; }

echo "1. Webserver"
# Zuerst die .htaccess: Der Ordner ist nie offen lesbar. Kennwörter gehen nur durch die Leitung, nie als Teil eines Befehls
web "set -e; mkdir -p '$DEPLOY_PATH/api'; chmod 755 '$DEPLOY_PATH/api'; cat > '$DEPLOY_PATH/api/.htaccess'; chmod 644 '$DEPLOY_PATH/api/.htaccess'" < api/.htaccess
H="$H" OFFEN="$OFFEN" DB_HOST="$DB_HOST" DB_NAME="$DB_NAME" DB_USER="$DB_USER" MAIL_SERVER="$MAIL_SERVER" MAIL_VON="$MAIL_VON" ADMIN_MAILS="$ADMIN_MAILS" php -r '
$lies = fn ($n) => trim(file_get_contents(getenv("H") . "/$n"));
echo "<?php\n\nreturn ", var_export([
    "seite" => "https://skarvar.com",
    "db" => ["dsn" => "mysql:host=" . getenv("DB_HOST") . ";dbname=" . getenv("DB_NAME") . ";charset=utf8mb4", "user" => getenv("DB_USER"), "password" => $lies("db")],
    "mail" => ["server" => getenv("MAIL_SERVER"), "port" => 465, "benutzer" => getenv("MAIL_VON"), "kennwort" => $lies("mail"), "von" => getenv("MAIL_VON")],
    "offen" => getenv("OFFEN") === "1",
    "admins" => array_values(array_filter(array_map("trim", explode(",", getenv("ADMIN_MAILS"))))),
    "geheim" => $lies("geheim"),
], true), ";\n";' | web "set -e; umask 077; D='$DEPLOY_PATH/api'; cat > \"\$D/config.neu.php\"; php -l \"\$D/config.neu.php\" >/dev/null; mv \"\$D/config.neu.php\" \"\$D/config.php\"; echo \"   config.php: \$(wc -c < \"\$D/config.php\" | tr -d ' ') Zeichen, Rechte \$(ls -l \"\$D/config.php\" | cut -c1-10)\""

echo "2. Spielserver"
printf 'SKARVAR_GEHEIM=%s\n' "$(cat "$H/geheim")" | ssh -o BatchMode=yes "$SERVER_SSH" 'set -e; umask 077; cat > /etc/skarvar.env.neu; if cmp -s /etc/skarvar.env.neu /etc/skarvar.env; then rm /etc/skarvar.env.neu; echo "   Geheimnis: unverändert"; else mv /etc/skarvar.env.neu /etc/skarvar.env; echo "   Geheimnis: neu, gilt ab dem nächsten Start"; fi'
echo "Fertig. Prüfen: curl https://skarvar.com/api/gesund"
