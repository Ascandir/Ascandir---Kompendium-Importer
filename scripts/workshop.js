/**
 * KI-Werkstatt: neue Inhalte im Chat beschreiben → die KI schreibt sie im 5e.tools-Format (+ Bauplan für Sonderfälle)
 * → die normalen Konverter bauen funktionierende dnd5e-Daten → Vorschau → Speichern ins Kompendium.
 */
import { ID, lc, rid, uidOf, stripTags, clone } from "./convert/common.js";
import { compileAutomation } from "./convert/compile.js";
import { AIClient, AUTOMATION_DOC, extractJson } from "./ai.js";
import { ImageGen } from "./imagegen.js";
import { CoreIcons } from "./coreicons.js";
import { Importer, iconQuery } from "./importer.js";
import { getAIConfig, getImageConfig } from "./settings.js";

export const WORKSHOP_SOURCE = "KI-Werkstatt";
const KINDS = ["item", "spell", "feat", "optfeature", "monster"];

export const WORKSHOP_PROMPT = `You are a D&D 5e content designer working inside Foundry VTT (dnd5e system, 2024 rules unless the user says otherwise).
The user writes in German and describes new homebrew content (items, spells, feats, class options, monsters). Create it, or ask a short question if something essential is missing.
Answer ONLY with JSON:
{"reply": "short answer in German (what you made, or your question)",
 "kind": "item" | "spell" | "feat" | "optfeature" | "monster" | null,
 "entry": <the complete content in 5etools JSON format, or null if you only ask a question>,
 "automation": <optional automation plan (format below) for things the 5etools data cannot express>,
 "icon": {"keywords": ["3-6 english words describing the picture, e.g. plate armor glowing gold"], "prompt": "english one-sentence description of the icon picture"}}

Write names and rules text ("entries") in English like official 5e books, unless the user asks for German. Use "source": "${WORKSHOP_SOURCE}".
Use 5etools tags in entries: {@damage 2d6}, {@dice 1d4}, {@condition prone|XPHB}, {@spell fireball|XPHB}, {@dc 15}, {@hit 5}, {@atkr m}, {@h}, {@actSave dex}, {@actSaveFail}, {@actSaveSuccess}.

5etools formats:
- item: {"name","source","type":"HA" (LA light armor, MA medium, HA heavy, S shield, M melee weapon, R ranged weapon, A ammunition, P potion, SC scroll, RG ring, WD wand, RD rod, G gear, SCF focus, INS instrument, T tools),
  "baseItem":"plate armor|xphb" (for magic armor/weapons based on a standard item), "rarity":"common|uncommon|rare|very rare|legendary|artifact", "reqAttune":true,
  "bonusAc":"+2", "bonusWeapon":"+1", "bonusSavingThrow":"+1", "bonusSpellAttack":"+1", "bonusSpellSaveDc":"+1", "resist":["fire"], "immune":[], "conditionImmune":[],
  "charges":3, "recharge":"dawn", "rechargeAmount":"{@dice 1d3}", "attachedSpells":["fireball|xphb"], "wondrous":true, "weight":65, "value":500000 (copper), "entries":[...]}
- spell: {"name","source","level":2,"school":"V" (A abjuration, C conjuration, D divination, E enchantment, V evocation, I illusion, N necromancy, T transmutation),
  "time":[{"number":1,"unit":"action"}], "range":{"type":"point","distance":{"type":"feet","amount":60}} (or {"type":"radius|cone|line|cube|sphere","distance":{"type":"feet","amount":15}} for self areas),
  "components":{"v":true,"s":true,"m":"a pinch of salt"}, "duration":[{"type":"timed","duration":{"type":"minute","amount":1},"concentration":true}] (or [{"type":"instant"}]),
  "entries":[...], "entriesHigherLevel":[{"type":"entries","name":"Using a Higher-Level Spell Slot","entries":["The damage increases by {@scaledamage 2d6|2-9|1d6} for each spell slot level above 2."]}],
  "damageInflict":["fire"], "savingThrow":["dexterity"], "spellAttack":["R"|"M"], "conditionInflict":["blinded"], "areaTags":["ST"|"MT"|"S"|"C"|"N"|"L"], "miscTags":["HL" healing, "THP" temp hp]}
- feat: {"name","source","category":"O|G|FS|EB","prerequisite":[{"level":4}],"ability":[{"choose":{"from":["str","dex","con"],"amount":1}}],"repeatable":false,"entries":[...]}
- optfeature: {"name","source","featureType":["EI"|"MM"|"MV:B"|"FS"],"prerequisite":[...],"entries":[...]}
- monster: complete 5etools bestiary entry: name, source, size ["M"], type {"type":"undead"}, alignment ["C","E"], ac [15], hp {"average":22,"formula":"4d8 + 4"}, speed {"walk":30},
  str dex con int wis cha, save {"dex":"+4"}, skill {"perception":"+3"}, senses ["Darkvision 60 ft."], passive 13, languages ["Common"], cr "2",
  trait/action/bonus/reaction/legendary: [{"name":"Claw","entries":["{@atkr m} {@hit 5}, reach 5 ft. {@h}7 ({@damage 1d8 + 3}) Slashing damage."]}],
  saves: [{"name":"Poison Breath {@recharge 5}","entries":["{@actSave con} {@dc 13}, each creature in a 15-foot cone. {@actSaveFail} 14 ({@damage 4d6}) Poison damage. {@actSaveSuccess} Half damage."]}].

Everything the fields above express (bonuses, resistances, charges, attached spells, attacks, saves, healing, conditions) is automated by the converter – do NOT repeat it in "automation".
Use "automation" only for extra features such as light, switchable effects, special bonuses or extra activities. Its format:
${AUTOMATION_DOC}

When the user asks for changes, always return the COMPLETE updated entry (and automation), not only the changed part.`;

export class Workshop {
  constructor(catalog) {
    this.catalog = catalog;
    this.messages = [];      // [{role, content}] – Anzeige + Verlauf
    this.draft = null;       // { kind, entry, automation, icon }
    this.doc = null;         // gebautes dnd5e-Dokument
    this.img = null;
    this.iconCandidates = [];
    this.core = new CoreIcons();
    this.busy = false;
  }

  get ai() { const c = getAIConfig(); return c.enabled ? new AIClient(c) : null; }
  get imageGen() { return new ImageGen(getImageConfig()); }

  reset() { this.messages = []; this.draft = null; this.doc = null; this.img = null; this.iconCandidates = []; }

  /** Nachricht an die KI schicken; danach ist this.draft/this.doc aktuell. */
  async send(text) {
    const ai = this.ai;
    if (!ai?.ready) throw new Error("Keine KI eingerichtet (Einstellungen → Importer & KI einrichten).");
    this.messages.push({ role: "user", content: text });
    const ctx = this.draft ? `\n\n[Current draft]\n${JSON.stringify({ kind: this.draft.kind, entry: this.draft.entry, automation: this.draft.automation ?? null })}` : "";
    const history = this.messages.map((m, i) => ({ role: m.role, content: i === this.messages.length - 1 ? m.content + ctx : (m.raw ?? m.content) }));
    const out = await ai.chat(WORKSHOP_PROMPT, history, { temperature: 0.4, maxTokens: 12000 });
    const j = extractJson(out);
    if (!j) { this.messages.push({ role: "assistant", content: "Die Antwort der KI war unvollständig. Bitte nochmal versuchen.", raw: out }); return; }
    this.messages.push({ role: "assistant", content: String(j.reply ?? ""), raw: JSON.stringify(j) });
    if (j.entry && KINDS.includes(j.kind)) {
      this.draft = { kind: j.kind, entry: j.entry, automation: j.automation ?? null, icon: j.icon ?? null };
      await this.build();
    }
  }

  /** Entwurf → dnd5e-Dokument (mit den normalen Konvertern des Importers). */
  async build() {
    const { kind, automation } = this.draft;
    const raw = clone(this.draft.entry);
    raw.source = WORKSHOP_SOURCE;
    raw.name = stripTags(raw.name ?? "Unnamed");
    if (kind === "item" && raw.baseItem) Object.assign(raw, { ...this.catalog.findBaseItem(raw.baseItem) ?? {}, ...raw, entries: raw.entries });
    const imp = new Importer(this.catalog, {});
    imp.ai = null;
    imp.s.useTemplates = false;
    await imp.templates.load();
    const entry = { uid: uidOf(kind === "optfeature" ? "optfeature" : kind, raw.name, WORKSHOP_SOURCE), kind, name: raw.name, source: WORKSHOP_SOURCE, raw };
    const t = await imp.target(kind);
    const out = await imp.convert(kind, entry, t);
    const doc = out.doc;
    // Zusätzliche Automatisierung der KI anhängen
    if (automation && (automation.activities?.length || automation.effects?.length)) {
      const ctx = { kind: kind === "spell" ? "spell" : kind === "monster" ? "monster" : doc.type === "weapon" ? "weapon" : "item", cantrip: raw.level === 0 };
      const { activities, effects, toggles } = compileAutomation(automation, ctx);
      doc.system.activities = { ...(doc.system.activities ?? {}), ...activities };
      doc.effects = [...(doc.effects ?? []), ...effects];
      if (Object.keys(toggles).length) doc.flags[ID].toggles = { ...(doc.flags[ID].toggles ?? {}), ...toggles };
    }
    doc.flags[ID].needsAI = false;
    doc.flags[ID].auto = "workshop";
    doc.flags[ID].workshop = { entry: this.draft.entry, automation: automation ?? null };
    this.doc = doc;
    this.folders = [{ name: WORKSHOP_SOURCE }, ...(out.folders ?? [])];
    this.importer = imp;
    this.target = t;
    // Icon-Vorschläge aus der Foundry-Sammlung
    await this.core.load();
    const q = iconQuery(kind === "monster" ? "monster" : kind, raw, doc);
    if (kind === "item" && raw.baseItem) q.base = String(raw.baseItem).split("|")[0];
    q.keywords = this.draft.icon?.keywords ?? [];
    q.magic = !!raw.rarity && !["none", "common"].includes(lc(raw.rarity));
    q.useSrd = false;
    this.iconCandidates = this.core.candidates(q, 18);
    if (!this.img || !this.keepImg) this.img = this.iconCandidates[0] ?? doc.img;
    doc.img = this.img;
    if (doc.prototypeToken) doc.prototypeToken.texture = { ...(doc.prototypeToken.texture ?? {}), src: this.img };
    return doc;
  }

  setIcon(path, keep = true) {
    this.img = path;
    this.keepImg = keep;
    if (this.doc) { this.doc.img = path; if (this.doc.prototypeToken) this.doc.prototypeToken.texture.src = path; }
  }

  /** Icon mit der Bild-KI erzeugen. */
  async generateIcon() {
    if (!this.draft) throw new Error("Erst etwas erstellen lassen.");
    const gen = this.imageGen;
    if (!gen.ready) throw new Error("Keine Bild-KI eingerichtet (Einstellungen → Bild-KI).");
    const subject = this.draft.icon?.prompt || `${this.doc?.name}: ${(this.draft.icon?.keywords ?? []).join(", ")}`;
    const path = await gen.icon(subject, this.doc?.name ?? "icon");
    this.setIcon(path, true);
    return path;
  }

  /** Ins Ziel-Kompendium schreiben (gleicher Name aus der Werkstatt wird ersetzt). */
  async save() {
    if (!this.doc) throw new Error("Noch nichts zum Speichern.");
    const t = this.target;
    await t.refreshIndex();
    const doc = clone(this.doc);
    const old = t.idOf(doc.flags[ID].uid);
    if (old) { const d = await t.pack.getDocument(old); await d?.delete(); }
    doc._id = rid();
    doc.folder = await t.folder(this.folders);
    const [created] = await t.write([doc], (d, err) => { throw err; });
    t.refreshView();
    return created;
  }
}
