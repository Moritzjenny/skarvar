# Skarvar: Konzept

Stand 22.12.2026. Noch nichts gebaut. **Von Moritz** ist gesetzt, **Vorschlag** ist offen und darf jederzeit fallen.

## Von Moritz

- Survival im Browser, direkt geladen, klein, mit Tricks trotzdem das Gefühl einer freien Landschaft.
- Nordisch, skandinavisch, nicht nur Wald. Ein wenig Fantasy.
- Man erwacht in einem Zelt, weiss nicht warum, und hat keine Ausrüstung.
- Ziel: aus dem Gebiet herauskommen und nach Hause. Dafür muss reichen, was man vor Ort findet.
- Werkzeuge bauen, suchen, aufbauen, ein Techtree. Tempo wie Vintage Story, aber linear: Man kommt immer weiter.
- Prozedural erzeugt, passend zum eigenen Fortschritt.
- Seile spannen, Pakete über Schluchten bringen, Hindernisse, die jeder einzeln überwinden muss, ein Hauch Zelda.
- Rätsel gehören dazu, nicht nur Sammeln und Bauen.
- Figur am Anfang nur leicht anpassbar. Danach zeigt die Ausrüstung, wie weit man ist.
- **Koop ist der Kern. Gewisse Aufgaben MUSS man zu zweit machen.** (22.12.2026, ersetzt «zuerst allein»)
- Konto mit eigener Ausrüstung vielleicht später.
- Die Stimmung darf etwas düsterer sein: Man will nach Hause.
- Stil: zwischen Valheim und Sons of the Forest, näher bei Valheim. Alles aus einem Guss, mit Normalmaps, nicht fotorealistisch.

## Vorschlag: der Kern in einem Satz

**Du ziehst mit deinem ganzen Lager nach Hause, und jedes Gebiet endet an einem Hindernis, über das auch die Fracht muss.**

Damit gehören Survival und Seile zusammen: Amboss, Vorräte und Zelt kommen nicht von selbst über die Schlucht. Man entscheidet, was
mitkommt, und baut dafür den Weg. Sammeln und Bauen geht auch allein, über das Hindernis kommt man nur gemeinsam.

## Vorschlag: die Reise

| Gebiet | Neu gelernt | Druck | Hindernis am Ende |
|---|---|---|---|
| 1 Fichtenwald | Feuerstein schlagen, Axt, Schnur drehen, Feuer | Nacht, Hunger | **Schlucht:** Seil spannen, Fracht hinüberziehen |
| 2 Birken und Moor | Lehm formen, Grubenbrand, Vorräte haltbar machen | Nässe, Essen verdirbt | **Fluss:** Floss am Seil |
| 3 Felsgrat | Kupfer schmelzen und giessen, Haken, Umlenkrolle | Höhe, Wetter | **Wand:** klettern, Fracht hochziehen |
| 4 Hochebene | Bronze, warme Kleidung, Schlitten | Winter, Kälte | **Pass:** Schlitten am Seil über den Schnee |
| 5 Fjord | Eisen, Nägel, Boot | Sturm | **Heimfahrt** |

Das Gerüst ist fest, das Gelände dazwischen kommt aus einem Startwert. So ist jede Reise anders und trotzdem immer lösbar: Beim Erzeugen
wird geprüft, dass alles, was das nächste Hindernis verlangt, vorher zu finden ist.

## Vorschlag: Rätsel in einer erzeugten Welt

**Die Rätsel sind von Hand gebaut, die Landschaft dazwischen wird erzeugt.** Ein Rätsel ist ein fertiger Ort (Schlucht, Wasserfall, Steinkreis), den der
Generator an eine passende Stelle setzt.

- Je Gebiet gibt es mehrere solche Orte, eine Reise zeigt nur einen Teil davon. So lohnt sich eine zweite Reise.
- Der Generator verändert nur, was die Lösung nicht zerstört: Breite, Höhe, Gewicht, wo Bäume zum Festbinden stehen.
- Rätsel folgen den Regeln der Welt (Gewicht, Seil, Wasser, Feuer, Eis, Licht). Was funktionieren müsste, funktioniert, auch wenn es niemand vorgesehen hat.
- An jedem Hindernis gibt es mindestens eine Aufgabe, die zwei Leute gleichzeitig braucht: einer sichert, einer klettert; zwei tragen; einer zieht, einer hält.
- Eine Prüfung läuft automatisch durch jede erzeugte Welt und stellt sicher, dass alles Nötige erreichbar ist.

Beispiele:

| Ort | Rätsel |
|---|---|
| Felswand | Die Kiste ist zu schwer. Ein Korb voll Steine am anderen Seilende zieht sie hoch |
| Bach | Mit Stämmen stauen: Die Furt wird trocken, und weiter unten dreht sich etwas |
| Gefrorener See | Das Eis trägt nur in der kalten Nacht, und nur, wenn man die Last verteilt |
| Steinkreis | Die Schatten am Morgen zeigen auf den versteckten Weg |

## Vorschlag: was man nur zu zweit kann

| Aufgabe | Eine Person | Die andere |
|---|---|---|
| **Sichern** | hält das Seil straff | hangelt hinüber. Lässt die erste los, fällt die zweite |
| **Tragen** | nimmt das eine Ende der Kiste | nimmt das andere, beide laufen im gleichen Tempo |
| **Ziehen und halten** | zieht die Fracht hinauf und muss verschnaufen | hält so lange die Bremse, sonst rollt alles zurück |
| **Torstein** | legt die Hand auf die eine Hälfte | auf die andere, gleichzeitig |

Beide haben immer etwas zu tun, und man muss miteinander reden. Wer zum Testen allein ist, wechselt zwischen zwei Figuren hin und her.

## Was wir von Vintage Story lernen

Wie es dort läuft (aus dem Wiki):

- Handwerk geschieht mit den Händen in der Welt statt im Menü. Feuerstein schlägt man auf einem Raster von
  [10 mal 10 Feldern](https://wiki.vintagestory.at/Knapping) zurecht, Lehm wird [Schicht für Schicht](https://wiki.vintagestory.at/Clay_Forming) geformt.
- Warten gehört dazu: Ein [Grubenbrand](https://wiki.vintagestory.at/Pit_kiln) dauert 10 bis 20 Spielstunden, und Regen setzt ihn zurück.
- Jede Stufe öffnet die nächste: Stein, Lehm, Kupfer, Bronze, Eisen. [Eisen braucht einen Amboss aus Bronze](https://wiki.vintagestory.at/Survival_Guide_-_Advanced_tech).
- Fristen kündigen sich an: Rohes Fleisch bleibt [36 Stunden](https://wiki.vintagestory.at/Food_preservation) frisch, Stürme melden sich
  [gut 8 Stunden](https://wiki.vintagestory.at/Temporal_Stability) vorher, und der Winter kommt sicher.

Was Spieler bemängeln (Meinungen aus dem Forum, [hier](https://www.vintagestory.at/forums/topic/17702-progression) und
[hier](https://www.vintagestory.at/forums/topic/17128-intended-progression-tips/)): zäh bis zum Kupfer, danach geht es sehr schnell; Zinn ist zu selten;
am Ende fehlt ein Ziel.

Daraus für Skarvar:

1. **Hände statt Menü.** Jede Stufe hat eine Handarbeit, die man lernt und dann schneller kann.
2. **Das nächste Hindernis ist immer zu sehen,** und man versteht selbst, was dafür fehlt.
3. **Warten ist nützlich.** Während der Ofen brennt, gibt es anderes zu tun.
4. **Kein Nadelöhr.** Alles Nötige gibt es auf mindestens zwei Wegen.
5. **Es gibt ein Ende.** Man kommt zu Hause an.

## Offen

- Warum liegt man im Zelt, und wer hat es aufgestellt?
- Gegner: Tiere, etwas Unheimliches, oder ist die Natur Gegner genug?
- Sterben: zurück ins Zelt, oder Fracht verlieren und sie holen gehen?
- Wie lange dauert eine Reise: ein Abend oder zehn Stunden?

## Erster Prototyp (sobald Moritz das Zeichen gibt)

Ein Waldstück, eine Schlucht, ein Seil, ein Paket: Feuerstein schlagen, Baum fällen, Schnur drehen, Seil spannen, Zelt hinüberbringen. Rund zehn
Minuten Spiel mit einfacher Grafik. Erst wenn das Spass macht, kommt der Rest.
