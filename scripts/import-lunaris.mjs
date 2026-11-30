#!/usr/bin/env node
// Downloads character, weapon, artifact-set and enemy data from api.lunaris.moe
// and stores it compactly in public/data/*.json.
//
// Usage:  npm run data:lunaris                        (latest live version)
//         npm run data:lunaris -- --version 7.2.0
//         npm run data:lunaris -- --lang de           (language of names/texts, default: en)
//         npm run data:lunaris -- --only monsters     (reload one part: chars, weapons, sets, monsters)

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.lunaris.moe/data";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "data");
const CONCURRENCY = 6;

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const lang = arg("lang") ?? "en";

async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "genshin-damage-calc-importer" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

async function mapLimit(items, fn) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (e) {
        console.warn(`  ! skipped: ${e.message}`);
        out[i] = null;
      }
      done++;
      if (done % 25 === 0 || done === items.length) process.stdout.write(`  ${done}/${items.length}\r`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write("\n");
  return out.filter(Boolean);
}

// Lunaris listet auch Beta-Versionen (x.y.5z). Die Website selbst zeigt standardmäßig
// nur Live-Versionen (dritte Stelle < 50), daher nehmen wir die neueste davon.
function pickVersion(info) {
  if (arg("version")) return arg("version");
  const live = info.versions.filter((v) => Number(v.split(".")[2]) < 50);
  return live[0] ?? info.version;
}

const stripColor = (s) => (s ?? "").replace(/<\/?color[^>]*>/g, "").replace(/\\n/g, "\n");

function compactChar(id, list, d) {
  const info = d.info;
  const ascKey = Object.keys(list.ascensionStats).find((k) => !["hp", "atk", "def"].includes(k)) ?? null;
  const skill = (s) =>
    s && {
      name: s.name,
      icon: s.icon,
      description: stripColor(s.description),
      multipliers: s.multipliers ?? {},
    };
  const textOnly = (o) => o && typeof o === "object" ? { name: o.name, description: stripColor(o.description), params: o.params } : null;
  return {
    id,
    name: info.name,
    element: info.element,
    weapon: info.weapon,
    rarity: info.rarity === "QUALITY_ORANGE" || info.rarity === "QUALITY_ORANGE_SP" ? 5 : 4,
    icon: d.icons?.forward ?? list.CardImg,
    ascensionStat: ascKey,
    // [level, ascension, hp, atk, def, ascStatValue]
    // Der Aufstiegswert heißt in den Attributen teils anders als in der Charakterliste ("EM" statt
    // "Elemental Mastery"), daher nehmen wir einfach das zusätzliche Feld neben level/hp/atk/def.
    stats: info.attributes.map((a) => {
      const extra = Object.keys(a).find((k) => !["level", "ascension", "hp", "atk", "def"].includes(k));
      return [a.level, a.ascension, a.hp, a.atk, a.def, ascKey && extra ? Number(a[extra] ?? 0) : 0];
    }),
    skills: {
      normal: skill(d.skills?.normalattack),
      skill: skill(d.skills?.elementalskill),
      burst: skill(d.skills?.elementalburst),
    },
    passives: Object.values(d.passives ?? {}).map(textOnly).filter(Boolean),
    constellations: Object.values(d.constellations ?? {}).map(textOnly).filter(Boolean),
  };
}

function compactWeapon(id, list, d) {
  const levels = Object.keys(d.stats).map(Number).sort((a, b) => a - b);
  const subKey = Object.keys(d.stats[String(levels.at(-1))]).find((k) => k !== "atk") ?? null;
  const q = d.qualityType;
  return {
    id,
    name: d.name,
    type: d.weaponType,
    rarity: { QUALITY_ORANGE: 5, QUALITY_PURPLE: 4, QUALITY_BLUE: 3, QUALITY_GREEN: 2 }[q] ?? 1,
    icon: d.weaponIcon,
    subStat: subKey,
    // [level, atk, subStatValue]
    stats: levels.map((l) => [l, d.stats[l].atk, subKey ? Number(d.stats[l][subKey] ?? 0) : 0]),
    passive: d.passive?.name
      ? {
          name: d.passive.name,
          refinements: Object.fromEntries(
            Object.entries(d.passive.refinements ?? {}).map(([r, v]) => [r, { description: stripColor(v.description), params: v.params }]),
          ),
        }
      : null,
  };
}

function compactSet(id, d) {
  const info = d.info;
  const bonus = (b) => b && { description: stripColor(b.description), params: b.params };
  return {
    id,
    name: info.setName,
    icon: info.setIcon,
    rarity: info.qualityType === "QUALITY_ORANGE" ? 5 : 4,
    bonus2: bonus(info.setBonuses?.["2pc"]),
    bonus4: bonus(info.setBonuses?.["4pc"]),
  };
}

// RES-Werte kommen als "10%", "-20%" oder Text wie "Immune"
function parseRes(v) {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : 1000;
}

function compactMonster(id, list, d) {
  const variant = d.variants?.["1"] ?? Object.values(d.variants ?? {})[0];
  const attrs = variant?.attributes ?? [];
  const hp = attrs.map((a) => a["1pHp"]);
  // DEF folgt fast immer 5·Level+500; nur Abweichungen speichern
  const defStandard = attrs.every((a) => a.def === 5 * a.level + 500);
  return {
    id,
    name: d.name ?? list.enName,
    icon: d.icon ?? list.icon,
    type: (d.subType ?? list.subType ?? "").replace("CODEX_SUBTYPE_", ""),
    res: Object.fromEntries(Object.entries(d.elementalRes ?? {}).map(([k, v]) => [k, parseRes(v)])),
    // HP für 1 Spieler, Index = Level-1; Mehrspieler-HP ist ein fester Faktor davon
    hp,
    def: defStandard ? undefined : attrs.map((a) => a.def),
  };
}

async function main() {
  const version = pickVersion(await getJson(`${API}/version.json`));
  console.log(`lunaris data version: ${version} (language: ${lang})`);
  const base = `${API}/${version}`;

  const only = arg("only")?.split(",");
  const want = (part) => !only || only.includes(part);
  await mkdir(OUT, { recursive: true });
  const write = (name, data) => writeFile(path.join(OUT, name), JSON.stringify(data));
  const summary = [];

  if (want("chars")) {
    const charList = await getJson(`${base}/charlist.json`);
    console.log(`Characters (${Object.keys(charList).length}) …`);
    const characters = await mapLimit(Object.entries(charList), async ([id, list]) =>
      compactChar(id, list, await getJson(`${base}/${lang}/char/${id}.json`)),
    );
    await write("characters.json", characters);
    summary.push(`${characters.length} characters`);
  }

  if (want("weapons")) {
    const weaponList = await getJson(`${base}/weaponlist.json`);
    console.log(`Weapons (${Object.keys(weaponList).length}) …`);
    const weapons = await mapLimit(Object.entries(weaponList), async ([id, list]) =>
      compactWeapon(id, list, await getJson(`${base}/${lang}/weapon/${id}.json`)),
    );
    await write("weapons.json", weapons);
    summary.push(`${weapons.length} weapons`);
  }

  if (want("sets")) {
    const setList = await getJson(`${base}/artifactlist.json`);
    console.log(`Artifact sets (${Object.keys(setList).length}) …`);
    const sets = await mapLimit(Object.keys(setList), async (id) => compactSet(id, await getJson(`${base}/${lang}/artifact/${id}.json`)));
    await write("artifactSets.json", sets);
    summary.push(`${sets.length} sets`);
  }

  if (want("monsters")) {
    const monsterList = await getJson(`${base}/monsterlist.json`);
    console.log(`Enemies (${Object.keys(monsterList).length}) …`);
    const monsters = await mapLimit(Object.entries(monsterList), async ([id, list]) =>
      compactMonster(id, list, await getJson(`${base}/${lang}/monster/${id}.json`)),
    );
    // Gegner ohne Werte (z. B. Tiere ohne Kampfdaten) weglassen
    const usable = monsters.filter((m) => m.hp.length && Object.keys(m.res).length);
    await write("monsters.json", usable);
    summary.push(`${usable.length} enemies`);
  }

  await write("meta.json", { version, lang, importedAt: new Date().toISOString(), source: "https://lunaris.moe" });
  console.log(`Done: ${summary.join(", ")} → ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
