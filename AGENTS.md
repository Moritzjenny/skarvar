# Skarvar

Nordisches Survival im Browser, aus den eigenen Augen: Du erwachst in einem Zelt, hast nichts, und musst nach Hause. Allein oder zusammen.
Gebaut ist die erste Nacht als Vertical Slice, dazu Konten, Figuren und Welten. Das erste erzeugte Gebiet kommt danach, siehe `docs/PLAN.md`.

| Ort | Inhalt |
|---|---|
| `docs/KONZEPT.md` | Idee, Reise, was von Moritz gesetzt ist und was nur Vorschlag ist |
| `docs/ERSTE-ZEHN-MINUTEN.md` | die erste Nacht genau beschrieben: Geschichte, Ablauf, Spass |
| `docs/STIL.md` | Stilregeln, Farben, Stimmung. Lesen, bevor man etwas baut, das man sieht |
| `docs/TECHNIK.md` | Aufbau, Werkstatt, Tricks fürs Tempo, Server, Lizenzen |
| `docs/PLAN.md` | die Schritte, und bis wann es welche Entscheidung braucht |
| `docs/bilder/` | Concept Art. Ziel ist `morgen-an-der-schlucht.jpg` |
| `src/gemeinsam/` | die Spielregeln. Laufen im Browser **und** auf dem Server, der Server entscheidet |
| `src/bild/`, `src/spiel/` | was man sieht; Bedienung, Ablauf, Ton, Netz |
| `web/login/`, `web/admin/` | Login-Seite vor dem Spiel und Admin-Seite, ohne Bau, Aussehen in `web/portal.css` |
| `api/` | Schnittstelle für Konten, Figuren und Welten (PHP, liegt auf dem Webserver) |
| `kunst/` | die Werkstatt: rechnet alle Modelle und Kacheln nach `web/kunst/`, auch die Personen, die Moritz mit Meshy macht |
| `server/`, `betrieb/`, `.github/` | Spielserver, Einrichtung, automatisches Veröffentlichen |

```
npm run dev              spielen auf http://localhost:8130 (-- --wlan: auch für andere Geräte im gleichen WLAN)
npm test                 Regeln, Server, Konten, Bau
npm run probe            spielt die erste Nacht im Browser durch, allein und zu zweit (-- allein, zuzweit, bilder, tempo …: nur ein Teil)
node kunst/schau.mjs     Schaustück: Bilder aus festen Blickwinkeln
```

**Jeder Push auf `main` geht live** (skarvar.com). Vorher `npm test` und `npm run probe`.

## Zusammenarbeit

- Moritz (Besitzer) spricht Deutsch und schreibt «ss» statt «ß». Kurz und konkret auf Deutsch antworten.
- **Neue Schritte aus `docs/PLAN.md` erst beginnen, wenn Moritz das Zeichen gibt.** Dann der Reihe nach.
- Erst der Spass, dann die Grafik: kleine Schritte, die man sofort spielen kann.
- Bilder und Zwischenstände zeigen: Moritz schaut gern früh hinein, dann geht es in Runden weiter.
- **Tempo gehört dazu:** 60 Bilder pro Sekunde auf einem gewöhnlichen Laptop, kleiner Download. Optimieren, ohne dass es schlechter aussieht.
- Das Repo ist **öffentlich**: keine Zugangsdaten, keine Serveradressen von Konten, keine Dateien von Megascans oder anderen Quellen, die man nicht weitergeben darf.
- Keine Nachbauten bestimmter anderer Spiele: Genre-Ideen ja, fremde Namen, Figuren, Karten oder Texte nein.
