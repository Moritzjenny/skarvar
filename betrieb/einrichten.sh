#!/usr/bin/env bash
# Einmal vom eigenen Computer aus: richtet das automatische Hochladen ein. Mehrmals ausführen schadet nicht.
#   Webserver:   der Schlüssel darf nur eine neue Webseite in den Ordner skarvar.com legen
#   Spielserver: Benutzer skarvar, Dienst, Adresse play.skarvar.com, der Schlüssel darf nur einen neuen Spielserver abgeben
#   GitHub:      Schlüssel und Adressen als Secrets und Variables
# Adressen und die eigenen Zugänge stehen in .deploy.env (nicht im Repo):
#   DEPLOY_HOST, DEPLOY_USER, DEPLOY_PATH (endet auf /skarvar.com), DEPLOY_KEY, DEPLOY_KNOWN_HOSTS (Datei), SERVER_SSH
# Voraussetzung: Das Caddyfile auf dem Spielserver liest /etc/caddy/seiten/*.caddy mit ein (steht im Repo von Muncler).
set -euo pipefail
cd "$(dirname "$0")/.."; source .deploy.env
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_PATH:?}" "${DEPLOY_KEY:?}" "${DEPLOY_KNOWN_HOSTS:?}" "${SERVER_SSH:?}"
case "$DEPLOY_PATH" in */skarvar.com) ;; *) echo "DEPLOY_PATH muss auf /skarvar.com enden" >&2; exit 1 ;; esac
LIVE="$HOME/.ssh/skarvar_deploy"; HEIM="$(dirname "$(dirname "$DEPLOY_PATH")")"
[ -f "$LIVE" ] || ssh-keygen -q -t ed25519 -N '' -C 'github-deploy skarvar.com' -f "$LIVE"
OEFF="$(cut -d' ' -f1,2 "$LIVE.pub")"
web() { ssh -o BatchMode=yes -o IdentitiesOnly=yes -o UserKnownHostsFile="$DEPLOY_KNOWN_HOSTS" -i "${DEPLOY_KEY/#\~/$HOME}" "$DEPLOY_USER@$DEPLOY_HOST" "$@"; }
spiel() { ssh -o BatchMode=yes "$SERVER_SSH" "$@"; }

echo "1. Webserver"
web 'umask 077; mkdir -p ~/bin && cat > ~/bin/skarvar-annehmen.neu && chmod 700 ~/bin/skarvar-annehmen.neu && mv ~/bin/skarvar-annehmen.neu ~/bin/skarvar-annehmen.sh' < betrieb/webseite-annehmen.sh
ZEILE="restrict,command=\"$HEIM/bin/skarvar-annehmen.sh $DEPLOY_PATH\" $OEFF skarvar.com"
# Der Datei fehlte der letzte Zeilenumbruch: Ohne ihn hinge die neue Zeile am Schlüssel von Pixyzel. Vorher wird eine Kopie gemacht
printf '%s\n' "$ZEILE" | web 'set -e; D=~/.ssh/authorized_keys; IFS= read -r Z; S="${Z##*ssh-ed25519 }"; S="${S%% *}"; if grep -qF "$S" "$D"; then echo "   Schlüssel ist schon da"; else cp -p "$D" "$D.vor-skarvar"; [ -z "$(tail -c 1 "$D")" ] || echo >> "$D"; printf "%s\n" "$Z" >> "$D"; echo "   Schlüssel eingetragen, $(grep -c ssh-ed25519 "$D") insgesamt"; fi'

echo "2. Spielserver"
DORT="$(tar --no-xattrs -czf - -C betrieb server-annehmen.sh skarvar.service skarvar.caddy | spiel 'umask 077; D=$(mktemp -d /root/skarvar.XXXXXX); tar -xzf - -C "$D" --no-same-owner; echo "$D"')"
case "$DORT" in /root/skarvar.*) ;; *) echo "Unerwartete Antwort vom Spielserver" >&2; exit 1 ;; esac
spiel "DORT='$DORT' OEFF='$OEFF' bash -s" <<'REMOTE'
set -euo pipefail
id skarvar >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/skarvar --shell /bin/bash skarvar
install -d -o root -g root -m 755 /opt/skarvar; install -d -o skarvar -g skarvar -m 755 /opt/skarvar/stand
install -o root -g root -m 755 "$DORT/server-annehmen.sh" /opt/skarvar/server-annehmen.sh
install -o root -g root -m 644 "$DORT/skarvar.service" /etc/systemd/system/skarvar.service
echo 'skarvar ALL=(root) NOPASSWD: /usr/bin/systemctl restart skarvar' > "$DORT/sudo"; visudo -c -f "$DORT/sudo" >/dev/null; install -o root -g root -m 440 "$DORT/sudo" /etc/sudoers.d/skarvar
# Die Schlüsseldatei gehört root: Der Benutzer skarvar kann sich selbst nichts dazu erlauben
install -d -o root -g skarvar -m 750 /home/skarvar/.ssh
echo "restrict,command=\"/opt/skarvar/server-annehmen.sh /opt/skarvar/stand\" $OEFF skarvar.com" > "$DORT/schluessel"; install -o root -g skarvar -m 640 "$DORT/schluessel" /home/skarvar/.ssh/authorized_keys
systemctl daemon-reload; systemctl enable --quiet skarvar
install -d -m 755 /etc/caddy/seiten
grep -qF 'import /etc/caddy/seiten/*.caddy' /etc/caddy/Caddyfile || { echo "Im Caddyfile fehlt die Zeile «import /etc/caddy/seiten/*.caddy». Zuerst dort nachtragen." >&2; exit 1; }
if cmp -s "$DORT/skarvar.caddy" /etc/caddy/seiten/skarvar.caddy; then rm -r "$DORT"; echo "   Caddy: unverändert"; exit 0; fi      # Neu laden trennt kurz alle, die gerade Muncler spielen
install -o root -g root -m 644 "$DORT/skarvar.caddy" /etc/caddy/seiten/skarvar.caddy
# Ungültig? Dann wieder weg damit, bevor Caddy es liest: Muncler läuft über dasselbe Caddy
caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 || { mv /etc/caddy/seiten/skarvar.caddy "$DORT/"; echo "Caddy-Einstellung ungültig, nichts geändert" >&2; exit 1; }
systemctl reload caddy; rm -r "$DORT"
echo "   Caddy: $(systemctl is-active caddy)   Muncler: $(curl -s localhost:9110/kueche/gesund)"
REMOTE

echo "3. GitHub"
bekannt() { ssh-keygen -F "$1" ${2:+-f "$2"} | grep -v '^#' | awk -v n="$1" '$2=="ssh-ed25519"{print n,$2,$3}'; }
SPIELHOST="${SERVER_SSH#*@}"; WEBZEILE="$(bekannt "$DEPLOY_HOST" "$DEPLOY_KNOWN_HOSTS")"; SPIELZEILE="$(bekannt "$SPIELHOST" | sed "s/^[^ ]*/play.skarvar.com/")"
[ -n "$WEBZEILE" ] && [ -n "$SPIELZEILE" ] || { echo "Der gemerkte Schlüssel eines Servers fehlt" >&2; exit 1; }
gh secret set DEPLOY_SSH_KEY < "$LIVE"; printf '%s\n%s\n' "$WEBZEILE" "$SPIELZEILE" | gh secret set DEPLOY_KNOWN_HOSTS
gh variable set DEPLOY_HOST --body "$DEPLOY_HOST"; gh variable set DEPLOY_USER --body "$DEPLOY_USER"
echo "Fertig."
