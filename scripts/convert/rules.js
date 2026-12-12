/**
 * Regel-Bibliothek: erkennt typische Effekte im englischen 5e.tools-Text.
 * Ergebnis sind Bauplan-Effekte (siehe compile.js). Was hier nicht sicher erkannt wird,
 * erledigt später die KI.
 */
import { lc, stripTags, SKILLS, SKILL_LABELS, abilityKey, DAMAGE_TYPES, CONDITIONS, uniq } from "./common.js";

const ABIL_WORD = "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
const ALL_ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const ATTACK_KEYS = ["mwak", "rwak", "msak", "rsak"].map((k) => `system.bonuses.${k}.attack`);
const DAMAGE_KEYS = ["mwak", "rwak", "msak", "rsak"].map((k) => `system.bonuses.${k}.damage`);

/** Liste "fire, cold, and lightning" → Schadensarten. */
function damageList(s) {
  return uniq((lc(s).match(/[a-z]+/g) ?? []).filter((w) => DAMAGE_TYPES.includes(w)));
}

/**
 * @param {string} raw  Text MIT {@tags} (JSON der entries)
 * @param {object} o    { name, conditions:[...], seconds }
 * @returns {{effects: object[], found: string[]}}
 */
export function textEffects(raw, o = {}) {
  const t = stripTags(String(raw).replace(/\\"/g, '"'));
  const tl = lc(t);
  const changes = [];
  const found = [];
  const add = (key, value, mode = "add") => changes.push({ key, value: String(value), mode });
  let m;

  // Rüstungsklasse
  if ((m = t.match(/\+(\d+) bonus to (?:its |their |your |the target's )?(?:AC|Armor Class)/i))) { add("system.attributes.ac.bonus", `+${m[1]}`); found.push("ac"); }
  else if ((m = t.match(/(?:AC|Armor Class) (?:can't be less than|of at least) (\d+)/i))) { add("system.attributes.ac.min", m[1], "upgrade"); found.push("acmin"); }

  // Würfelbonus auf Angriffe / Rettungswürfe / Würfe (Bless, Bane, Guidance, Resistance)
  const diceRe = /(adds?|subtracts?|roll(?:s)? (?:a )?)\s*(?:a )?\{@dice (\d+d\d+)\}(?: and (adds?|subtracts?) the number rolled)? (?:to|from) (?:the |any |one |its |their |that )?([^.]{0,120})/gi;
  for (const mm of String(raw).matchAll(diceRe)) {
    const neg = /subtract/i.test(mm[1]) || /subtract/i.test(mm[3] ?? "");
    const v = `${neg ? "-" : "+"}${mm[2]}`;
    const what = lc(stripTags(mm[4]));
    if (/chosen skill|skill of (?:its|your|their) choice/.test(what)) { found.push("skillchoice"); return { effects: perSkill(o, mm[2], neg), found }; }
    if (/attack roll/.test(what)) { for (const k of ATTACK_KEYS) add(k, v); found.push("attack"); }
    if (/saving throw|\bsaves?\b/.test(what)) { add("system.bonuses.abilities.save", v); found.push("save"); }
    if (/ability check/.test(what)) { add("system.bonuses.abilities.check", v); found.push("check"); }
  }

  // Vorteil / Nachteil
  for (const mm of t.matchAll(new RegExp(`(advantage|disadvantage) on ${ABIL_WORD}?\\s*(saving throws|checks|ability checks)`, "gi"))) {
    const val = lc(mm[1]) === "advantage" ? "1" : "-1";
    const abs = mm[2] ? [abilityKey(mm[2])] : ALL_ABILITIES;
    const kind = /saving/i.test(mm[3]) ? "save" : "check";
    for (const a of abs) add(`system.abilities.${a}.${kind}.roll.mode`, val);
    found.push(`${kind}mode`);
  }
  for (const mm of t.matchAll(/(advantage|disadvantage) on (?:\w+ \()?(Acrobatics|Animal Handling|Arcana|Athletics|Deception|History|Insight|Intimidation|Investigation|Medicine|Nature|Perception|Performance|Persuasion|Religion|Sleight of Hand|Stealth|Survival)\)? checks/gi)) {
    add(`system.skills.${SKILLS[lc(mm[2])]}.roll.mode`, lc(mm[1]) === "advantage" ? "1" : "-1");
    found.push("skillmode");
  }
  if (/advantage on initiative/i.test(t)) { add("system.attributes.init.roll.mode", "1"); found.push("init"); }

  // Resistenzen / Immunitäten
  for (const mm of t.matchAll(/(?:has|have|gains?|grants?|with) (?:the target )?(resistance|immunity|vulnerability) to ([a-z ,]+?) damage/gi)) {
    const key = { resistance: "dr", immunity: "di", vulnerability: "dv" }[lc(mm[1])];
    for (const d of damageList(mm[2])) add(`system.traits.${key}.value`, d);
    found.push(key);
  }
  if (/resistance to all damage/i.test(t)) { for (const d of DAMAGE_TYPES) add("system.traits.dr.value", d); found.push("dr"); }
  for (const mm of t.matchAll(/(?:immune|immunity) to (?:the )?([A-Za-z, ]+?) conditions?/gi)) {
    for (const c of (lc(mm[1]).match(/[a-z]+/g) ?? []).filter((w) => CONDITIONS.includes(w))) add("system.traits.ci.value", c);
    found.push("ci");
  }

  // Bewegung
  if ((m = t.match(/(?:Speed|speed) increases by (\d+) feet/))) { add("system.attributes.movement.walk", m[1]); found.push("speed"); }
  if ((m = t.match(/(?:Speed|speed) (?:is reduced|decreases) by (\d+) feet/))) { add("system.attributes.movement.walk", `-${m[1]}`); found.push("speed"); }
  if (/(?:Speed|speed) (?:is doubled|doubles)/.test(t)) { add("system.attributes.movement.walk", "2", "multiply"); found.push("speed"); }
  for (const mm of t.matchAll(/(?:gains?|has|have) a (Fly|Swim|Climb|Burrow|flying|swimming|climbing|burrowing) [Ss]peed (?:of|equal to) (\d+) feet/g)) {
    const k = { fly: "fly", flying: "fly", swim: "swim", swimming: "swim", climb: "climb", climbing: "climb", burrow: "burrow", burrowing: "burrow" }[lc(mm[1])];
    add(`system.attributes.movement.${k}`, mm[2], "upgrade");
    found.push("speed");
  }

  // Sinne
  for (const mm of t.matchAll(/(Darkvision|Blindsight|Tremorsense|Truesight)(?: out)? (?:to a range of|with a range of|of) (\d+) feet/gi)) {
    add(`system.attributes.senses.ranges.${lc(mm[1])}`, mm[2], "upgrade");
    found.push("sense");
  }

  // Trefferpunktmaximum
  if ((m = t.match(/Hit Point maximum (?:and current Hit Points )?increases? by (\d+)/i))) { add("system.attributes.hp.tempmax", m[1]); found.push("hpmax"); }

  // Schadensbonus mit Waffen ("deal an extra 1d4 ... damage")
  if ((m = String(raw).match(/(?:weapon attacks?|weapon hits?)[^.]{0,80}?(?:extra|additional) \{@damage (\d+d\d+)\} ([a-z]+) damage/i))) {
    for (const k of DAMAGE_KEYS.slice(0, 2)) add(k, `${m[1]}[${lc(m[2])}]`);
    found.push("dmgbonus");
  }

  const statuses = uniq((o.conditions ?? []).map(lc).filter((c) => CONDITIONS.includes(c)));
  const effects = [];
  if (changes.length || statuses.length) {
    effects.push({ id: "e1", name: o.name ?? "Effect", statuses, changes, seconds: o.seconds ?? null });
  }
  return { effects, found };
}

/** Ein Effekt pro Fertigkeit (wie dnd5e bei Guidance 2024). */
function perSkill(o, dice, neg) {
  return Object.entries(SKILL_LABELS).map(([k, label]) => ({
    id: `sk-${k}`, name: `${o.name ?? "Effect"} (${label})`, statuses: [], seconds: o.seconds ?? null,
    changes: [{ key: `system.skills.${k}.bonuses.check`, value: `${neg ? "-" : "+"}${dice}`, mode: "add" }]
  }));
}

/** Klingt der Text nach etwas, das Regeln nicht vollständig abbilden? (→ KI) */
export function looksComplex(plainText, spec) {
  const t = lc(plainText);
  const hasEffect = (spec.effects ?? []).length > 0;
  const buffWords = /(bonus|advantage|disadvantage|resistan|immun|speed|can't|hit point maximum|armor class|\bac\b|reroll|extra damage|additional damage|temporary hit points|halved|doubled)/.test(t);
  const summonish = /(summon|conjure|animate|transform|polymorph|shape|you create|you conjure|spirit)/.test(t);
  const multiStep = (t.match(/\bdamage\b/g) ?? []).length >= 3;
  if (summonish) return true;
  if (buffWords && !hasEffect) return true;
  if (multiStep && (spec.activities ?? []).length <= 1) return true;
  return false;
}
