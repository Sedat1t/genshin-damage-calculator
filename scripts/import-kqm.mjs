#!/usr/bin/env node
// Collects KQM (keqingmains.com) guide links and the sample rotations from every Quick Guide.
// Needs the lunaris data in public/data (run `npm run data:lunaris` first).
//
// Usage: npm run data:kqm
//
// Output: public/data/kqm.json
//   guides:    { [lunarisCharId]: { quick?: url, full?: url } }
//   rotations: [{ guide, section, team, title, text, steps: [{ charId, actions }] }]
//   builds:    { [quickGuideUrl]: { talentPriority, er, mainStats, substats, sets, weapons } }

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://keqingmains.com";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "data", "kqm.json");
const UA = "genshin-damage-calc (fan tool; reads public guide pages)";
const CONCURRENCY = 3;

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

async function mapLimit(items, fn) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch (e) {
          console.warn(`  ! skipped: ${e.message}`);
          out[i] = null;
        }
        done++;
        process.stdout.write(`  ${done}/${items.length}\r`);
      }
    }),
  );
  process.stdout.write("\n");
  return out;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", hellip: "…" };
const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const stripTags = (s) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
const kebab = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Names KQM uses instead of the full in-game name
const SHORT_NAMES = {
  "Kaedehara Kazuha": ["Kazuha"],
  "Raiden Shogun": ["Raiden", "Raiden Shogun"],
  "Yae Miko": ["Yae", "Yae Miko"],
  "Kujou Sara": ["Sara", "Kujou Sara"],
  "Kuki Shinobu": ["Shinobu", "Kuki Shinobu"],
  "Shikanoin Heizou": ["Heizou"],
  "Kamisato Ayaka": ["Ayaka"],
  "Kamisato Ayato": ["Ayato"],
  "Arataki Itto": ["Itto"],
  "Sangonomiya Kokomi": ["Kokomi"],
  "Yumemizuki Mizuki": ["Mizuki"],
  "Yun Jin": ["Yun Jin", "Yunjin"],
  Tartaglia: ["Tartaglia", "Childe"],
};

function aliasesFor(c) {
  const names = new Set([c.name, ...(SHORT_NAMES[c.name] ?? [])]);
  if (c.name === "Traveler") names.add(`${c.element} Traveler`).add(`${c.element} MC`);
  return [...names];
}

/** Parses all sample rotations of one Quick Guide page. */
function parseRotations(html, guideCharId, matchName) {
  const out = [];
  // Walk the document in order and remember the latest heading and team caption
  const re = /<h([2-4])[^>]*>([\s\S]*?)<\/h\1>|<figcaption[^>]*>([\s\S]*?)<\/figcaption>|<p class="[^"]*\brot\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g;
  let section = "", team = "";
  let m;
  while ((m = re.exec(html))) {
    if (m[2] !== undefined) {
      section = stripTags(m[2]);
      team = "";
    } else if (m[3] !== undefined) {
      team = stripTags(m[3]);
    } else if (m[4] !== undefined) {
      const body = m[4];
      const title = stripTags((body.match(/<strong>([\s\S]*?)<\/strong>/) ?? ["", ""])[1]);
      // the rotation is everything after the title up to the first empty line (footnotes follow)
      const afterTitle = body.replace(/^[\s\S]*?<\/strong>\s*(<br\s*\/?>)?/, "");
      const main = afterTitle.split(/<br\s*\/?>\s*<br\s*\/?>/)[0];
      const text = stripTags(main.replace(/<sup>[\s\S]*?<\/sup>/g, "").replace(/<br\s*\/?>/g, " "));
      if (!text.includes(">")) continue;
      const steps = [];
      for (const seg of text.split(">")) {
        const clean = seg.replace(/[()¹²³⁴⁵⁶⁷⁸⁹⁰*]/g, " ").replace(/\bCombo\b/g, "").replace(/\s+/g, " ").trim();
        if (!clean) continue;
        // Alternatives like "Escoffier N2/Mona N2" or "Shenhe / Furina ED Q": use the first named option
        const parts = clean.split("/").map((p) => p.trim()).filter(Boolean);
        const named = parts.map((p) => ({ p, hit: matchName(p) })).filter((x) => x.hit);
        if (named.length) {
          const first = named[0];
          let actions = first.p.slice(first.hit.alias.length).trim();
          if (!actions && named.length > 1) actions = named.at(-1).p.slice(named.at(-1).hit.alias.length).trim();
          steps.push({ charId: first.hit.id, actions });
        } else if (steps.length) {
          steps[steps.length - 1].actions += ` ${clean}`; // continuation, e.g. "> N2C ED N1C" after a swap note
        }
      }
      if (steps.length) out.push({ guide: guideCharId, section, team, title, text, steps });
    }
  }
  return out;
}

// ---------- Build recommendations (Quick Guide sections) ----------

/** Splits the page into heading sections: [{ level, title, html }] (content up to the next heading of any level). */
function headingSections(html) {
  const re = /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/g;
  const heads = [];
  let m;
  while ((m = re.exec(html))) heads.push({ level: Number(m[1]), title: stripTags(m[2]), start: m.index, end: re.lastIndex });
  return heads.map((h, i) => {
    // a section includes its sub-headings until a heading of the same or higher level
    let j = i + 1;
    while (j < heads.length && heads[j].level > h.level) j++;
    return { level: h.level, title: h.title, html: html.slice(h.end, j < heads.length ? heads[j].start : undefined) };
  });
}

const cellText = (c) =>
  stripTags(c.replace(/<br\s*\/?>/g, " · ").replace(/<\/p>\s*<p[^>]*>/g, " "))
    .replace(/^[\s·]+|[\s·]+$/g, "")
    .replace(/(\s·\s*){2,}/g, " · ");
function tables(html) {
  return [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)].map((t) =>
    [...t[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => cellText(c[1]))),
  );
}

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’"“”]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function parseBuild(html, weapons, sets) {
  const secs = headingSections(html);
  const find = (re) => secs.find((x) => re.test(x.title));
  const build = {};

  const talent = find(/talent priority/i);
  const prio = talent && [...talent.html.matchAll(/<p class="[^"]*substats[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => stripTags(m[1]));
  if (prio?.length) build.talentPriority = prio;

  const er = find(/^ER Requirements?/i);
  if (er) {
    const rows = tables(er.html).flat().filter((r) => r.length >= 2 && /\d/.test(r[1]));
    if (rows.length) build.er = rows.map(([label, value]) => ({ label, value }));
  }

  const stats = find(/^Artifact Stats/i);
  if (stats) {
    // table: header row Sands/Goblet/Circlet, then one or more rows of recommendations
    for (const t of tables(stats.html)) {
      const head = t[0]?.map((c) => c.toLowerCase());
      if (!head?.includes("sands")) continue;
      build.mainStats = t.slice(1).map((row) => Object.fromEntries(head.map((h, i) => [h, row[i] ?? ""])));
    }
    const sub = [...stats.html.matchAll(/<p[^>]*>\s*<strong>\s*(?:Sub)?stats?(?: Priorit(?:y|ies))?:?\s*<\/strong>([\s\S]*?)<\/p>/gi)].map((m) =>
      stripTags(m[1].replace(/<br\s*\/?>/g, " · ")).replace(/^[:\s·]+/, ""),
    );
    // older layout: priority in a heading ("Substat Priority: ER > CRIT > HP%")
    for (const x of secs) if (/^substat priority/i.test(x.title)) sub.push(x.title.replace(/^substat priority:?\s*/i, ""));
    if (sub.length) build.substats = sub;
  }

  // ranked lists: first cell = name(s), second cell = explanation
  const ranked = (sec, list, kind) => {
    if (!sec) return [];
    const out = [];
    for (const t of tables(sec.html)) {
      for (const row of t) {
        if (row.length < 2 || !row[0]) continue;
        // header rows ("Weapon", "Sword", "Artifact Set", …)
        if (/^(weapons?|swords?|claymores?|polearms?|catalysts?|bows?|artifact sets?|sets?|name)$/i.test(row[0].trim())) continue;
        const nameCell = norm(row[0]);
        const notes = row.slice(1).join(" ");
        // names in the first cell, otherwise in the explanation (e.g. "CRIT Swords" rows)
        let ids = list.filter((x) => x.key && nameCell.includes(x.key)).map((x) => x.id);
        if (!ids.length) ids = list.filter((x) => x.key && norm(notes).includes(x.key)).map((x) => x.id);
        out.push({ name: row[0].replace(/\s+/g, " "), ids: [...new Set(ids)], note: notes.slice(0, 400), ...(kind === "set" ? { pieces: /2pc/i.test(row[0]) && !/4pc/i.test(row[0]) ? 2 : 4 } : {}) });
      }
    }
    return out;
  };
  const setList = sets.map((x) => ({ id: x.id, key: norm(x.name) }));
  const weaponList = weapons.map((x) => ({ id: x.id, key: norm(x.name) })).filter((x) => x.key.length > 3);
  const s1 = ranked(find(/^Artifact Sets/i), setList, "set");
  const w1 = ranked(find(/^Weapons/i), weaponList, "weapon");
  if (s1.length) build.sets = s1;
  if (w1.length) build.weapons = w1;
  return Object.keys(build).length ? build : null;
}

async function main() {
  const characters = JSON.parse(await readFile(path.join(ROOT, "public", "data", "characters.json"), "utf8"));
  const weapons = JSON.parse(await readFile(path.join(ROOT, "public", "data", "weapons.json"), "utf8"));
  const sets = JSON.parse(await readFile(path.join(ROOT, "public", "data", "artifactSets.json"), "utf8"));

  // alias -> character (longest aliases first so "Raiden Shogun" wins over "Raiden")
  const aliasList = [];
  for (const c of characters) for (const a of aliasesFor(c)) aliasList.push({ alias: a, id: c.id });
  aliasList.sort((a, b) => b.alias.length - a.alias.length);
  const matchName = (seg) => aliasList.find((x) => seg === x.alias || seg.startsWith(x.alias + " "));

  console.log("Reading keqingmains.com …");
  const home = await get(`${SITE}/`);
  const paths = [...new Set([...home.matchAll(/href="https:\/\/keqingmains\.com(\/[^"#?]*)"/g)].map((m) => m[1]))];
  const quick = new Set(paths.filter((p) => /^\/q\/[^/]+-quickguide\/$/.test(p)).map((p) => p.slice(3, -"-quickguide/".length)));
  const full = new Set(paths.filter((p) => /^\/[a-z0-9-]+\/$/.test(p)).map((p) => p.slice(1, -1)));

  const guides = {};
  for (const c of characters) {
    const cands = aliasesFor(c).map(kebab);
    if (c.name === "Traveler") cands.unshift(`${kebab(c.element)}-traveler`);
    const q = cands.find((s) => quick.has(s));
    const f = cands.map((s) => [...full].find((x) => x === s || new RegExp(`^${s}-\\d+$`).test(x))).find(Boolean);
    if (q || f) guides[c.id] = { quick: q ? `${SITE}/q/${q}-quickguide/` : undefined, full: f ? `${SITE}/${f}/` : undefined };
  }
  console.log(`Guide links: ${Object.keys(guides).length} characters`);

  const quickGuides = Object.entries(guides).filter(([, g]) => g.quick);
  const unique = [...new Map(quickGuides.map(([id, g]) => [g.quick, id])).entries()];
  console.log(`Quick Guides (${unique.length}) …`);
  const perGuide = await mapLimit(unique, async ([url, id]) => {
    const html = await get(url);
    return { url, rotations: parseRotations(html, id, matchName), build: parseBuild(html, weapons, sets) };
  });
  const ok = perGuide.filter(Boolean);
  const rotations = ok.flatMap((g) => g.rotations);
  const builds = Object.fromEntries(ok.filter((g) => g.build).map((g) => [g.url, g.build]));

  await writeFile(OUT, JSON.stringify({ importedAt: new Date().toISOString(), source: SITE, guides, rotations, builds }));
  console.log(`Done: ${rotations.length} sample rotations, ${Object.keys(builds).length} build recommendations → ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
