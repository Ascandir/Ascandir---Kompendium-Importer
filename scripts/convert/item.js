/**
 * 5e.tools-Gegenstände (Grundausrüstung, magische Gegenstände, magische Varianten) → dnd5e 6.
 */
import { ID, lc, slug, html, plain, rawText, sourceField, priceOf, uidOf, stripTags, DAMAGE_LETTER, DAMAGE_TYPES,
  CONDITIONS, abilityKey, damageInstances, firstDice, clone, uniq } from "./common.js";
import { textEffects, looksComplex } from "./rules.js";
import { compileAutomation, compileEffect } from "./compile.js";

const WEAPON_PROPS = { V: "ver", "2H": "two", F: "fin", L: "lgt", H: "hvy", R: "rch", T: "thr", A: "amm", LD: "lod", S: "spc", RLD: "rel", BF: "fir" };
const AMMO = { arrow: "arrow", bolt: "crossbowBolt", "crossbow bolt": "crossbowBolt", "sling bullet": "slingBullet", needle: "blowgunNeedle", "blowgun needle": "blowgunNeedle", bullet: "firearmBullet" };
const RARITY = { common: "common", uncommon: "uncommon", rare: "rare", "very rare": "veryRare", legendary: "legendary", artifact: "artifact" };
const RECHARGE = { dawn: "dawn", dusk: "dusk", restLong: "lr", restShort: "sr", midnight: "day", week: "day", special: "" };

export const typeCode = (raw) => String(raw?.type ?? "").split("|")[0];
const propCode = (p) => String(p?.uid ?? p).split("|")[0];

/** Kategorie für Ordner und Symbolfarbe. */
export function itemCategory(raw) {
  const t = typeCode(raw);
  if (raw.weapon || raw.weaponCategory || ["M", "R"].includes(t)) return "Weapons";
  if (["LA", "MA", "HA"].includes(t) || raw.armor) return "Armor";
  if (t === "S") return "Shields";
  if (["A", "AF"].includes(t)) return "Ammunition";
  if (t === "P") return "Potions";
  if (t === "SC") return "Scrolls";
  if (t === "RG") return "Rings";
  if (t === "RD") return "Rods";
  if (t === "WD") return "Wands";
  if (raw.staff) return "Staffs";
  if (["T", "AT", "GS", "INS"].includes(t)) return "Tools";
  if (["$", "$A", "$G", "$C", "TG"].includes(t)) return "Treasure & Trade Goods";
  if (["MNT", "VEH", "SHP", "AIR", "SPC", "TAH"].includes(t)) return "Mounts & Vehicles";
  if (t === "FD") return "Food & Drink";
  if (t === "SCF") return "Spellcasting Foci";
  if (raw.wondrous) return "Wondrous Items";
  if (raw.poison) return "Poisons";
  return "Adventuring Gear";
}

const RARITY_ORDER = ["none", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown", "unknown (magic)"];
export function itemFolders(raw) {
  const r = lc(raw.rarity ?? "none");
  const label = r === "none" ? "Mundane" : r.replace(/\b\w/g, (c) => c.toUpperCase());
  return [{ name: itemCategory(raw) }, { name: label, sort: RARITY_ORDER.indexOf(r) }];
}

/** Waffen/Rüstungen mit baseItem bekommen die Werte der Grundausrüstung. */
export function withBase(raw, findBase) {
  if (!raw.baseItem) return raw;
  const base = findBase(raw.baseItem);
  if (!base) return raw;
  const out = clone(base);
  for (const k of ["srd", "srd52", "basicRules", "basicRules2024", "page", "value", "entries", "reprintedAs"]) delete out[k];
  Object.assign(out, raw);
  out.entries = raw.entries ?? [];
  return out;
}

/** Grunddaten + Typ. */
export function itemBase(raw, ft) {
  const t = typeCode(raw);
  const name = stripTags(raw.name);
  const key = lc(name).replace(/[^a-z]/g, "");
  const attune = raw.reqAttune ? "required" : "";
  const magic = !!(raw.rarity && !["none", "unknown"].includes(lc(raw.rarity))) || !!raw.wondrous || !!raw.bonusWeapon || !!raw.bonusAc;
  const sys = {
    description: { value: html(raw.entries ?? [], ft) + (raw.additionalEntries ? html(raw.additionalEntries, ft) : ""), chat: "" },
    source: sourceField(raw, ft), identifier: slug(name),
    quantity: 1, weight: { value: Number(raw.weight) || 0, units: "lb" }, price: priceOf(raw.value),
    rarity: RARITY[lc(raw.rarity)] ?? "", attunement: attune, identified: true,
    properties: magic ? ["mgc"] : []
  };
  const data = { name, img: "icons/svg/item-bag.svg", system: sys, flags: { [ID]: { uid: uidOf("item", raw.name, raw.source), source: raw.source, category: itemCategory(raw) } } };

  if (raw.weapon || raw.weaponCategory || ["M", "R"].includes(t)) {
    const dm = String(raw.dmg1 ?? "").match(/(\d+)d(\d+)/);
    const dv = String(raw.dmg2 ?? "").match(/(\d+)d(\d+)/);
    const [rn, rl] = String(raw.range ?? "").split("/").map(Number);
    const dtype = raw.dmgType ? [DAMAGE_LETTER[raw.dmgType]] : [];
    const ranged = t === "R";
    data.type = "weapon";
    Object.assign(sys, {
      type: { value: `${raw.weaponCategory === "martial" ? "martial" : "simple"}${ranged ? "R" : "M"}`, baseItem: globalThis.CONFIG?.DND5E?.weaponIds?.[key] ? key : "" },
      damage: { base: { number: dm ? Number(dm[1]) : null, denomination: dm ? Number(dm[2]) : null, bonus: "", types: dtype }, versatile: dv ? { number: Number(dv[1]), denomination: Number(dv[2]), types: dtype } : {} },
      range: rn ? { value: rn, long: rl || null, units: "ft" } : { value: null, long: null, units: "ft", reach: (raw.property ?? []).map(propCode).includes("R") ? 10 : null },
      properties: uniq([...sys.properties, ...(raw.property ?? []).map((p) => WEAPON_PROPS[propCode(p)]).filter(Boolean)]),
      mastery: raw.mastery?.[0] ? lc(String(raw.mastery[0]).split("|")[0]) : "",
      magicalBonus: raw.bonusWeapon ? Number(raw.bonusWeapon) : null,
      equipped: false, proficient: null
    });
    if (raw.critThreshold) sys.critical = { threshold: Number(raw.critThreshold) };
    return data;
  }
  if (["LA", "MA", "HA", "S"].includes(t)) {
    data.type = "equipment";
    Object.assign(sys, {
      type: { value: { LA: "light", MA: "medium", HA: "heavy", S: "shield" }[t], baseItem: (globalThis.CONFIG?.DND5E?.armorIds?.[key] || globalThis.CONFIG?.DND5E?.shieldIds?.[key]) ? key : "" },
      armor: { value: Number(raw.ac) || 0, dex: t === "MA" ? (raw.dexterityMax ?? 2) : t === "HA" ? 0 : null, magicalBonus: raw.bonusAc && t !== "S" ? Number(raw.bonusAc) : (t === "S" && raw.bonusAc ? Number(raw.bonusAc) : null) },
      strength: Number(raw.strength) || null,
      properties: uniq([...sys.properties, ...(raw.stealth ? ["stealthDisadvantage"] : [])]),
      equipped: false
    });
    return data;
  }
  if (["T", "AT", "GS", "INS"].includes(t)) {
    data.type = "tool";
    Object.assign(sys, { type: { value: { AT: "art", INS: "music", GS: "game" }[t] ?? "", baseItem: "" }, ability: "int" });
    return data;
  }
  if (t === "A" || t === "AF") {
    data.type = "consumable";
    Object.assign(sys, { type: { value: "ammo", subtype: Object.entries(AMMO).find(([n]) => lc(name).includes(n))?.[1] ?? "" }, magicalBonus: raw.bonusWeapon ? Number(raw.bonusWeapon) : null, damage: { replace: false, base: {} } });
    return data;
  }
  const consumable = { P: "potion", SC: "scroll", FD: "food" }[t] ?? (raw.poison ? "poison" : null);
  if (consumable) {
    data.type = "consumable";
    sys.type = { value: consumable };
    sys.uses = { max: "1", spent: 0, recovery: [], autoDestroy: true };
    return data;
  }
  if (t === "WD" || t === "RD") { data.type = "consumable"; sys.type = { value: t === "WD" ? "wand" : "rod" }; return data; }
  if (t === "RG") { data.type = "equipment"; sys.type = { value: "ring" }; return data; }
  if (raw.containerCapacity) {
    data.type = "container";
    const w = raw.containerCapacity.weight?.[0];
    sys.capacity = w ? { weight: { value: w, units: "lb" }, volume: { units: "cubicFoot" } } : {};
    if (raw.containerCapacity.weightless) sys.properties = uniq([...sys.properties, "weightlessContents"]);
    return data;
  }
  if (t === "SCF") { data.type = "equipment"; sys.type = { value: "trinket" }; sys.properties = uniq([...sys.properties, "foc"]); return data; }
  if (raw.wondrous || raw.staff || raw.sentient) {
    data.type = "equipment";
    sys.type = { value: raw.staff ? "trinket" : "wondrous" };
    return data;
  }
  data.type = "loot";
  sys.type = { value: ["$", "$A"].includes(t) ? "art" : t === "$G" ? "gem" : t === "TG" ? "trade" : t === "$C" ? "treasure" : "gear" };
  return data;
}

/** Bauplan für Gegenstände: Angriff, Heilung, Rettungswurf, gebundene Zauber, Dauer-Effekte. */
export function itemSpec(raw, data, { findSpell } = {}) {
  const rawTxt = rawText(raw.entries);
  const txt = plain(raw.entries);
  const activities = [];
  const effects = [];
  const t = typeCode(raw);

  // Waffe: normaler Angriff
  if (data.type === "weapon") {
    const extra = damageInstances(rawTxt).filter((d) => d.type).slice(0, 1).map((d) => ({ formula: d.formula, types: [d.type] }));
    activities.push({ type: "attack", attack: { kind: t === "R" ? "ranged" : "melee", classification: "weapon" }, damage: /extra|additional/i.test(txt) ? extra : [] });
  }

  // Passive Boni (angelegt/eingestimmt)
  const changes = [];
  const add = (key, value, mode = "add") => changes.push({ key, value: String(value), mode });
  if (raw.bonusAc && !["LA", "MA", "HA", "S"].includes(t)) add("system.attributes.ac.bonus", raw.bonusAc);
  if (raw.bonusSavingThrow) add("system.bonuses.abilities.save", raw.bonusSavingThrow);
  if (raw.bonusAbilityCheck) add("system.bonuses.abilities.check", raw.bonusAbilityCheck);
  if (raw.bonusSpellAttack) { add("system.bonuses.msak.attack", raw.bonusSpellAttack); add("system.bonuses.rsak.attack", raw.bonusSpellAttack); }
  if (raw.bonusSpellSaveDc) add("system.bonuses.spell.dc", raw.bonusSpellSaveDc);
  if (raw.bonusSavingThrowConcentration) add("system.attributes.concentration.bonuses.save", raw.bonusSavingThrowConcentration);
  for (const r of raw.resist ?? []) if (typeof r === "string" && DAMAGE_TYPES.includes(lc(r))) add("system.traits.dr.value", lc(r));
  for (const r of raw.immune ?? []) if (typeof r === "string" && DAMAGE_TYPES.includes(lc(r))) add("system.traits.di.value", lc(r));
  for (const r of raw.vulnerable ?? []) if (typeof r === "string" && DAMAGE_TYPES.includes(lc(r))) add("system.traits.dv.value", lc(r));
  for (const c of raw.conditionImmune ?? []) if (typeof c === "string" && CONDITIONS.includes(lc(c))) add("system.traits.ci.value", lc(c));
  const ab = raw.ability ?? {};
  for (const [k, v] of Object.entries(ab.static ?? {})) if (abilityKey(k)) add(`system.abilities.${abilityKey(k)}.value`, v, "upgrade");
  for (const [k, v] of Object.entries(ab)) if (abilityKey(k) && typeof v === "number") add(`system.abilities.${abilityKey(k)}.value`, v);
  for (const [k, v] of Object.entries(raw.modifySpeed?.static ?? {})) add(`system.attributes.movement.${k}`, v, "upgrade");
  for (const [k, v] of Object.entries(raw.modifySpeed?.equal ?? {})) add(`system.attributes.movement.${k}`, "@attributes.movement.walk", "upgrade");
  for (const [k, v] of Object.entries(raw.modifySpeed?.bonus ?? {})) add(`system.attributes.movement.${k === "*" ? "walk" : k}`, v);
  // Text-Muster nur für tragbare Gegenstände (keine Tränke)
  if (!["P", "SC"].includes(t)) {
    const tf = textEffects(rawTxt, { name: stripTags(raw.name) });
    // Was die strukturierten Felder schon abdecken, nicht noch einmal aus dem Text übernehmen (sonst doppelter Bonus)
    const isArmor = ["LA", "MA", "HA", "S"].includes(t);
    const skip = (k) => ((raw.bonusAc || isArmor) && /^system\.attributes\.ac\./.test(k))
      || ((raw.bonusWeapon || raw.bonusWeaponAttack || raw.bonusWeaponDamage) && /^system\.bonuses\.(mwak|rwak)\./.test(k))
      || ((raw.bonusSpellAttack) && /^system\.bonuses\.(msak|rsak)\.attack/.test(k))
      || (raw.bonusSavingThrow && k === "system.bonuses.abilities.save")
      || (raw.bonusAbilityCheck && k === "system.bonuses.abilities.check")
      || ((raw.resist || raw.immune || raw.vulnerable) && /^system\.traits\.d[riv]\./.test(k))
      || (raw.conditionImmune && k === "system.traits.ci.value")
      || (raw.ability && /^system\.abilities\./.test(k))
      || (raw.modifySpeed && /^system\.attributes\.movement\./.test(k));
    for (const c of tf.effects[0]?.changes ?? []) if (!skip(c.key) && !changes.some((x) => x.key === c.key)) changes.push(c);
  }
  if (changes.length) effects.push({ id: "passive", name: stripTags(raw.name), transfer: true, changes });

  // Heiltrank & Co.
  if (/regains? [^.]{0,40}?hit points/i.test(txt) && (t === "P" || data.type === "consumable")) {
    const f = firstDice(rawTxt, "dice");
    if (f) activities.push({ type: "heal", activation: { type: "bonus" }, healing: { formula: f, type: "healing" } });
  }

  // Gebundene Zauber (Zauberstab des Feuerballs)
  const spells = [];
  const as = raw.attachedSpells;
  const collect = (list, uses) => { for (const s of list ?? []) spells.push({ ref: s, uses }); };
  if (Array.isArray(as)) collect(as, null);
  else if (as) {
    for (const [k, list] of Object.entries(as.charges ?? {})) collect(list, { charges: Number(k) });
    for (const [k, list] of Object.entries(as.daily ?? {})) collect(list, { daily: k });
    collect(as.will, null);
    for (const [k, list] of Object.entries(as.limited ?? {})) collect(list, { daily: k });
    collect(as.other, null);
  }
  for (const s of spells.slice(0, 12)) {
    const [n, src] = String(s.ref).split("|");
    const uuid = findSpell?.(n, src);
    if (uuid) activities.push({ type: "cast", name: stripTags(n).replace(/\b\w/g, (c) => c.toUpperCase()), spell: { uuid } });
  }

  // Ladungen
  if (raw.charges) {
    data.system.uses = { max: String(raw.charges), spent: 0, recovery: raw.recharge ? [{ period: RECHARGE[raw.recharge] || "dawn", type: raw.rechargeAmount ? "formula" : "recoverAll", formula: raw.rechargeAmount ? stripTags(raw.rechargeAmount) : "" }] : [] };
  }

  const spec = { activities, effects };
  const handled = changes.length || raw.bonusWeapon || raw.bonusAc || raw.bonusWeaponAttack || raw.bonusWeaponDamage;
  const complex = (!!raw.rarity && !["none", "unknown"].includes(lc(raw.rarity)) && looksComplex(txt, spec) && !handled && activities.filter((a) => a.type !== "attack").length === 0) || (raw.attachedSpells && !activities.some((a) => a.type === "cast"));
  return { spec, complex };
}

export function convertItem(raw, ft, ctx = {}) {
  const data = itemBase(raw, ft);
  const { spec, complex } = itemSpec(raw, data, ctx);
  const { activities, effects } = compileAutomation(spec, { kind: data.type === "weapon" ? "weapon" : "item" });
  // Charges als Verbrauch der Zauber-Aktivitäten
  for (const a of Object.values(activities)) if (a.type === "cast" && raw.charges) a.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
  data.system.activities = activities;
  data.effects = effects;
  data.flags[ID].auto = "rules";
  data.flags[ID].needsAI = !!complex;
  return { data, spec, complex: !!complex };
}

/* -------------------------------------------- */
/*  Magische Varianten (+1 Langschwert …)       */
/* -------------------------------------------- */

function matches(base, req) {
  return Object.entries(req).every(([k, v]) => {
    if (k === "type") return lc(String(base.type ?? "").split("|")[0]) === lc(String(v).split("|")[0]) && (!String(v).includes("|") || !String(base.type ?? "").includes("|") || lc(base.type) === lc(v));
    if (k === "property") return (base.property ?? []).map(propCode).includes(String(v).split("|")[0]);
    if (k === "name") return lc(base.name) === lc(v);
    if (k === "source") return lc(base.source) === lc(v);
    if (typeof v === "boolean") return !!base[k] === v;
    return base[k] === v;
  });
}

/** Erzeugt aus magicvariants + Grundausrüstung konkrete Gegenstände. */
export function expandVariants(variants, baseItems) {
  const out = [];
  const bases = baseItems.filter((b) => !b._isVariant && (b.rarity === "none" || !b.rarity) && !lc(b.name).includes("unarmed"));
  for (const v of variants) {
    const inh = v.inherits;
    if (!inh || !v.requires) continue;
    for (const b of bases) {
      if (!v.requires.some((r) => matches(b, r))) continue;
      if (v.excludes && Object.entries(v.excludes).some(([k, val]) => (Array.isArray(val) ? val : [val]).some((x) => matches(b, { [k]: x })))) continue;
      if (v.edition && b.edition && v.edition !== b.edition) continue;
      const it = clone(b);
      for (const k of ["srd", "srd52", "basicRules", "basicRules2024", "page", "reprintedAs", "value", "entries", "_copy"]) delete it[k];
      const baseName = b.name;
      let name = baseName;
      if (inh.nameRemove) name = name.replace(new RegExp(inh.nameRemove, "i"), "");
      name = `${inh.namePrefix ?? ""}${name}${inh.nameSuffix ?? ""}`.trim();
      for (const [k, val] of Object.entries(inh)) if (!["namePrefix", "nameSuffix", "nameRemove", "entries", "valueMult", "weightMult", "valueExpression"].includes(k)) it[k] = clone(val);
      const repl = (s) => String(s).replace(/\{=(\w+)(?:\/(\w+))?\}/g, (_, key, f) => {
        let val = key === "baseName" ? baseName : (inh[key] ?? b[key] ?? "");
        if (f === "l") val = lc(val); if (f === "a") val = /^[aeiou]/i.test(val) ? `an ${val}` : `a ${val}`;
        return val;
      });
      it.entries = JSON.parse(repl(JSON.stringify(inh.entries ?? [])));
      it.name = name;
      it.source = inh.source ?? v.source ?? b.source;
      it._isVariant = true;
      it._variantOf = v.name;
      it._baseSource = b.source;
      out.push(it);
    }
  }
  // Gleicher Name+Quelle aus PHB- und XPHB-Grundwaffe: die passende Edition behalten
  const best = new Map();
  const newer = (src) => /^X/.test(src ?? "");
  for (const it of out) {
    const k = `${lc(it.name)}|${lc(it.source)}`;
    const prev = best.get(k);
    if (!prev || (newer(it.source) === newer(it._baseSource) && newer(prev.source) !== newer(prev._baseSource))) best.set(k, it);
  }
  return [...best.values()];
}
