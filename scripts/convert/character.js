/**
 * Charakter-Inhalte: Talente, optionale Merkmale, Spezies, Hintergründe, Klassen, Unterklassen, Merkmale.
 * Alle Verweise (ItemGrant) zeigen auf Dokumente im selben Import – ctx.ref() reserviert dafür IDs.
 */
import { ID, lc, slug, html, plain, rawText, sourceField, uidOf, stripTags, abilityKey, SIZES, DAMAGE_TYPES, CONDITIONS, rid, uniq } from "./common.js";
import { compileAutomation } from "./compile.js";
import { textEffects } from "./rules.js";
import { parseProfs, parseAbility, weaponProfKey, ARMOR_PROF, TOOL_BY_KEY, LANG_BY_KEY } from "../data/cc-rules.js";

const ABS = ["str", "dex", "con", "int", "wis", "cha"];
export const FEAT_CAT = { O: "origin", G: "general", FS: "fightingStyle", "FS:P": "fightingStyle", "FS:R": "fightingStyle", EB: "epicBoon", D: "general", DG: "general" };
export const FEAT_CAT_LABEL = { O: "Origin", G: "General", FS: "Fighting Style", "FS:P": "Fighting Style", "FS:R": "Fighting Style", EB: "Epic Boon", D: "Dragonmark", DG: "Dark Gift" };

/* -------------------------------------------- */
/*  Spieler-Merkmal → Bauplan                   */
/* -------------------------------------------- */

const NUMW = { once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5 };

/** Aktivierung, Nutzungen, Rettungswürfe und Dauer-Effekte aus einem Merkmalstext. */
export function pcFeatureSpec(entries, name) {
  const raw = rawText(entries);
  const txt = plain(entries);
  let activation = null;
  if (/as a Bonus Action|take a Bonus Action|use a Bonus Action/i.test(txt)) activation = "bonus";
  else if (/as a Reaction|use your Reaction|take a Reaction/i.test(txt)) activation = "reaction";
  else if (/(?:take|as) (?:a|the) Magic action|as an action|as an Action|use an action|take an action to|Utilize action/i.test(txt)) activation = "action";
  let uses = null;
  let m;
  if ((m = txt.match(/(once|twice|one|two|three) times? (?:per|before you finish a|until you finish a) (Long|Short)(?: or Long)? Rest/i)) || (m = txt.match(/(once|twice) per (Long|Short) Rest/i))) uses = { max: NUMW[lc(m[1])] ?? 1, per: lc(m[2]) === "short" ? "sr" : "lr" };
  else if ((m = txt.match(/(?:can't|cannot) (?:use|do) (?:this|it) again until you finish a (Long|Short)(?: or Long)? Rest/i))) uses = { max: 1, per: lc(m[1]) === "short" ? "sr" : "lr" };
  if ((m = txt.match(/a number of times equal to your Proficiency Bonus[^.]*?(Long|Short)/i))) uses = { max: "@prof", per: lc(m[1]) === "short" ? "sr" : "lr" };
  else if ((m = txt.match(/a number of times equal to your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) modifier[^.]*?(Long|Short)/i))) uses = { max: `max(1, @abilities.${abilityKey(m[1])}.mod)`, per: lc(m[2]) === "short" ? "sr" : "lr" };

  const tf = textEffects(raw, { name });
  const activities = [];
  const effects = [];
  const sv = txt.match(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/);
  if (activation || uses) {
    const act = { type: activation ?? "special" };
    if (sv && !/you (?:have|gain) advantage on/i.test(txt)) {
      const dcAb = txt.match(/DC (?:equals|=) 8 \+ your (\w+) modifier/i)?.[1];
      activities.push({ type: "save", activation: act, uses, save: { abilities: [abilityKey(sv[1])], onSave: /half/i.test(txt) ? "half" : "none" },
        damage: [...raw.matchAll(/\{@damage ([^}|]+)[^}]*\}\)?\s*([A-Za-z]+)?/g)].slice(0, 1).map((d) => ({ formula: d[1], types: DAMAGE_TYPES.includes(lc(d[2])) ? [lc(d[2])] : [] })),
        _dcAbility: dcAb ? abilityKey(dcAb) : null });
    } else if (/regains? [^.]{0,40}?Hit Points/i.test(txt) && raw.match(/\{@dice ([^}|]+)/)) {
      activities.push({ type: "heal", activation: act, uses, healing: { formula: raw.match(/\{@dice ([^}|]+)/)[1], type: "healing" } });
    } else {
      activities.push({ type: "utility", activation: act, uses, effects: tf.effects.map((e) => e.id) });
      effects.push(...tf.effects);
    }
  } else if (tf.effects.length) {
    for (const e of tf.effects) { e.transfer = true; effects.push(e); }
  }
  const complex = (!!activation && activities[0]?.type === "utility" && /damage|saving throw|bonus|advantage|temporary hit points/i.test(txt) && !effects.length);
  return { spec: { activities, effects }, uses, complex };
}

/** Merkmal-Item (Klasse, Unterklasse, Spezies, Hintergrund, Talent-Option). */
export function featureDoc({ name, entries, type = "class", subtype = "", requirements = "", raw = null, ft, uid, id = null, level = null }) {
  const { spec, uses, complex } = pcFeatureSpec(entries ?? [], stripTags(name));
  const fx = compileAutomation(spec, { kind: "feat" });
  for (const a of spec.activities) if (a._dcAbility) {
    const act = Object.values(fx.activities).find((x) => x.type === "save");
    if (act) act.save.dc = { calculation: a._dcAbility, formula: "" };
  }
  return {
    _id: id ?? rid(), name: stripTags(name), type: "feat", img: "icons/svg/book.svg",
    system: {
      description: { value: html(entries ?? [], ft), chat: "" },
      type: { value: type, subtype }, requirements,
      source: raw ? sourceField(raw, ft) : {},
      identifier: slug(name),
      uses: uses ? { max: String(uses.max), spent: 0, recovery: [{ period: uses.per, type: "recoverAll", formula: "" }] } : { max: "", spent: 0, recovery: [] },
      activities: fx.activities
    },
    effects: fx.effects,
    flags: { [ID]: { uid, source: raw?.source, auto: "rules", needsAI: complex, level } }
  };
}

/* -------------------------------------------- */
/*  Proficiencies → Trait-Advancement           */
/* -------------------------------------------- */

const toolPool = (k) => { const t = TOOL_BY_KEY[k]; return t ? `tool:${t.cat === "other" ? "" : `${t.cat}:`}${k}`.replace("::", ":") : null; };
const langPool = (k) => {
  const l = LANG_BY_KEY[k];
  if (!l) return null;
  if (["aquan", "auran", "ignan", "terran"].includes(k)) return `languages:exotic:primordial:${k}`;
  return `languages:${l.std ? "standard" : "exotic"}:${k}`;
};

function traitAdv({ title, grants = [], choices = [], level = 0, mode = "default", classRestriction = null }) {
  if (!grants.length && !choices.length) return null;
  const a = { _id: rid(), type: "Trait", level, title, configuration: { mode, allowReplacements: false, grants: uniq(grants), choices }, value: { chosen: [] } };
  if (classRestriction) a.classRestriction = classRestriction;
  return a;
}

/** Fertigkeiten, Werkzeuge, Sprachen, Waffen, Rüstungen, Resistenzen eines 5e.tools-Eintrags. */
function profAdvancements(raw, { level = 0, classRestriction = null } = {}) {
  const out = [];
  const sk = parseProfs(raw.skillProficiencies, "skill");
  out.push(traitAdv({ title: "Skill Proficiencies", level, classRestriction, grants: sk.fixed.filter((k) => !k.startsWith("custom:")).map((k) => `skills:${k}`), choices: sk.choices.map((c) => ({ count: c.count, pool: c.from.map((k) => `skills:${k}`) })) }));
  const tl = parseProfs(raw.toolProficiencies, "tool");
  out.push(traitAdv({ title: "Tool Proficiencies", level, classRestriction, grants: tl.fixed.map(toolPool).filter(Boolean), choices: tl.choices.map((c) => ({ count: c.count, pool: c.from.map(toolPool).filter(Boolean) })) }));
  const lg = parseProfs(raw.languageProficiencies, "language");
  out.push(traitAdv({ title: "Languages", level, classRestriction, grants: lg.fixed.map(langPool).filter(Boolean), choices: lg.choices.map((c) => ({ count: c.count, pool: c.from.length > 10 ? ["languages:*"] : c.from.map(langPool).filter(Boolean) })) }));
  const weapons = (raw.weaponProficiencies ?? []).flatMap((w) => Object.entries(w).filter(([, v]) => v === true).map(([k]) => k));
  const wk = weapons.map((w) => weaponProfKey(w)).filter(Boolean).map((k) => (["sim", "mar"].includes(k) ? `weapon:${k}` : `weapon:mar:${k}`));
  out.push(traitAdv({ title: "Weapon Proficiencies", level, classRestriction, grants: wk }));
  const armor = (raw.armorProficiencies ?? []).flatMap((w) => Object.entries(w).filter(([, v]) => v === true).map(([k]) => ARMOR_PROF[lc(k)])).filter(Boolean);
  out.push(traitAdv({ title: "Armor Training", level, classRestriction, grants: armor.map((a) => `armor:${a}`) }));
  const dr = (raw.resist ?? []).filter((r) => typeof r === "string" && DAMAGE_TYPES.includes(lc(r))).map((r) => `dr:${lc(r)}`);
  out.push(traitAdv({ title: "Resistances", level, grants: dr }));
  const ci = (raw.conditionImmune ?? []).filter((r) => typeof r === "string" && CONDITIONS.includes(lc(r))).map((r) => `ci:${lc(r)}`);
  out.push(traitAdv({ title: "Condition Immunities", level, grants: ci }));
  return out.filter(Boolean);
}

/** 5e.tools "ability" → ASI-Advancement (Hintergrund, Talent, alte Spezies). */
function asiAdv(abilityArr, { title = "Ability Score Improvement", level = 0 } = {}) {
  const alts = parseAbility(abilityArr);
  if (!alts.length) return null;
  const alt = alts[0];
  const fixed = Object.fromEntries(ABS.map((a) => [a, Number(alt.fixed[a] ?? 0)]));
  const pick = alt.picks[0];
  const points = pick ? pick.amounts.reduce((s, x) => s + x, 0) : 0;
  const cap = pick ? Math.max(...pick.amounts) : 0;
  const locked = pick ? ABS.filter((a) => !pick.from.includes(a)) : ABS.filter((a) => !fixed[a]);
  return { _id: rid(), type: "AbilityScoreImprovement", level, title, configuration: { points, cap, fixed, locked, recommendation: null }, value: {} };
}

const itemGrant = (uuids, { level = 0, title = "Features", optional = false } = {}) => (uuids.length ? {
  _id: rid(), type: "ItemGrant", level, title, configuration: { items: uuids.map((uuid) => ({ uuid, optional })), optional, spell: null }, value: {}
} : null);

function prereqText(raw) {
  const out = [];
  for (const p of raw.prerequisite ?? []) {
    if (p.level) out.push(typeof p.level === "object" ? `${p.level.class?.name ?? ""} Level ${p.level.level}`.trim() : `Level ${p.level}+`);
    if (p.ability) out.push(p.ability.map((a) => Object.entries(a).map(([k, v]) => `${k.toUpperCase()} ${v}+`).join(" or ")).join(", "));
    if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) out.push("Spellcasting or Pact Magic");
    if (p.race) out.push(p.race.map((r) => r.name).join(" or "));
    if (p.feat) out.push(p.feat.map((f) => stripTags(`{@feat ${f}}`)).join(", "));
    if (p.feature) out.push(p.feature.join(", "));
    if (p.other) out.push(stripTags(p.other));
    if (p.proficiency) out.push(p.proficiency.map((x) => Object.entries(x).map(([k, v]) => `${v} ${k}`).join(", ")).join(", "));
  }
  return out.join("; ");
}

/* -------------------------------------------- */
/*  Talente & optionale Merkmale                */
/* -------------------------------------------- */

export function convertFeat(raw, ft) {
  const doc = featureDoc({ name: raw.name, entries: raw.entries, type: "feat", subtype: FEAT_CAT[raw.category] ?? "", requirements: prereqText(raw), raw, ft, uid: uidOf("feat", raw.name, raw.source) });
  const adv = [asiAdv(raw.ability, { title: "Ability Score Increase" }), ...profAdvancements(raw)].filter(Boolean);
  if (adv.length) doc.system.advancement = adv;
  if (raw.repeatable) doc.system.prerequisites = { repeatable: true };
  return { data: doc, complex: doc.flags[ID].needsAI };
}

export function convertOptFeature(raw, ft) {
  const ft0 = (raw.featureType ?? [])[0];
  const SUB = { EI: "eldritchInvocation", MM: "metamagic", "MV:B": "maneuver", "MV": "maneuver", AI: "artificerInfusion", FS: "fightingStyle", "FS:F": "fightingStyle", "FS:P": "fightingStyle", "FS:R": "fightingStyle", AS: "arcaneShot", RN: "rune", PB: "pact", ED: "elementalDiscipline" };
  const doc = featureDoc({ name: raw.name, entries: raw.entries, type: "class", subtype: SUB[ft0] ?? "", requirements: prereqText(raw), raw, ft, uid: uidOf("optfeature", raw.name, raw.source) });
  return { data: doc, complex: doc.flags[ID].needsAI };
}
export const OPT_FEATURE_LABEL = { EI: "Eldritch Invocations", MM: "Metamagic", "MV:B": "Battle Master Maneuvers", MV: "Maneuvers", AI: "Artificer Infusions", "FS:F": "Fighting Styles (Fighter)", "FS:P": "Fighting Styles (Paladin)", "FS:R": "Fighting Styles (Ranger)", FS: "Fighting Styles", AS: "Arcane Shots", RN: "Runes", PB: "Pact Boons", ED: "Elemental Disciplines", OR: "Onomancy Resonants", "TT": "Traveler's Tricks" };

/* -------------------------------------------- */
/*  Spezies                                     */
/* -------------------------------------------- */

/** Spezies + eigene Merkmals-Items. ctx.ref(kind, key) → uuid (reserviert). */
export function convertRace(raw, ft, ctx) {
  const features = [];
  for (const e of raw.entries ?? []) {
    if (typeof e !== "object" || !e.name || !e.entries) continue;
    const key = uidOf("racefeature", `${raw.name}: ${e.name}`, raw.source);
    const { uuid, id } = ctx.ref("feature", key);
    features.push({ uuid, doc: featureDoc({ name: e.name, entries: e.entries, type: "race", raw, ft, uid: key, id }) });
  }
  const sizes = (raw.size ?? ["M"]).map((s) => SIZES[s]).filter(Boolean);
  const spd = typeof raw.speed === "object" ? raw.speed : { walk: raw.speed ?? 30 };
  const num = (x) => (typeof x === "object" ? null : (x === true ? spd.walk : x)) ?? null;
  const adv = [
    { _id: rid(), type: "Size", level: 0, title: "Size", configuration: { sizes }, value: {} },
    asiAdv(raw.ability, { title: "Ability Score Increase" }),
    ...profAdvancements(raw),
    itemGrant(features.map((f) => f.uuid), { title: "Species Traits" })
  ].filter(Boolean);
  const ctype = lc((raw.creatureTypes ?? ["humanoid"])[0]);
  const data = {
    name: stripTags(raw.name), type: "race", img: "icons/svg/mystery-man.svg",
    system: {
      description: { value: html(raw.entries ?? [], ft) + (raw._fluff?.entries ? html(raw._fluff.entries, ft) : ""), chat: "" },
      source: sourceField(raw, ft), identifier: slug(raw.name),
      movement: { walk: num(spd.walk) ?? 30, fly: num(spd.fly), swim: num(spd.swim), climb: num(spd.climb), burrow: num(spd.burrow), units: "ft", hover: false },
      senses: { ranges: { darkvision: raw.darkvision ?? null, blindsight: raw.blindsight ?? null, tremorsense: null, truesight: null }, units: "ft", special: "" },
      type: { value: ctype, subtype: "", custom: "" },
      advancement: adv
    },
    flags: { [ID]: { uid: uidOf("race", raw.name, raw.source), source: raw.source } }
  };
  return { data, extra: features.map((f) => f.doc) };
}

/* -------------------------------------------- */
/*  Hintergründe                                */
/* -------------------------------------------- */

export function convertBackground(raw, ft, ctx) {
  const features = [];
  for (const e of raw.entries ?? []) {
    if (typeof e !== "object") continue;
    for (const sub of e.entries ?? []) {
      if (typeof sub === "object" && sub.name && /^Feature:/i.test(sub.name)) {
        const key = uidOf("bgfeature", `${raw.name}: ${sub.name}`, raw.source);
        const { uuid, id } = ctx.ref("feature", key);
        features.push({ uuid, doc: featureDoc({ name: sub.name.replace(/^Feature:\s*/i, ""), entries: sub.entries, type: "background", raw, ft, uid: key, id }) });
      }
    }
  }
  const featUuids = [];
  for (const f of raw.feats ?? []) for (const [k, v] of Object.entries(f)) if (v === true) {
    const [nameOpt, src] = k.split("|");
    const name = nameOpt.split(";")[0].trim();
    const u = ctx.findFeat?.(name, src);
    if (u) featUuids.push(u);
  }
  const adv = [
    asiAdv(raw.ability, { title: "Background Ability Score Improvement" }),
    ...profAdvancements(raw),
    itemGrant(featUuids, { title: "Background Feat" }),
    itemGrant(features.map((x) => x.uuid), { title: "Background Feature" })
  ].filter(Boolean);
  const data = {
    name: stripTags(raw.name), type: "background", img: "icons/svg/book.svg",
    system: { description: { value: html(raw.entries ?? [], ft), chat: "" }, source: sourceField(raw, ft), identifier: slug(raw.name), advancement: adv },
    flags: { [ID]: { uid: uidOf("background", raw.name, raw.source), source: raw.source } }
  };
  return { data, extra: features.map((f) => f.doc) };
}

/* -------------------------------------------- */
/*  Klassen & Unterklassen                      */
/* -------------------------------------------- */

const PROGRESSION = { full: "full", "1/2": "half", "1/3": "third", artificer: "artificer", pact: "pact" };

/** Spalten der Klassentabelle → ScaleValue-Advancements (Wut, Hinterhältiger Angriff, …). */
function scaleValues(tableGroups) {
  const out = [];
  for (const g of tableGroups ?? []) {
    if (g.rowsSpellProgression) continue;
    (g.colLabels ?? []).forEach((label, ci) => {
      const name = stripTags(label);
      if (/spell slots|slot level|^\d/i.test(name)) return;
      const scale = {};
      let type = "number";
      let last = null;
      (g.rows ?? []).forEach((row, li) => {
        const cell = row[ci];
        const v = typeof cell === "object" ? (cell.value ?? cell.toRoll?.[0] ? `${cell.toRoll?.[0]?.number}d${cell.toRoll?.[0]?.faces}` : stripTags(cell.entry ?? "")) : stripTags(String(cell));
        const s = String(v ?? "").trim();
        if (!s || s === "—" || s === "-" || s === last) return;
        last = s;
        const dm = s.match(/^(\d+)d(\d+)$/);
        if (dm) { type = "dice"; scale[li + 1] = { number: Number(dm[1]), faces: Number(dm[2]), modifiers: [] }; }
        else if (/^[+]?\d+$/.test(s)) scale[li + 1] = { value: Number(s) };
        else if (/^\d+ ?ft\.?$/.test(s)) { type = "distance"; scale[li + 1] = { value: parseInt(s) }; }
        else if (/^unlimited$/i.test(s)) scale[li + 1] = { value: 99 };
      });
      if (!Object.keys(scale).length) return;
      out.push({ _id: rid(), type: "ScaleValue", title: name, configuration: { identifier: slug(name), type, distance: { units: type === "distance" ? "ft" : "" }, scale }, value: {} });
    });
  }
  return out;
}

const refOf = (f) => (typeof f === "object" ? (f.classFeature ?? f.subclassFeature) : f);

/**
 * Klasse inkl. Merkmale. Unterklassen separat (convertSubclass).
 * @returns {{data, extra: object[]}}
 */
export function convertClass(raw, ft, ctx) {
  const extra = [];
  const grantsByLevel = new Map();
  let subclassLevel = null;
  const asiLevels = [];
  for (const f of raw.classFeatures ?? []) {
    const ref = refOf(f);
    const [fname, , , lvlS] = String(ref).split("|");
    const lvl = Number(lvlS);
    if (typeof f === "object" && f.gainSubclassFeature && subclassLevel == null) subclassLevel = lvl;
    if (/^Ability Score Improvement$/i.test(fname)) { asiLevels.push(lvl); continue; }
    const ent = ft.classFeature(ref);
    if (!ent) continue;
    const key = uidOf("classfeature", `${raw.name} ${lvl}: ${ent.name}`, ent.source);
    const { uuid, id } = ctx.ref("feature", key);
    if (!ctx.exists(key)) extra.push(featureDoc({ name: ent.name, entries: ent.entries, type: "class", requirements: `${raw.name} ${lvl}`, raw: ent, ft, uid: key, id, level: lvl }));
    if (!grantsByLevel.has(lvl)) grantsByLevel.set(lvl, []);
    grantsByLevel.get(lvl).push(uuid);
    if (/Subclass$/i.test(ent.name) || /^(Primal Path|Bard College|Divine Domain|Druid Circle|Martial Archetype|Monastic Tradition|Sacred Oath|Ranger Archetype|Roguish Archetype|Sorcerous Origin|Otherworldly Patron|Arcane Tradition|Artificer Specialist)$/i.test(ent.name)) subclassLevel ??= lvl;
  }
  const sp = raw.startingProficiencies ?? {};
  const saves = (raw.proficiency ?? []).map(abilityKey).filter(Boolean);
  const profs = profAdvancements({
    skillProficiencies: sp.skills, toolProficiencies: sp.toolProficiencies,
    weaponProficiencies: sp.weapons ? [Object.fromEntries(sp.weapons.map((w) => [typeof w === "object" ? w.proficiency : w, true]))] : undefined,
    armorProficiencies: sp.armor ? [Object.fromEntries(sp.armor.map((a) => [stripTags(typeof a === "object" ? a.proficiency : a), true]))] : undefined
  }, { level: 1, classRestriction: "primary" });
  const mc = raw.multiclassing?.proficienciesGained ?? {};
  const mcProfs = profAdvancements({
    skillProficiencies: mc.skills,
    weaponProficiencies: mc.weapons ? [Object.fromEntries(mc.weapons.map((w) => [typeof w === "object" ? w.proficiency : w, true]))] : undefined,
    armorProficiencies: mc.armor ? [Object.fromEntries(mc.armor.map((a) => [stripTags(typeof a === "object" ? a.proficiency : a), true]))] : undefined
  }, { level: 1, classRestriction: "secondary" });
  const adv = [
    { _id: rid(), type: "HitPoints", configuration: {}, value: {} },
    traitAdv({ title: "Saving Throw Proficiencies", level: 1, classRestriction: "primary", grants: saves.map((s) => `saves:${s}`) }),
    ...profs, ...mcProfs,
    ...[...grantsByLevel.entries()].sort((a, b) => a[0] - b[0]).map(([lvl, uuids]) => itemGrant(uuids, { level: lvl, title: "Class Features" })),
    ...asiLevels.map((lvl) => ({ _id: rid(), type: "AbilityScoreImprovement", level: lvl, title: "", configuration: { points: 2, fixed: Object.fromEntries(ABS.map((a) => [a, 0])), cap: 2, locked: [], recommendation: null }, value: {} })),
    subclassLevel ? { _id: rid(), type: "Subclass", level: subclassLevel, title: "", configuration: {}, value: { document: null, uuid: null } } : null,
    ...scaleValues(raw.classTableGroups)
  ].filter(Boolean);
  const data = {
    name: stripTags(raw.name), type: "class", img: "icons/svg/mystery-man.svg",
    system: {
      description: { value: (raw._fluff?.entries ? html(raw._fluff.entries, ft) : "") + featureOverview(raw, ft), chat: "" },
      source: sourceField(raw, ft), identifier: slug(raw.name),
      hd: { denomination: `d${raw.hd?.faces ?? 8}`, spent: 0, additional: "" },
      levels: 1,
      primaryAbility: { value: uniq((raw.primaryAbility ?? []).flatMap((o) => Object.keys(o)).map(abilityKey).filter(Boolean)), all: (raw.primaryAbility ?? []).length <= 1 },
      spellcasting: { progression: PROGRESSION[raw.casterProgression] ?? "none", ability: abilityKey(raw.spellcastingAbility) ?? "", preparation: { formula: raw.preparedSpells ? String(raw.preparedSpells).replace(/<\$level\$>/g, "@classes." + slug(raw.name) + ".levels").replace(/<\$(\w+)_mod\$>/g, "@abilities.$1.mod") : "" } },
      advancement: adv
    },
    flags: { [ID]: { uid: uidOf("class", raw.name, raw.source), source: raw.source } }
  };
  return { data, extra };
}

function featureOverview(raw, ft) {
  const rows = (raw.classFeatures ?? []).map((f) => String(refOf(f)).split("|")).map(([n, , , l]) => `<li>${l}: ${stripTags(n)}</li>`).join("");
  return rows ? `<h3>Class Features</h3><ul>${rows}</ul>` : "";
}

export function convertSubclass(raw, ft, ctx) {
  const extra = [];
  const grantsByLevel = new Map();
  for (const ref of raw.subclassFeatures ?? []) {
    const parts = String(refOf(ref)).split("|");
    const lvl = Number(parts[5]);
    const ent = ft.subclassFeature(refOf(ref));
    if (!ent) continue;
    // Das erste Merkmal hat oft Unter-Merkmale (refSubclassFeature) als Einträge → jeweils eigenes Item
    const subs = (ent.entries ?? []).filter((e) => e?.type === "refSubclassFeature").map((e) => ft.subclassFeature(e.subclassFeature)).filter(Boolean);
    const list = subs.length ? subs : [ent];
    for (const s of list) {
      const key = uidOf("subclassfeature", `${raw.className} ${raw.shortName} ${lvl}: ${s.name}`, s.source);
      const { uuid, id } = ctx.ref("feature", key);
      if (!ctx.exists(key)) extra.push(featureDoc({ name: s.name, entries: s.entries, type: "class", requirements: `${raw.className} ${lvl} (${raw.shortName ?? raw.name})`, raw: s, ft, uid: key, id, level: lvl }));
      if (!grantsByLevel.has(lvl)) grantsByLevel.set(lvl, []);
      grantsByLevel.get(lvl).push(uuid);
    }
  }
  const adv = [
    ...[...grantsByLevel.entries()].sort((a, b) => a[0] - b[0]).map(([lvl, uuids]) => itemGrant(uuids, { level: lvl, title: "Subclass Features" })),
    ...scaleValues(raw.subclassTableGroups)
  ].filter(Boolean);
  const data = {
    name: stripTags(raw.name), type: "subclass", img: "icons/svg/mystery-man.svg",
    system: {
      description: { value: html((ft.subclassFeature(refOf((raw.subclassFeatures ?? [])[0]))?.entries ?? []).filter((e) => typeof e === "string"), ft), chat: "" },
      source: sourceField(raw, ft), identifier: slug(raw.shortName ?? raw.name), classIdentifier: slug(raw.className),
      spellcasting: { progression: PROGRESSION[raw.casterProgression] ?? "none", ability: abilityKey(raw.spellcastingAbility) ?? "", preparation: { formula: "" } },
      advancement: adv
    },
    flags: { [ID]: { uid: uidOf("subclass", `${raw.className}: ${raw.name}`, raw.source), source: raw.source, className: raw.className } }
  };
  return { data, extra };
}
