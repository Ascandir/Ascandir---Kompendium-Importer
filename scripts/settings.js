/**
 * Einstellungen. Welt-Einstellungen nur für den SL; die KI-Daten (inkl. Schlüssel) liegen nur in diesem Browser.
 */
import { ID } from "./convert/common.js";
import { PROVIDERS, AIClient } from "./ai.js";
import { KINDS } from "./packs.js";

const { ApplicationV2 } = foundry.applications.api;

const WORLD_DEFAULTS = {
  folderLang: "de", useTemplates: true, templatePacks: [], variants: true, mirrorArt: true, skipByName: true,
  iconSize: 256, targetPacks: {}, baseFolders: {}, flatFolders: {}, partnered: [], dataUrl: "", imgUrl: ""
};
const AI_DEFAULTS = { enabled: false, provider: "gemini", base: "", model: "", key: "", rpm: 10, batch: 5, mode: "complex", icons: false, jsonMode: true };

export const getSettings = () => ({ ...WORLD_DEFAULTS, ...(game.settings.get(ID, "config") ?? {}) });
export const setSettings = (patch) => game.settings.set(ID, "config", { ...getSettings(), ...patch });
export const getAIConfig = () => ({ ...AI_DEFAULTS, ...(game.settings.get(ID, "ai") ?? {}) });
export const setAIConfig = (patch) => game.settings.set(ID, "ai", { ...getAIConfig(), ...patch });

export function registerSettings() {
  game.settings.register(ID, "config", { scope: "world", config: false, type: Object, default: WORLD_DEFAULTS });
  game.settings.register(ID, "ai", { scope: "client", config: false, type: Object, default: AI_DEFAULTS });
  game.settings.registerMenu(ID, "settingsMenu", {
    name: "Importer & KI einrichten", label: "Einrichten", hint: "Ordnersprache, Vorlagen, Bilder, Ziel-Kompendien und die KI-Anbindung (lokal, Gemini, OpenRouter, Groq, OpenAI, Claude).",
    icon: "fa-solid fa-gears", type: ImporterSettings, restricted: true
  });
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
        <div class="ki-guide" data-provider-hint>${providerHint(ai.provider)}</div>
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

const step = (list) => `<ol>${list.map((x) => `<li>${x}</li>`).join("")}</ol>`;

/** Schritt-für-Schritt-Anleitung je Anbieter. */
function providerHint(k) {
  const common = `<p class="ki-note"><i class="fa-solid fa-circle-info"></i> Danach unten <b>„Modelle laden“</b> → Modell auswählen → <b>„Verbindung testen“</b> → <b>Speichern</b>. Die Einstellungen gelten nur für diesen Browser/Rechner.</p>`;
  const G = {
    local: `<h4>Lokale KI auf deinem PC (kostenlos)</h4>
      <p>Die KI muss auf <b>dem PC laufen, auf dem du Foundry als SL geöffnet hast</b> (der Browser ruft sie direkt auf, der Foundry-Server nicht).</p>
      <p><b>Variante A: LM Studio</b> (am einfachsten)</p>${step([
        "LM Studio von <code>lmstudio.ai</code> installieren und starten.",
        "Links auf <b>Suchen</b> (Lupe) → ein Modell laden. Für deine RX 9070 XT (16 GB) gut: <b>Qwen3 14B</b> oder <b>Qwen2.5 14B Instruct</b> (Q4_K_M). Kleinere Modelle (7–8B) machen mehr Fehler.",
        "Links auf <b>Developer</b> (Terminal-Symbol) → oben das Modell laden → Schalter <b>Status: Running</b> einschalten.",
        "Im selben Bereich unter <b>Settings</b>: <b>„Enable CORS“</b> einschalten (sonst blockiert der Browser die Anfrage).",
        "Hier als Adresse eintragen: <code>http://localhost:1234/v1</code> (Standard), Schlüssel leer lassen."])}
      <p><b>Variante B: Ollama</b></p>${step([
        "Ollama von <code>ollama.com</code> installieren.",
        "Windows: <b>Systemumgebungsvariablen bearbeiten</b> → Neue Benutzervariable <code>OLLAMA_ORIGINS</code> mit Wert <code>*</code> → Ollama im Infobereich beenden und neu starten.",
        "Eingabeaufforderung: <code>ollama pull qwen3:14b</code>",
        "Hier als Adresse eintragen: <code>http://localhost:11434/v1</code>, Modell <code>qwen3:14b</code>, Schlüssel leer."])}
      <p class="ki-note">Tipp: „Einträge pro Anfrage“ bei lokaler KI auf 2–3 stellen, „Anfragen pro Minute“ ruhig hoch (z. B. 60). Falls der Test mit „response_format“ scheitert: Haken „JSON-Modus“ entfernen.</p>`,
    gemini: `<h4>Google Gemini – kostenloser Tarif (empfohlen)</h4>${step([
        "Im Browser <code>aistudio.google.com</code> öffnen und mit einem Google-Konto anmelden.",
        "Links unten bzw. oben auf <b>„Get API key“</b> → <b>„Create API key“</b> → ggf. ein Projekt auswählen/anlegen lassen.",
        "Den Schlüssel (beginnt mit <code>AIza…</code>) kopieren und hier bei <b>API-Schlüssel</b> einfügen.",
        "Adresse leer lassen. Modell z. B. <code>gemini-flash-lite-latest</code> (schnell, hohes Gratis-Limit) oder <code>gemini-flash-latest</code> (genauer).",
        "Empfohlene Werte: 10 Anfragen pro Minute, 5 Einträge pro Anfrage."])}
      <p class="ki-note">Kein Zahlungsmittel nötig. Im Gratis-Tarif darf Google die Anfragen (hier nur D&D-Regeltexte) zur Verbesserung nutzen. Ist das Tageslimit erreicht, pausiert die KI und es geht am nächsten Tag per „KI-Nachbearbeitung“ weiter.</p>`,
    openrouter: `<h4>OpenRouter – kostenlose Modelle</h4>${step([
        "Auf <code>openrouter.ai</code> registrieren (Google-Login geht).",
        "Oben rechts Profil → <b>Keys</b> → <b>Create Key</b> → Namen vergeben → Schlüssel (<code>sk-or-…</code>) kopieren und hier einfügen.",
        "Adresse leer lassen. Modell <code>openrouter/free</code> (sucht automatisch ein freies Modell) oder über „Modelle laden“ eines mit <code>:free</code> am Ende wählen.",
        "<b>Einträge pro Anfrage auf 5–8</b> stellen: Gratis sind nur 50 Anfragen pro Tag (nach einmalig 10 $ Guthaben: 1000 pro Tag)."])}`,
    groq: `<h4>Groq – kostenloser Tarif</h4>${step([
        "Auf <code>console.groq.com</code> anmelden.",
        "Links <b>API Keys</b> → <b>Create API Key</b> → Schlüssel (<code>gsk_…</code>) kopieren und hier einfügen.",
        "Adresse leer lassen, Modell über „Modelle laden“ wählen (z. B. ein großes Llama- oder Qwen-Modell).",
        "Sehr schnell, aber Limits pro Minute: Anfragen pro Minute auf 20–30, Einträge pro Anfrage auf 3–5."])}`,
    openai: `<h4>OpenAI (bezahlt)</h4>${step([
        "Auf <code>platform.openai.com</code> anmelden, unter <b>Billing</b> Guthaben aufladen (z. B. 5 $).",
        "<b>API keys</b> → <b>Create new secret key</b> → Schlüssel (<code>sk-…</code>) kopieren und hier einfügen.",
        "Adresse leer lassen, Modell über „Modelle laden“ wählen – ein kleines „mini“-Modell reicht und ist günstig."])}
      <p class="ki-note">Grobe Kosten: der Import aller Zauber, die nicht aus dem SRD kommen, liegt mit einem Mini-Modell im Cent- bis niedrigen Euro-Bereich.</p>`,
    anthropic: `<h4>Anthropic Claude (bezahlt)</h4>${step([
        "Auf <code>console.anthropic.com</code> anmelden, unter <b>Billing</b> Guthaben aufladen.",
        "<b>API Keys</b> → <b>Create Key</b> → Schlüssel (<code>sk-ant-…</code>) kopieren und hier einfügen.",
        "Adresse leer lassen, Modell über „Modelle laden“ wählen. <b>Haiku</b> ist günstig und reicht meist, Sonnet ist genauer."])}`,
    custom: `<h4>Eigener Server</h4>${step([
        "Jeder Server mit OpenAI-kompatibler Schnittstelle (z. B. KoboldCpp, text-generation-webui, vLLM).",
        "Adresse bis einschließlich <code>/v1</code> eintragen, z. B. <code>http://localhost:5001/v1</code>.",
        "CORS im Server erlauben, sonst blockiert der Browser."])}`
  };
  return (G[k] ?? "") + common;
}
