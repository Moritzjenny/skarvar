#!/usr/bin/env bash
# Liegt auf dem Spielserver. Der Schlüssel von GitHub darf dort nur dieses Skript starten (siehe einrichten.sh).
# Eingabe: eine Zeile mit der Prüfsumme (sha256), danach der neue Spielserver als eine Datei.
# Es startet ihn und holt den alten zurück, wenn der neue nicht antwortet.
set -euo pipefail
cd "${1:?Ordner fehlt}"
JETZT=skarvar-server.mjs; ALT=alt.mjs; NEU="$(mktemp neu.XXXXXX.mjs)"
trap 'rm -f "$NEU"' EXIT; trap 'exit 1' HUP INT TERM
IFS= read -r -t 30 SUMME || { echo "Es kam nichts an" >&2; exit 1; }
timeout 300 head -c 30000000 > "$NEU"
[ "$(sha256sum < "$NEU" | cut -c1-64)" = "$SUMME" ] || { echo "Das Paket ist unvollständig" >&2; exit 1; }
node --check "$NEU"
exec 9>.schloss; flock -w 120 9      # erst jetzt: Eine hängende Verbindung soll das nächste Hochladen nicht aufhalten
# Unverändert: nicht neu starten, sonst flögen Leute wegen einer Textänderung aus ihrer Runde
if [ -f "$JETZT" ] && cmp -s "$NEU" "$JETZT" && curl -fs --max-time 3 localhost:9120/welt/gesund; then echo; echo "Spielserver: unverändert, läuft weiter"; exit 0; fi
starte() { sudo -n /usr/bin/systemctl restart skarvar && for _ in $(seq 20); do sleep 0.5; curl -fs --max-time 2 localhost:9120/welt/gesund && return 0; done; return 1; }
[ -f "$JETZT" ] && cp -p "$JETZT" "$ALT"
chmod 644 "$NEU"; mv "$NEU" "$JETZT"
if starte; then echo; echo "Spielserver: neue Fassung läuft"; exit 0; fi
echo "Der neue Spielserver antwortet nicht" >&2
if [ -f "$ALT" ]; then cp -p "$ALT" "$JETZT"; starte && { echo; echo "Der alte läuft wieder" >&2; }; fi
exit 1
