/**
 * 5e.tools-Monster → dnd5e-6-NSC mit funktionierenden Angriffen, Rettungswürfen, Aufladung, Legendären Aktionen
 * und Zaubern aus dem eigenen Zauber-Kompendium.
 */
import { ID, lc, slug, html, plain, rawText, sourceField, uidOf, stripTags, SIZES, SKILLS, abilityKey, DAMAGE_TYPES,
  CONDITIONS, damageInstances, templateFromText, crNumber, crLabel, uniq, clone } from "./common.js";
import { compileAutomation } from "./compile.js";
import { textEffects } from "./rules.js";

const ABS = ["str", "dex", "con", "int", "wis", "cha"];
const mod = (v) => Math.floor((Number(v) - 10) / 2);
export const profBonus = (cr) => Math.max(2, 2 + Math.floor((Math.max(cr ?? 0, 1) - 1) / 4));
const SIZE_GRID = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };
const LANG = { common: "common", draconic: "draconic", dwarvish: "dwarvish", elvish: "elvish", giant: "giant", gnomish: "gnomish", goblin: "goblin", halfling: "halfling", orc: "orc", abyssal: "abyssal", celestial: "celestial", "deep speech": "deep", druidic: "druidic", infernal: "infernal", primordial: "primordial", aquan: "aquan", auran: "auran", ignan: "ignan", terran: "terran", sylvan: "sylvan", undercommon: "undercommon", "thieves' cant": "cant", "common sign language": "sign", gnoll: "gnoll", "gith": "gith" };

function alignmentOf(al) {
  if (!al?.length) return "";
  const A = { L: "Lawful", N: "Neutral", NX: "Neutral", NY: "Neutral", C: "Chaotic", G: "Good", E: "Evil", U: "Unaligned", A: "Any Alignment" };
  if (typeof al[0] === "object") return stripTags(al.map((a) => a.special ?? (a.alignment ?? []).map((x) => A[x]).join(" ")).join(" or "));
  const s = al.map((x) => A[x] ?? x).join(" ");
  return s === "Neutral Neutral" ? "Neutral" : s;
}

/** Schadens-/Zustandslisten (auch verschachtelt mit Bedingungen). */
function traitList(list, valid) {
  const value = [];
  const notes = [];
  let nonmagical = false;
  const walk = (x, cond = null) => {
    if (typeof x === "string") { if (valid.includes(lc(x))) value.push(lc(x)); return; }
    if (x?.special) { notes.push(stripTags(x.special)); return; }
    const inner = x?.immune ?? x?.resist ?? x?.vulnerable ?? x?.conditionImmune ?? [];
    const note = x?.note ?? x?.preNote ?? "";
    if (/nonmagical/i.test(note)) nonmagical = true;
    else if (note) notes.push(stripTags(`${inner.filter((i) => typeof i === "string").join(", ")} ${note}`));
    for (const i of inner) walk(i, note);
  };
  for (const x of list ?? []) walk(x);
  return { value: uniq(value), bypasses: nonmagical ? ["mgc"] : [], custom: notes.join("; ") };
}

function sensesOf(m) {
  const ranges = {};
  const special = [];
  for (const s of m.senses ?? []) {
    const t = stripTags(s);
    const mm = t.match(/(darkvision|blindsight|tremorsense|truesight) (\d+) ?(?:ft|feet)/i);
    if (mm) ranges[lc(mm[1])] = Number(mm[2]);
    else special.push(t);
  }
  return { ranges, units: "ft", special: special.join(", ") };
}

/* -------------------------------------------- */
/*  Aktionen → Bauplan                          */
/* -------------------------------------------- */

const CONDITION_RE = new RegExp(`(?:has|have|gains?|is|be|becomes?|knocked) (?:the )?\\{@condition (${CONDITIONS.join("|")})`, "gi");

/** Eine Aktion/Eigenschaft eines Monsters in einen Bauplan übersetzen. */
export function featureSpec(entry, { activation = "action", cost = null, name = "" } = {}) {
  const raw = rawText(entry.entries ?? []);
  const txt = plain(entry.entries ?? []);
  const activities = [];
  const effects = [];
  const nm = String(entry.name ?? name);
  const uses = (() => {
    let m = raw.match(/\{@recharge ?(\d)?\}/) ?? nm.match(/\{@recharge ?(\d)?\}/);
    if (m) return { per: "recharge", recharge: Number(m[1] ?? 6) };
    m = stripTags(nm).match(/\((\d+)\/Day(?:[^)]*)?\)/i);
    if (m) return { per: "day", max: Number(m[1]) };
    m = stripTags(nm).match(/\((\d+)\/(?:Long|Short) Rest\)/i);
    if (m) return { per: /short/i.test(nm) ? "sr" : "lr", max: Number(m[1]) };
    return null;
  })();
  const act = { type: activation, value: cost ?? (["legendary", "mythic"].includes(activation) ? 1 : null) };
  const conds = uniq([...raw.matchAll(CONDITION_RE)].map((x) => lc(x[1])));
  const condFx = conds.length ? [{ id: "cond", name: `${stripTags(nm)}: ${conds.map((c) => c[0].toUpperCase() + c.slice(1)).join(", ")}`, statuses: conds, changes: [] }] : [];

  const atk = raw.match(/\{@atkr? ([a-z,]+)\}\s*\{@hit (-?\d+)\}/);
  const dmgAll = damageInstances(raw);
  // Schaden bis {@h} zählt zum Angriff; „plus“ hängt dran
  if (atk) {
    const kind = /r/.test(atk[1]) && !/m/.test(atk[1]) ? "ranged" : "melee";
    const reach = txt.match(/reach (\d+) ?ft/i)?.[1];
    const range = txt.match(/range (\d+)(?:\/(\d+))? ?ft/i);
    const hitPart = raw.split(/\{@m\}|Miss:/)[0];
    // „plus 2 (1d4) Slashing damage if …“ ist bedingt → nicht automatisch mitwürfeln
    const conditional = new Set();
    for (const mm of hitPart.matchAll(/\{@damage ([^}|]+)[^}]*\}\)?(?:(?!\{@damage)[^.;]){0,60}?\bif\b/g)) conditional.add(mm[1].trim());
    const parts = damageInstances(hitPart).filter((d, i) => i === 0 || !conditional.has(d.formula)).slice(0, 4).map((d) => ({ formula: d.formula, types: d.type ? [d.type] : [] }));
    activities.push({
      type: "attack", activation: act, uses,
      attack: { kind, classification: /spell/i.test(atk[1]) || /^(ms|rs)$/.test(atk[1]) ? "spell" : "weapon", bonus: atk[2] },
      damage: parts,
      range: range ? { value: range[1], long: range[2] ?? null, units: "ft" } : { value: reach ?? "5", units: "ft", reach: reach ? Number(reach) : null },
      target: { type: "creature", count: "1" },
      effects: condFx.map((e) => e.id)
    });
    effects.push(...condFx);
  }
  // Rettungswurf (2024: {@actSave dex} {@dc 21}; 2014: „DC 13 Dexterity saving throw“)
  const sv = raw.match(/\{@actSave ([a-z]{3})\}\s*\{@dc (\d+)\}/) ?? txt.match(/DC (\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/);
  if (sv) {
    const [ability, dc] = sv[0].startsWith("{@actSave") ? [sv[1], sv[2]] : [abilityKey(sv[2]), sv[1]];
    const savePart = atk ? raw.split(/\{@actSave|DC \d+/)[1] ?? "" : raw;
    const parts = damageInstances(savePart).slice(0, 3).map((d) => ({ formula: d.formula, types: d.type ? [d.type] : [] }));
    const half = /half (?:as much )?damage|\{@actSaveSuccess\} Half/i.test(raw);
    const tpl = templateFromText(txt);
    if (!atk) effects.push(...condFx);
    activities.push({
      type: "save", activation: act, uses: atk ? null : uses,
      save: { abilities: [ability], dc, onSave: half ? "half" : "none" },
      damage: parts,
      target: tpl ? { type: "creature", template: tpl } : { type: "creature", count: "1" },
      effects: atk ? [] : condFx.map((e) => e.id)
    });
  }
  // Heilung
  if (!activities.length && /regains? [^.]{0,40}?hit points/i.test(txt)) {
    const f = raw.match(/\{@dice ([^}|]+)/)?.[1];
    if (f) activities.push({ type: "heal", activation: act, uses, healing: { formula: f, type: "healing" } });
  }
  // Reiner Schaden ohne Wurf
  if (!activities.length && dmgAll.length && /takes? \d+ \(\{@damage/.test(raw)) {
    activities.push({ type: "damage", activation: act, uses, damage: dmgAll.slice(0, 2).map((d) => ({ formula: d.formula, types: d.type ? [d.type] : [] })) });
  }
  // Passive Eigenschaften: Regeln für einfache Effekte (z. B. Magieresistenz)
  if (activation === "passive") {
    const tf = textEffects(raw, { name: stripTags(nm) });
    if (/Magic Resistance/i.test(nm)) tf.effects = [{ id: "mr", name: "Magic Resistance", transfer: true, changes: ABS.map((a) => ({ key: `system.abilities.${a}.save.roll.mode`, value: "1", mode: "add" })) }];
    for (const e of tf.effects) { e.transfer = true; effects.push(e); }
    return { spec: { activities, effects }, complex: false };
  }
  if (!activities.length) activities.push({ type: "utility", activation: act, uses, effects: condFx.map((e) => e.id) });
  const complex = activities.length === 1 && activities[0].type === "utility" && /damage|saving throw|hit points|condition/i.test(txt) && !/^Multiattack/i.test(nm);
  if (activities[0].type === "utility" && condFx.length) effects.push(...condFx);
  return { spec: { activities, effects }, complex };
}

function featureItem(entry, opts, ft) {
  const { spec, complex } = featureSpec(entry, opts);
  const { activities, effects } = compileAutomation(spec, { kind: "monster" });
  const nm = stripTags(String(entry.name ?? "").replace(/\s*\{@recharge[^}]*\}/, "")).trim();
  const rech = rawText([entry.name]).match(/\{@recharge ?(\d)?\}/);
  const name = rech ? `${nm} (Recharge ${rech[1] ?? 6}${rech[1] && rech[1] !== "6" ? "–6" : ""})` : nm;
  const firstAct = Object.values(activities)[0];
  return {
    name, type: "feat", img: "icons/svg/mystery-man.svg",
    system: {
      description: { value: html(entry.entries ?? [], ft), chat: "" },
      type: { value: "monster", subtype: "" },
      uses: firstAct?.uses?.max ? clone(firstAct.uses) : { max: "", spent: 0, recovery: [] },
      activities, identifier: slug(nm)
    },
    effects,
    flags: { [ID]: { needsAI: complex, auto: "rules", section: opts.activation } }
  };
}

/* -------------------------------------------- */
/*  Zauberwirken                                */
/* -------------------------------------------- */

/** Liste der Zauber eines Monsters: [{name, source, method, uses, level}]. */
export function monsterSpells(m) {
  const out = [];
  const parseRef = (s, extra) => {
    const mm = String(s).match(/\{@spell ([^}|]+)(?:\|([^}|]*))?[^}]*\}(.*)/);
    if (!mm) return;
    const lvl = mm[3]?.match(/level (\d)/i)?.[1];
    out.push({ name: mm[1].trim(), source: mm[2] || null, castLevel: lvl ? Number(lvl) : null, ...extra });
  };
  for (const sc of m.spellcasting ?? []) {
    const ability = abilityKey(sc.ability) ?? null;
    const header = rawText(sc.headerEntries);
    const dc = header.match(/\{@dc (\d+)\}/)?.[1] ?? null;
    const displayAs = sc.displayAs ?? "action";
    for (const s of sc.will ?? []) parseRef(s, { method: "atwill", ability, dc, displayAs });
    for (const s of sc.ritual ?? []) parseRef(s, { method: "ritual", ability, dc, displayAs });
    for (const [k, list] of Object.entries(sc.daily ?? {})) for (const s of list) parseRef(s, { method: "innate", uses: { max: parseInt(k), per: "day" }, ability, dc, displayAs });
    for (const [k, list] of Object.entries(sc.weekly ?? {})) for (const s of list) parseRef(s, { method: "innate", uses: { max: parseInt(k), per: "day" }, ability, dc, displayAs });
    for (const [lvl, d] of Object.entries(sc.spells ?? {})) for (const s of d.spells ?? []) parseRef(s, { method: "spell", slots: d.slots ?? null, level: Number(lvl), ability, dc, displayAs });
    for (const [k, list] of Object.entries(sc.legendary ?? {})) for (const s of list) parseRef(s, { method: "atwill", ability, dc, displayAs: "legendary", cost: Number(k) });
  }
  return out;
}

function casterLevel(m) {
  for (const sc of m.spellcasting ?? []) {
    const mm = rawText(sc.headerEntries).match(/(\d+)(?:st|nd|rd|th)-level spellcaster/);
    if (mm) return Number(mm[1]);
  }
  return null;
}

/* -------------------------------------------- */
/*  Hauptkonverter                              */
/* -------------------------------------------- */

/**
 * @param {object} m  5e.tools-Monster (mit aufgelöstem _copy)
 * @param {object} ft FiveTools
 * @param {object} ctx { legendaryGroup(m) -> group|null, fluff(m) -> fluff|null }
 * @returns {{data, spells, complex}}
 */
export function convertMonster(m, ft, ctx = {}) {
  const cr = crNumber(m.cr);
  const pb = profBonus(cr);
  const size = SIZES[(m.size ?? ["M"])[0]] ?? "med";
  const abilities = {};
  for (const a of ABS) {
    const v = Number(m[a] ?? 10);
    const given = m.save?.[a] != null ? parseInt(String(m.save[a]).replace(/[^-\d]/g, "")) : null;
    abilities[a] = { value: v, proficient: given != null ? 1 : 0, bonuses: { check: "", save: "" } };
    if (given != null && given !== mod(v) + pb) abilities[a].bonuses.save = String(given - mod(v) - pb);
  }
  const skills = {};
  for (const [nameK, val] of Object.entries(m.skill ?? {})) {
    const k = SKILLS[lc(nameK)];
    if (!k) continue;
    const ab = globalThis.CONFIG?.DND5E?.skills?.[k]?.ability ?? { acr: "dex", ani: "wis", arc: "int", ath: "str", dec: "cha", his: "int", ins: "wis", itm: "cha", inv: "int", med: "wis", nat: "int", prc: "wis", prf: "cha", per: "cha", rel: "int", slt: "dex", ste: "dex", sur: "wis" }[k];
    const given = parseInt(String(val).replace(/[^-\d]/g, ""));
    const base = mod(m[ab] ?? 10);
    const prof = given - base >= pb * 2 ? 2 : 1;
    skills[k] = { value: prof, ability: ab, bonuses: { check: given - base - pb * prof ? String(given - base - pb * prof) : "", passive: "" } };
  }
  const ac0 = (m.ac ?? [10])[0];
  const acVal = typeof ac0 === "object" ? ac0.ac : ac0;
  const acNote = typeof ac0 === "object" && ac0.from ? stripTags(ac0.from.join(", ")) : "";
  const speed = m.speed ?? {};
  const spd = (x) => (typeof x === "object" ? x?.number : x) ?? null;
  const movement = { walk: spd(speed.walk), fly: spd(speed.fly), swim: spd(speed.swim), climb: spd(speed.climb), burrow: spd(speed.burrow), units: "ft", hover: !!speed.canHover };
  const t = typeof m.type === "object" ? m.type : { type: m.type };
  const typeVal = lc(typeof t.type === "object" ? (t.type.choose?.[0] ?? "") : t.type);
  const langs = (m.languages ?? []).map((l) => stripTags(l));
  const langVals = []; const langCustom = [];
  for (const l of langs) { const k = LANG[lc(l)]; if (k) langVals.push(k); else langCustom.push(l); }
  const legres = (m.trait ?? []).map((tr) => stripTags(tr.name ?? "").match(/Legendary Resistance \((\d+)\/Day/i)?.[1]).find(Boolean);
  const fluff = ctx.fluff?.(m);
  const initBonus = m.initiative?.proficiency ? String(m.initiative.proficiency * pb) : (typeof m.initiative === "number" ? String(m.initiative - mod(m.dex ?? 10)) : "");

  const data = {
    name: stripTags(m.name), type: "npc", img: "icons/svg/mystery-man.svg",
    system: {
      abilities, skills,
      attributes: {
        ac: { flat: Number(acVal) || 10, calc: "flat", formula: "" },
        hp: { value: m.hp?.average ?? 1, max: m.hp?.average ?? 1, formula: m.hp?.formula ?? "" },
        init: { bonus: initBonus }, movement, senses: sensesOf(m),
        spell: { level: casterLevel(m) ?? 0 },
        spellcasting: abilityKey((m.spellcasting ?? [])[0]?.ability) ?? ""
      },
      details: {
        cr, alignment: alignmentOf(m.alignment),
        type: { value: typeVal, subtype: (t.tags ?? []).map((x) => (typeof x === "object" ? x.tag : x)).join(", "), swarm: t.swarmSize ? SIZES[t.swarmSize] ?? "" : "", custom: "" },
        biography: { value: (fluff?.entries ? html(fluff.entries, ft) : "") + (acNote ? `<p><em>AC: ${acNote}</em></p>` : ""), public: "" },
        habitat: { value: (m.environment ?? []).filter((e) => !String(e).includes(",")).map((e) => ({ type: lc(e) })), custom: "" },
        treasure: { value: [] }
      },
      traits: {
        size,
        di: traitList(m.immune, DAMAGE_TYPES), dr: traitList(m.resist, DAMAGE_TYPES), dv: traitList(m.vulnerable, DAMAGE_TYPES),
        ci: traitList(m.conditionImmune, CONDITIONS),
        languages: { value: uniq(langVals), custom: langCustom.join("; ") }
      },
      resources: {
        legact: { max: m.legendary ? (m.legendaryActions ?? 3) : 0, spent: 0 },
        legres: { max: legres ? Number(legres) : 0, spent: 0 },
        lair: { value: !!m.legendaryGroup, initiative: m.legendaryGroup ? 20 : null }
      },
      source: sourceField(m, ft)
    },
    prototypeToken: {
      name: stripTags(m.name), actorLink: false, disposition: -1, displayName: 20, displayBars: 20,
      width: SIZE_GRID[size], height: SIZE_GRID[size], bar1: { attribute: "attributes.hp" },
      texture: { src: "icons/svg/mystery-man.svg", scaleX: 1, scaleY: 1 },
      sight: { enabled: !!Object.keys(sensesOf(m).ranges).length, range: sensesOf(m).ranges.darkvision ?? 0, visionMode: "basic" }
    },
    items: [],
    flags: { [ID]: { uid: uidOf("monster", m.name, m.source), source: m.source, cr } }
  };
  if (m.isNamedCreature) data.prototypeToken.displayName = 30;

  let complex = false;
  const push = (list, activation) => {
    for (const e of list ?? []) {
      if (!e?.name && !e?.entries) continue;
      const costM = stripTags(e.name ?? "").match(/\(Costs (\d) Actions\)/i);
      const it = featureItem(e, { activation, cost: costM ? Number(costM[1]) : null }, ft);
      if (it.flags[ID].needsAI) complex = true;
      data.items.push(it);
    }
  };
  push(m.trait, "passive");
  push(m.action, "action");
  push(m.bonus, "bonus");
  push(m.reaction, "reaction");
  push(m.legendary, "legendary");
  push(m.mythic, "mythic");
  const lg = ctx.legendaryGroup?.(m);
  if (lg?.lairActions) {
    const flat = lg.lairActions.flatMap((x) => (typeof x === "object" && x.type === "list" ? x.items.map((i) => (typeof i === "string" ? { name: "Lair Action", entries: [i] } : i)) : []));
    push(flat.length ? flat : [{ name: "Lair Actions", entries: lg.lairActions }], "lair");
  }
  if (lg?.regionalEffects) data.system.details.biography.value += `<h3>Regional Effects</h3>${html(lg.regionalEffects, ft)}`;
  // Passive Eigenschaften brauchen keine Aktivierung
  for (const it of data.items) if (it.flags[ID].section === "passive") for (const a of Object.values(it.system.activities)) a.activation.type = "";

  return { data, spells: monsterSpells(m), complex };
}

/** Ordner: Kreaturtyp → Herausforderungsgrad. */
export function monsterFolders(m) {
  const t = typeof m.type === "object" ? m.type.type : m.type;
  const type = lc(typeof t === "object" ? (t.choose?.[0] ?? "other") : t || "other");
  const cr = crNumber(m.cr);
  return [{ name: type.replace(/\b\w/g, (c) => c.toUpperCase()) }, { name: `CR ${crLabel(cr)}`, sort: Math.round((cr ?? 99) * 1000) }];
}

