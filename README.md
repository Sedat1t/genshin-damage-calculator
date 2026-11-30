# Genshin Damage Calculator

Schadens- und DPS-Rechner für Genshin Impact.

- **Spieldaten** (Charaktere, Waffen, Artefakt-Sets, Gegner): [lunaris.moe](https://lunaris.moe)
- **Dein Inventar** (Level, Talente, Waffen, Artefakte): GOOD-Export, z. B. aus Genshin Optimizer
- **Guides, Beispielrotationen, Build-Empfehlungen**: [keqingmains.com](https://keqingmains.com) (KQM)

Die Oberfläche ist auf Englisch, diese Anleitung auf Deutsch.

## Starten

Benötigt Node.js 20+.

```bash
npm install
npm run data:all     # lädt Spieldaten (lunaris.moe) und KQM-Guides nach public/data – beim ersten Mal nötig
npm run dev          # http://localhost:5173
```

Die importierten Daten liegen nicht im Repository, sondern werden mit `npm run data:all` erzeugt
(Spieldaten © HoYoverse über lunaris.moe, Guide-Inhalte © keqingmains.com).

## Befehle

| Befehl | Was er macht |
|---|---|
| `npm run dev` | Startet die Seite lokal mit automatischem Neuladen |
| `npm test` | Führt alle Tests aus (Formeln, Parser, Team, KQM) |
| `npm run build` | Prüft die Typen und baut die fertige Seite nach `dist/` |
| `npm run data:lunaris` | Lädt Spieldaten neu von lunaris.moe (nach einem Game-Patch) |
| `npm run data:kqm` | Lädt Guide-Links, Beispielrotationen und Build-Empfehlungen neu von KQM |
| `npm run data:all` | Beides nacheinander |

Optionen für `data:lunaris`: `-- --version 7.2.0` (bestimmte Version), `-- --only monsters`
(nur ein Teil: `chars`, `weapons`, `sets`, `monsters`), `-- --lang de` (Sprache der Texte).
Beta-Versionen (x.y.5z) werden standardmäßig übersprungen.

## Online-Version (GitHub Pages)

Die Seite läuft unter **https://sedat1t.github.io/genshin-damage-calculator/** – diesen Link kannst du weitergeben.
Jeder Besucher importiert seinen eigenen GOOD-Export; die Daten bleiben in seinem Browser.

- **Code ändern:** einfach `git push` – der Workflow `.github/workflows/deploy.yml` baut die Seite neu (ca. 1–2 Minuten).
- **Nach einem Game-Patch:** auf GitHub → *Actions* → *Deploy to GitHub Pages* → *Run workflow* (Häkchen „Refresh data“).
  Dann werden die Daten frisch von lunaris.moe und KQM geladen. Bei normalen Pushes wird die letzte Kopie aus dem Cache verwendet.

## Aufbau der Seite

| Reiter | Inhalt |
|---|---|
| **Build** | Charakter (Level, Konstellation, Talente) + Unterreiter *Weapon*, *Artifacts*, *Buffs & effects*, jeweils mit KQM-Empfehlungen |
| **Damage** | Schaden pro Angriff (ohne Krit / Krit / Durchschnitt) und transformative Reaktionen |
| **Team rotation & DPS** | Rotation aus Aktionen, DPS, Anteil pro Charakter, KQM-Beispielrotationen |
| **Enemy** | Gegner aus lunaris (RES, DEF, HP), Level, Spielerzahl |
| **Import** | GOOD-Datei laden, Stand der Spiel- und KQM-Daten |

Links ist immer das Team (4 Plätze), rechts in *Build* und *Damage* die aktuellen Werte.
Alles wird im Browser gespeichert (localStorage, Schlüssel siehe `src/app/storage.ts`).

## Projektstruktur

```
scripts/
  import-lunaris.mjs     Spieldaten von lunaris.moe → public/data/*.json
  import-kqm.mjs         KQM-Guides → public/data/kqm.json

public/data/             Importierte Daten (von den Skripten erzeugt, nicht in Git)
examples/
  example-good.json      Kleines Beispiel-Inventar zum Ausprobieren

src/
  main.tsx               Einstiegspunkt
  App.tsx                Hülle: lädt Daten, hält den Zustand, schaltet die Reiter um

  app/                   Klebstoff zwischen Daten und Oberfläche
    loadData.ts            lädt public/data/*.json
    storage.ts             Speichern/Laden im Browser (inkl. Migration alter Stände)
    defaultBuild.ts        Start-Build eines Charakters (aus GOOD oder Standardwerte)

  model/                 Gemeinsame Begriffe
    types.ts               Datentypen (Charakter, Waffe, GOOD, Stats, Effekte …)
    statKeys.ts            Stat-Schlüssel, Anzeigenamen, Elementfarben, Artefakt-Hauptwerte
    assets.ts              Bild-URLs (Icons von lunaris.moe)

  calc/                  Die eigentliche Rechnerei – ohne Oberfläche, gut testbar
    characterStats.ts      Grundwerte aus Level/Aufstieg, Waffe, Artefakte → finale Stats
    talentMultipliers.ts   Liest Talent-Multiplikatoren ("48.39%", "11.41% Max HP" …) → Treffer
    damageFormula.ts       Schadensformel, DEF/RES, Verdampfen/Schmelzen, Verschärfen/Ausbreiten, transformative Reaktionen
    setAndWeaponEffects.ts Set-Boni (2er automatisch, 4er gepflegt) und Waffenpassive (Texterkennung)
    evaluateBuild.ts       Fügt einen Build zusammen → Stats + Effektliste
    teamBuffs.ts           Elementresonanz, Team-Effekte, Support-Buffs (Bennett, Furina …)
    rotation.ts            Rotation → Schaden pro Aktion, DPS, Zeit bis Sieg
    *.test.ts              Tests dazu

  sources/               Externe Formate
    goodFormat.ts          GOOD-Import, Namens-Schlüssel ("Hu Tao" → "HuTao")
    kqmGuides.ts           KQM-Notation ("tEPQ", "2[C]") → Aktionen, Build-Empfehlungen

  components/            Oberfläche, nach Reitern sortiert
    common/                Wiederverwendbares: Tabs, Filter-Chips, Level-Auswahl
    team/                  Team-Plätze, Charakterliste mit Filtern
    build/                 Build-Reiter: Charakter, Waffe, Artefakte, Buffs, Werte, KQM-Empfehlungen
    damage/                Damage-Reiter
    rotation/              Team rotation & DPS
    enemy/                 Gegnerauswahl
    import/                GOOD-Import und Datenübersicht

  styles/                CSS, nach Bereichen (Reihenfolge in index.css)
```

### Wo ändere ich was?

| Ich möchte … | Datei |
|---|---|
| einen 4er-Set-Effekt ergänzen | `src/calc/setAndWeaponEffects.ts` → `SET_4PC` |
| einen Support-Buff ergänzen (z. B. neuer Charakter) | `src/calc/teamBuffs.ts` → `SUPPORTS` |
| eine Formel prüfen oder ändern | `src/calc/damageFormula.ts` |
| einen neuen Stat oder Anzeigenamen | `src/model/statKeys.ts` → `STAT_LABELS` |
| eine Vorlage unter „Custom buffs“ | `src/components/build/BuffsPanel.tsx` → `PRESETS` |
| das Aussehen anpassen | `src/styles/` |

## Was gerechnet wird

- Schadensformel nach KQM: (Talent × Stat × Base-DMG-Multiplier + flacher Schaden) × (1 + DMG-Bonus) × Krit × DEF × RES × Verdampfen/Schmelzen
- Verschärfen/Ausbreiten als flacher Zusatz; transformative Reaktionen mit Level-Multiplikator und EM-Bonus
- Lunar-Reaktionen nach dem KQM Lunar Reaction Guide: Talentteile, die als Lunar-Bloom/-Charged/-Crystallize zählen
  (z. B. Nefers Shades, Laumas Hold-Skill, Columbina), mit eigenem EM-Bonus 6·EM/(EM+2000), ohne DEF und ohne normalen DMG-Bonus;
  Lunar-Charged/-Crystallize-Reaktion für den stärksten Beitragenden (60 %)
- Stellar-Glimmer-Reaktionen nach dem KQM Stellar Reaction Guide: Stellar-Conduct-Treffer (×1–2 je nach Treffern im
  Polestar Field) und Stellar-Swirl-Treffer (Sandrone, Odette, Anastasya, Danica, Vesna, Mitya, Cryo-Traveler, Qiqi …),
  Stellar-Swirl-Reaktion (Anemo-Treffer 0,75, Vortex 2/3), Polestar-Field-Buffs und „Stellar Jubilee“-Basisboni
- Team aus 4 Charakteren: Resonanz, Team-Effekte von Sets/Waffen, Support-Buffs mit Werten aus den lunaris-Talentdaten
- Rotation & DPS nach der Methodik der KQM Theorycrafting Library:
  - Schritte in KQM-Notation („Bennett EQ > Hu Tao E 3[N2C] Q“), als Text eintippen oder aus ~1.500 KQM-Beispielrotationen
  - Zeitachse: Dauer pro Schritt (geschätzt, änderbar), Rotationsdauer = Summe; Timeline mit Buff-Fenstern
  - Support-Buffs nur innerhalb ihres Fensters (Dauer aus den lunaris-Talentdaten, z. B. Bennett Q 12 s)
  - Reaktionsanteil pro Schritt („70 % verdampft“), Trefferzahl pro Zeile für Beschwörungen/DoTs, Infusion
  - Energie: Partikel pro Fertigkeit (lunaris), gleiches/anderes Element, auf/neben dem Feld → benötigte ER

## Bekannte Grenzen

- Charakter-Passive und Konstellationen werden nicht automatisch angewendet → „Custom buffs“.
- Waffenpassive werden aus dem englischen Text erkannt – bitte die Häkchen prüfen.
- Reaktions-Level-Multiplikator: Lv. 95 und 100 laut KQM, Zwischenstufen interpoliert. Bei Lunar-Charged-Reaktionen zählt nur der gewählte Charakter als Beitragender.
- Keine Frame-Daten: Die Rotationsdauer gibst du selbst ein. KQM-Notation zählt Eingaben, nicht Treffer von Beschwörungen/DoTs.
