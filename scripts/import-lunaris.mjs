#!/usr/bin/env node
// Downloads character, weapon, artifact-set and enemy data from api.lunaris.moe
// and stores it compactly in public/data/*.json.
//
// Usage:  npm run data:lunaris                        (latest live version)
//         npm run data:lunaris -- --version 7.2.0
//         npm run data:lunaris -- --lang de           (language of names/texts, default: en)
//         npm run data:lunaris -- --only monsters     (reload one part: chars, weapons, sets, monsters)
//         npm run data:lunaris -- --no-beta           (skip unreleased content from the beta version)
//
// Released content comes from the latest live version. Characters, weapons, sets and enemies that
// only exist in the newest beta version are added with `unreleased: true` (data may still change).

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

// lunaris also lists beta versions (x.y.5z). The live version is the newest one below .50.
const isBeta = (v) => Number(v.split(".")[2]) >= 50;
function pickVersions(info) {
  const live = arg("version") ?? info.versions.find((v) => !isBeta(v)) ?? info.version;
  const newestBeta = info.versions.find(isBeta);
  // only use a beta that is newer than the live version (same or later minor version)
  const beta = args.includes("--no-beta") || !newestBeta || info.versions.indexOf(newestBeta) > info.versions.indexOf(live) ? null : newestBeta;
  return { live, beta };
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
    // particle generation of the Elemental Skill: [{ source, particles, chance (0–1), cd (s) }]
    energy: (d.energy ?? []).map((e) => ({
      source: e.source,
      particles: Number(e.particles) || 0,
      chance: (parseFloat(e.chance) || 100) / 100,
      cd: parseFloat(e.cd) || 0,
    })),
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

/**
 * Loads one kind of data: every entry of the live list from the live version, plus entries that only
 * exist in the beta list from the beta version (marked unreleased).
 */
async function importPart(label, listFile, detailDir, compact, versions) {
  const liveList = await getJson(`${API}/${versions.live}/${listFile}`);
  const betaList = versions.beta ? await getJson(`${API}/${versions.beta}/${listFile}`) : {};
  const jobs = [
    ...Object.entries(liveList).map(([id, entry]) => ({ id, entry, version: versions.live, unreleased: false })),
    ...Object.entries(betaList).filter(([id]) => !(id in liveList)).map(([id, entry]) => ({ id, entry, version: versions.beta, unreleased: true })),
  ];
  const extra = jobs.filter((j) => j.unreleased).length;
  console.log(`${label} (${Object.keys(liveList).length}${extra ? ` + ${extra} unreleased` : ""}) …`);
  return mapLimit(jobs, async (j) => {
    const item = compact(j.id, j.entry, await getJson(`${API}/${j.version}/${lang}/${detailDir}/${j.id}.json`));
    return j.unreleased ? { ...item, unreleased: true } : item;
  });
}

async function main() {
  const versions = pickVersions(await getJson(`${API}/version.json`));
  console.log(`lunaris data: live ${versions.live}${versions.beta ? `, unreleased from beta ${versions.beta}` : ""} (language: ${lang})`);

  const only = arg("only")?.split(",");
  const want = (part) => !only || only.includes(part);
  await mkdir(OUT, { recursive: true });
  const write = (name, data) => writeFile(path.join(OUT, name), JSON.stringify(data));
  const summary = [];
  const count = (list, what) => {
    const n = list.filter((x) => x.unreleased).length;
    summary.push(`${list.length} ${what}${n ? ` (${n} unreleased)` : ""}`);
  };

  if (want("chars")) {
    const characters = await importPart("Characters", "charlist.json", "char", compactChar, versions);
    await write("characters.json", characters);
    count(characters, "characters");
  }

  if (want("weapons")) {
    const weapons = await importPart("Weapons", "weaponlist.json", "weapon", compactWeapon, versions);
    await write("weapons.json", weapons);
    count(weapons, "weapons");
  }

  if (want("sets")) {
    const sets = await importPart("Artifact sets", "artifactlist.json", "artifact", (id, _entry, d) => compactSet(id, d), versions);
    await write("artifactSets.json", sets);
    count(sets, "sets");
  }

  if (want("monsters")) {
    const monsters = await importPart("Enemies", "monsterlist.json", "monster", compactMonster, versions);
    // drop enemies without combat stats (e.g. wildlife)
    const usable = monsters.filter((m) => m.hp.length && Object.keys(m.res).length);
    await write("monsters.json", usable);
    count(usable, "enemies");
  }

  await write("meta.json", {
    version: versions.live,
    betaVersion: versions.beta ?? undefined,
    lang,
    importedAt: new Date().toISOString(),
    source: "https://lunaris.moe",
  });
  console.log(`Done: ${summary.join(", ")} → ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
