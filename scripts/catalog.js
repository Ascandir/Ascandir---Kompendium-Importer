/**
 * Katalog aller importierbaren 5e.tools-Einträge mit Filterwerten wie auf 5e.tools.
 */
import { FiveTools, resolveCopies, mergeSubrace, keyOf } from "./data/fivetools.js";
import { lc, stripTags, uidOf, crNumber, crLabel, SCHOOL_NAMES, SCHOOLS, DAMAGE_LETTER, SIZES } from "./convert/common.js";
import { itemCategory, expandVariants, withBase, typeCode } from "./convert/item.js";
import { FEAT_CAT_LABEL, OPT_FEATURE_LABEL } from "./convert/character.js";

const cap = (s) => String(s ?? "").replace(/\b\w/g, (c) => c.toUpperCase());
const LEVEL = (l) => (l === 0 ? "Cantrip" : `${l}`);
const SIZE_LABEL = { T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", V: "Varies" };

/** Filter-Definitionen je Inhaltstyp (Reihenfolge wie bei 5e.tools). */
export const FILTERS = {
  spell: ["Source", "Level", "Class", "School", "Damage Type", "Conditions", "Saving Throw", "Spell Attack", "Components", "Duration", "Range", "Area", "Misc"],
  item: ["Source", "Type", "Rarity", "Attunement", "Damage Type", "Property", "Misc"],
  monster: ["Source", "Challenge Rating", "Type", "Size", "Speed", "Environment", "Misc"],
  feat: ["Source", "Category", "Prerequisite", "Misc"],
  optfeature: ["Source", "Feature Type", "Misc"],
  race: ["Source", "Size", "Speed", "Misc"],
  background: ["Source", "Misc"],
  class: ["Source", "Kind", "Class", "Misc"]
};

/** Sortierung der Filterwerte (sonst alphabetisch). */
export const VALUE_ORDER = {
  Level: ["Cantrip", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
  Rarity: ["None", "Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact", "Varies", "Unknown", "Unknown (Magic)"],
  Size: ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan", "Varies"],
  "Challenge Rating": ["0", "1/8", "1/4", "1/2", ...Array.from({ length: 30 }, (_, i) => String(i + 1)), "—"]
};

function miscCommon(r, src) {
  const out = [];
  if (r.srd || r.srd52) out.push("SRD");
  if (r.basicRules || r.basicRules2024) out.push("Basic Rules");
  if (src?.legacy || r.reprintedAs) out.push("Legacy");
  if (r._brew) out.push("Partnered");
  return out;
}

export class Catalog {
  constructor(urls = {}) {
    this.ft = new FiveTools(urls);
    this.ft.resolveRef = (kind, ref) => this.resolveRef(kind, ref);
    this.ft.spellClasses = (r) => this.spellClasses(r);
    this.loaded = new Set();
    this.lists = {};
    this.brewFiles = [];
  }

  get sources() { return this.ft.sources; }

  resolveRef(kind, ref) {
    if (kind === "classFeature") return this.ft.classFeature(ref);
    if (kind === "subclassFeature") return this.ft.subclassFeature(ref);
    return this.ft.find(kind, ref);
  }

  spellClasses(r) {
    const s = this.ft.db?.spellSources?.[r.source]?.[r.name];
    return [...(s?.class ?? []), ...(s?.classVariant ?? [])];
  }

  /** Grunddaten laden (Zauber, Gegenstände, Charakter-Inhalte) + Partnered-Dateien. */
  async loadBase(partneredFiles = [], progress = () => {}) {
    const key = `base|${partneredFiles.slice().sort().join(",")}`;
    if (this.loaded.has(key)) return;
    await this.ft.loadMeta();
    await this.ft.loadAll({ partneredFiles, progress });
    this.brewFiles = partneredFiles;
    this.loaded = new Set([key]);
    this.lists = {};
  }

  /** Zusatzdaten für Monster und magische Varianten. */
  async loadExtra(kind, progress = () => {}) {
    if (this.loaded.has(`extra|${kind}`)) return;
    const get = (rel, fb = {}) => this.ft.data(rel).catch((e) => { console.warn(e); return fb; });
    const db = this.ft.db;
    if (kind === "monster") {
      progress("Bestiarium wird geladen …", 0.2);
      const [index, fluffIndex, lg] = await Promise.all([get("data/bestiary/index.json"), get("data/bestiary/fluff-index.json"), get("data/bestiary/legendarygroups.json")]);
      const files = await Promise.all(Object.values(index).map((f) => get(`data/bestiary/${f}`)));
      const fluff = await Promise.all(Object.values(fluffIndex).map((f) => get(`data/bestiary/${f}`)));
      db.monster = files.flatMap((f) => f.monster ?? []);
      db.monsterFluff = fluff.flatMap((f) => f.monsterFluff ?? []);
      db.legendaryGroup = lg.legendaryGroup ?? [];
      // Partnered
      for (const f of this.brewFiles) {
        try {
          const idx = await this.ft.partneredIndex();
          const hit = idx.find((x) => x.file === f);
          if (!hit) continue;
          const bj = await this.ft.brew(hit.path);
          db.monster.push(...(bj.monster ?? []).map((m) => ({ ...m, _brew: true })));
          db.monsterFluff.push(...(bj.monsterFluff ?? []));
          db.legendaryGroup.push(...(bj.legendaryGroup ?? []));
        } catch (e) { console.warn(e); }
      }
      progress("Monster werden aufbereitet …", 0.7);
      db.monster = resolveCopies(db.monster);
      db.monsterFluff = resolveCopies(db.monsterFluff);
      db.idx.monsterFluff = new Map(db.monsterFluff.map((f) => [keyOf(f.name, f.source), f]));
      db.idx.legendaryGroup = new Map(db.legendaryGroup.map((g) => [keyOf(g.name, g.source), g]));
    }
    if (kind === "item") {
      const mv = await get("data/magicvariants.json");
      db.magicvariant = mv.magicvariant ?? [];
    }
    this.loaded.add(`extra|${kind}`);
    delete this.lists[kind];
  }

  monsterFluff(m) { return this.ft.db?.idx?.monsterFluff?.get(keyOf(m.name, m.source)) ?? null; }
  legendaryGroup(m) { return m.legendaryGroup ? this.ft.db?.idx?.legendaryGroup?.get(keyOf(m.legendaryGroup.name, m.legendaryGroup.source)) ?? null : null; }
  findBaseItem(ref) { const [n, s] = String(ref).split("|"); return this.ft.find("item", `${n}|${s ?? ""}`, "PHB"); }

  /** Liste der Einträge eines Typs: [{uid, kind, name, source, raw, f:{Filter:[Werte]}}] */
  list(kind, { variants = true } = {}) {
    const ck = `${kind}|${variants}`;
    if (this.lists[ck]) return this.lists[ck];
    const db = this.ft.db;
    const src = (r) => this.sources.info(r.source);
    const out = [];
    const push = (raw, f, extra = {}) => out.push({ uid: uidOf(kind === "class" ? (raw._kind ?? "class") : kind, raw._kind === "subclass" ? `${raw.className}: ${raw.name}` : raw.name, raw.source), kind, name: stripTags(raw.name), source: raw.source, raw, f: { Source: [raw.source], ...f, Misc: [...(f.Misc ?? []), ...miscCommon(raw, src(raw))] }, ...extra });

    if (kind === "spell") {
      for (const r of db.spell) {
        const comps = [];
        if (r.components?.v) comps.push("Verbal"); if (r.components?.s) comps.push("Somatic"); if (r.components?.m) comps.push("Material");
        if (r.components?.m?.cost) comps.push("Material with Cost"); if (r.components?.m?.consume) comps.push("Material is Consumed");
        const d = r.duration?.[0] ?? {};
        const rg = r.range ?? {};
        const range = rg.type === "point" ? ({ self: "Self", touch: "Touch", sight: "Sight", unlimited: "Unlimited" }[rg.distance?.type] ?? "Point") : rg.type === "special" ? "Special" : "Self (Area)";
        const misc = [];
        if (r.meta?.ritual) misc.push("Ritual"); if (r.duration?.some((x) => x.concentration)) misc.push("Concentration");
        if (r.scalingLevelDice || r.entriesHigherLevel) misc.push("Scaling");
        push(r, {
          Level: [LEVEL(r.level ?? 0)], School: [SCHOOL_NAMES[SCHOOLS[r.school]] ?? "Other"],
          Class: [...new Set(this.spellClasses(r).map((c) => c.name))],
          "Damage Type": (r.damageInflict ?? []).map(cap), Conditions: (r.conditionInflict ?? []).map(cap), "Saving Throw": (r.savingThrow ?? []).map(cap),
          "Spell Attack": (r.spellAttack ?? []).map((a) => ({ M: "Melee", R: "Ranged", O: "Other" }[a] ?? a)),
          Components: comps, Duration: [{ instant: "Instant", timed: "Timed", permanent: "Permanent", special: "Special" }[d.type] ?? "Special"],
          Range: [range], Area: (r.areaTags ?? []).map((a) => ({ ST: "Single Target", MT: "Multiple Targets", C: "Cube", N: "Cone", Y: "Cylinder", S: "Sphere", R: "Circle", Q: "Square", L: "Line", H: "Hemisphere", W: "Wall" }[a] ?? a)),
          Misc: misc
        }, { level: r.level ?? 0 });
      }
    } else if (kind === "item") {
      const base = db.baseitem;
      const all = [...base, ...db.item];
      if (variants && db.magicvariant) all.push(...expandVariants(db.magicvariant, base));
      const seen = new Set();
      for (const r0 of all) {
        if (r0._copy || lc(r0.name).includes("unarmed strike")) continue;
        const r = withBase(r0, (ref) => this.findBaseItem(ref));
        const k = keyOf(r.name, r.source);
        if (seen.has(k)) continue;
        seen.add(k);
        const misc = [];
        if (r.rarity && !["none", "unknown"].includes(lc(r.rarity))) misc.push("Magic"); else misc.push("Mundane");
        if (r._isVariant) misc.push("Magic Variant");
        if (r.charges) misc.push("Charges"); if (r.curse) misc.push("Cursed"); if (r.sentient) misc.push("Sentient"); if (r.attachedSpells) misc.push("Has Spells");
        push(r, {
          Type: [itemCategory(r)], Rarity: [cap(r.rarity ?? "none")], Attunement: [r.reqAttune ? "Requires Attunement" : "No Attunement"],
          "Damage Type": r.dmgType ? [cap(DAMAGE_LETTER[r.dmgType])] : [], Property: (r.property ?? []).map((p) => String(p?.uid ?? p).split("|")[0]).map((p) => ({ V: "Versatile", "2H": "Two-Handed", F: "Finesse", L: "Light", H: "Heavy", R: "Reach", T: "Thrown", A: "Ammunition", LD: "Loading", S: "Special", RLD: "Reload", BF: "Burst Fire" }[p] ?? p)),
          Misc: misc
        });
      }
    } else if (kind === "monster") {
      for (const m of db.monster ?? []) {
        const cr = crNumber(m.cr);
        const t = typeof m.type === "object" ? m.type.type : m.type;
        const misc = [];
        if (m.legendary) misc.push("Legendary"); if (m.mythic) misc.push("Mythic"); if (m.spellcasting) misc.push("Spellcaster"); if (m.isNpc) misc.push("NPC");
        if (m.hasToken) misc.push("Has Token"); if (m.isNamedCreature) misc.push("Named Creature");
        push(m, {
          "Challenge Rating": [crLabel(cr)], Type: [cap(typeof t === "object" ? (t.choose ?? []).join("/") : t)], Size: (m.size ?? []).map((s) => SIZE_LABEL[s] ?? s),
          Speed: Object.keys(m.speed ?? {}).filter((k) => ["walk", "fly", "swim", "climb", "burrow"].includes(k)).map(cap), Environment: (m.environment ?? []).map(cap), Misc: misc
        }, { cr });
      }
    } else if (kind === "feat") {
      for (const r of db.feat) {
        const pre = [];
        for (const p of r.prerequisite ?? []) { if (p.level) pre.push("Level"); if (p.ability) pre.push("Ability"); if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) pre.push("Spellcasting"); if (p.race) pre.push("Species"); if (p.feat) pre.push("Feat"); if (p.other) pre.push("Other"); }
        push(r, { Category: [FEAT_CAT_LABEL[r.category] ?? (r.category ? r.category : "Other")], Prerequisite: pre.length ? [...new Set(pre)] : ["None"], Misc: r.repeatable ? ["Repeatable"] : [] });
      }
    } else if (kind === "optfeature") {
      for (const r of db.optionalfeature) push(r, { "Feature Type": (r.featureType ?? []).map((t) => OPT_FEATURE_LABEL[t] ?? t) });
    } else if (kind === "race") {
      const races = db.race.filter((r) => !r._versions || true);
      for (const r of races) {
        const subs = db.subrace.filter((s) => lc(s.raceName) === lc(r.name) && lc(s.raceSource) === lc(r.source));
        const list = subs.length && !subs.every((s) => !s.name) ? subs.filter((s) => s.name).map((s) => mergeSubrace(r, s)) : [r];
        if (subs.some((s) => !s.name)) list.unshift(mergeSubrace(r, subs.find((s) => !s.name)));
        for (const x of list) {
          const misc = [];
          if (x.darkvision) misc.push("Darkvision"); if (x._subName) misc.push("Subrace");
          const spd = typeof x.speed === "object" ? x.speed : { walk: x.speed };
          push(x, { Size: (x.size ?? []).map((s) => SIZE_LABEL[s] ?? s), Speed: Object.keys(spd).filter((k) => spd[k]).map(cap), Misc: misc });
        }
      }
    } else if (kind === "background") {
      for (const r of db.background) push(r, {});
    } else if (kind === "class") {
      for (const r of db.class) push({ ...r, _kind: "class" }, { Kind: ["Class"], Class: [r.name] });
      for (const r of db.subclass) push({ ...r, _kind: "subclass" }, { Kind: ["Subclass"], Class: [r.className] });
    }
    out.sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
    this.lists[ck] = out;
    return out;
  }

  /** Alle Filterwerte einer Liste. */
  filterValues(kind, list) {
    const vals = {};
    for (const k of FILTERS[kind]) vals[k] = new Set();
    for (const e of list) for (const [k, arr] of Object.entries(e.f)) for (const v of arr) if (v) (vals[k] ??= new Set()).add(v);
    const out = {};
    for (const [k, set] of Object.entries(vals)) {
      const order = VALUE_ORDER[k];
      out[k] = [...set].sort((a, b) => (order ? (order.indexOf(a) - order.indexOf(b)) : 0) || String(a).localeCompare(String(b)));
    }
    return out;
  }
}

export { cap, SIZES, typeCode };
