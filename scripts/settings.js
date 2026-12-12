/**
 * Einstellungen. Welt-Einstellungen nur für den SL; die KI-Daten (inkl. Schlüssel) liegen nur in diesem Browser.
 */
import { ID } from "./convert/common.js";
import { PROVIDERS, AIClient } from "./ai.js";
import { KINDS } from "./packs.js";

const { ApplicationV2 } = foundry.applications.api;

const WORLD_DEFAULTS = {
  folderLang: "de", useTemplates: true, templatePacks: [], variants: true, mirrorArt: true, skipByName: true,
  iconSize: 256, targetPacks: {}, partnered: [], dataUrl: "", imgUrl: ""
};
const AI_DEFAULTS = { enabled: false, provider: "gemini", base: "", model: "", key: "", rpm: 10, batch: 5, mode: "complex", icons: false, jsonMode: true };

export const getSettings = () => ({ ...WORLD_DEFAULTS, ...(game.settings.get(ID, "config") ?? {}) });
export const setSettings = (patch) => game.settings.set(ID, "config", { ...getSettings(), ...patch });
export const getAIConfig = () => ({ ...AI_DEFAULTS, ...(game.settings.get(ID, "ai") ?? {}) });
export const setAIConfig = (patch) => game.settings.set(ID, "ai", { ...getAIConfig(), ...patch });

export function registerSettings() {
  game.settings.register(ID, "config", { scope: "world", config: false, type: Object, default: WORLD_DEFAULTS });
  game.settings.register(ID, "ai", { scope: "client", config: false, type: Object, default: AI_DEFAULTS });
  game.settings.registerMenu(ID, "importerMenu", {
    name: "Kompendium Importer öffnen", label: "Importer", hint: "Inhalte von 5e.tools in eigene Kompendien importieren.",
    icon: "fa-solid fa-file-import", type: OpenImporter, restricted: true
  });
  game.settings.registerMenu(ID, "settingsMenu", {
    name: "Importer & KI einrichten", label: "Einrichten", hint: "Ordnersprache, Vorlagen, Bilder, Ziel-Kompendien und die KI-Anbindung (lokal, Gemini, OpenRouter, Groq, OpenAI, Claude).",
    icon: "fa-solid fa-gears", type: ImporterSettings, restricted: true
  });
}

/** Platzhalter, damit der Menü-Knopf das Import-Fenster öffnet. */
class OpenImporter extends ApplicationV2 {
  async render() { game.modules.get(ID)?.api?.open(); return this; }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export class ImporterSettings extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ascandir-importer-settings", tag: "form", classes: ["ascandir-ki"],
    window: { title: "Kompendium Importer – Einstellungen", icon: "fa-solid fa-gears", resizable: true },
    position: { width: 680, height: 760 },
    form: { handler: ImporterSettings.#onSubmit, closeOnSubmit: true, submitOnChange: false }
  };

  async _renderHTML() {
    const s = getSettings();
    const ai = getAIConfig();
    const packOpts = (kind) => {
      const type = KINDS[kind].type;
      const list = game.packs.filter((p) => p.documentName === type && p.metadata.packageType === "world");
      return `<option value="">Automatisch (Ascandir: ${KINDS[kind].label})</option>` + list.map((p) => `<option value="${p.collection}" ${s.targetPacks?.[kind] === p.collection ? "selected" : ""}>${esc(p.title)}</option>`).join("");
    };
    const tplPacks = game.packs.filter((p) => ["Item", "Actor"].includes(p.documentName) && p.metadata.packageName !== "dnd5e" && !String(p.collection).startsWith("world.ascandir-"));
    const prov = Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}" ${ai.provider === k ? "selected" : ""}>${esc(p.label)}${p.free ? " – kostenlos" : ""}</option>`).join("");
    const P = PROVIDERS[ai.provider] ?? PROVIDERS.local;
    const div = document.createElement("div");
    div.className = "ki-settings";
    div.innerHTML = `
      <fieldset><legend><i class="fa-solid fa-robot"></i> KI-Anbindung <small>(nur in diesem Browser gespeichert)</small></legend>
        <label class="ki-row"><input type="checkbox" name="ai.enabled" ${ai.enabled ? "checked" : ""}> KI verwenden</label>
        <label class="ki-row">Anbieter <select name="ai.provider" data-provider>${prov}</select></label>
        <p class="ki-hint" data-provider-hint>${providerHint(ai.provider)}</p>
        <label class="ki-row">Adresse <input type="text" name="ai.base" value="${esc(ai.base)}" placeholder="${esc(P.base)}"></label>
        <label class="ki-row">API-Schlüssel <input type="password" name="ai.key" value="${esc(ai.key)}" placeholder="${P.needsKey ? "erforderlich" : "nicht nötig"}" autocomplete="off"></label>
        <label class="ki-row">Modell <span class="ki-inline"><input type="text" name="ai.model" value="${esc(ai.model)}" placeholder="${esc(P.model)}" list="ki-models"><datalist id="ki-models"></datalist>
          <button type="button" data-action="models"><i class="fa-solid fa-list"></i> Modelle laden</button></span></label>
        <label class="ki-row">Anfragen pro Minute <input type="number" name="ai.rpm" value="${ai.rpm}" min="1" max="600"></label>
        <label class="ki-row">Einträge pro Anfrage <input type="number" name="ai.batch" value="${ai.batch}" min="1" max="20"></label>
        <label class="ki-row">KI benutzen für
          <select name="ai.mode">
            <option value="complex" ${ai.mode === "complex" ? "selected" : ""}>Nur Fälle, die die Regeln nicht sicher erkennen (empfohlen)</option>
            <option value="all" ${ai.mode === "all" ? "selected" : ""}>Alles, was nicht aus dem SRD kommt</option>
            <option value="off" ${ai.mode === "off" ? "selected" : ""}>Gar nicht (nur markieren, später nachbearbeiten)</option>
          </select></label>
        <label class="ki-row"><input type="checkbox" name="ai.icons" ${ai.icons ? "checked" : ""}> KI wählt auch die Icons aus (bessere Treffer, mehr Anfragen)</label>
        <label class="ki-row"><input type="checkbox" name="ai.jsonMode" ${ai.jsonMode !== false ? "checked" : ""}> JSON-Modus anfordern (bei Fehlern lokaler Server abschalten)</label>
        <div class="ki-inline"><button type="button" data-action="test"><i class="fa-solid fa-plug"></i> Verbindung testen</button><span data-test-result></span></div>
      </fieldset>
      <fieldset><legend><i class="fa-solid fa-folder-tree"></i> Kompendien</legend>
        <label class="ki-row">Ordnernamen <select name="folderLang"><option value="de" ${s.folderLang === "de" ? "selected" : ""}>Deutsch (Grad 3 / Hervorrufung)</option><option value="en" ${s.folderLang === "en" ? "selected" : ""}>English (Level 3 / Evocation)</option></select></label>
        ${Object.keys(KINDS).map((k) => `<label class="ki-row">${KINDS[k].label} <select name="pack.${k}">${packOpts(k)}</select></label>`).join("")}
        <label class="ki-row"><input type="checkbox" name="skipByName" ${s.skipByName ? "checked" : ""}> Gleichnamige Einträge im Ziel-Kompendium ebenfalls überspringen</label>
      </fieldset>
      <fieldset><legend><i class="fa-solid fa-wand-magic-sparkles"></i> Automatisierung & Bilder</legend>
        <label class="ki-row"><input type="checkbox" name="useTemplates" ${s.useTemplates ? "checked" : ""}> Fertige Automatisierung aus dem dnd5e-SRD übernehmen (z. B. Guidance, Fireball)</label>
        <div class="ki-row">Weitere Vorlagen-Kompendien (gleichnamige Einträge mit Aktivitäten übernehmen)
          <div class="ki-checks">${tplPacks.map((p) => `<label><input type="checkbox" name="tpl.${p.collection}" ${s.templatePacks?.includes(p.collection) ? "checked" : ""}> ${esc(p.title)} <small>${esc(p.collection)}</small></label>`).join("") || "<em>keine weiteren Kompendien</em>"}</div></div>
        <label class="ki-row"><input type="checkbox" name="variants" ${s.variants ? "checked" : ""}> Magische Varianten ausklappen (z. B. „+1 Longsword“, „Flame Tongue Shortsword“)</label>
        <label class="ki-row"><input type="checkbox" name="mirrorArt" ${s.mirrorArt ? "checked" : ""}> Monster-Token und -Bilder von 5e.tools lokal speichern</label>
        <label class="ki-row">Icon-Größe <select name="iconSize">${[128, 256, 400].map((n) => `<option value="${n}" ${Number(s.iconSize) === n ? "selected" : ""}>${n} px</option>`).join("")}</select></label>
        <label class="ki-row">5e.tools-Daten (optional) <input type="text" name="dataUrl" value="${esc(s.dataUrl)}" placeholder="https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/"></label>
        <label class="ki-row">5e.tools-Bilder (optional) <input type="text" name="imgUrl" value="${esc(s.imgUrl)}" placeholder="https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/"></label>
      </fieldset>
      <footer class="ki-footer"><button type="submit"><i class="fa-solid fa-floppy-disk"></i> Speichern</button></footer>`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    root.querySelector("[data-provider]")?.addEventListener("change", (ev) => {
      const p = PROVIDERS[ev.target.value];
      root.querySelector("[data-provider-hint]").innerHTML = providerHint(ev.target.value);
      root.querySelector('[name="ai.base"]').placeholder = p.base;
      root.querySelector('[name="ai.model"]').placeholder = p.model;
      root.querySelector('[name="ai.key"]').placeholder = p.needsKey ? "erforderlich" : "nicht nötig";
    });
    const read = () => {
      const f = new foundry.applications.ux.FormDataExtended(root).object;
      return { enabled: true, provider: f["ai.provider"], base: f["ai.base"], model: f["ai.model"], key: f["ai.key"], rpm: f["ai.rpm"], batch: f["ai.batch"], jsonMode: f["ai.jsonMode"] };
    };
    root.querySelector('[data-action="models"]')?.addEventListener("click", async () => {
      try {
        const list = await new AIClient(read()).listModels();
        root.querySelector("#ki-models").innerHTML = list.map((m) => `<option value="${esc(m)}">`).join("");
        ui.notifications.info(`${list.length} Modelle gefunden – im Feld „Modell“ auswählen.`);
      } catch (e) { ui.notifications.error(`Modelle laden fehlgeschlagen: ${e.message}`); }
    });
    root.querySelector('[data-action="test"]')?.addEventListener("click", async () => {
      const out = root.querySelector("[data-test-result]");
      out.textContent = " … ";
      try { await new AIClient(read()).test(); out.innerHTML = ' <i class="fa-solid fa-check" style="color:#3a3"></i> funktioniert'; }
      catch (e) { out.innerHTML = ` <i class="fa-solid fa-xmark" style="color:#c33"></i> ${esc(e.message)}`; }
    });
  }

  static async #onSubmit(event, form, formData) {
    const f = formData.object;
    const targetPacks = {};
    for (const k of Object.keys(KINDS)) if (f[`pack.${k}`]) targetPacks[k] = f[`pack.${k}`];
    const templatePacks = Object.keys(f).filter((k) => k.startsWith("tpl.") && f[k]).map((k) => k.slice(4));
    await setSettings({ folderLang: f.folderLang, skipByName: !!f.skipByName, useTemplates: !!f.useTemplates, variants: !!f.variants, mirrorArt: !!f.mirrorArt, iconSize: Number(f.iconSize) || 256, targetPacks, templatePacks, dataUrl: f.dataUrl?.trim() ?? "", imgUrl: f.imgUrl?.trim() ?? "" });
    await setAIConfig({ enabled: !!f["ai.enabled"], provider: f["ai.provider"], base: f["ai.base"]?.trim() ?? "", model: f["ai.model"]?.trim() ?? "", key: f["ai.key"]?.trim() ?? "", rpm: Number(f["ai.rpm"]) || 10, batch: Number(f["ai.batch"]) || 5, mode: f["ai.mode"], icons: !!f["ai.icons"], jsonMode: !!f["ai.jsonMode"] });
    ui.notifications.info("Importer-Einstellungen gespeichert.");
  }
}

function providerHint(k) {
  return {
    local: "Läuft auf deinem PC (z. B. LM Studio: Server starten und „CORS aktivieren“; Ollama: Adresse <code>http://localhost:11434/v1</code>, Umgebungsvariable <code>OLLAMA_ORIGINS=*</code>). Kostenlos, braucht ein gutes Modell (z. B. Qwen 2.5/3 14B+).",
    gemini: "Kostenloser Schlüssel in Google AI Studio (aistudio.google.com → „Get API key“). Großzügiges Tageslimit; im kostenlosen Tarif darf Google die Anfragen zur Verbesserung nutzen.",
    openrouter: "Kostenloser Schlüssel auf openrouter.ai. Modelle mit „:free“ kosten nichts, aber nur 50 Anfragen/Tag (1000 nach einmalig 10 $ Guthaben). Mit 5 Einträgen pro Anfrage reicht das für 250 Einträge am Tag.",
    groq: "Kostenloser Schlüssel auf console.groq.com, sehr schnell, Limits pro Minute und Tag.",
    openai: "Bezahlt pro Nutzung. Schlüssel auf platform.openai.com.",
    anthropic: "Bezahlt pro Nutzung. Schlüssel auf console.anthropic.com. Haiku ist günstig und reicht meist.",
    custom: "Beliebiger OpenAI-kompatibler Server (Adresse bis einschließlich /v1)."
  }[k] ?? "";
}
