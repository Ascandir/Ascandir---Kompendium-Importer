/**
 * Gemeinsame Helfer für alle Konverter (5e.tools → dnd5e 6).
 */
import { renderEntries, stripTags as stripHtml, renderText } from "../render.js";

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
/** Klartext ohne Tags und ohne HTML-Entities. */
export const stripTags = (s) => stripHtml(s).replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENT[m]);

export const ID = "ascandir-kompendium-importer";

const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
export function rid(len = 16) {
  if (globalThis.foundry?.utils?.randomID) return foundry.utils.randomID(len);
  let s = "";
  for (let i = 0; i < len; i++) s += CHARS[Math.floor(Math.random() * CHARS.length)];
  return s;
}

export const lc = (s) => String(s ?? "").toLowerCase();
export const slug = (s) => lc(stripTags(s)).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const clone = (o) => (o == null ? o : (globalThis.structuredClone ? structuredClone(o) : JSON.parse(JSON.stringify(o))));
export const uniq = (a) => [...new Set(a)];
export { renderText };

/** Eindeutige Import-Kennung: Typ|Name|Quelle (klein). Damit erkennt der Importer Vorhandenes. */
export const uidOf = (kind, name, source) => `${kind}|${lc(stripTags(name))}|${lc(source)}`;

export const ABILITIES = { str: "str", dex: "dex", con: "con", int: "int", wis: "wis", cha: "cha",
  strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
export const abilityKey = (a) => ABILITIES[lc(a)] ?? ABILITIES[lc(a).slice(0, 3)] ?? null;

export const SKILLS = {
  acrobatics: "acr", "animal handling": "ani", arcana: "arc", athletics: "ath", deception: "dec", history: "his",
  insight: "ins", intimidation: "itm", investigation: "inv", medicine: "med", nature: "nat", perception: "prc",
  performance: "prf", persuasion: "per", religion: "rel", "sleight of hand": "slt", stealth: "ste", survival: "sur"
};
export const SKILL_LABELS = Object.fromEntries(Object.entries(SKILLS).map(([n, k]) => [k, n.replace(/\b\w/g, (c) => c.toUpperCase())]));

export const SCHOOLS = { A: "abj", C: "con", D: "div", E: "enc", V: "evo", I: "ill", N: "nec", T: "trs" };
export const SCHOOL_NAMES = { abj: "Abjuration", con: "Conjuration", div: "Divination", enc: "Enchantment", evo: "Evocation", ill: "Illusion", nec: "Necromancy", trs: "Transmutation" };

export const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
export const DAMAGE_LETTER = { A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison", Y: "psychic", R: "radiant", S: "slashing", T: "thunder" };
export const CONDITIONS = ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"];

export const SIZES = { T: "tiny", S: "sm", M: "med", L: "lg", H: "huge", G: "grg" };

/** 2024-Regeln? (dnd5e unterscheidet system.source.rules "2014"/"2024") */
const RULES_2024 = new Set(["XPHB", "XDMG", "XMM", "FRHoF", "FRAiF", "EFA", "DrDe", "HotB"]);
export function rulesOf(raw, ft) {
  if (raw?.srd52 || raw?.basicRules2024 || RULES_2024.has(raw?.source)) return "2024";
  const date = ft?.sources?.info(raw?.source)?.date;
  if (date && date >= "2024-09-17") return "2024";
  return "2014";
}

export function sourceField(raw, ft) {
  const info = ft?.sources?.info(raw.source);
  return { book: info?.name ?? raw.source ?? "", page: raw.page ? String(raw.page) : "", custom: "", license: "", rules: rulesOf(raw, ft), revision: 1 };
}

/** 5e.tools-Einträge → HTML für Foundry. Verweise werden fett, Würfel bleiben Text. */
export function html(entries, ft) {
  if (entries == null) return "";
  return renderEntries(entries, { resolve: (k, r) => ft?.resolveRef?.(k, r) ?? null, img: (h) => ft?.img?.(h), forFoundry: true })
    .replace(/<a class="ai-ref"[^>]*>(.*?)<\/a>/g, "<strong>$1</strong>")
    .replace(/<span class="ai-(?:tagref|dice)">(.*?)<\/span>/g, "$1");
}

/** Klartext aller Einträge (für Muster-Erkennung). */
export function plain(entries) {
  const out = [];
  const walk = (x) => {
    if (x == null) return;
    if (typeof x === "string") { out.push(stripTags(x)); return; }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x === "object") {
      if (x.name && typeof x.name === "string") out.push(stripTags(x.name) + ".");
      walk(x.entries); walk(x.entry); walk(x.items);
      if (x.rows) for (const r of x.rows) walk(Array.isArray(r) ? r : r.row);
    }
  };
  walk(entries);
  return out.join(" ").replace(/\s+/g, " ").trim();
}

/** Rohtext inkl. Tags (für {@damage}-Suche). */
export const rawText = (entries) => JSON.stringify(entries ?? []);

/* -------------------------------------------- */
/*  Zeit, Dauer, Reichweite                     */
/* -------------------------------------------- */

const ACT = { action: "action", bonus: "bonus", reaction: "reaction", minute: "minute", hour: "hour", round: "round", day: "day" };
export function activationOf(time) {
  const t = time?.[0] ?? { number: 1, unit: "action" };
  return { type: ACT[t.unit] ?? "special", value: ["action", "bonus", "reaction"].includes(t.unit) ? null : (t.number ?? 1), condition: t.condition ? stripTags(t.condition) : "" };
}

const DUR = { round: "round", minute: "minute", hour: "hour", day: "day", turn: "turn", week: "week", year: "year" };
const SECONDS = { round: 6, turn: 6, minute: 60, hour: 3600, day: 86400, week: 604800, year: 31536000 };
export function durationOf(duration) {
  const d = duration?.[0] ?? { type: "instant" };
  if (d.type === "timed") return { value: String(d.duration?.amount ?? 1), units: DUR[d.duration?.type] ?? "spec", concentration: !!d.concentration };
  if (d.type === "permanent") return { value: "", units: "perm", concentration: false };
  if (d.type === "special") return { value: "", units: "spec", concentration: !!d.concentration };
  return { value: "", units: "inst", concentration: false };
}
export function durationSeconds(duration) {
  const d = duration?.[0];
  if (d?.type !== "timed") return null;
  return (Number(d.duration?.amount) || 1) * (SECONDS[d.duration?.type] ?? 60);
}

const TEMPLATE = { radius: "radius", sphere: "sphere", cone: "cone", line: "line", cube: "cube", cylinder: "cylinder", emanation: "radius", hemisphere: "sphere", wall: "wall" };
/** Reichweite + Vorlage aus 5e.tools-range. */
export function rangeOf(rg = {}) {
  const range = { value: "", units: "self", special: "" };
  const template = { type: "", size: "", units: "ft", contiguous: false, count: "" };
  if (rg.type === "point") {
    const dt = rg.distance?.type;
    if (dt === "feet") Object.assign(range, { value: String(rg.distance.amount), units: "ft" });
    else if (dt === "miles") Object.assign(range, { value: String(rg.distance.amount), units: "mi" });
    else if (dt === "touch") range.units = "touch";
    else if (dt === "self") range.units = "self";
    else if (dt === "sight" || dt === "unlimited") Object.assign(range, { units: "spec", special: dt === "sight" ? "Sight" : "Unlimited" });
  } else if (TEMPLATE[rg.type]) {
    range.units = "self";
    template.type = TEMPLATE[rg.type];
    template.size = String(rg.distance?.amount ?? "");
  } else if (rg.type === "special") range.units = "spec";
  return { range, template };
}

/** Flächen aus dem Text („20-foot-radius sphere“, „60-foot cone“, „100 feet long and 5 feet wide“). */
export function templateFromText(txt) {
  const t = lc(txt);
  let m = t.match(/(\d+)-foot[- ](radius|cone|cube|line|emanation|sphere|cylinder)/);
  if (m) {
    const kind = m[2] === "radius" ? (t.match(new RegExp(`${m[1]}-foot[- ]radius[^.]*?(sphere|cylinder)`))?.[1] ?? "radius") : m[2];
    return { type: TEMPLATE[kind] ?? kind, size: m[1] };
  }
  m = t.match(/line (?:that is )?(\d+) feet long and (\d+) feet wide/);
  if (m) return { type: "line", size: m[1], width: m[2] };
  return null;
}

/* -------------------------------------------- */
/*  Würfel & Schaden aus Text                   */
/* -------------------------------------------- */

/** Zerlegt "2d8 + 3" in dnd5e-Felder; alles andere wird eine eigene Formel. */
export function diceParts(formula) {
  const f = String(formula ?? "").replace(/\s+/g, " ").trim();
  const m = f.match(/^(\d+)d(\d+)\s*(?:([+-])\s*(.+))?$/);
  if (m) return { number: Number(m[1]), denomination: Number(m[2]), bonus: m[3] ? `${m[3] === "-" ? "-" : ""}${m[4].trim()}` : "", custom: { enabled: false, formula: "" } };
  if (/^\d+$/.test(f)) return { number: null, denomination: null, bonus: f, custom: { enabled: false, formula: "" } };
  return { number: null, denomination: null, bonus: "", custom: { enabled: true, formula: f } };
}

/** Alle {@damage X} mit dem nachfolgenden Schadenstyp. */
export function damageInstances(text) {
  const out = [];
  const re = /\{@damage ([^}|]+)[^}]*\}\)?\s*([A-Za-z]+)?(?:\s+damage)?/g;
  for (const m of String(text).matchAll(re)) {
    const type = lc(m[2]);
    out.push({ formula: m[1].trim(), type: DAMAGE_TYPES.includes(type) ? type : null });
  }
  return out;
}

export function firstDice(text, tag = "dice") {
  const m = String(text).match(new RegExp(`\\{@${tag} ([^}|]+)`));
  return m ? m[1].trim() : null;
}

/* -------------------------------------------- */
/*  Preise, Gewicht                             */
/* -------------------------------------------- */

export function priceOf(cp) {
  cp = Number(cp) || 0;
  if (!cp) return { value: 0, denomination: "gp" };
  if (cp % 100 === 0) return { value: cp / 100, denomination: "gp" };
  if (cp % 10 === 0) return { value: cp / 10, denomination: "sp" };
  return { value: cp, denomination: "cp" };
}

/** Herausforderungsgrad als Zahl. */
export function crNumber(cr) {
  const v = typeof cr === "object" ? cr?.cr : cr;
  if (v == null || v === "Unknown" || v === "—") return null;
  if (String(v).includes("/")) { const [a, b] = String(v).split("/").map(Number); return a / b; }
  return Number(v);
}
export const crLabel = (n) => (n == null ? "—" : n === 0.125 ? "1/8" : n === 0.25 ? "1/4" : n === 0.5 ? "1/2" : String(n));
