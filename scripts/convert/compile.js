/**
 * „Bauplan“ → dnd5e-6-Aktivitäten und Effekte.
 *
 * Regeln und KI erzeugen beide dasselbe einfache Format (siehe AUTOMATION_SCHEMA in ai.js).
 * Dieser Compiler prüft es und baut daraus gültige Daten für Foundry v14 / dnd5e 6.
 */
import { ID, rid, lc, diceParts, DAMAGE_TYPES, CONDITIONS, abilityKey, uniq } from "./common.js";

const ACT_TYPES = new Set(["attack", "save", "damage", "heal", "utility", "check", "cast"]);
const MODES = new Set(["add", "override", "upgrade", "downgrade", "multiply"]);
const ACTIVATIONS = new Set(["action", "bonus", "reaction", "minute", "hour", "day", "special", "legendary", "mythic", "lair", "crew", "none", ""]);

/** Erlaubte Effekt-Schlüssel (dnd5e 6). Alles andere wird verworfen. */
const KEY_PATTERNS = [
  /^system\.attributes\.ac\.(bonus|min|flat|calc|formula)$/,
  /^system\.attributes\.hp\.(bonuses\.(level|overall)|tempmax|max)$/,
  /^system\.attributes\.init\.(bonus|roll\.mode)$/,
  /^system\.attributes\.movement\.(walk|fly|swim|climb|burrow|all|hover|bonus|multiplier|ignoredDifficultTerrain)$/,
  /^system\.attributes\.senses\.ranges\.(darkvision|blindsight|tremorsense|truesight)$/,
  /^system\.attributes\.concentration\.(bonuses\.save|roll\.mode)$/,
  /^system\.attributes\.death\.(bonuses\.save|roll\.mode)$/,
  /^system\.attributes\.exhaustion$/,
  /^system\.bonuses\.(mwak|rwak|msak|rsak)\.(attack|damage)$/,
  /^system\.bonuses\.abilities\.(check|save|skill)$/,
  /^system\.bonuses\.spell\.dc$/,
  /^system\.abilities\.(str|dex|con|int|wis|cha)\.(value|max|bonuses\.(check|save)|check\.roll\.mode|save\.roll\.mode|proficient)$/,
  /^system\.skills\.(acr|ani|arc|ath|dec|his|ins|itm|inv|med|nat|prc|prf|per|rel|slt|ste|sur)\.(bonuses\.(check|passive)|roll\.mode|value)$/,
  /^system\.traits\.(dr|di|dv|dm|ci)\.(value|bypasses)$/,
  /^system\.traits\.(languages|weaponProf|armorProf)\.value$/,
  /^system\.traits\.size$/,
  /^flags\.dnd5e\.[A-Za-z]+$/
];
export const isAllowedKey = (k) => KEY_PATTERNS.some((re) => re.test(String(k)));

const FORMULA_RE = /^[\s\d+\-*/().,@a-zA-Z_[\]]*$/;
const validFormula = (f) => typeof f === "string" && f.length < 120 && FORMULA_RE.test(f);

/** Werte von Effekten absichern (Würfelformel, Zahl, Liste von Schlüsseln). */
function cleanChange(c) {
  if (!c || !isAllowedKey(c.key)) return null;
  const mode = MODES.has(c.mode ?? c.type) ? (c.mode ?? c.type) : "add";
  let value = c.value;
  if (typeof value === "number" || typeof value === "boolean") value = String(value);
  if (typeof value !== "string") return null;
  value = value.trim();
  if (/\.traits\.(dr|di|dv|dm)\.value$/.test(c.key)) {
    if (!DAMAGE_TYPES.includes(lc(value)) && !["physical", "magical"].includes(lc(value))) return null;
    value = lc(value);
  } else if (/\.traits\.ci\.value$/.test(c.key)) {
    if (!CONDITIONS.includes(lc(value)) && lc(value) !== "diseased") return null;
    value = lc(value);
  } else if (/roll\.mode$/.test(c.key)) {
    value = ["1", "-1", "0"].includes(value) ? value : (/(dis)/i.test(value) ? "-1" : "1");
  } else if (c.key === "system.attributes.ac.calc") {
    if (!/^[a-z]+$/i.test(value)) return null;
  } else if (!c.key.startsWith("flags.") && !/traits\.(languages|weaponProf|armorProf)/.test(c.key) && !validFormula(value)) return null;
  return { key: c.key, value, type: mode, phase: "initial", priority: null };
}

/** Effekt aus dem Bauplan. */
export function compileEffect(e, { origin = null, magical = true, img = null, defaultSeconds = null } = {}) {
  const statuses = uniq((e.statuses ?? []).map(lc).filter((s) => CONDITIONS.includes(s) || ["bleeding", "burning", "concentrating", "cursed", "dead", "diseased", "dodging", "flying", "hiding", "marked", "silenced", "sleeping", "surprised", "transformed"].includes(s)));
  const changes = (e.changes ?? []).map(cleanChange).filter(Boolean);
  const seconds = Number(e.seconds ?? defaultSeconds) || null;
  const light = e.light && (Number(e.light.bright) || Number(e.light.dim)) ? {
    bright: Math.max(0, Number(e.light.bright) || 0), dim: Math.max(0, Number(e.light.dim) || 0),
    color: /^#[0-9a-f]{6}$/i.test(e.light.color ?? "") ? e.light.color : "", alpha: Number(e.light.alpha) || 0.5,
    animation: ["torch", "pulse", "chroma", "wave", "fog", "sunburst", "dome", "emanation", "hexa", "ghost", "energy", "roiling", "hole", "vortex", "witchwave", "rainbowswirl", "radialrainbow", "fairy", "grid", "starlight", "smokepatch", "flame", "revolving", "siren"].includes(e.light.animation) ? e.light.animation : ""
  } : null;
  return {
    _id: rid(), name: String(e.name || "Effect").slice(0, 120),
    img: e.img || img || (statuses[0] ? `systems/dnd5e/icons/svg/statuses/${statuses[0]}.svg` : "icons/svg/aura.svg"),
    type: "base", transfer: !!e.transfer, disabled: !!e.startDisabled, statuses,
    system: { changes, magical },
    duration: seconds ? { value: seconds, units: "seconds", expiry: "turnStart", expired: false } : { value: null, units: "seconds", expiry: null, expired: false },
    description: e.description ? `<p>${String(e.description)}</p>` : "",
    origin, tint: "#ffffff", showIcon: 1, flags: light ? { [ID]: { light } } : {}
  };
}

function damagePart(d, { cantrip = false } = {}) {
  const p = diceParts(d.formula);
  const types = uniq((d.types ?? (d.type ? [d.type] : [])).map(lc).filter((t) => DAMAGE_TYPES.includes(t) || ["healing", "temphp"].includes(t)));
  let scaling = { mode: cantrip ? "whole" : "", number: null, formula: "" };
  if (d.perLevel) {
    const s = diceParts(d.perLevel);
    if (s.denomination && s.denomination === p.denomination) scaling = { mode: "whole", number: s.number, formula: "" };
    else scaling = { mode: "whole", number: null, formula: String(d.perLevel) };
  }
  return { ...p, types, scaling };
}

function usesOf(u) {
  if (!u) return { spent: 0, max: "", recovery: [] };
  const per = lc(u.per);
  const recovery = [];
  if (per === "recharge") recovery.push({ period: "recharge", type: "recoverAll", formula: String(u.recharge ?? 6) });
  else if (["lr", "sr", "day", "dawn", "dusk", "turn", "round", "turnStart", "turnEnd"].includes(u.per)) recovery.push({ period: u.per, type: "recoverAll", formula: "" });
  return { spent: 0, max: per === "recharge" ? "1" : String(u.max ?? 1), recovery };
}

const TARGET_TYPES = new Set(["", "self", "ally", "enemy", "creature", "object", "space", "creatureOrObject", "any", "willing"]);

/**
 * Bauplan → { activities, effects }.
 * @param {object} spec
 * @param {object} ctx { kind: "spell"|"item"|"feat"|"monster", level, cantrip, origin, defaultSeconds, activation }
 */
export function compileAutomation(spec, ctx = {}) {
  const effSpecs = Array.isArray(spec?.effects) ? spec.effects : [];
  const effIds = new Map();
  const effects = [];
  for (const e of effSpecs) {
    const fx = compileEffect(e, { origin: ctx.origin, defaultSeconds: ctx.defaultSeconds, img: e.img });
    if (!fx.statuses.length && !fx.system.changes.length && !e.keepEmpty && !e.description && !fx.flags[ID]?.light) continue;
    effIds.set(String(e.id ?? e.name), fx._id);
    effects.push(fx);
  }
  const activities = {};
  const toggles = {};
  let sort = 0;
  for (const a of Array.isArray(spec?.activities) ? spec.activities : []) {
    const type = ACT_TYPES.has(a?.type) ? a.type : "utility";
    const _id = rid();
    const act = a.activation ?? ctx.activation ?? {};
    const actType = ACTIVATIONS.has(act.type) ? act.type : "action";
    const out = {
      _id, type, name: a.name ? String(a.name).slice(0, 80) : "", sort: sort += 100000,
      activation: { type: actType, value: act.value ?? null, condition: act.condition ?? "", override: false },
      consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
      description: { chatFlavor: "" },
      duration: { units: "inst", concentration: false, override: false },
      range: { override: false },
      target: { prompt: true, override: false, template: { contiguous: false, units: "ft" }, affects: { choice: false } },
      uses: usesOf(a.uses),
      effects: []
    };
    // Nicht-Zauber: Reichweite/Ziel/Dauer direkt an der Aktivität
    if (ctx.kind !== "spell") {
      if (a.range) out.range = { override: false, value: a.range.value != null ? String(a.range.value) : "", long: a.range.long != null ? String(a.range.long) : "", units: a.range.units ?? "ft", reach: a.range.reach ?? null };
      if (a.target) {
        const tt = TARGET_TYPES.has(a.target.type) ? a.target.type : "";
        out.target.affects = { type: tt, count: a.target.count != null ? String(a.target.count) : "", choice: false, special: "" };
        if (a.target.template?.type) out.target.template = { type: a.target.template.type, size: String(a.target.template.size ?? ""), width: a.target.template.width ? String(a.target.template.width) : "", units: "ft", contiguous: false, count: "" };
      }
      if (a.duration?.units) out.duration = { value: String(a.duration.value ?? ""), units: a.duration.units, concentration: !!a.duration.concentration, override: false };
    }
    const fxRefs = (list, onSave = false) => (list ?? []).map((k) => effIds.get(String(k))).filter(Boolean).map((id) => (type === "save" ? { _id: id, onSave } : { _id: id }));
    out.effects = [...fxRefs(a.effects), ...fxRefs(a.effectsOnSave, true)];

    const parts = (a.damage ?? []).filter((d) => d?.formula && validFormula(String(d.formula))).map((d) => damagePart(d, { cantrip: ctx.cantrip }));
    if (type === "attack") {
      const kind = a.attack?.kind === "ranged" ? "ranged" : "melee";
      const flatBonus = a.attack?.bonus != null && /^[+-]?\d+$/.test(String(a.attack.bonus).trim());
      out.attack = {
        ability: a.attack?.ability ? (abilityKey(a.attack.ability) ?? "") : "",
        bonus: flatBonus ? String(Number(a.attack.bonus)) : "",
        flat: flatBonus,
        critical: { threshold: null },
        type: { value: kind, classification: ["spell", "weapon", "unarmed"].includes(a.attack?.classification) ? a.attack.classification : (ctx.kind === "spell" ? "spell" : "weapon") }
      };
      out.damage = { critical: { bonus: "" }, includeBase: ctx.kind === "weapon", parts };
    } else if (type === "save") {
      const abilities = uniq((a.save?.abilities ?? [a.save?.ability]).map(abilityKey).filter(Boolean));
      const dc = a.save?.dc != null && /^\d+$/.test(String(a.save.dc)) ? String(a.save.dc) : null;
      out.save = { ability: abilities.length ? abilities : ["dex"], dc: dc ? { calculation: "", formula: dc } : { calculation: ctx.kind === "spell" ? "spellcasting" : "initial", formula: "" } };
      out.damage = { onSave: ["half", "none", "full"].includes(a.save?.onSave) ? a.save.onSave : (ctx.cantrip ? "none" : "half"), parts };
    } else if (type === "damage") {
      out.damage = { critical: { allow: false, bonus: "" }, parts };
    } else if (type === "heal") {
      const h = a.healing ?? {};
      if (h.formula && validFormula(String(h.formula))) out.healing = damagePart({ formula: h.formula, types: [h.type === "temphp" ? "temphp" : "healing"], perLevel: h.perLevel });
    } else if (type === "check") {
      const sk = (a.check?.skills ?? []).filter((s) => /^[a-z]{3}$/.test(s));
      out.check = { ability: abilityKey(a.check?.ability) ?? "", associated: sk, dc: a.check?.dc ? { calculation: "", formula: String(a.check.dc) } : { calculation: "spellcasting", formula: "" } };
    } else if (type === "cast") {
      if (!a.spell?.uuid) { out.type = "utility"; } else out.spell = { uuid: a.spell.uuid, level: a.spell.level ?? null, challenge: { override: false }, properties: ["vocal", "somatic", "material"], spellbook: true };
    }
    if (a.toggle && effIds.has(String(a.toggle))) { toggles[_id] = effIds.get(String(a.toggle)); out.type = "utility"; }
    if (out.type === "utility") out.roll = { prompt: false, visible: false, name: "", formula: a.roll && validFormula(String(a.roll)) ? String(a.roll) : "" };
    activities[_id] = out;
  }
  return { activities, effects, toggles };
}

/** Prüft einen Bauplan grob (für KI-Antworten). Gibt eine Fehlerliste zurück. */
export function validateSpec(spec) {
  const errs = [];
  if (!spec || typeof spec !== "object") return ["kein Objekt"];
  if (!Array.isArray(spec.activities)) errs.push("activities fehlt");
  for (const a of spec.activities ?? []) {
    if (!ACT_TYPES.has(a?.type)) errs.push(`Aktivitätstyp ${a?.type}`);
    for (const d of a?.damage ?? []) if (!validFormula(String(d?.formula ?? ""))) errs.push(`Formel ${d?.formula}`);
  }
  for (const e of spec.effects ?? []) for (const c of e?.changes ?? []) if (!isAllowedKey(c?.key)) errs.push(`Schlüssel ${c?.key}`);
  return errs;
}
