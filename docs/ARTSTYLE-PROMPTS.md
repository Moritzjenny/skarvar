# Prompts für Artstyle und Concept Art

Für einen zweiten Agenten oder ein Bildmodell. Die Prompts sind auf Englisch, weil Bildmodelle das meist am besten verstehen.

**So gehst du vor**

1. Prompt 1 (Art Director) einem Agenten geben, der Bilder machen kann. Er liefert drei Richtungen.
2. Eine Richtung auswählen. Dieses Bild ist ab jetzt das **Stilbild**.
3. Prompts 2 bis 8 einzeln laufen lassen und das Stilbild jedes Mal als Referenz mitgeben. So bleibt alles aus einem Guss.
4. Die besten Bilder in `docs/bilder/` ablegen. Danach richtet sich der Bau im Spiel.

**Die Stil-Idee (Vorschlag):** «Aus einem Holz geschnitzt», wörtlich genommen. Alles in der Welt sieht aus, als hätte es jemand mit dem
Messer geschnitzt: Bäume, Felsen, Werkzeuge, Gesichter. Breite, klare Schnittflächen, leicht unregelmässig. Das gibt einen
eigenen Look, passt zum Norden (Kerbschnitzerei) und ist im Browser günstig: wenige Polygone, die Schnitte stecken in der Normalmap.

---

## Prompt 1: Art Director (zuerst)

```text
You are the art director for SKARVAR, a small nordic survival adventure that runs directly in the web browser. Define its art style and produce the first concept art.

THE GAME
You wake up in a tent in a Scandinavian forest. You do not remember why you are here, and you have no equipment. You survive, craft tools by hand, and work your way out of the wilderness, region by region, until you get home. Every region ends at an obstacle such as a gorge, a river or a mountain pass. To cross it you build something: you span ropes, rig a cable to haul your cargo across, climb, or build a raft. Playable alone, later with up to 4 players. Third-person camera. Mood: lonely but cosy, quiet, a little mysterious, never horror. Light nordic fantasy: standing stones, old carvings, strange lights in the fog. Magic is hinted at, never flashy.

STYLE TARGET
Stylised, not photorealistic. Think of simple, chunky low-poly shapes and modest textures, lifted by beautiful modern lighting, fog and weather. Realistic proportions of light, simplified proportions of form.
The one rule that ties everything together: THE WHOLE WORLD LOOKS CARVED FROM ONE PIECE OF WOOD. Trees, rocks, tools, animals, faces and buildings all share broad, confident knife-cut planes with slightly irregular edges, as in Scandinavian flat-plane wood carving. Materials still read clearly as bark, stone, wool, leather or metal.

TECHNICAL LIMITS (the art must be buildable)
- Real-time in a browser, small download. Low polygon counts; the knife cuts live in normal maps.
- Few shared, tiling, hand-painted textures (256 to 512 px) with normal and roughness maps. No tiny noisy detail.
- Forests are built from few tree and rock types, repeated, rotated and scaled.
- View distance is hidden by fog, dense trees, cliffs and hills. Use that as a strength of the look.
- Silhouettes must be readable from 15 metres.

DELIVER
1. Three clearly different interpretations of this style, each as one 16:9 in-game-looking image of the SAME scene: the character stands beside a small tent on a forest clearing at dawn, a deep gorge with a single rope across it in the background. For each: a name, two sentences on the idea, its strengths, and its risk.
2. Your recommendation, with reasons.
3. For the recommended direction, a one-page style guide: 5 to 7 shape rules, a palette with hex codes (daylight, dusk, night by fire, winter), material rules, light and fog rules, and a list of what we never do.

AVOID
Photorealism, anime, glossy plastic, cute toy look, generic mobile-game style, horned viking helmets, glowing sci-fi runes, text or logos in images. Do not copy the characters, creatures, buildings or interface of any existing game.

Show the three images first and wait for my choice before making more.
```

---

## Stilblock (an jeden folgenden Prompt anhängen)

```text
STYLE: match the attached style image exactly. Stylised nordic survival game, real-time look, chunky low-poly forms with broad knife-cut planes as if carved from wood, hand-painted low-resolution textures with soft normal-map relief, muted natural palette with one warm accent (fire, amber, rust-red wool), soft volumetric fog, low northern sun. No text, no logos, no interface, no photorealism.
```

## Prompt 2: Stimmungsbilder

```text
Create six 16:9 in-game-looking images from a third-person camera, same character and same style in all:
1. Dawn: waking up in a small worn tent in a misty spruce forest, empty hands, no equipment.
2. Noon: a wet meadow with birches, a stream and standing stones half swallowed by moss.
3. Evening: a pit kiln smoking beside a small camp, warm light on the trees, cold blue forest behind.
4. A deep gorge: a rope spanned from cliff to cliff, a wooden crate hanging from it, the character pulling it across.
5. Night: a tiny campfire in heavy snow, faint green light far away between the trees.
6. Journey's end: a high ridge, the clouds open, and far below lies a fjord with one lit window.
```

## Prompt 3: Bäume, Pflanzen, Felsen (Baukasten)

```text
Create an asset sheet on a plain light grey background, neutral light, all objects at the same scale with a human silhouette for size:
- spruce in 3 sizes, pine, birch, dead tree, stump, fallen log
- 5 rocks from fist-sized to house-sized, 2 cliff pieces that can be repeated side by side
- fern, blueberry shrub, heather, tall grass, moss patch, mushrooms, reeds
Simple silhouettes that still look good when repeated hundreds of times. Foliage as large clustered shapes, not single leaves.
```

## Prompt 4: Spielfigur

```text
Create a character sheet of the player on a plain background: front, side, back and three-quarter view, neutral A-pose, full body.
A normal person, not a hero and not a viking warrior: simple linen shirt, wool trousers, bare forearms, worn shoes, no equipment. Slightly large hands and feet, strong simple head shape, carved facial planes, eyes readable from a distance.
Second row: light customisation on the same body: 2 body types, 4 heads of different ages and skin tones, 6 hair and beard styles, 4 colours for the shirt.
```

## Prompt 5: Ausrüstung, die mitwächst

```text
Show the SAME player character five times in a row, left to right, as the equipment grows during the journey:
1. nothing: shirt and trousers
2. stone age: grass cord belt, flint knife, stone axe, bark basket
3. clay and leather: leather apron, waterskin, clay pot on the pack, fur shoulders
4. copper: copper pickaxe, coils of rope, climbing hooks made of antler and copper, wooden carrying frame with cargo
5. bronze and early iron: thick wool and fur winter clothing, pulley and hook, ice axe, heavily loaded carrying frame
Every step must be recognisable from the silhouette alone. Everything looks self-made.
```

## Prompt 6: Werkzeuge und Handwerk

```text
Create an asset sheet on a plain background, objects large and separated:
- axe, knife, pickaxe and hammer, each in flint, copper, bronze and iron, so the material tiers are clear at a glance
- grass cord, bast rope, thick rope coil, three knots, wooden pulley, hook, cargo crate, sling, carrying frame
- raw clay pot, fired clay pot, casting mould, crucible, pit kiln in 3 stages (dug, stacked, burning), small forge, anvil
- tent, campfire, drying rack for meat, torch, small sled, raft
```

## Prompt 7: Hindernisse und Seile

```text
Create five 16:9 concept images that explain how obstacles are solved, seen slightly from above, clear enough to serve as a building plan:
1. A gorge: a single rope anchored to a tree and a rock, one person balancing across.
2. The same gorge later: two ropes and a pulley form a simple cable for cargo.
3. A fast river: a rope ferry with a small raft.
4. A cliff: a fixed climbing rope with ledges, a crate being hoisted from above.
5. A snowy pass: a loaded sled pulled uphill with a rope around a post.
Ropes sag believably. It must be visible at a glance what holds the weight.
```

## Prompt 8: Licht und Farben

```text
Take ONE simple scene (tent, three spruces, a rock, the character) and show it eight times as a grid with identical camera: clear morning, noon, golden evening, night with campfire, fog, rain, snowfall, northern lights. Below each image a strip of 6 colour swatches. The scene must stay readable in every version.
```
