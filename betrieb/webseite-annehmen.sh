#!/bin/sh
# Liegt auf dem Webserver. Der Schlüssel von GitHub darf dort nur dieses Skript starten (siehe einrichten.sh).
# Es nimmt die gepackte Webseite von der Eingabe und legt sie in den einen Ordner, der als $1 fest im Schlüssel steht.
set -eu
umask 022
ZIEL="$1"
case "$ZIEL" in */skarvar.com) ;; *) echo "Falscher Ordner" >&2; exit 1 ;; esac
[ -d "$ZIEL" ] || { echo "Den Ordner gibt es nicht" >&2; exit 1; }
NEU="$(mktemp -d "${TMPDIR:-/tmp}/skarvar.XXXXXX")"
trap 'rm -r "$NEU"' EXIT
trap 'exit 1' HUP INT TERM
head -c 200000000 > "$NEU/web.tgz"
mkdir "$NEU/web"
tar -xzf "$NEU/web.tgz" -C "$NEU/web"
[ -s "$NEU/web/index.html" ] || { echo "Keine Startseite im Paket" >&2; exit 1; }
[ -z "$(find "$NEU/web" ! -type f ! -type d)" ] || { echo "Nur Dateien und Ordner erlaubt" >&2; exit 1; }
chmod -R u=rwX,go=rX "$NEU/web"
# Erst die neuen Dateien, dann die Startseite, dann aufräumen: So zeigt sie nie auf etwas, das noch nicht da ist.
# Die Zugangsdaten der Schnittstelle liegen nur auf dem Server und bleiben unberührt.
rsync -rtc --exclude=/index.html "$NEU/web/" "$ZIEL/"
rsync -tc "$NEU/web/index.html" "$ZIEL/index.html"
rsync -rtc --delete --exclude=/.well-known/ --exclude=/api/config.php "$NEU/web/" "$ZIEL/"
echo "Webseite: $(find "$NEU/web" -type f | wc -l | tr -d ' ') Dateien live"
