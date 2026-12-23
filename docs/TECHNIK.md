# Skarvar: Technik und Werkzeuge

Stand 23.12.2026. Gebaut ist die erste Nacht, samt Konten, Figuren und Welten.

## Aufbau

Keine Engine: Three.js fürs Bild, Jolt für die Physik, eigene Module für die Regeln, Node auf dem Spielserver, PHP für die Konten.

- **Regeln** (`src/gemeinsam/`) laufen im Browser und auf dem Server. Der Server entscheidet, der Browser zeigt damit nur schon, was gleich passiert.
  Eine geteilte Welt rechnet der Spielserver. Wer allein spielt, rechnet mit demselben Code im eigenen Browser.
- **Der Wald** entsteht auf allen Geräten aus derselben Zahl. Übers Netz gehen nur Personen und Veränderungen.
- **Gehen und Springen** rechnet jeder Browser für die eigene Figur (`src/spiel/steuerung.js`). Worauf man springen kann, steht in `gelaende.js`: Was in `hart` eine Höhe `h` hat, ist vom Boden aus eine Wand und mit einem Sprung eine Stufe. Ohne `h` bleibt es zu.
- **Browser und Server müssen dieselbe Fassung der Regeln haben.** Beim Verbinden vergleichen sie einen Fingerabdruck davon. Passt er nicht, bittet das Spiel ums Neuladen.

## Die Werkstatt (`kunst/`)

Fast alle Modelle und Kacheln sind selbst gerechnet, mit Python und Blender als Python-Paket. Nichts davon ist gekauft oder von anderen übernommen, darum darf es ins öffentliche Repo. Nur Leute und Frisuren macht Moritz mit Meshy, siehe «Quellen».

```
python3.11 -m venv .werkstatt/venv
.werkstatt/venv/bin/pip install --extra-index-url https://download.blender.org/pypi/ 'bpy==5.0.1' 'numpy==1.26.4' pillow scipy
.werkstatt/venv/bin/python kunst/kacheln.py [name] [--schau bild.png]    Kacheln
.werkstatt/venv/bin/python kunst/modelle.py [Anfang des Namens …]        Bäume, Felsen, Lager, Werkzeug
.werkstatt/venv/bin/python -I kunst/meshy_licht.py x.glb x.npy 1024 48   Person oder Frisur aus Meshy: zuerst die Schatten in den Falten,
OFFEN=x.npy .werkstatt/venv/bin/python -I kunst/meshy.py x.glb <name>    danach die Person: Netz, Knochen und Farben,
OFFEN=x.npy .werkstatt/venv/bin/python -I kunst/haar.py x.glb <name>     oder die Frisur: auf den Schädel passen, Farben
.werkstatt/venv/bin/python -I kunst/hand.py x.glb                        die eigenen Hände aus einer Person
.werkstatt/venv/bin/python -I kunst/bart.py [person …]                   Bärte und Stoppeln, für jedes Gesicht eigens
node kunst/startbild.mjs                                                 Bild hinter der Startseite und Vorschau für verschickte Links
node kunst/leute.mjs <Ordner> [Namen]                                    Leute und Hände in allen Haltungen ansehen
node kunst/schau.mjs <Ordner> [Blicke] [--muster <Modelle>] [--offen]    anschauen, ohne zu spielen
```

- **Kacheln:** je 512 × 512, Farbe, Relief und Höhe in einer Datei. Im Spiel liegen alle in zwei grossen Stapeln, darum braucht fast alles nur ein einziges Material und wirkt aus einem Guss.
- **Reihenfolge der Kacheln:** `STOFF` in `kunst/netz.py` und `STOFFE` in `src/bild/kunst.js` müssen gleich sein. Neues nur hinten anhängen, dann `modelle.py` neu laufen lassen.
- **Die Leute** kommen aus Meshy: kahl, eine GLB-Datei in T- oder A-Haltung mit Skelett («Smart Rig»), ohne Animationen. `kunst/meshy.py` hängt das Netz an die Knochen aus `kunst/skelett.json`: Zu jedem Knochen gehört eine Matrix, die
  aus der Haltung von Meshy in seinen Raum führt. So passt jede Bewegung zu jeder Person. Gespeicherte Bewegungen gibt es keine: Gehen, Tragen, Bohren und Sitzen rechnet das Spiel laufend (`src/bild/figur.js`), darum liegen Füsse und
  Hände auch am Hang und am Balken richtig. Fehlen dem Skelett die Finger, findet das Skript sie selbst.
- **Alle sind gleich gross.** Danach richtet sich die Höhe der Hüftgelenke. Sitzen sie bei einer Figur falsch, nimmt sie mit `VORBILD=<andere.glb>` Hüfte und Beine von einer anderen mit demselben Körper (bei 2 bis 4 ist das `mann1`).
- **Die Frisuren** sind eigene Modelle, innen hohl wie eine Perücke. `kunst/haar.py` legt den Hohlraum auf den Schädel und speichert sie in dessen Mass. Jede kahle Person bringt ihren Schädel mit, darum passt jede Frisur auf jeden
  Kopf. Der Zopf liegt schon in der Datei auf dem Rücken und hat drei Glieder, die im Spiel nachschwingen (`Zopf` in `src/bild/figur.js`).
- **Die Bärte** rechnet `kunst/bart.py`, für jedes Gesicht eigene: Strähnen, deren Verlauf in `ARTEN` steht, darunter ein Polster, damit nirgends Haut durchscheint. Orte am Gesicht zählen von Rand zu Kante des Kiefers, darum passt ein Verlauf
  auf alle. Stoppeln haben kein Netz: Dort wird in einer Kopie der Maske aus Haut zum Teil Haar (`mitStoppeln` in `src/bild/figur.js`). Die Spitze eines langen Barts hängt halb an der Brust, darum legt er sich beim Nicken an.
- **Umfärben:** Beide Skripte suchen auf dem Bild heraus, was Haut, Haar, Kleidung und Akzent ist (Borte, Hemd oder Schulterstück). Im Bild steht danach nur, wie hell eine Stelle gegenüber ihrer Farbe ist, die Farbe selbst vergibt
  erst das Spiel (`AUSWAHL`). Die Brauen sucht `kunst/meshy.py` am abgerollten Gesicht, denn auf der Karte sind sie oft zerschnitten. Ob bei einem neuen Gesicht alles stimmt, zeigt `node kunst/leute.mjs <Ordner> kahl mund`: ohne Haar, mit
  schwarzen Brauen.
- **Etwas Neues dazu:** die zwei Befehle oben, dann der Name in `PERSONEN` oder `FRISUREN` (`src/bild/figur.js`), hinten angehängt. Ein neues Gesicht braucht dazu seine Masse in `GESICHT` (`kunst/bart.py`), dann wachsen ihm alle Bärte. Die GLB-Dateien liegen nur auf dem Rechner von Moritz (`.werkstatt/meshy/`).
- **Geladen wird nur, was man sieht:** am Anfang die eigene Figur mit Frisur und Bart, die anderen Gesichter und Frisuren, wenn man eine Figur gestaltet, und jeder Bart erst, wenn ihn jemand trägt.
- **Die eigenen Hände** kommen von `mann4`. `kunst/hand.py` nimmt von ihm die Form und zieht die Haut darüber neu: Aus der Nähe sieht man sonst Häute zwischen den Fingern und Streifen auf dem Handrücken. Hinter dem Handgelenk ist sie
  rund geschlossen. Gespeichert ist die rechte Hand, die linke ist ihr Spiegelbild.
- **Ändern sich die Knochen** (`kunst/skelett.json`), Personen und Hand neu rechnen. Ein Test prüft, ob alles zusammenpasst.
- **Haut und Glanz** rechnet ein einziger Farbteil für Hände und Leute (`LEUTE` in `src/bild/stoff.js`): Das Licht läuft bei Haut weiter um die Rundung, Rot am weitesten, dazu Glanzpunkte von Sonne und Feuer und der gespiegelte Himmel.
  Auch die Augenlider malt er, dafür braucht es keine Knochen.
- **Das Ergebnis** (`web/kunst/`) gehört ins Repo, denn beim Veröffentlichen gibt es kein Blender.

## Warum es flüssig läuft

| Trick | Wirkung |
|---|---|
| Wenige Bäume und Felsen, tausendfach verwendet, gedreht und gefärbt | kleiner Download, wenige Zeichenaufrufe |
| Vier Stufen je Baum, alle mit denselben Zweigen (`kunst/natur.py`). Wechselt ein Baum oder ein Feld Kraut die Stufe, gehen beide 0,8 s lang ineinander über (`wechsle` in `src/bild/wald.js`) | viel weniger Dreiecke, ohne dass etwas springt |
| Schatten wirft immer das einfachste Netz, auch bei den Felsen | sie waren vorher über ein Drittel aller Dreiecke |
| Nur zeichnen, was im Blick ist. Kleines Kraut schwindet in der Ferne in den Boden | dasselbe |
| Die Szene darf kleiner gerechnet werden als das Bild. Jedes Bild ist um einen Bruchteil verschoben, zusammen ergeben sie glatte Kanten und feine Einzelheiten | die Grafikkarte rechnet bis zu viermal weniger Bildpunkte |
| Kommt der Rechner nicht nach, geht die Schärfe der Szene stufenweise zurück. Alle paar Sekunden probiert das Spiel wieder eine Stufe mehr (`src/bild/guete.js`) | flüssig auch auf schwächeren Geräten, und nach einer Lastspitze wieder scharf |
| Schatten mit drei Abfragen und wechselndem Muster statt mit vielen. Sonne und Feuer malen ihre abwechselnd, jedes in jedem zweiten Bild | weich, und nur die halbe Arbeit |
| Der Boden liest nur die Kacheln, die an einer Stelle auch oben liegen. Nebel rechnen die Ecken statt die Bildpunkte, ferne Bäume haben kein Relief | der einzelne Bildpunkt kostet einen Viertel |
| Der Boden kommt nach Bäumen und Kraut dran | was verdeckt ist, wird nicht gemalt |
| Aus der Nähe legt sich dieselbe Kachel nochmals fein darüber | scharf vor den Augen, ohne grössere Bilder |
| Täler, dichter Wald und Nebel. Ferne Berge sind ein einziges grobes Netz | Weite, die fast nichts kostet |
| Alle Shader übersetzt der Grafiktreiber gleichzeitig und nebenher, während man die Figur anpasst | die Seite steht nie still, und nichts stockt beim ersten Feuer |

Zielwerte: 60 Bilder pro Sekunde auf einem gewöhnlichen Laptop, Startseite unter 420 KB, Kunst der ersten Nacht unter 5 MB. `npm run probe -- tempo` misst nach.

Gemessen am 23.12.2026 auf einem M4, nachts mit vier Leuten am Feuer und in voller Schärfe: 9 ms je Bild bei 1920 × 1080, 13 ms auf Retina mit 3,8 Millionen Bildpunkten, mehr
rechnet das Spiel nie (60 Bilder pro Sekunde erlauben 16,7 ms). Vor dem Aufräumen waren es 17 ms, und auf Retina 61, damals noch mit 5,2 Millionen.

- **Seltenes gehört nicht in den gemeinsamen Shader.** Der Glanz für Feuerstein stand in allen Materialien und kostete überall mit, obwohl ihn nur ein paar Steine brauchen (`glas` in `src/bild/stoff.js`).
- **Erst die Grösse anpassen, dann zeichnen.** Eine neue Grösse leert die Leinwand. Umgekehrt blitzt bei jedem Wechsel der Hintergrund auf (die Probe prüft das).

### Der allererste Besuch

Einen Shader, den er noch nie gesehen hat, übersetzt der Grafiktreiber bis zu einer Sekunde lang, danach merkt er ihn sich. Zuerst standen darum beim ersten Besuch Name, Knöpfe und Bild still, bis alle fertig waren:
auf einem MacBook, das nebenbei gut beschäftigt war, 22 und 28 Sekunden lang. Jetzt lässt sich der Name sofort eintippen, nichts steht länger als 0,2 Sekunden still, und der Wald ist nach 3 bis 19 Sekunden da (gleiche Last).

- **`src/bild/anwaermen.js`** zeichnet ein Bild, in dem alles vorkommt, zuerst nur trocken. Dann stösst es alle Shader auf einmal an und malt erst, wenn sie bereit sind, in kleinen Portionen.
  Jede Portion braucht einen ganzen Durchgang. Gezählt wird darum nur, was die neuen Dinge dazu kosten, sonst werden die Portionen auf einem beschäftigten Rechner immer kleiner und das Laden nimmt kein Ende.
  Im Hintergrund-Tab wartet niemand auf ein flüssiges Bild, dort geht alles auf einmal. Der Ladebalken auf der Startseite zeigt den Fortschritt. Die eigene Runde beginnt erst, wenn der Wald da ist, sonst verginge der Tag beim Warten.
- **Alles Neue, das man sehen kann, gehört in `probezustand()`** (`src/spiel/bild.js`). Sonst fehlt sein Shader beim Vorwärmen, und das Spiel stockt, wenn es zum ersten Mal auftaucht. Jeder Teil der
  Probe prüft, dass beim Spielen kein Shader dazukommt, und `npm run probe -- kalt` spielt den ersten Besuch nach.
- **Wenige verschiedene Fassungen.** Was sich nur in Zahlen unterscheidet, ist ein Uniform und kein eigener Text: Gleiche Fragment-Teile erkennt der Treiber wieder und übersetzt sie fast gratis.

## Jolt

Paket `jolt-physics` 1.1.2 (MIT), gemessen am 22.12.2026: Physik samt Anbindung 0,88 MB mit gzip, 0,61 MB mit Brotli. Die Browserfassung bringt mit, was
Skarvar braucht: Figurensteuerung (`CharacterVirtual`), Abstände (`DistanceConstraint`, für Seile), Umlenkrollen (`PulleyConstraint`), Bewegung entlang
einer Bahn (`PathConstraint`, für die Seilbahn), weiche Körper und Gelände als Höhenfeld. Three.js hat eine fertige Anbindung (`JoltPhysics.js`).

Zu beachten: Speicher muss man bei Jolt von Hand freigeben. In der ersten Nacht fallen damit die Bäume.

Gemessen am 22.12.2026 mit den Regeln der ersten Nacht: Ein gemeinsames Jolt hat fest 134 MB und reicht nur für **sechs Runden**. Darum bekommt auf dem Server **jede Runde ihr eigenes Jolt**
(rund 9 MB). Zwanzig Runden zu zweit, in denen gerade nichts fällt, brauchen so auf dem Mac je 0,06 % eines Kerns und je Person rund 3 KB pro Sekunde.

## Werkzeuge

### Sculta: eingerichtet

[Sculta](https://github.com/wrong-nebula/sculta) steht in `.mcp.json`, auf Version 0.4.7 festgenagelt, und darf nur in diesen Ordner schreiben. **Es ist nicht Blender,** sondern ein
eigenes kleines Modellierprogramm für Agenten. Gut für harte, geschnitzte Formen: Werkzeuge, Kisten, Rollen, Balken. Bisher macht alles die eigene Werkstatt, weil dort Modell, Kachel und
Licht aus derselben Rechnung kommen.

### Game Studios: eingerichtet

[Claude Code Game Studios](https://github.com/donchitos/claude-code-game-studios) 1.3.0 (MIT) liegt in `.claude/`: Skills, Rollen und Prüfungen. Sie laden nur, wenn Claude
Code **in diesem Ordner** startet. Zuerst nützlich: `/brainstorm`, `/art-bible`, `/prototype`. Die Hooks laufen lokal; einer fragt einmal am Tag bei GitHub nach
einer neuen Version (aus mit `updates.check: false` in `project.yaml`). Weggelassen sind die Selbsttests des Pakets und die Nachschlagewerke für Godot, Unity und Unreal.

### Fab und Megascans: nicht gebraucht

Megascans-Dateien darf man laut der [Kurzfassung der Lizenz](https://www.fab.com/eula) nur «via a private repository» teilen. **Dieses Repo ist öffentlich,** darum kommt nichts davon hinein.
Bisher fehlt auch nichts: Die eigene Werkstatt passt besser zum Stil. Braucht es später doch Fotos als Grundlage, dann von [Poly Haven](https://polyhaven.com) oder [ambientCG](https://ambientcg.com) (CC0).

## Quellen

- **Leute und Frisuren** (`web/kunst/person-*`, `haar-*`) sind mit [Meshy](https://www.meshy.ai) erzeugt, nach Bildern von Moritz, und fürs Spiel angepasst (neue Knochen, Bild neu aufgeteilt). Im freien Tarif stehen sie unter
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), im bezahlten gehören sie Moritz. Meshy steht darum in jeder dieser Dateien und beim Anpassen der Figur als Quelle. Die Bärte (`bart-*`) sind selbst gerechnet.
- Schriften: Open Font License. Three.js, Jolt und ws: MIT.

## Wo es läuft

Webseite auf Hostpoint unter skarvar.com, Spielserver (Node, Caddy davor) unter play.skarvar.com auf dem VPS, auf dem schon Muncler läuft.

**Jeder Push auf `main` geht automatisch live** (Wunsch von Moritz, 22.12.2026), siehe `.github/workflows/deploy.yml`: Regeln prüfen, im Browser anspielen und bauen, dann Spielserver, dann Webseite, dann
von aussen nachsehen. Scheitert etwas davor, bleibt die alte Fassung online. Antwortet der neue Spielserver nicht, startet wieder der alte.

- **Der Schlüssel bei GitHub kann wenig:** Auf beiden Servern startet er nur je ein Skript, das eine neue Fassung von Skarvar annimmt (`betrieb/*-annehmen.sh`). Im selben Webkonto liegt Symptoms.
- **Die Probe im Browser** (`test/browser/`) spielt die Nacht mit echten Tasten durch. Bei GitHub hat jeder Teil einen eigenen Rechner, ohne Grafikkarte. Geht einer schief, hängen die Bilder
  davon am Lauf. Am eigenen Rechner laufen höchstens drei Teile zugleich.
- **Ein neuer Spielserver unterbricht kurz.** Zuvor sichert er alle Welten. Ist er unverändert (nur Texte oder Bilder neu), läuft er weiter.
- **Eingerichtet am 22.12.2026** mit `betrieb/einrichten.sh` (nochmals ausführen schadet nicht, z. B. nach einer Änderung in `betrieb/`). Munclers Caddyfile liest dafür `/etc/caddy/seiten/*.caddy` ein.
- **Platz auf dem Server:** Skarvar darf 350 MB brauchen. Gemessen: leer 29 MB, 24 Runden zu zweit 213 MB und rund 3 % des einen Kerns. Darum höchstens 24 Runden gleichzeitig.
- **Später:** ein Zweig `dev` mit dev.skarvar.com zum Ausprobieren.

Zugangsdaten und Adressen von Konten gehören nie ins Repo.

## Konten, Figuren und Welten

Eine PHP-Schnittstelle (`api/`) mit eigener Datenbank bei Hostpoint, unter derselben Adresse wie die Seite (`skarvar.com/api`). Getrennt von Symptoms, denn dort liegen Gesundheitsdaten.

- **Alles gehört einem Konto:** bis zu vier Figuren (Name, Aussehen) und die eigenen Welten. Ohne Anmeldung kommt man nicht ins Spiel (Wunsch von Moritz, 23.12.2026).
- **Login-Seite** (`web/login/`): `skarvar.com` schickt ohne Anmeldung sofort dorthin, noch bevor etwas vom Spiel lädt. Dafür merkt sich der Browser nur «hier ist jemand angemeldet» (`skarvar-drin`), ob es stimmt, prüft der Server.
  Dort steht alles zu Anmelden, Registrieren und Kennwort, auch die Links aus den Mails führen dorthin. Eine Einladung (`skarvar.com/#ABCDEF`) bleibt bis nach dem Registrieren erhalten.
- **Admin-Seite** (`web/admin/`, `api/src/Leitung.php`): wer gerade spielt, Spielzeit, Besuche, Figuren und Welten je Konto. Hinein kommt nur, wessen Adresse unter `admins` in der `config.php` steht. Beim Spielen meldet sich der Browser
  jede Minute (`puls`), daraus entsteht die Spielzeit je Tag. Was dort steht, muss auch auf der Seite zum Datenschutz stehen (`web/datenschutz/`).
- **Gastkonten** von früher zeigen auf der Login-Seite noch, was da ist. Wer sich damit registriert oder anmeldet, nimmt Figuren und Welten mit.
- **Eine Welt** ist ein Spielstand (`src/gemeinsam/stand.js`): der Startwert des Waldes und was sich seither verändert hat, wenige KB. Darin steht auch, was jede Figur dort bei sich hat und wo sie zuletzt war.
- **Allein** rechnet der Browser und sichert alle 20 Sekunden, bei jeder Pause und beim Weggehen. Öffnet man dieselbe Welt in einem zweiten Fenster, hört das erste auf.
- **Geteilt** bekommt sie einen Code mit sechs Buchstaben, das geht im Lager und mitten im Spiel. Ab dann rechnet und sichert nur noch der Spielserver. Er holt und legt den Stand über die Schnittstelle, mit einem Geheimnis,
  das nur die beiden Server kennen. Ist niemand mehr da, schliesst er die Welt, und sie bleibt stehen, bis wieder jemand kommt.
- **Wem darf man glauben?** Ein Stand, der allein entstanden ist, kommt aus einem fremden Browser. `lies()` prüft jeden Wert, aber schummeln könnte man damit, in der eigenen Welt. Sobald Ausrüstung von einer
  Welt in die andere mitkommt (Schritt 4), braucht es dafür eine andere Lösung.
- **Sicherheit:** Kennwörter nur als bcrypt, im Cookie ein Zufallswert und in der Datenbank nur dessen Fingerabdruck, Bremsen gegen Raten und Mailfluten, jede Änderung nur von der eigenen Seite. Gastkonten verschwinden,
  wenn 90 Tage niemand da war.
- **Am eigenen Rechner** startet `npm run dev` das alles mit (braucht PHP) und zeigt die Mails im Fenster. Daten liegen in `build/konten`.

**Einrichten, einmal von Hand:** `api/config.php` auf dem Webserver nach der Vorlage `api/config.beispiel.php`, dazu dasselbe Geheimnis auf dem Spielserver in `/etc/skarvar.env` (`SKARVAR_GEHEIM=…`, lesbar nur für root).
Die Tabellen legt die Schnittstelle beim ersten Aufruf selbst an. `https://skarvar.com/api/gesund` sagt, ob sie läuft. Am einfachsten geht das alles mit `betrieb/konten.sh`.
**Danach reicht immer ein Push auf `main`** (Wunsch von Moritz, 23.12.2026): Webseite, Schnittstelle, Tabellen und Spielserver kommen damit von selbst live, niemand braucht dafür einen Schlüssel oder ein Skript. Neue Schalter gehören darum ins Repo, nicht in die `config.php`.
Ob man sich registrieren kann, steht in `api/index.php` (`$offen`). Von Hand bleibt nur, was geheim ist (Kennwörter, Adressen der Admins), und die Einrichtung der Server selbst (`betrieb/einrichten.sh`): Dafür bräuchte GitHub Rechte über den ganzen Server, auf dem auch Muncler läuft.
