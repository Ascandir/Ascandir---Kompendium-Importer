/**
 * Ablauf eines Imports: Auswahl → (Vorlage | Regeln) → KI → Icons → Ordner → Kompendium.
 * Gearbeitet wird in Paketen; jedes fertige Paket landet sofort im Kompendium.
 * Bricht der Import ab, überspringt der nächste Lauf alles, was schon da ist.
 */
import { ID, lc, rid, plain, stripTags, uidOf, clone, durationSeconds, SCHOOLS, crNumber } from "./convert/common.js";
import { convertSpell, spellBase, spellFolders } from "./convert/spell.js";
import { convertItem, itemFolders, itemCategory } from "./convert/item.js";
import { convertMonster, monsterFolders } from "./convert/monster.js";
import { convertFeat, convertOptFeature, convertRace, convertBackground, convertClass, convertSubclass, FEAT_CAT_LABEL, OPT_FEATURE_LABEL } from "./convert/character.js";
import { compileAutomation } from "./convert/compile.js";
import { PackTarget } from "./packs.js";
import { TemplateIndex } from "./srd.js";
import { IconMaker } from "./icons.js";
import { CoreIcons } from "./coreicons.js";
import { AIClient } from "./ai.js";
import { getSettings, getAIConfig } from "./settings.js";

/** „A, B, C und 22 weitere“ */
const short = (list, n = 3) => (list.length <= n ? list.join(", ") : `${list.slice(0, n).join(", ")} und ${list.length - n} weitere`);

export const ORDER = ["spell", "item", "feat", "optfeature", "background", "race", "class", "monster"];
const CHUNK = 25;

const RARITY_PAL = { none: "mundane", common: "common", uncommon: "uncommon", rare: "rare", "very rare": "veryRare", legendary: "legendary", artifact: "artifact" };
const ITEM_TYPES = ["weapon", "equipment", "consumable", "tool", "loot", "container"];

/** Kontext-Stichworte für die Icon-Suche. */
export function iconQuery(kind, raw, doc) {
  const ctx = [];
  if (kind === "spell") {
    ctx.push(...(raw.damageInflict ?? []), ...(raw.conditionInflict ?? []));
    if ((raw.miscTags ?? []).includes("HL")) ctx.push("healing");
    ctx.push(SCHOOLS[raw.school]);
  } else if (kind === "item") {
    ctx.push(lc(itemCategory(raw)).split(" ")[0]);
    for (const d of raw.resist ?? []) if (typeof d === "string") ctx.push(lc(d));
  } else if (kind === "monsterFeature") {
    for (const w of ["bite", "claw", "tail", "breath", "wing", "horn", "tentacle", "web", "gaze", "multiattack"]) if (lc(doc.name).includes(w)) ctx.push(w);
    for (const p of Object.values(doc.system?.activities ?? {}).flatMap((a) => a.damage?.parts ?? [])) ctx.push(...(p.types ?? []));
  }
  const base = raw?.baseItem ? String(raw.baseItem).split("|")[0] : (raw?._variantOf ? null : null);
  return { name: doc.name, kind: kind === "monsterFeature" ? "monster" : kind, context: ctx.filter(Boolean), base };
}

function paletteOf(kind, raw, doc) {
  if (kind === "spell") return SCHOOLS[raw.school] ?? "evo";
  if (kind === "item") return RARITY_PAL[lc(raw.rarity ?? "none")] ?? "uncommon";
  if (kind === "monsterFeature") return "monster";
  if (kind === "feat") return "feat";
  if (kind === "optfeature") return "option";
  if (kind === "race" || doc?.system?.type?.value === "race") return "race";
  if (kind === "background" || doc?.system?.type?.value === "background") return "background";
  return "class";
}

export class Importer {
  /**
   * @param {Catalog} catalog
   * @param {object} hooks { progress(text, done, total), log(msg, level), isCancelled() }
   */
  constructor(catalog, hooks = {}) {
    this.cat = catalog;
    this.ft = catalog.ft;
    this.hooks = hooks;
    this.s = getSettings();
    const ai = getAIConfig();
    this.ai = ai.enabled ? new AIClient(ai) : null;
    this.aiMode = ai.mode ?? "complex";
    this.aiIcons = !!ai.icons;
    this.aiBatch = Math.max(1, Number(ai.batch) || 5);
    this.templates = new TemplateIndex(this.s.templatePacks ?? []);
    this.icons = new IconMaker({ size: this.s.iconSize ?? 256 });
    this.iconStyle = this.s.iconStyle ?? "foundry";
    this.core = new CoreIcons();
    this.targets = {};
    this.stats = { created: 0, skipped: 0, templates: 0, rules: 0, ai: 0, aiOpen: 0, errors: 0 };
    this.spellDocCache = new Map();
  }

  /** Geschätzte Restzeit als Text („ · noch ca. 12 Min.“). */
  eta(start, done, total) {
    if (done < 3 || done >= total) return "";
    const ms = ((Date.now() - start) / done) * (total - done);
    const min = Math.round(ms / 60000);
    return min < 1 ? " · noch < 1 Min." : min < 120 ? ` · noch ca. ${min} Min.` : ` · noch ca. ${Math.round(min / 60)} Std.`;
  }

  log(msg, level = "info") { try { this.hooks.log?.(msg, level); } catch (e) { /* egal */ } if (level === "error") console.error(`${ID} |`, msg); }
  progress(text, done, total) { try { this.hooks.progress?.(text, done, total); } catch (e) { /* egal */ } }
  cancelled() { return !!this.hooks.isCancelled?.(); }

  async target(kind) {
    if (!this.targets[kind]) {
      const t = new PackTarget(kind, { packId: this.s.targetPacks?.[kind] || null, lang: this.s.folderLang ?? "de", baseFolder: this.s.baseFolders?.[kind] ?? "", flat: !!this.s.flatFolders?.[kind] });
      await t.ensure();
      this.targets[kind] = t;
    }
    return this.targets[kind];
  }

  /* -------------------------------------------- */
  /*  Nachschlagen in eigenen Kompendien           */
  /* -------------------------------------------- */

  /** uuid eines Zaubers: eigenes Kompendium → SRD. */
  async findSpellUuid(name, source) {
    const t = await this.target("spell");
    const src = source || "XPHB";
    for (const s of [src, "XPHB", "PHB"]) {
      const id = t.idOf(uidOf("spell", name, s));
      if (id) return t.uuid(id);
    }
    const byName = t.names.get(`spell|${lc(stripTags(name))}`);
    if (byName) return t.uuid(byName);
    return this.templates.find("spell", name, { rules: /^X/.test(src) ? "2024" : "2014" });
  }

  async findFeatUuid(name, source) {
    const t = await this.target("feat");
    const id = t.idOf(uidOf("feat", name, source || "XPHB")) ?? t.idOf(uidOf("feat", name, "PHB")) ?? t.names.get(`feat|${lc(name)}`);
    if (id) return t.uuid(id);
    return this.templates.find("feat", name, { rules: "2024" });
  }

  /* -------------------------------------------- */
  /*  Hauptablauf                                 */
  /* -------------------------------------------- */

  /**
   * @param {Object<string, Array>} selection  kind → Katalogeinträge
   */
  async run(selection) {
    await this.templates.load();
    if (this.iconStyle === "foundry") await this.core.load(null, (t) => this.progress(t));
    else await this.icons.load();
    const kinds = ORDER.filter((k) => selection[k]?.length);
    const total = kinds.reduce((s, k) => s + selection[k].length, 0);
    let done = 0;
    for (const kind of kinds) {
      const t = await this.target(kind);
      const todo = selection[kind].filter((e) => {
        const type = kind === "class" ? e.raw._kind : ({ spell: "spell", feat: "feat", optfeature: "feat", race: "race", background: "background", monster: "npc" })[kind];
        const exists = t.has(e.uid, { name: e.name, type, byName: this.s.skipByName !== false && kind !== "item" }) || (kind === "item" && t.has(e.uid, { name: e.name, type: null }));
        if (exists) { this.stats.skipped++; done++; }
        return !exists;
      });
      if (todo.length < selection[kind].length) this.log(`${selection[kind].length - todo.length} ${t.def.label} schon vorhanden – übersprungen.`);
      // Klassen vor Unterklassen
      if (kind === "class") todo.sort((a, b) => (a.raw._kind === "class" ? 0 : 1) - (b.raw._kind === "class" ? 0 : 1));
      // Mit KI kleine Pakete (sichtbarer Fortschritt, jedes Paket landet sofort im Kompendium)
      const size = this.ai?.ready ? 5 : CHUNK;
      const kindStart = Date.now();
      let kindDone = 0;
      let saved = 0;
      for (let i = 0; i < todo.length; i += size) {
        if (this.cancelled()) { this.log("Import abgebrochen. Beim nächsten Start geht es an dieser Stelle weiter.", "warn"); return this.stats; }
        const chunk = todo.slice(i, i + size);
        this._pos = { label: t.def.label, done, total, kindDone, kindTotal: todo.length, eta: this.eta(kindStart, kindDone, todo.length) };
        this.progress(`${t.def.label} ${kindDone + 1}–${kindDone + chunk.length} von ${todo.length}: ${short(chunk.map((c) => c.name))}${this._pos.eta}`, done, total);
        const before = this.stats.created;
        try { await this.processChunk(kind, chunk, t); }
        catch (e) { this.stats.errors++; this.log(`Fehler bei ${t.def.label} (${chunk[0].name} …): ${e.message}`, "error"); console.error(e); }
        done += chunk.length;
        kindDone += chunk.length;
        saved += this.stats.created - before;
        this.log(`✓ ${t.def.label} ${kindDone}/${todo.length}: ${short(chunk.map((c) => c.name))} gespeichert`, "step");
        this.progress(`${t.def.label}: ${kindDone}/${todo.length} gespeichert${this.eta(kindStart, kindDone, todo.length)}`, done, total);
      }
      if (todo.length) this.log(`${t.def.label} fertig: ${saved} neu im Kompendium.`, "ok");
    }
    for (const t of Object.values(this.targets)) t.refreshView();
    this.progress("Fertig", total, total);
    return this.stats;
  }

  /** Ein Paket konvertieren, automatisieren, bebildern, einsortieren und schreiben. */
  async processChunk(kind, chunk, t) {
    const prepared = [];  // { entry, doc, extra:[], aiJobs:[] }
    for (const e of chunk) {
      try { prepared.push(await this.convert(kind, e, t)); }
      catch (err) { this.stats.errors++; this.log(`${e.name}: ${err.message}`, "error"); console.error(err); }
    }
    await this.applyAI(kind, prepared);
    if (kind === "monster") for (const p of prepared) {
      const f = p.doc.flags[ID];
      const items = (p.doc.items ?? []).filter((it) => it.type === "feat");
      f.needsAI = items.some((it) => it.flags?.[ID]?.needsAI);
      if (!f.needsAI && items.some((it) => it.flags?.[ID]?.auto === "ai")) f.auto = "ai";
    }
    await this.applyIcons(kind, prepared);
    // Ordner + Schreiben
    const docs = [];
    for (const p of prepared) {
      p.doc.folder = await t.folder(p.folders);
      for (const x of p.extra) x.folder = await t.folder(x._folders ?? p.extraFolders ?? p.folders);
      for (const x of p.extra) delete x._folders;
      docs.push(...p.extra, p.doc);
    }
    if (docs.length) await t.write(docs, (d, err) => { this.stats.errors++; this.log(`„${d.name}“ konnte nicht angelegt werden: ${err.message}`, "error"); });
    t.refreshView();
    this.stats.created += prepared.length;
  }

  /* -------------------------------------------- */

  async fromTemplate(type, raw, { types = null, level = null } = {}) {
    if (this.s.useTemplates === false) return null;
    const own = this.templates.extra.length > 0;
    if (!own && !(raw.srd || raw.srd52 || raw.basicRules || raw.basicRules2024)) return null;
    const rules = (raw.srd52 || raw.basicRules2024 || /^X/.test(raw.source)) ? "2024" : "2014";
    const uuid = this.templates.find(type, raw.name, { rules, level, types });
    if (!uuid) return null;
    const d = await this.templates.data(uuid);
    if (!d) return null;
    this.stats.templates++;
    return d;
  }

  async convert(kind, e, t) {
    const raw = e.raw;
    const ft = this.ft;
    const out = { entry: e, doc: null, extra: [], aiJobs: [], folders: [], raw };
    const mark = (doc, how) => { doc.flags ??= {}; doc.flags[ID] = { ...(doc.flags[ID] ?? {}), uid: e.uid, source: raw.source, auto: how }; };

    if (kind === "spell") {
      out.folders = spellFolders(raw);
      const tpl = await this.fromTemplate("spell", raw, { level: raw.level ?? 0 });
      if (tpl) {
        const base = spellBase(raw, ft);
        tpl.system.description = base.system.description;
        tpl.system.source = base.system.source;
        mark(tpl, "template");
        tpl.flags[ID].classes = base.flags[ID].classes;
        out.doc = tpl;
      } else {
        const r = convertSpell(raw, ft);
        out.doc = r.data;
        mark(out.doc, "rules");
        this.stats.rules++;
        out.complex = r.complex;
        if (this.wantsAI(r.complex)) out.aiJobs.push({ target: out.doc, kind: "spell", raw, draft: r.spec, ctx: { kind: "spell", cantrip: (raw.level ?? 0) === 0, defaultSeconds: durationSeconds(raw.duration) } });
      }
      out.doc.flags[ID].needsAI = !!out.complex || out.aiJobs.length > 0;
    } else if (kind === "item") {
      out.folders = itemFolders(raw);
      const tpl = await this.fromTemplate(null, raw, { types: ITEM_TYPES });
      const spellUuids = new Map();
      const as = raw.attachedSpells;
      const refs = !as ? [] : Array.isArray(as) ? as : Object.values(as).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat()));
      for (const ref of refs) { const [n, s] = String(ref).split("|"); spellUuids.set(`${lc(n)}|${lc(s ?? "")}`, await this.findSpellUuid(n, s?.toUpperCase())); }
      const r = convertItem(raw, ft, { findSpell: (n, s) => spellUuids.get(`${lc(n)}|${lc(s ?? "")}`) ?? null });
      if (tpl) {
        tpl.system.source = r.data.system.source;
        mark(tpl, "template");
        out.doc = tpl;
      } else {
        out.doc = r.data;
        mark(out.doc, "rules");
        this.stats.rules++;
        out.complex = r.complex;
        if (this.wantsAI(r.complex)) out.aiJobs.push({ target: out.doc, kind: "item", raw, draft: r.spec, ctx: { kind: out.doc.type === "weapon" ? "weapon" : "item" }, cacheKey: raw._variantOf ? `variant|${raw._variantOf}` : null });
      }
      out.doc.flags[ID].needsAI = !!out.complex || out.aiJobs.length > 0;
    } else if (kind === "monster") {
      out.folders = monsterFolders(raw);
      const r = convertMonster(raw, ft, { fluff: (m) => this.cat.monsterFluff(m), legendaryGroup: (m) => this.cat.legendaryGroup(m) });
      const tpl = await this.fromTemplate("npc", raw);
      if (tpl) {
        tpl.system.details.biography = r.data.system.details.biography;
        tpl.prototypeToken = { ...(tpl.prototypeToken ?? {}), ...r.data.prototypeToken };
        mark(tpl, "template");
        out.doc = tpl;
      } else {
        out.doc = r.data;
        mark(out.doc, "rules");
        this.stats.rules++;
        // Zauber aus dem Zauber-Kompendium anhängen
        for (const sp of r.spells) {
          const uuid = await this.findSpellUuid(sp.name, sp.source?.toUpperCase());
          if (!uuid) continue;
          let base = this.spellDocCache.get(uuid);
          if (!base) { const d = await fromUuid(uuid); if (!d) continue; base = d.toObject(); this.spellDocCache.set(uuid, base); }
          const it = clone(base);
          delete it._id; delete it.folder;
          it.system.method = sp.method === "spell" ? "spell" : sp.method;
          it.system.prepared = sp.method === "spell" ? 1 : 0;
          if (sp.uses) it.system.uses = { max: String(sp.uses.max), spent: 0, recovery: [{ period: "day", type: "recoverAll", formula: "" }] };
          if (sp.castLevel) it.system.activities && Object.values(it.system.activities).forEach((a) => { a.consumption ??= {}; });
          it.flags ??= {}; it.flags[ID] = { castLevel: sp.castLevel ?? null };
          out.doc.items.push(it);
        }
        for (const it of out.doc.items) {
          if (it.type !== "feat" || !it.flags?.[ID]?.needsAI) continue;
          out.complex = true;
          if (!this.wantsAI(true)) continue;
          const entry = [...(raw.trait ?? []), ...(raw.action ?? []), ...(raw.bonus ?? []), ...(raw.reaction ?? []), ...(raw.legendary ?? [])].find((x) => stripTags(x.name ?? "").replace(/\s*\(Recharge.*$/, "").startsWith(it.name.replace(/\s*\(Recharge.*$/, "")));
          out.aiJobs.push({ target: it, kind: "monster feature", raw: entry ?? { name: it.name, entries: [] }, facts: { monster: raw.name, cr: raw.cr }, draft: null, ctx: { kind: "monster" } });
        }
      }
      out.doc.flags[ID].needsAI = !!out.complex || out.aiJobs.length > 0;
    } else if (kind === "feat") {
      out.folders = [{ name: FEAT_CAT_LABEL[raw.category] ?? "Other" }];
      const tpl = await this.fromTemplate("feat", raw);
      if (tpl) { mark(tpl, "template"); out.doc = tpl; }
      else {
        const r = convertFeat(raw, ft);
        out.doc = r.data; mark(out.doc, "rules"); this.stats.rules++;
        if (this.wantsAI(r.complex)) out.aiJobs.push({ target: out.doc, kind: "feat", raw, draft: null, ctx: { kind: "feat" } });
      }
    } else if (kind === "optfeature") {
      out.folders = [{ name: OPT_FEATURE_LABEL[(raw.featureType ?? [])[0]] ?? "Other" }];
      const r = convertOptFeature(raw, ft);
      out.doc = r.data; mark(out.doc, "rules"); this.stats.rules++;
      if (this.wantsAI(r.complex)) out.aiJobs.push({ target: out.doc, kind: "class option", raw, draft: null, ctx: { kind: "feat" } });
    } else if (["race", "background", "class"].includes(kind)) {
      const reserved = new Map();
      const ctx = {
        ref: (k, key) => {
          let id = t.idOf(key) ?? reserved.get(key);
          if (!id) { id = rid(); reserved.set(key, id); }
          return { id, uuid: t.uuid(id) };
        },
        exists: (key) => !!t.idOf(key),
        findFeat: null
      };
      let r;
      if (kind === "race") { r = convertRace(raw, ft, ctx); out.folders = [{ name: stripTags(raw._baseName ?? raw.name) }]; }
      else if (kind === "background") {
        const feats = new Map();
        for (const f of raw.feats ?? []) for (const k of Object.keys(f)) { const [no, s] = k.split("|"); const n = no.split(";")[0].trim(); feats.set(`${lc(n)}|${lc(s ?? "")}`, await this.findFeatUuid(n, s?.toUpperCase())); }
        ctx.findFeat = (n, s) => feats.get(`${lc(n)}|${lc(s ?? "")}`) ?? null;
        r = convertBackground(raw, ft, ctx);
        out.folders = [{ name: "Backgrounds" }];
        out.extraFolders = [{ name: "Background Features" }];
      } else if (raw._kind === "subclass") {
        r = convertSubclass(raw, ft, ctx);
        out.folders = [{ name: raw.className }, { name: "Subclasses" }];
        out.extraFolders = [{ name: raw.className }, { name: "Subclasses" }, { name: raw.shortName ?? raw.name }];
      } else {
        r = convertClass(raw, ft, ctx);
        out.folders = [{ name: raw.name }];
        out.extraFolders = [{ name: raw.name }, { name: "Class Features" }];
      }
      if (kind === "race") out.extraFolders = [{ name: stripTags(raw._baseName ?? raw.name) }, { name: "Species Traits" }];
      out.doc = r.data;
      mark(out.doc, "rules");
      this.stats.rules++;
      // SRD-Klassen: Merkmale mit fertigen Aktivitäten aus der Vorlage holen
      for (const x of r.extra) {
        const tpl = await this.fromTemplate("feat", { ...raw, name: x.name });
        if (tpl) { x.system.activities = tpl.system.activities ?? x.system.activities; x.effects = tpl.effects ?? x.effects; x.flags[ID].auto = "template"; x.flags[ID].needsAI = false; }
        else if (x.flags[ID].needsAI && this.wantsAI(true)) out.aiJobs.push({ target: x, kind: `${kind} feature`, raw: { name: x.name, entries: [plain([x.system.description.value.replace(/<[^>]+>/g, " ")])] }, facts: { from: raw.name }, draft: null, ctx: { kind: "feat" } });
      }
      out.extra = r.extra;
    }
    out.doc._id ??= rid();
    return out;
  }

  wantsAI(complex) {
    if (!this.ai) return false;
    if (this.aiMode === "all") return true;
    if (this.aiMode === "off") return false;
    return !!complex;
  }

  /* -------------------------------------------- */
  /*  KI                                          */
  /* -------------------------------------------- */

  async applyAI(kind, prepared) {
    const jobs = prepared.flatMap((p) => p.aiJobs);
    if (!jobs.length || !this.ai) return;
    if (!this.ai.ready) { this.stats.aiOpen += jobs.length; return; }
    this.cache ??= new Map();
    const pending = [];
    for (const j of jobs) {
      if (j.cacheKey && this.cache.has(j.cacheKey)) { this.applySpec(j, this.cache.get(j.cacheKey)); continue; }
      pending.push(j);
    }
    for (let i = 0; i < pending.length; i += this.aiBatch) {
      if (this.cancelled() || !this.ai.ready) { this.stats.aiOpen += pending.length - i; break; }
      const batch = pending.slice(i, i + this.aiBatch);
      const entries = batch.map((j, n) => ({
        uid: `j${i + n}`, kind: j.kind, name: stripTags(j.raw?.name ?? j.target.name),
        facts: j.facts ?? this.facts(j.kind, j.raw),
        text: plain([...(j.raw?.entries ?? []), ...(j.raw?.entriesHigherLevel ?? [])]),
        draft: j.draft
      }));
      const names = entries.map((x) => x.name).join(", ");
      const t0 = Date.now();
      const tick = () => {
        const p = this._pos ?? {};
        const sec = Math.round((Date.now() - t0) / 1000);
        this.progress(`${p.label ?? ""} ${p.kindDone ?? 0}/${p.kindTotal ?? "?"} · KI denkt nach (${sec} s): ${names}${p.eta ?? ""}`, p.done, p.total);
      };
      tick();
      const timer = setInterval(tick, 1000);
      try {
        const res = await this.ai.automate(entries).finally(() => clearInterval(timer));
        batch.forEach((j, n) => {
          const r = res.get(`j${i + n}`);
          if (!r) { this.stats.aiOpen++; return; }
          if (j.cacheKey) this.cache.set(j.cacheKey, r);
          this.applySpec(j, r);
        });
      } catch (e) {
        this.stats.aiOpen += batch.length;
        this.log(`KI: ${e.message}`, "warn");
        if (!this.ai.ready) { this.log(`KI pausiert (${this.ai.stopReason}). Offene Einträge bleiben markiert und lassen sich später über „KI-Nachbearbeitung“ fertigstellen.`, "warn"); }
      }
    }
  }

  facts(kind, r) {
    if (!r) return {};
    if (kind === "spell") return { level: r.level, school: r.school, savingThrow: r.savingThrow, spellAttack: r.spellAttack, damageInflict: r.damageInflict, conditionInflict: r.conditionInflict, duration: r.duration, range: r.range, areaTags: r.areaTags, scalingLevelDice: r.scalingLevelDice };
    if (kind === "item") return { type: r.type, rarity: r.rarity, attunement: !!r.reqAttune, charges: r.charges, bonusWeapon: r.bonusWeapon, bonusAc: r.bonusAc, baseItem: r.baseItem };
    return {};
  }

  applySpec(job, r) {
    const { activities, effects, toggles } = compileAutomation(r.spec, job.ctx);
    if (!Object.keys(activities).length && !effects.length) { this.stats.aiOpen++; return; }
    // Basis-Angriff von Waffen behalten, wenn die KI keinen liefert
    const keepAttack = job.ctx.kind === "weapon" && !Object.values(activities).some((a) => a.type === "attack");
    const old = job.target.system.activities ?? {};
    job.target.system.activities = keepAttack ? { ...Object.fromEntries(Object.entries(old).filter(([, a]) => a.type === "attack")), ...activities } : activities;
    const keepPassive = (job.target.effects ?? []).filter((e) => e.transfer && !effects.some((x) => x.transfer));
    job.target.effects = [...keepPassive, ...effects];
    job.target.flags ??= {};
    job.target.flags[ID] = { ...(job.target.flags[ID] ?? {}), auto: "ai", needsAI: false, aiNotes: r.notes || "" };
    if (Object.keys(toggles ?? {}).length) job.target.flags[ID].toggles = toggles;
    if (r.notes) job.target.system.description.value += `<p><em>Automatisierung: ${foundry.utils.escapeHTML?.(r.notes) ?? r.notes}</em></p>`;
    this.stats.ai++;
  }

  /* -------------------------------------------- */
  /*  Icons & Bilder                              */
  /* -------------------------------------------- */

  async applyIcons(kind, prepared) {
    const tasks = [];   // { doc, q, pal }
    const art = [];
    for (const p of prepared) {
      if (kind === "monster") {
        if (this.s.mirrorArt !== false) art.push(this.monsterArt(p));
        else tasks.push({ doc: p.doc, q: { name: p.raw.name, kind: "monster", context: [] }, pal: "monster", token: true });
        for (const it of p.doc.items ?? []) if (it.type !== "spell") tasks.push({ doc: it, q: iconQuery("monsterFeature", null, it), pal: "monster" });
        continue;
      }
      for (const d of [p.doc, ...p.extra]) {
        const main = d === p.doc;
        const k = main ? kind : (d.system?.type?.value === "race" ? "race" : d.system?.type?.value === "background" ? "background" : "class");
        tasks.push({ doc: d, q: iconQuery(k, main ? p.raw : {}, d), pal: paletteOf(k, main ? p.raw : {}, d) });
      }
    }
    const foundryStyle = this.iconStyle === "foundry";
    // Vorlagen (SRD) behalten im Foundry-Stil ihr eigenes Icon
    const generic = (img) => !img || /^icons\/svg\//.test(img) || /systems\/dnd5e\/icons\/svg/.test(img) || /mystery-man/.test(img);
    const todo = foundryStyle ? tasks.filter((t) => !(t.doc.flags?.[ID]?.auto === "template" && !generic(t.doc.img)) && !(t.doc.type === "spell" && !generic(t.doc.img) && kind === "monster")) : tasks;
    for (const t of todo) { t.q.magic = !!(t.doc.system?.rarity && !["", "common"].includes(t.doc.system.rarity)) || (t.doc.system?.properties ?? []).includes?.("mgc"); }
    const cands = (t, n) => (foundryStyle ? this.core.candidates(t.q, n) : this.icons.candidates(t.q, n).map((c) => c.name));
    // Optional: KI wählt aus den besten Kandidaten
    if (this.aiIcons && this.ai?.ready) {
      for (let i = 0; i < todo.length; i += 20) {
        const part = todo.slice(i, i + 20);
        const entries = part.map((t, n) => ({ uid: `i${n}`, name: t.doc.name, text: String(t.doc.system?.description?.value ?? "").replace(/<[^>]+>/g, " "), candidates: cands(t, 12) }));
        try {
          const res = await this.ai.pickIcons(entries);
          part.forEach((t, n) => { t.pick = res.get(`i${n}`) ?? null; });
        } catch (e) { this.log(`KI-Icons: ${e.message}`, "warn"); break; }
      }
    }
    if (foundryStyle) {
      for (const t of todo) {
        t.doc.img = this.core.pick(t.q, t.pick ?? null);
        if (t.token && t.doc.prototypeToken) t.doc.prototypeToken.texture = { ...(t.doc.prototypeToken.texture ?? {}), src: t.doc.img };
      }
      await Promise.allSettled(art);
      return;
    }
    const run = async (t) => {
      t.doc.img = await this.icons.iconFor(t.q, t.pal, t.pick ?? null);
      if (t.token && t.doc.prototypeToken) t.doc.prototypeToken.texture = { ...(t.doc.prototypeToken.texture ?? {}), src: t.doc.img };
    };
    const all = [...art];
    for (const t of todo) {
      all.push(run(t));
      if (all.length >= 6) { await Promise.allSettled(all); all.length = 0; }
    }
    await Promise.allSettled(all);
  }

  /** Token + Porträt von 5e.tools lokal ablegen. */
  async monsterArt(p) {
    const raw = p.raw;
    const tk = raw.token ?? { name: raw.name, source: raw.source };
    const tokenUrl = `${this.ft.urls.img}bestiary/tokens/${encodeURIComponent(tk.source)}/${encodeURIComponent(tk.name)}.webp`;
    const fl = this.cat.monsterFluff(raw);
    const portrait = fl?.images?.[0]?.href ? this.ft.img(fl.images[0].href) : null;
    try {
      const tok = await this.icons.mirror(tokenUrl, `ascandir-kompendium/bestiary/${raw.source}/tokens`, raw.name);
      p.doc.prototypeToken.texture = { ...(p.doc.prototypeToken.texture ?? {}), src: tok };
      p.doc.img = portrait ? await this.icons.mirror(portrait, `ascandir-kompendium/bestiary/${raw.source}`, raw.name).catch(() => tok) : tok;
    } catch (e) {
      p.doc.img = await this.icons.iconFor({ name: raw.name, kind: "monster", context: [] }, "monster");
      p.doc.prototypeToken.texture = { ...(p.doc.prototypeToken.texture ?? {}), src: p.doc.img };
    }
  }

  /* -------------------------------------------- */
  /*  Icons erneuern                              */
  /* -------------------------------------------- */

  /** Icons aller importierten Einträge eines Kompendiums neu zuweisen. */
  async reicon(kind) {
    const t = await this.target(kind);
    const foundryStyle = this.iconStyle === "foundry";
    if (foundryStyle) await this.core.load(null, (x) => this.progress(x)); else await this.icons.load();
    const list = this.cat.list(kind, { variants: this.s.variants !== false });
    const byUid = new Map(list.map((e) => [e.uid, e]));
    const docs = await t.pack.getDocuments();
    const generic = (img) => !img || /^icons\/svg\//.test(img) || /systems\/dnd5e\/icons\/svg/.test(img) || /mystery-man/.test(img);
    const iconOf = async (doc, k, raw) => {
      const f = doc.flags?.[ID] ?? {};
      if (foundryStyle && f.template) {
        const tpl = await fromUuid(f.template).catch(() => null);
        if (tpl?.img && !generic(tpl.img)) return tpl.img;
      }
      const q = iconQuery(k, raw ?? {}, doc);
      q.magic = !!(doc.system?.rarity && !["", "common"].includes(doc.system.rarity));
      return foundryStyle ? this.core.pick(q) : this.icons.iconFor(q, paletteOf(k, raw ?? {}, doc));
    };
    let n = 0;
    const updates = [];
    for (const [i, d] of docs.entries()) {
      if (this.cancelled()) break;
      const f = d.flags?.[ID];
      if (!f?.uid || f.auto === "workshop") continue;
      if (i % 25 === 0) this.progress(`Icons: ${d.name}`, i, docs.length);
      const raw = byUid.get(f.uid)?.raw;
      if (d.documentName === "Actor") {
        const its = [];
        for (const it of d.items) if (it.type !== "spell") its.push({ _id: it.id, img: await iconOf(it.toObject(), "monsterFeature", null) });
        if (its.length) await d.updateEmbeddedDocuments("Item", its, { render: false });
        n += its.length;
        continue;
      }
      const k = d.type === "feat" && kind !== "feat" && kind !== "optfeature" ? (d.system?.type?.value === "race" ? "race" : d.system?.type?.value === "background" ? "background" : "class") : kind;
      const img = await iconOf(d.toObject(), k, d.flags[ID].uid === byUid.get(f.uid)?.uid ? raw : null);
      if (img && img !== d.img) updates.push({ _id: d.id, img });
      if (updates.length >= 50) { await Item.implementation.updateDocuments(updates.splice(0), { pack: t.collection }); }
      n++;
    }
    if (updates.length) await Item.implementation.updateDocuments(updates, { pack: t.collection });
    t.refreshView();
    this.progress("Fertig", docs.length, docs.length);
    return n;
  }

  /* -------------------------------------------- */
  /*  KI-Nachbearbeitung                          */
  /* -------------------------------------------- */

  /**
   * Einträge eines Kompendiums mit der KI (nach)bearbeiten.
   * Ohne uids: alle, die auf die KI warten. Mit uids: genau diese (auch schon fertige, „force“).
   * @param {string} kind
   * @param {object} o { uids?: Set<string>, templates?: boolean (auch SRD-Vorlagen) }
   */
  async reprocess(kind, { uids = null, templates = false } = {}) {
    if (!this.ai?.ready) throw new Error("Keine KI eingerichtet (Einstellungen → KI-Anbindung).");
    const t = await this.target(kind);
    const docs = await t.pack.getDocuments();
    const list = this.cat.list(kind, { variants: this.s.variants !== false });
    const byUid = new Map(list.map((e) => [e.uid, e]));
    const textOf = (doc) => String(doc.system?.description?.value ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const pick = (d) => {
      const f = d.flags?.[ID] ?? {};
      if (uids) return uids.has(f.uid) && (templates || f.auto !== "template") && f.auto !== "workshop";
      return !!f.needsAI;
    };
    const jobs = [];
    for (const d of docs.filter(pick)) {
      const uid = d.getFlag(ID, "uid");
      const raw = byUid.get(uid)?.raw ?? { name: d.name, entries: [textOf(d)] };
      const ctxOf = (data) => ({ kind: kind === "spell" ? "spell" : kind === "monster" ? "monster" : data.type === "weapon" ? "weapon" : "item", cantrip: data.system?.level === 0, defaultSeconds: durationSeconds(raw?.duration) });
      if (d.documentName === "Actor") {
        const feats = d.items.filter((it) => it.type === "feat" && (uids ? true : it.getFlag(ID, "needsAI")));
        feats.forEach((it, n) => jobs.push({ doc: it, data: it.toObject(), raw: { name: it.name, entries: [textOf(it)] }, kind: "monster feature", facts: { monster: d.name, cr: d.system?.details?.cr }, actor: d, last: n === feats.length - 1, ctx: { kind: "monster" } }));
        if (!feats.length) jobs.push({ doc: d, actorOnly: true });
        continue;
      }
      const data = d.toObject();
      jobs.push({ doc: d, data, raw, kind, ctx: ctxOf(data) });
    }
    const total = jobs.length;
    this.log(`${total} Einträge werden mit der KI bearbeitet.`);
    let done = 0;
    let ok = 0;
    const start = Date.now();
    const actorsDone = new Set();
    for (let i = 0; i < jobs.length; i += this.aiBatch) {
      if (this.cancelled()) { this.log("Angehalten. Bereits bearbeitete Einträge sind gespeichert.", "warn"); break; }
      if (!this.ai.ready) { this.log(`KI pausiert (${this.ai.stopReason}). Der Rest bleibt markiert.`, "warn"); break; }
      const batch = jobs.slice(i, i + this.aiBatch).filter((j) => !j.actorOnly);
      const entries = batch.map((j, n) => ({ uid: `r${i + n}`, kind: j.kind, name: j.data.name, facts: j.facts ?? this.facts(j.kind, j.raw), text: plain([...(j.raw?.entries ?? []), ...(j.raw?.entriesHigherLevel ?? [])]), draft: null }));
      const names = entries.map((e) => e.name).join(", ");
      const t0 = Date.now();
      const tick = () => this.progress(`${t.def.label}: ${done}/${total} · KI denkt nach (${Math.round((Date.now() - t0) / 1000)} s): ${names}${this.eta(start, done, total)}`, done, total);
      tick();
      const timer = setInterval(tick, 1000);
      try {
        const res = entries.length ? await this.ai.automate(entries).finally(() => clearInterval(timer)) : new Map();
        clearInterval(timer);
        const finished = [];
        for (const [n, j] of batch.entries()) {
          const r = res.get(`r${i + n}`);
          if (!r) continue;
          const before = this.stats.ai;
          this.applySpec({ target: j.data, ctx: j.ctx }, r);
          if (this.stats.ai === before) continue;
          await j.doc.update({ system: j.data.system, effects: j.data.effects, flags: j.data.flags }, { render: false, recursive: false, diff: false });
          finished.push(j.data.name);
          ok++;
        }
        // Monster: Akteur selbst als „KI überarbeitet“ markieren, wenn keine Aktion mehr offen ist
        for (const j of jobs.slice(i, i + this.aiBatch)) {
          const a = j.actor ?? (j.actorOnly ? j.doc : null);
          if (!a || actorsDone.has(a.id) || (j.actor && !j.last && !j.actorOnly)) continue;
          const open = a.items.some((it) => it.getFlag(ID, "needsAI"));
          await a.update({ [`flags.${ID}.needsAI`]: open, [`flags.${ID}.auto`]: open ? a.getFlag(ID, "auto") : "ai" }, { render: false });
          actorsDone.add(a.id);
        }
        if (finished.length) this.log(`✓ ${finished.join(", ")} mit KI überarbeitet (${Math.min(done + batch.length, total)}/${total})`, "step");
      } catch (e) { clearInterval(timer); this.log(`KI: ${e.message}`, "warn"); }
      done += jobs.slice(i, i + this.aiBatch).length;
      this.progress(`${t.def.label}: ${done}/${total} bearbeitet${this.eta(start, done, total)}`, done, total);
    }
    t.refreshView();
    this.progress("Fertig", total, total);
    this.stats.reprocessed = ok;
    return this.stats;
  }
}

export { crNumber };
