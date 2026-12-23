# Skarvar: Konzept

Stand 23.12.2026. Gebaut ist die erste Nacht. **Von Moritz** ist gesetzt, **Vorschlag** ist offen und darf jederzeit fallen.

## Von Moritz

- Survival im Browser, direkt geladen, klein, mit Tricks trotzdem das Gefühl einer freien Landschaft.
- Nordisch, skandinavisch, nicht nur Wald. Ein wenig Fantasy.
- Man erwacht in einem Zelt, weiss nicht warum, und hat keine Ausrüstung.
- **Man spielt aus den eigenen Augen** und sieht die eigenen Hände. (22.12.2026, «jetzt mal aus first person»)
- Ziel: aus dem Gebiet herauskommen und nach Hause. Dafür muss reichen, was man vor Ort findet.
- Werkzeuge bauen, suchen, aufbauen, ein Techtree. Tempo wie Vintage Story. Man kommt immer weiter, aber **nicht super linear.**
- **Sammeln und Fleiss sollen sich lohnen:** Wer Zeit investiert, hat bei bestimmten Sachen Vorteile oder etwas zum Stolzsein. (22.12.2026)
- Prozedural erzeugt, passend zum eigenen Fortschritt.
- Hindernisse, die jeder einzeln überwinden muss, ein Hauch Zelda.
- Seile und Fracht über Schluchten sind **nur ein Einfall unter vielen,** nicht zentral. Das darf irgendwann einmal vorkommen.
- Rätsel gehören dazu, nicht nur Sammeln und Bauen.
- **Am Anfang stellt man sich seine Figur leicht selbst zusammen, und das ist dann der eigene Charakter.** Alle starten schlicht, danach zeigt die Ausrüstung, wie weit man ist. (22.12.2026)
- **Die Spielfiguren sind Menschen aus Fleisch und Blut,** stilisiert. Moritz macht sie mit Meshy, die erste ist im Spiel (23.12.2026, Aussehen in `STIL.md`). Von den früheren Entwürfen kommen das Strohvolk oder der Klotz später vielleicht als Leute vor, denen man unterwegs begegnet.
- **Koop ist der Kern, aber alles geht auch allein.** Gewisse Sachen sind zu zweit um einiges einfacher oder gehen raffiniert anders. (22.12.2026, ersetzt «gewisse Aufgaben MUSS man zu zweit machen»)
- **Bis zu vier Leute können zusammen spielen. Entworfen sind die Rätsel aber für eine oder zwei Personen,** mit unterschiedlichen Wegen und unterschiedlich schnell. (22.12.2026)
- **Man kann sich registrieren.** Spielstand, Ausrüstung und alles zur Figur gehören zum Konto, jede Person hat ihr eigenes Login und behält ihre Sachen.
- **Nach dem Anmelden sieht man die eigene Figur gross vor sich und betritt von dort die Welt,** wie früher bei World of Warcraft. Man spielt allein, legt eine Welt mit Link an oder gibt einen Code ein.
  **Eine allein begonnene Welt geht später im Menü weiter, und man kann sie jederzeit zu einer geteilten machen.** (23.12.2026)
- Die Stimmung darf etwas düsterer sein: Man will nach Hause.
- Stil: zwischen Valheim und Sons of the Forest, näher bei Valheim. Alles aus einem Guss, mit Normalmaps, nicht fotorealistisch.

## Vorschlag: der Kern in einem Satz

**Zwei Leute erwachen ohne alles in der Wildnis, überstehen gemeinsam die Nächte und arbeiten sich mit den eigenen Händen nach Hause.**

Tagsüber sammelt, baut und erkundet man, nachts zählt, was man geschafft hat. Alles geht auch allein,
aber vier Hände machen es leichter.

## Vorschlag: die Reise

| Gebiet | Neu gelernt | Druck | Hindernis am Ende |
|---|---|---|---|
| 1 Fichtenwald | Feuerstein schlagen, Axt, Schnur drehen, Feuer | Nacht, Hunger | **Torstein:** die erste Nacht überstehen, dann öffnet sich der Weg |
| 2 Birken und Moor | Lehm formen, Grubenbrand, Vorräte haltbar machen | Nässe, Essen verdirbt | **Fluss:** ein Floss bauen und zu zweit steuern |
| 3 Felsgrat | Kupfer schmelzen und giessen, Haken | Höhe, Wetter | **Wand:** einander hochhelfen und sichern |
| 4 Hochebene | Bronze, warme Kleidung, Schlitten | Winter, Kälte | **Pass:** im Schneesturm zusammenbleiben |
| 5 Fjord | Eisen, Nägel, Boot | Sturm | **Heimfahrt** |

Das Gerüst ist fest, das Gelände dazwischen kommt aus einem Startwert. So ist jede Reise anders und trotzdem immer lösbar: Beim Erzeugen
wird geprüft, dass alles, was das nächste Hindernis verlangt, vorher zu finden ist.

## Vorschlag: Rätsel in einer erzeugten Welt

**Die Rätsel sind von Hand gebaut, die Landschaft dazwischen wird erzeugt.** Ein Rätsel ist ein fertiger Ort (Schlucht, Wasserfall, Steinkreis), den der
Generator an eine passende Stelle setzt.

- Je Gebiet gibt es mehrere solche Orte, eine Reise zeigt nur einen Teil davon. So lohnt sich eine zweite Reise.
- Der Generator verändert nur, was die Lösung nicht zerstört: Breite, Höhe, Gewicht, Lage.
- Rätsel folgen den Regeln der Welt (Gewicht, Seil, Wasser, Feuer, Eis, Licht). Was funktionieren müsste, funktioniert, auch wenn es niemand vorgesehen hat.
- An jedem Hindernis gibt es mindestens eine Aufgabe, die zwei Leute gleichzeitig braucht: zwei tragen; einer hält, einer bohrt; einer sichert, einer klettert.
- Eine Prüfung läuft automatisch durch jede erzeugte Welt und stellt sicher, dass alles Nötige erreichbar ist.

Beispiele:

| Ort | Rätsel |
|---|---|
| Felswand | Die Kiste ist zu schwer. Ein Korb voll Steine am anderen Seilende zieht sie hoch |
| Bach | Mit Stämmen stauen: Die Furt wird trocken, und weiter unten dreht sich etwas |
| Gefrorener See | Das Eis trägt nur in der kalten Nacht, und nur, wenn man die Last verteilt |
| Steinkreis | Die Schatten am Morgen zeigen auf den versteckten Weg |

## Vorschlag: allein mühsam, zu zweit schlau

Es gibt nur einen Satz Regeln und keine getrennten Spielarten. Wer dazukommt oder geht, ändert nur, wie man es macht.

| Aufgabe | Allein | Zu zweit |
|---|---|---|
| **Balken** | an einem Ende langsam schleifen | hochheben und normal schnell laufen |
| **Feuer bohren** | Brett mit dem Fuss halten, drehen, selbst pusten. Die Glut kühlt schnell | eine Person hält und pustet, die andere dreht: viel schneller |
| **Baum fällen** | Hieb um Hieb | im Wechsel hacken |
| **Nacht** | Holz holen heisst, das Feuer allein zu lassen | eine Person hütet das Feuer, die andere geht hinaus |
| **Zusammenbrechen** | man erwacht wieder im Zelt | die andere Person wärmt einen auf |
| **Torstein** | eine Hälfte mit einem Stock verkeilen, dann die zweite | beide gleichzeitig |

**Zu dritt und zu viert:** Kein Rätsel braucht mehr als zwei. Die anderen tun gleichzeitig etwas Eigenes, zum Beispiel den zweiten Balken holen oder das Feuer hüten. Damit das Spiel nicht zu leicht wird, braucht eine
grössere Gruppe etwas mehr: mehr Holz, ein grösseres Dach.

**Worauf wir achten:** Allein muss es knapp zu schaffen sein, zu zweit muss man den Vorteil deutlich spüren. Sonst fehlt der Grund, zusammen zu spielen.

## Vorschlag: die eigene Figur

- **Der Einstieg gehört zur Geschichte:** Man hat keine Erinnerung, beugt sich vor dem Zelt über eine Pfütze und sieht zum ersten Mal sein Gesicht. Dort wählt man aus, wer man ist.
- **Zur Wahl stehen wenige, gute Teile** (gebaut): vier Gesichter mit je eigener Kleidung, fünf Frisuren oder Glatze, Stoppeln, Schnauz oder drei Bärte, Farbe von Haut, Haar und Kleidung, eine Akzentfarbe, Name.
- **Alle beginnen gleich:** gleich gross, mit Kittel, Hose und Stiefeln. Die Gesichter sind nur Spielarten für die eigene Figur, keine Klassen oder Berufe. Man erkennt sich an Haar, Akzentfarbe und Umriss.
- **Alles Weitere verdient man sich** und trägt es sichtbar. Jedes Stück passt jeder Figur und kann etwas (Vorlage: `bilder/figuren-ausruestung.jpg`):

  | Stück | Was es bringt |
  |---|---|
  | Umhängetasche, Rindenrucksack | mehr tragen |
  | Kapuzenumhang | man wird im Regen kaum nass |
  | Fellweste, Wollmantel | man friert langsamer |
  | Handschuhe | arbeiten ohne kalte Hände, Heisses anfassen |
  | hohe Stiefel | durch Bäche und Moor gehen |
  | Laterne | Licht unterwegs, und was im Wald schaut, bleibt auf Abstand |

- **Technisch:** eine gemeinsame Grundfigur mit einem Skelett. So passen Kleider, Werkzeuge und Bewegungen auf alle.

## Vorschlag: Fleiss lohnt sich

**Der Weg nach Hause ist der rote Faden, daneben ist die Welt breit.** Weiter kommt man auch ohne Fleissarbeit. Mit ihr kommt man besser, bequemer und schöner weiter.

| Was man investiert | Was man davon hat | Art |
|---|---|---|
| Bessere Rohstoffe suchen und sorgfältig arbeiten | Werkzeug in Stufen: grob, gut, meisterhaft. Weniger Hiebe, hält länger | Vorteil |
| Etwas oft tun | Können: Wer viel Holz hackt, hackt sauberer und bekommt mehr aus einem Stamm | Vorteil |
| Vorräte und Lager ausbauen | Trockenes Holz, Felle, ein Räucherplatz: Die nächste Nacht wird ruhig statt knapp | Vorteil |
| Seltenes finden, das es nur bei bestimmtem Wetter, nachts oder abseits gibt | Material für besondere Stücke | beides |
| Lange an einem Stück arbeiten | Schnitzereien am Axtstiel, Muster im Schal, Anhänger am Rucksack: Alle sehen es | Prestige |

**Regeln dafür:**

- Fleiss ist nie Pflicht, um weiterzukommen. Es gibt keine künstlichen Wartezeiten.
- Man sieht den Fortschritt an der Figur und am Lager, nicht nur an einer Zahl.
- Sammeln bleibt abwechslungsreich: Wetter, Tageszeit, Gelände und Gefahr ändern, was man findet.
- Vorteile machen etwas leichter, sie überspringen nichts. Sonst langweilt sich, wer mit guter Ausrüstung zu einer neuen Person in die Runde kommt.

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

## Vorschlag: wer später dazukommt

- **Das Zelt gehört zum Anfang.** Solange der erste Tag läuft (rund fünf Minuten), erwachen alle darin, auch wer etwas später kommt.
- **Danach kommt man den Weg entlang:** ein paar Schritte durch Nebel und Regen, den Spuren nach, bis man zwischen den Stämmen das Feuer der anderen sieht.
- **Wer schon hier war,** steht wieder dort, wo man war, und hat noch alles.

## Offen

- Warum liegt man im Zelt, und wer hat es aufgestellt?
- Gegner: Tiere, etwas Unheimliches, oder ist die Natur Gegner genug?
- Sterben: zurück ins Zelt, oder Fracht verlieren und sie holen gehen?
- Wie lange dauert eine Reise: ein Abend oder zehn Stunden?

## Gebaut: die erste Nacht

Zwei Leute erwachen im Zelt und haben nichts. Bis es dunkel wird, brauchen sie Feuer und ein Dach: Feuerstein schlagen, Axt binden, Baum fällen, den Stamm **zu zweit** tragen,
Unterstand bauen, das Feuer **zu zweit** bohren. Dann kommen Regen, Kälte und Geräusche im Wald. Am Morgen legen beide die Hand auf den Torstein. Rund zehn Minuten, genau beschrieben in `ERSTE-ZEHN-MINUTEN.md`.
