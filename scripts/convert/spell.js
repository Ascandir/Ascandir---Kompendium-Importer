/**
 * 5e.tools-Zauber → dnd5e-6-Zauber (Regel-Teil des Hybrids).
 */
import { ID, lc, slug, html, plain, rawText, sourceField, activationOf, durationOf, durationSeconds, rangeOf,
  templateFromText, damageInstances, firstDice, SCHOOLS, abilityKey, uidOf, stripTags, CONDITIONS, uniq } from "./common.js";
import { textEffects, looksComplex } from "./rules.js";
import { compileAutomation } from "./compile.js";

const AREA = { ST: "single", MT: "multi", S: "sphere", C: "cube", N: "cone", L: "line", R: "circle", Y: "cylinder", Q: "square", W: "wall", H: "hemisphere" };
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

/** Zielangaben (wer, wie viele, Skalierung beim Hochstufen). */
function targetOf(r, txt, tpl) {
  const affects = { type: "", count: "", choice: false, special: "" };
  const t = lc(txt);
  const area = (r.areaTags ?? []).map((a) => AREA[a]);
  if (r.range?.type === "point" && r.range.distance?.type === "self" && !tpl.type) affects.type = "self";
  else if ((r.miscTags ?? []).includes("WLT") || /willing creature/.test(t)) affects.type = "willing";
  else if (/\bobject\b/.test(t) && !/creature/.test(t)) affects.type = "object";
  else affects.type = "creature";
  if (area.includes("single")) affects.count = "1";
  const m = t.match(/up to (one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d+) (?:willing )?(?:creatures|targets|humanoids)/);
  if (m) affects.count = String(WORDNUM[m[1]] ?? m[1]);
  // „one additional creature for each slot level above N“
  const hl = lc(plain(r.entriesHigherLevel ?? []));
  const add = hl.match(/(?:one|an) additional (?:creature|target|humanoid|beast)[^.]*?(?:for each|each) (?:spell )?slot level above (\d+)/) ?? hl.match(/(?:one|an) additional (?:creature|target|humanoid|beast) for each slot level above (\d+)/);
  if (add) {
    const base = Number(affects.count || 1);
    const diff = Number(add[1]) - base;
    affects.count = diff === 0 ? "@item.level" : diff > 0 ? `@item.level - ${diff}` : `@item.level + ${-diff}`;
  }
  return affects;
}

/** Würfel pro Stufe aus entriesHigherLevel ({@scaledamage 8d6|3-9|1d6}). */
function perLevelOf(r, tag) {
  const m = rawText(r.entriesHigherLevel).match(new RegExp(`\\{@${tag} [^|}]+\\|[^|}]+\\|([^|}]+)`));
  return m ? m[1].trim() : null;
}

/**
 * Bauplan aus den strukturierten 5e.tools-Feldern + Regeln.
 * @returns {{spec, complex:boolean}}
 */
export function spellSpec(r) {
  const raw = rawText(r.entries);
  const txt = plain(r.entries);
  const seconds = durationSeconds(r.duration);
  const isCantrip = (r.level ?? 0) === 0;
  const conditions = uniq([...(r.conditionInflict ?? [])].map(lc).filter((c) => CONDITIONS.includes(c)));

  // Schaden
  const inst = damageInstances(raw);
  const dmgTypes = (r.damageInflict ?? []).map(lc);
  let base = inst[0]?.formula ?? null;
  if (isCantrip && r.scalingLevelDice) {
    const sc = Array.isArray(r.scalingLevelDice) ? r.scalingLevelDice[0] : r.scalingLevelDice;
    base = Object.values(sc?.scaling ?? {})[0] ?? base;
  }
  const perLevel = perLevelOf(r, "scaledamage");
  const damage = [];
  if (base) {
    damage.push({ formula: base, types: inst[0]?.type ? [inst[0].type] : dmgTypes.slice(0, 1), perLevel });
    // weitere Schadensteile im selben Satz ("plus 2d6 radiant")
    for (const d of inst.slice(1)) {
      if (!d.type || !dmgTypes.includes(d.type) || damage.length >= 3) continue;
      const same = damage.find((x) => x.formula === d.formula);
      if (same) { if (!same.types.includes(d.type)) same.types.push(d.type); continue; } // „Radiant or Necrotic“ = Auswahl
      damage.push({ formula: d.formula, types: [d.type] });
    }
  }

  // Stärkungszauber ohne Rettungswurf: Zustände stammen meist aus Nebenwirkungen (Haste) → nicht anhängen
  const buffOnly = !(r.savingThrow?.length) && !(r.spellAttack?.length);
  const tf = textEffects(raw, { name: stripTags(r.name), conditions: buffOnly && conditions.length && /bonus|advantage|speed/i.test(txt) ? [] : conditions, seconds });
  let forceComplex = buffOnly && conditions.length && /bonus|advantage|speed/i.test(txt);
  const effects = tf.effects;
  const effIds = effects.map((e) => e.id);
  const activities = [];
  const saves = (r.savingThrow ?? []).map(abilityKey).filter(Boolean);
  const onSave = isCantrip ? "none" : (/half as much damage|half damage|half the damage/i.test(txt) ? "half" : (/no damage|isn't affected|is not affected/i.test(txt) ? "none" : "half"));

  if (r.spellAttack?.length) {
    activities.push({ type: "attack", attack: { kind: r.spellAttack[0] === "R" ? "ranged" : "melee", classification: "spell" }, damage, effects: effIds });
  } else if (saves.length) {
    activities.push({ type: "save", save: { abilities: saves, onSave }, damage, effects: effIds });
  } else if ((r.miscTags ?? []).includes("HL") || (r.miscTags ?? []).includes("THP")) {
    const formula = firstDice(raw, "dice") ?? base;
    const mod = /spellcasting ability modifier/i.test(txt) ? " + @mod" : "";
    const temp = (r.miscTags ?? []).includes("THP") && !(r.miscTags ?? []).includes("HL");
    if (formula) activities.push({ type: "heal", healing: { formula: `${formula}${mod}`, type: temp ? "temphp" : "healing", perLevel: perLevelOf(r, "scaledice") ?? perLevelOf(r, "scaledamage") }, effects: effIds });
    else activities.push({ type: "utility", effects: effIds });
  } else if (damage.length) {
    activities.push({ type: "damage", damage, effects: effIds });
  } else if (r.abilityCheck?.length) {
    activities.push({ type: "check", check: { ability: abilityKey(r.abilityCheck[0]) }, effects: effIds });
  } else {
    activities.push({ type: "utility", effects: effIds });
  }
  const spec = { activities, effects };
  return { spec, complex: forceComplex || looksComplex(txt, spec) || (inst.length > 0 && !damage.length) };
}

/** Grunddaten des Zaubers (ohne Aktivitäten). */
export function spellBase(r, ft) {
  const props = [];
  if (r.components?.v) props.push("vocal");
  if (r.components?.s) props.push("somatic");
  if (r.components?.m) props.push("material");
  const dur = durationOf(r.duration);
  if (dur.concentration) props.push("concentration");
  if (r.meta?.ritual) props.push("ritual");
  const m = r.components?.m;
  const materials = typeof m === "object"
    ? { value: stripTags(m.text ?? ""), consumed: !!m.consume, cost: Math.round((m.cost ?? 0) / 100), supply: 0 }
    : { value: m && m !== true ? stripTags(String(m)) : "", consumed: false, cost: 0, supply: 0 };
  const { range, template } = rangeOf(r.range);
  const txt = plain(r.entries);
  if (!template.type) {
    const tt = templateFromText(txt);
    if (tt) Object.assign(template, { type: tt.type, size: tt.size, width: tt.width ?? "" });
  }
  const affects = targetOf(r, txt, template);
  const classes = uniq((ft?.spellClasses?.(r) ?? []).map((c) => c.name)).sort();
  return {
    name: stripTags(r.name), type: "spell", img: "icons/svg/daze.svg",
    system: {
      description: { value: html(r.entries, ft) + (r.entriesHigherLevel ? html(r.entriesHigherLevel, ft) : "") + (classes.length ? `<p><em>Classes: ${classes.join(", ")}</em></p>` : ""), chat: "" },
      source: sourceField(r, ft),
      identifier: slug(r.name),
      level: r.level ?? 0, school: SCHOOLS[r.school] ?? "", properties: props, materials,
      activation: activationOf(r.time),
      duration: { value: dur.value, units: dur.units },
      range, target: { affects, template },
      uses: { max: "", spent: 0, recovery: [] }
    },
    flags: { [ID]: { uid: uidOf("spell", r.name, r.source), source: r.source, classes } }
  };
}

/**
 * Kompletter Regel-Zauber.
 * @returns {{data, spec, complex}}
 */
export function convertSpell(r, ft) {
  const data = spellBase(r, ft);
  const { spec, complex } = spellSpec(r);
  const { activities, effects } = compileAutomation(spec, { kind: "spell", cantrip: (r.level ?? 0) === 0, defaultSeconds: durationSeconds(r.duration) });
  data.system.activities = activities;
  data.effects = effects;
  data.flags[ID].auto = "rules";
  data.flags[ID].needsAI = complex;
  return { data, spec, complex };
}

/** Kompendium-Ordner: Grad → Schule. */
export function spellFolders(r) {
  const lvl = r.level ?? 0;
  const level = lvl === 0 ? "Cantrips (0)" : `Level ${lvl}`;
  const school = { A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation" }[r.school] ?? "Other";
  return [{ name: level, sort: lvl }, { name: school }];
}
