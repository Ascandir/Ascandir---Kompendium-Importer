/**
 * KI-Anbindung für die Automatisierung (Aktivitäten & Effekte) und die Icon-Wahl.
 * Die KI bekommt Text + Regel-Entwurf und liefert einen „Bauplan“ (siehe SCHEMA), den compile.js prüft und baut.
 * Der Schlüssel liegt nur im Browser des SL (Client-Einstellung), nie in der Welt.
 */
import { ID } from "./convert/common.js";
import { validateSpec } from "./convert/compile.js";

export const PROVIDERS = {
  strata: { label: "Strata (lokal auf deinem PC)", kind: "openai", base: "http://localhost:8090/v1", model: "", needsKey: false, free: true },
  local: { label: "Andere lokale KI (LM Studio / Ollama / KoboldCpp)", kind: "openai", base: "http://localhost:1234/v1", model: "", needsKey: false, free: true },
  gemini: { label: "Google Gemini (kostenloser Tarif)", kind: "gemini", base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-flash-lite-latest", needsKey: true, free: true },
  openrouter: { label: "OpenRouter (kostenlose :free-Modelle)", kind: "openai", base: "https://openrouter.ai/api/v1", model: "openrouter/free", needsKey: true, free: true },
  groq: { label: "Groq (kostenloser Tarif)", kind: "openai", base: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", needsKey: true, free: true },
  openai: { label: "OpenAI", kind: "openai", base: "https://api.openai.com/v1", model: "gpt-5-mini", needsKey: true },
  anthropic: { label: "Anthropic Claude", kind: "anthropic", base: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", needsKey: true },
  custom: { label: "Eigener OpenAI-kompatibler Endpunkt", kind: "openai", base: "", model: "", needsKey: false }
};

export const SCHEMA_HEAD = `You convert D&D 5e rules text into an automation plan for Foundry VTT (dnd5e system v6).
Answer ONLY with JSON: {"results":[{"uid":"<uid from input>","spec":{...},"notes":"short text on what could not be automated"}]}

`;

export const AUTOMATION_DOC = `spec = {
 "activities": [ {
   "type": "attack" | "save" | "damage" | "heal" | "utility" | "check",
   "name": "optional short name when there are several activities",
   "activation": {"type":"action|bonus|reaction|minute|hour|special|legendary", "value": null},   // only for non-spells
   "uses": {"max":"1", "per":"lr|sr|day|dawn|recharge", "recharge":5},                         // optional, only for non-spells
   "attack": {"kind":"melee|ranged", "classification":"spell|weapon|unarmed", "bonus":"7"},     // bonus only for monsters (flat to-hit)
   "save": {"abilities":["dex"], "dc":"15" (only monsters/items with a fixed DC; omit for spells), "onSave":"half|none|full"},
   "check": {"ability":"str", "skills":["ath"], "dc":"15"},
   "damage": [ {"formula":"8d6", "types":["fire"], "perLevel":"1d6"} ],      // perLevel = extra dice per spell slot above base level
   "healing": {"formula":"2d8 + @mod", "type":"healing|temphp", "perLevel":"2d8"},
   "effects": ["e1"],            // effect ids applied to the targets (on a failed save for save activities)
   "effectsOnSave": ["e2"]       // save activities only: effects also applied on a successful save
 } ],
 "effects": [ {
   "id": "e1", "name": "Name shown on the token",
   "transfer": false,            // true = passive on the owner (worn item, feat, trait); false = applied to targets via the activity
   "statuses": ["paralyzed"],    // dnd5e status ids: blinded charmed deafened exhaustion frightened grappled incapacitated invisible paralyzed petrified poisoned prone restrained stunned unconscious
   "changes": [ {"key":"system.attributes.ac.bonus", "mode":"add|override|upgrade|downgrade|multiply", "value":"+2"} ],
   "seconds": 60                 // duration in seconds (round = 6), omit for permanent
 } ]
}

Allowed change keys (anything else is dropped):
system.attributes.ac.bonus | system.attributes.ac.min (upgrade) | system.attributes.ac.calc (override: "mage","natural","unarmoredMonk","unarmoredBarb","draconic")
system.attributes.hp.tempmax | system.attributes.hp.bonuses.level | system.attributes.hp.bonuses.overall
system.attributes.init.bonus | system.attributes.init.roll.mode
system.attributes.movement.walk|fly|swim|climb|burrow (add a number, "upgrade" to set a minimum, "multiply" 2 to double, "override" 0 to stop)
system.attributes.senses.ranges.darkvision|blindsight|tremorsense|truesight (upgrade)
system.attributes.concentration.bonuses.save
system.bonuses.mwak.attack|damage, rwak.attack|damage, msak.attack|damage, rsak.attack|damage (dice allowed: "+1d4", typed damage: "1d6[fire]")
system.bonuses.abilities.check|save|skill  ("+1d4")
system.bonuses.spell.dc
system.abilities.<str|dex|con|int|wis|cha>.value|bonuses.save|bonuses.check
system.abilities.<ab>.save.roll.mode | system.abilities.<ab>.check.roll.mode  (value "1" = advantage, "-1" = disadvantage, mode "add")
system.skills.<acr|ani|arc|ath|dec|his|ins|itm|inv|med|nat|prc|prf|per|rel|slt|ste|sur>.bonuses.check | .roll.mode
system.traits.dr.value | di.value | dv.value (one damage type per change, mode "add")
system.traits.ci.value (one condition per change)
Formulas may use @mod, @prof, @item.level, @abilities.wis.mod, @scale.<class>.<column>.

Rules:
- Spells: activation/range/duration come from the spell itself – do not add them. Concentration is handled by the system.
- A buff on other creatures (Bless, Shield of Faith): utility activity + effect with transfer false.
- A debuff with a save (Hold Person, Bane): save activity + effect in "effects" (applied on a failed save).
- If the target chooses between options (Guidance 2024: one skill; Enhance Ability: one ability), create one effect per option; the user applies the matching one.
- Spells with several distinct actions (e.g. initial damage and a later bonus action attack) get several activities with names.
- Ongoing damage each turn: describe the damage as its own save/damage activity named "Start of Turn" or similar.
- Do not invent numbers. Keep damage dice exactly as written. Monsters: use the fixed to-hit bonus and DC from the text.
- Summons, transformations, walls, illusions and pure roleplay: a single utility activity, explain in notes.
- Keep the draft from the input when it is already correct; fix and complete it otherwise.
- Light: an effect may have "light": {"bright":20,"dim":40,"color":"#ffd27a","animation":"torch"} – the owner's token glows (dim is the TOTAL radius, so "20 ft bright + 20 ft dim" = bright 20, dim 40).
  For switchable features use "transfer": true, "startDisabled": true and an activity {"type":"utility","name":"Light On/Off","activation":{"type":"bonus"},"toggle":"<effect id>"}.`;

export const SCHEMA = SCHEMA_HEAD + AUTOMATION_DOC;

const ICON_PROMPT = `Pick the best fitting icon for each D&D entry from its candidate list (the file paths and names describe the picture).
Prefer icons that show the core idea (element, creature part, weapon kind). Answer ONLY with JSON: {"results":[{"uid":"...","icon":"<one candidate exactly>"}]}`;

/* -------------------------------------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Aus einer Text-Antwort das erste JSON-Objekt herausziehen. */
export function extractJson(text) {
  if (!text) return null;
  const t = String(text).replace(/^```(?:json)?\s*|```\s*$/gm, "").trim();
  try { return JSON.parse(t); } catch (e) { /* weiter */ }
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch (err) { return null; } }
  return null;
}

export class AIClient {
  /** cfg: { provider, base, model, key, rpm, batch, enabled, jsonMode } */
  constructor(cfg) {
    this.cfg = { ...cfg };
    const p = PROVIDERS[cfg.provider] ?? PROVIDERS.local;
    this.kind = p.kind;
    this.base = String(cfg.base || p.base).replace(/\/+$/, "");
    this.model = cfg.model || p.model;
    this.interval = 60000 / Math.max(1, Number(cfg.rpm) || 10);
    this.last = 0;
    this.requests = 0;
    this.stopped = false;
    this.stopReason = "";
  }

  get ready() { return !!this.cfg.enabled && !!this.model && (!PROVIDERS[this.cfg.provider]?.needsKey || !!this.cfg.key) && !this.stopped; }

  async _throttle() {
    const wait = this.last + this.interval - Date.now();
    if (wait > 0) await sleep(wait);
    this.last = Date.now();
  }

  async _post(url, body, headers) {
    const local = ["strata", "local", "custom"].includes(this.cfg.provider);
    const tries = local ? 6 : 4;
    for (let attempt = 0; attempt < tries; attempt++) {
      await this._throttle();
      let r;
      try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }); }
      catch (e) { throw new Error(`KI nicht erreichbar (${e.message}). Lokale KI: Läuft die „Ascandir KI-Brücke“ auf diesem PC und steht als Adresse http://localhost:8090/v1 drin? Hat der Browser den Zugriff aufs lokale Netzwerk erlaubt?`); }
      this.requests++;
      if (r.ok) return r.json();
      const txt = await r.text().catch(() => "");
      if (r.status === 429 || r.status >= 500) {
        // Tageslimit? Dann nicht endlos warten.
        if (/per.?day|daily|quota|RESOURCE_EXHAUSTED|free-models-per-day/i.test(txt) && attempt >= 1) { this.stopped = true; this.stopReason = "Tageslimit der KI erreicht"; throw new Error(this.stopReason); }
        const ra = Number(r.headers.get("retry-after")) || (local ? 30 : (2 ** attempt) * 10);
        await sleep(Math.min(120, ra) * 1000);
        continue;
      }
      if (r.status === 401 || r.status === 403) { this.stopped = true; this.stopReason = "API-Schlüssel ungültig oder ohne Berechtigung"; }
      throw new Error(`KI-Fehler ${r.status}: ${txt.slice(0, 300)}`);
    }
    throw new Error("KI antwortet nicht (zu viele Versuche)");
  }

  /** Eine Anfrage: System + Nutzertext → Antworttext. */
  async complete(system, user, opts = {}) { return this.chat(system, [{ role: "user", content: user }], opts); }

  /** Gespräch: System + [{role:"user"|"assistant", content}] → Antworttext. */
  async chat(system, messages, { maxTokens = 8000, temperature = 0.1 } = {}) {
    const key = this.cfg.key;
    if (this.kind === "anthropic") {
      const j = await this._post(`${this.base}/messages`, { model: this.model, max_tokens: maxTokens, temperature, system, messages },
        { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" });
      return (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
    }
    if (this.kind === "gemini") {
      const j = await this._post(`${this.base}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(key)}`, {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { temperature, responseMimeType: "application/json", maxOutputTokens: maxTokens }
      }, {});
      return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    }
    const body = { model: this.model, temperature, max_tokens: maxTokens, messages: [{ role: "system", content: system }, ...messages] };
    if (this.cfg.jsonMode !== false) body.response_format = { type: "json_object" };
    const headers = key ? { Authorization: `Bearer ${key}` } : {};
    if (this.cfg.provider === "openrouter") Object.assign(headers, { "HTTP-Referer": "https://foundryvtt.com", "X-Title": "Ascandir Kompendium Importer" });
    let j;
    try { j = await this._post(`${this.base}/chat/completions`, body, headers); }
    catch (e) {
      // Manche lokalen Server kennen response_format nicht → ohne erneut versuchen
      if (body.response_format && /response_format|json_object|400/i.test(e.message)) { delete body.response_format; this.cfg.jsonMode = false; j = await this._post(`${this.base}/chat/completions`, body, headers); }
      else throw e;
    }
    return j.choices?.[0]?.message?.content ?? "";
  }

  /** Verfügbare Modelle abfragen (für die Auswahlliste in den Einstellungen). */
  async listModels() {
    const key = this.cfg.key;
    let r;
    try { return await this._listModels(key); }
    catch (e) { if (e instanceof TypeError) throw new Error(`nicht erreichbar (${e.message}) – bei lokaler KI die „Ascandir KI-Brücke“ starten und http://localhost:8090/v1 eintragen`); throw e; }
  }

  async _listModels(key) {
    let r;
    if (this.kind === "gemini") {
      r = await fetch(`${this.base}/models?key=${encodeURIComponent(key)}&pageSize=200`);
      const j = await r.json();
      return (j.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
    }
    if (this.kind === "anthropic") {
      r = await fetch(`${this.base}/models`, { headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } });
      const j = await r.json();
      return (j.data ?? []).map((m) => m.id);
    }
    r = await fetch(`${this.base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
    const j = await r.json();
    let list = (j.data ?? j.models ?? []).map((m) => m.id ?? m.name);
    if (this.cfg.provider === "openrouter") list = list.filter((id) => /:free$/.test(id) || id === "openrouter/free").concat(list.filter((id) => !/:free$/.test(id)));
    return list;
  }

  /** Testanfrage. */
  async test() {
    const t = await this.complete("Answer with JSON only.", 'Return {"ok":true}', { maxTokens: 50 });
    const j = extractJson(t);
    if (!j?.ok) throw new Error(`Unerwartete Antwort: ${String(t).slice(0, 200)}`);
    return true;
  }

  /**
   * Automatisierung für mehrere Einträge auf einmal.
   * @param {Array<{uid, kind, name, text, facts, draft}>} entries
   * @returns {Map<uid, {spec, notes}>}
   */
  async automate(entries) {
    const user = JSON.stringify({ entries: entries.map((e) => ({ uid: e.uid, kind: e.kind, name: e.name, facts: e.facts, text: e.text.slice(0, 6000), draft: e.draft })) });
    const out = new Map();
    const txt = await this.complete(SCHEMA, user);
    const j = extractJson(txt);
    for (const r of j?.results ?? []) {
      if (!r?.uid || !r.spec) continue;
      const errs = validateSpec(r.spec).filter((x) => !x.startsWith("Schlüssel"));
      if (errs.length) { console.warn(`${ID} | KI-Bauplan verworfen für ${r.uid}:`, errs); continue; }
      out.set(r.uid, { spec: r.spec, notes: String(r.notes ?? "").slice(0, 500) });
    }
    return out;
  }

  /** Icon-Auswahl: entries [{uid, name, text, candidates:[...]}] → Map uid → icon */
  async pickIcons(entries) {
    const txt = await this.complete(ICON_PROMPT, JSON.stringify({ entries: entries.map((e) => ({ uid: e.uid, name: e.name, about: e.text.slice(0, 300), candidates: e.candidates })) }), { maxTokens: 3000 });
    const j = extractJson(txt);
    const out = new Map();
    for (const r of j?.results ?? []) {
      const e = entries.find((x) => x.uid === r.uid);
      if (e && e.candidates.includes(r.icon)) out.set(r.uid, r.icon);
    }
    return out;
  }
}
