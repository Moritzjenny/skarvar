# Skarvar: Technik und Werkzeuge

Stand 22.12.2026. Vorschläge, noch nichts gebaut.

## Geht das ohne Engine?

Ja. Vorgesehen sind Three.js fürs Bild, Jolt für die Physik, eigene Module für die Regeln, Node auf dem Server. Der Aufbau folgt Muncler:
Die Spielregeln liegen in einem Ordner, der im Browser **und** auf dem Server läuft. So spielt man zu zweit
über den Server und kann zum Testen trotzdem alles ohne Server im Browser laufen lassen.

## Wie eine kleine Datei eine grosse Landschaft wird

| Trick | Wirkung |
|---|---|
| Gelände aus einem Startwert rechnen, Stück für Stück, in einem eigenen Thread | die Landschaft selbst muss nicht heruntergeladen werden |
| Wenige Bäume und Felsen, tausendfach verwendet, gedreht und skaliert | kleiner Download, wenige Zeichenaufrufe |
| Täler, Felswände, dichter Wald, Nebel | man sieht nie weit genug, um den Rand zu bemerken |
| Ferne Berge als einfache Silhouetten | Weite, die fast nichts kostet |
| Wenige gemeinsame Texturen (256 bis 512 px) mit Normalmap | klein, und alles wirkt aus einem Guss |
| Das nächste Gebiet laden, während man am Hindernis baut | keine Ladebildschirme |

Zielwerte: Menü unter 1 MB, erstes Gebiet unter 10 MB, 60 Bilder pro Sekunde auf einem gewöhnlichen Laptop. Das sind Ziele, keine Messwerte.

## Jolt

Paket `jolt-physics` 1.1.2 (MIT), gemessen am 22.12.2026: Physik samt Anbindung 0,88 MB mit gzip, 0,61 MB mit Brotli. Die Browserfassung bringt mit, was
Skarvar braucht: Figurensteuerung (`CharacterVirtual`), Abstände (`DistanceConstraint`, für Seile), Umlenkrollen (`PulleyConstraint`), Bewegung entlang
einer Bahn (`PathConstraint`, für die Seilbahn), weiche Körper und Gelände als Höhenfeld. Three.js hat eine fertige Anbindung (`JoltPhysics.js`).

Zu beachten: Speicher muss man bei Jolt von Hand freigeben. Wie gut sich Seile anfühlen, zeigt erst der Prototyp.

## Werkzeuge

### Sculta: eingerichtet

[Sculta](https://github.com/wrong-nebula/sculta) steht in `.mcp.json`, auf Version 0.4.7 festgenagelt, und darf nur in diesen Ordner schreiben. **Es ist nicht Blender,** sondern ein
eigenes kleines Modellierprogramm für Agenten. Gut für harte, geschnitzte Formen: Werkzeuge, Kisten, Rollen, Balken. Wenig geeignet für Bäume, Figuren und
das Backen von Normalmaps. Dafür nehmen wir Blender über Python (`bpy`), wie in der Werkstatt von Muncler.

### Game Studios: eingerichtet

[Claude Code Game Studios](https://github.com/donchitos/claude-code-game-studios) 1.3.0 (MIT) liegt in `.claude/`: Skills, Rollen und Prüfungen. Sie laden nur, wenn Claude
Code **in diesem Ordner** startet. Zuerst nützlich: `/brainstorm`, `/art-bible`, `/prototype`. Die Hooks laufen lokal; einer fragt einmal am Tag bei GitHub nach
einer neuen Version (aus mit `updates.check: false` in `project.yaml`). Weggelassen sind die Selbsttests des Pakets und die Nachschlagewerke für Godot, Unity und Unreal.

### Fab und Megascans: noch nicht eingerichtet

- Megascans ist laut [Digital Production](https://digitalproduction.com/2026/11/13/quixel-megascans-free-again/) seit November 2026 wieder gratis, unter der Fab Standard License.
- Laut der [Kurzfassung der Lizenz](https://www.fab.com/eula) darf man die Dateien verändern und im fertigen Spiel ausliefern, aber nicht einzeln weitergeben. Teilen mit
  Mitarbeitenden nennt sie «via a private repository». **Dieses Repo ist öffentlich, also gehören keine Megascans-Dateien hinein.**
- Nicht geklärt: der volle Vertragstext, ob ein Browserspiel (Dateien lassen sich herausziehen) als Weitergabe zählt, und ob Fab das Herunterladen durch einen Agenten erlaubt.
- Das Werkzeug [fab-megascans-mcp](https://github.com/GuangminJu/fab-megascans-mcp) ist vom 7.12.2026, hatte 2 Sterne und übernimmt die Anmeldung bei Fab aus dem Browser.

**Vorschlag:** Texturen und Scans zuerst von [Poly Haven](https://polyhaven.com) und [ambientCG](https://ambientcg.com) nehmen (CC0, frei auch in öffentlichen Repos, ohne Konto) und für unseren
Stil vereinfachen. Megascans nur, wenn dort etwas fehlt.

## Wo es läuft

Webseite auf Hostpoint unter skarvar.com. Der Mehrspieler-Server käme später auf den VPS, auf dem schon Muncler läuft. Zugangsdaten gehören nie ins Repo.
