# Die ersten zehn Minuten: «Die erste Nacht»

Stand 23.12.2026: **gebaut und spielbar** (`npm run dev`), aus den eigenen Augen. Ein Ort, eine Nacht, allein oder bis zu viert.
Beschrieben ist die Runde zu zweit. Allein geht alles auch, nur mühsamer (Tabelle in `KONZEPT.md`). Alle Zahlen stehen in `src/gemeinsam/daten.js`.

**Oben links steht immer, was jetzt dran ist,** darunter wie es geht und wozu. Geschafftes bekommt einen Haken, dann leuchtet das Nächste auf. Moritz blieb beim ersten Spielen nach dem Feuer
stecken, weil dort nur «Übersteh die Nacht» stand. Die Ziele stehen in `ziele()` (`src/gemeinsam/aktionen.js`).

## Die Geschichte

Zwei Leute erwachen in einem gelben Zelt und wissen nicht, warum. Jede Person hat nur eines in der Hand: **eine halbe Holzscheibe mit einem eingeritzten halben Bogen.**
Im Zelt hängt ein **dritter Schal**, grau, noch feucht. Die Feuerstelle ist kalt. Fussspuren führen vom Zelt in den Wald und enden vor einem geborstenen Torstein.

Wer allein spielt, erwacht neben einem leeren Schlafplatz. Darauf liegt die zweite halbe Scheibe.

Jemand war hier, hat das Zelt aufgestellt, und ist ohne sie weitergegangen. Gesagt wird das nie. Man sieht es.

Am Morgen passen die zwei Scheiben in die zwei Hälften des Steins. Er zeigt den Weg: Weit unten im Tal brennen zwei Fenster. Und auf der anderen Seite hängt ein
Fetzen grauer Wolle am Ast.

**Die Fragen, die bleiben:** Wer war die dritte Person? Warum hat sie uns zurückgelassen? Wartet zu Hause jemand?

**Wer erst dazustösst, wenn es schon regnet,** erwacht nicht mehr im Zelt, sondern kommt den Weg vom Torstein her: «Du bist den Spuren im Moos gefolgt.» Dann sieht man das Feuer der anderen.

## Minute für Minute

### 0:00 Erwachen

- **Man sieht:** Schwarz, dann gelben Stoff, durch den graues Licht fällt. Neben einem liegt die andere Person. Draussen Nebel, Fichten, eine kalte Feuerstelle, ein flacher Stein, ein grosser Fels.
- **Man tut:** die halbe Scheibe vors Gesicht heben, aufstehen, hinauskriechen, sich umsehen. Die eigenen Hände, Ärmel und das Band am Handgelenk sieht man immer.
- **Man findet heraus:** Ich habe nichts. Wir sind zu zweit. Da hängt ein dritter Schal.
- **Technisch:** Beide Browser rechnen den Wald aus derselben Zahl, übertragen werden nur Personen und Veränderungen. Während der schwarzen Sekunden wird alles vorgewärmt, damit danach nichts ruckelt.

### 0:45 Sammeln

- **Man sieht:** Feuerstein glänzt matt im Moos, Stöcke liegen unter den Bäumen, trockenes Gras steht hell zwischen den Steinen. Die Spuren führen weg vom Lager.
- **Man tut:** aufteilen und suchen. In die Taschen passt wenig: drei Feuersteine, fünf Stöcke, zehn Büschel Gras, drei Tannenäste.
- **Man findet heraus:** In der Nähe liegt nur das Nötigste, weiter draussen mehr. Der Nebel verschluckt die andere Person schnell.
- **Technisch:** Der Gastgeber (Server) entscheidet, wer etwas bekommt. Greifen beide gleichzeitig zu, hat es nur eine Person.

### 2:00 Klinge und Axt

- **Man sieht:** den Feuerstein von nahem, darin mit heller Linie eine Klinge. Innen ist er blau und klar, aussen stumpf und braun: Das muss weg. Das Spiel zählt mit, die letzten Stücke leuchten.
- **Man tut:** alles wegschlagen, was über die Linie ragt. Der Stein bricht genau dort, wo sie gezeichnet ist. Kurz drücken: kleiner Splitter. Lang drücken: grosser, aber riskant. Weggelegt bleibt der Stein, wie er ist. Dann mit Stock und Gras eine Axt binden.
- **Man findet heraus:** Zu gierig, und der Stein bricht. Beim zweiten Mal kann man es besser. Je weniger von der Klinge verloren geht, desto besser wird sie: **grob, gut, sauber**. Mit der sauberen Axt fällt ein Baum nach 8 statt 13 Hieben, und eine bessere Klinge kann man jederzeit nachrüsten.
- **Technisch:** kleines Spiel im Browser der einen Person, der Server erfährt nur das Ergebnis. Die andere sammelt inzwischen weiter.

### 3:15 Der erste Baum

- **Man sieht:** Späne, der Stamm zittert, es knarrt, er kippt.
- **Man tut:** hacken, ausweichen, zerlegen. Schlägt man abwechselnd, zählt jeder Hieb doppelt.
- **Man findet heraus:** Der Baum fällt **von einem weg**. Also vorher schauen, wo die andere Person steht. Dicke Bäume schafft eine Steinaxt nicht.
- **Technisch:** Jolt rechnet den Fall auf dem Server, alle sehen denselben. Trifft er jemanden, liegt die Person kurz im Moos und friert.

### 4:30 Tragen

- **Man sieht:** einen Balken, den eine Person nur mühsam schleifen kann.
- **Man tut:** Beide greifen ein Ende und gehen im gleichen Tempo um Bäume und Felsen herum zum Unterstand. Dreimal.
- **Man findet heraus:** Zu zweit geht es viel schneller, aber nur mit Absprache. Zieht eine Person zu schnell, entgleitet er.
- **Technisch:** Der Balken hängt zwischen den beiden Figuren. Jeder Browser hält die eigene Figur im richtigen Abstand, der Server lässt ihn fallen, wenn es nicht mehr passt.

### 5:30 Der Regen

- **Man sieht:** Das Licht wird blau, die ersten Tropfen, Pfützen, ein letzter warmer Streifen am Himmel. Der Atem wird sichtbar.
- **Man tut:** das Dach mit Tannenästen decken, Holz und Gras aufschichten, alles auf einmal.
- **Man findet heraus:** Im Regen brennt ohne Dach nichts. Wer nass ist, friert schneller.
- **Technisch:** Tageszeit, Regen und Nebel folgen einer gemeinsamen Uhr. Der Regen selbst wird nur im Browser gezeichnet.

### 6:30 Feuer

- **Man sieht:** Rauch, einen roten Punkt, dann Flammen, und wie der ganze Unterstand golden wird. **Das ist der schönste Moment der zehn Minuten.**
- **Man tut:** Eine Person drückt das Brett auf den Boden, die andere dreht den Stab (A und D im Wechsel). Wenn es glüht, muss die erste im richtigen Moment pusten.
- **Man findet heraus:** Lässt eine los, kühlt die Glut schnell ab. Allein hält man das Brett mit dem Fuss und braucht mehr Anläufe.
- **Man darf auch zuerst Feuer machen.** Bis zur Nacht brennt es sehr sparsam. Aber ohne Dach löscht es der Regen, und das sagt das Spiel sofort.
- **Wer früh fertig ist,** sammelt Stöcke für die Nacht oder setzt sich hin: Dann vergeht der Rest des Tages zehnmal so schnell.
- **Technisch:** Beide Eingaben laufen auf dem Server zusammen. Das Feuer ist die einzige warme Lichtquelle der Szene.

### 7:30 Die Nacht

- **Man sieht:** einen kleinen Kreis Licht, dahinter nichts. Dann zwei Punkte zwischen den Stämmen. Dann sechs.
- **Man tut:** am Feuer sitzen und es füttern, ohne aufzustehen. Das Holz reicht selten ganz: Allein muss man zwei- bis dreimal hinaus, zu zweit einmal, während die andere Person das Feuer hütet.
- **Man findet heraus:** Was da schaut, meidet das Feuer und wird mutig, wenn es klein wird. Es greift nicht an, aber in seiner Nähe wird einem eiskalt. Wer zusammenbricht, kann von der anderen Person aufgewärmt werden.
- **Technisch:** Drei Schattenwesen auf dem Server mit einer einfachen Regel: Abstand zum Feuer, sonst zur nächsten Person. Sitzen alle am Feuer, läuft die Zeit schneller, bis das Feuer Holz braucht.

### 10:00 Der Morgen

- **Man sieht:** Der Regen hört auf, der Nebel wird golden. Zum ersten Mal ist die Welt schön, genau wie auf dem Stilbild.
- **Man tut:** den Spuren zum Torstein folgen und die zwei Scheiben gleichzeitig einsetzen.
- **Man findet heraus:** Die halben Bogen ergeben zusammen einen ganzen. Der Weg geht weiter, zwei Fenster leuchten im Tal, und da hängt graue Wolle.
- **Technisch:** Zu zweit setzt man beide Hälften gleichzeitig ein, allein verkeilt man die erste mit einem Stock. Während der Schlussszene kann das nächste Gebiet laden.

## Warum es Spass macht

1. **Miteinander reden müssen.** «Stopp, links, nicht so schnell!» Tragen, Feuer und Torstein gehen zusammen viel besser, und alle drei können lustig schiefgehen.
2. **Mit den Händen lernen.** Die zweite Klinge gelingt besser als die erste. Man wird selbst besser, nicht eine Zahl.
3. **Der Baum.** Alles, was fällt, ist echt gerechnet, und jemand steht immer falsch.
4. **Vom Kalten ins Warme.** Fünf Minuten Grau, dann Feuer. Und nach der Nacht Gold.
5. **Kleine Entscheidungen, die zählen.** Noch einen Baum, oder schon Feuer? Wer geht hinaus ins Dunkle?

## Was einen antreibt

| Wann | Antrieb |
|---|---|
| Sekunden | Der nächste Handgriff ist immer sichtbar und nah, und oben links steht, wozu er gut ist |
| Minuten | Es wird dunkel. Niemand zeigt eine Uhr, das Licht reicht als Warnung |
| Die ganze Runde | Die Nacht überstehen, ohne einander zu verlieren |
| Danach | Wer war die dritte Person, und wessen Fenster leuchten dort unten? |

## Wenn es schiefgeht

Bricht eine Person zusammen, kann die andere sie retten. Brechen beide zusammen, oder ist man allein, wird es schwarz, und man erwacht wieder im gelben Zelt am selben Nachmittag. Der dritte Schal hängt
noch da. Später im Spiel könnte sich herausstellen, dass das kein Zufall ist.

Allein kann man das Spiel anhalten. Zu zweit läuft die Nacht weiter, wer kurz weg muss, bleibt stehen.

## Was wir damit prüfen

- Reden zwei Leute dabei von selbst miteinander, und lachen sie?
- Schafft man es beim ersten Mal knapp, ohne Erklärung?
- Will man am Schluss wissen, wie es weitergeht?

Bei dreimal Ja bauen wir von hier aus weiter. Sonst ändern wir die Nacht, bevor mehr Welt dazukommt.
