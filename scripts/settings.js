/**
 * Einstellungen. Welt-Einstellungen nur für den SL; die KI-Daten (inkl. Schlüssel) liegen nur in diesem Browser.
 */
import { ID } from "./convert/common.js";
import { PROVIDERS, AIClient } from "./ai.js";
import { IMAGE_PROVIDERS } from "./imagegen.js";
import { KINDS } from "./packs.js";

const { ApplicationV2 } = foundry.applications.api;

const WORLD_DEFAULTS = {
  folderLang: "de", useTemplates: true, templatePacks: [], variants: true, mirrorArt: true, skipByName: true,
  iconStyle: "foundry", iconSize: 256, targetPacks: {}, baseFolders: {}, flatFolders: {}, partnered: [], dataUrl: "", imgUrl: ""
};
const AI_DEFAULTS = { enabled: false, provider: "gemini", base: "", model: "", key: "", rpm: 10, batch: 5, mode: "complex", icons: false, jsonMode: true };

const IMG_DEFAULTS = { provider: "none", base: "", model: "", key: "", sameKey: true, size: 256 };
export const getImageConfig = () => {
  const c = { ...IMG_DEFAULTS, ...(game.settings.get(ID, "image") ?? {}) };
  // Gleicher Schlüssel wie die Text-KI (Gemini/OpenAI)
  // Gleicher Schlüssel wie der hinterlegte Text-KI-Zugang desselben Anbieters
  if (c.sameKey && !c.key) c.key = getAIRaw().profiles?.[c.provider]?.key ?? "";
  return c;
};
export const setImageConfig = (patch) => game.settings.set(ID, "image", { ...(game.settings.get(ID, "image") ?? {}), ...patch });

export const getSettings = () => ({ ...WORLD_DEFAULTS, ...(game.settings.get(ID, "config") ?? {}) });
export const setSettings = (patch) => game.settings.set(ID, "config", { ...getSettings(), ...patch });
const PROFILE_KEYS = ["base", "model", "key", "rpm", "batch", "jsonMode"];
/** Gespeicherte Rohdaten inkl. Profile je Anbieter (alte Einstellungen werden übernommen). */
export function getAIRaw() {
  const raw = { ...AI_DEFAULTS, ...(game.settings.get(ID, "ai") ?? {}) };
  raw.profiles = { ...(raw.profiles ?? {}) };
  if (!raw.profiles[raw.provider] && (raw.key || raw.model || raw.base)) raw.profiles[raw.provider] = Object.fromEntries(PROFILE_KEYS.map((k) => [k, raw[k]]));
  return raw;
}
/** Aktive KI = gewählter Anbieter mit seinem gespeicherten Profil. */
export const getAIConfig = () => {
  const raw = getAIRaw();
  const prof = raw.profiles[raw.provider] ?? {};
  return { ...raw, base: prof.base ?? "", model: prof.model ?? "", key: prof.key ?? "", rpm: prof.rpm ?? (raw.provider === "strata" || raw.provider === "local" ? 60 : 10), batch: prof.batch ?? (raw.provider === "strata" || raw.provider === "local" ? 3 : 5), jsonMode: prof.jsonMode ?? true };
};
export const setAIConfig = (patch) => game.settings.set(ID, "ai", { ...getAIRaw(), ...patch });
/** Nur den Anbieter wechseln (Schnellwahl im Import-Fenster). */
export const switchAIProvider = (provider) => setAIConfig(provider ? { provider, enabled: true } : { enabled: false });
/** Anbieter, für die schon etwas hinterlegt ist. */
export const configuredProviders = () => {
  const raw = getAIRaw();
  return Object.keys(PROVIDERS).filter((k) => { const p = raw.profiles[k]; return p && (p.key || p.model || (!PROVIDERS[k].needsKey && p.base !== undefined)); });
};

export function registerSettings() {
  game.settings.register(ID, "config", { scope: "world", config: false, type: Object, default: WORLD_DEFAULTS });
  game.settings.register(ID, "ai", { scope: "client", config: false, type: Object, default: AI_DEFAULTS });
  game.settings.register(ID, "image", { scope: "client", config: false, type: Object, default: IMG_DEFAULTS });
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
    const img = { ...IMG_DEFAULTS, ...(game.settings.get(ID, "image") ?? {}) };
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
        <p class="ki-saved" data-saved-list>${savedList(getAIRaw().profiles)}</p>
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
      <fieldset><legend><i class="fa-solid fa-image"></i> Bild-KI für eigene Icons (KI-Werkstatt) <small>(nur in diesem Browser)</small></legend>
        <label class="ki-row">Anbieter <select name="img.provider" data-img-provider>${Object.entries(IMAGE_PROVIDERS).map(([k, p]) => `<option value="${k}" ${img.provider === k ? "selected" : ""}>${esc(p.label)}</option>`).join("")}</select></label>
        <div class="ki-guide" data-img-hint>${imageHint(img.provider)}</div>
        <label class="ki-row">Adresse <input type="text" name="img.base" value="${esc(img.base)}" placeholder="${esc(IMAGE_PROVIDERS[img.provider]?.base ?? "")}"></label>
        <label class="ki-row">API-Schlüssel <input type="password" name="img.key" value="${esc(img.sameKey ? "" : img.key)}" placeholder="leer = gleicher Schlüssel wie oben (wenn gleicher Anbieter)" autocomplete="off"></label>
        <label class="ki-row">Modell <input type="text" name="img.model" value="${esc(img.model)}" placeholder="${esc(IMAGE_PROVIDERS[img.provider]?.model ?? "")}"></label>
        <label class="ki-row">Icon-Größe <select name="img.size">${[256, 400, 512].map((n) => `<option value="${n}" ${Number(img.size) === n ? "selected" : ""}>${n} px</option>`).join("")}</select></label>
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
        <label class="ki-row">Icon-Stil <select name="iconStyle">
          <option value="foundry" ${s.iconStyle !== "gameicons" ? "selected" : ""}>Foundry/dnd5e-Icons (gemalt, wie die SRD-Inhalte) – empfohlen</option>
          <option value="gameicons" ${s.iconStyle === "gameicons" ? "selected" : ""}>game-icons.net im Rahmen (Symbole, werden erzeugt und hochgeladen)</option>
        </select></label>
        <label class="ki-row">Icon-Größe (nur game-icons) <select name="iconSize">${[128, 256, 400].map((n) => `<option value="${n}" ${Number(s.iconSize) === n ? "selected" : ""}>${n} px</option>`).join("")}</select></label>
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
    // Profile je Anbieter: beim Wechsel aktuelle Felder merken und die des neuen Anbieters laden
    this._profiles ??= structuredClone(getAIRaw().profiles);
    this._prov ??= getAIRaw().provider;
    const fieldsOf = () => ({ base: root.querySelector('[name="ai.base"]').value.trim(), model: root.querySelector('[name="ai.model"]').value.trim(), key: root.querySelector('[name="ai.key"]').value.trim(), rpm: Number(root.querySelector('[name="ai.rpm"]').value) || 10, batch: Number(root.querySelector('[name="ai.batch"]').value) || 5, jsonMode: root.querySelector('[name="ai.jsonMode"]').checked });
    this._fieldsOf = fieldsOf;
    root.querySelector("[data-provider]")?.addEventListener("change", (ev) => {
      this._profiles[this._prov] = fieldsOf();
      this._prov = ev.target.value;
      const pr = this._profiles[this._prov] ?? {};
      const local = ["strata", "local"].includes(this._prov);
      root.querySelector('[name="ai.base"]').value = pr.base ?? "";
      root.querySelector('[name="ai.model"]').value = pr.model ?? "";
      root.querySelector('[name="ai.key"]').value = pr.key ?? "";
      root.querySelector('[name="ai.rpm"]').value = pr.rpm ?? (local ? 60 : 10);
      root.querySelector('[name="ai.batch"]').value = pr.batch ?? (local ? 3 : 5);
      root.querySelector('[name="ai.jsonMode"]').checked = pr.jsonMode ?? true;
      root.querySelector("[data-saved-list]").innerHTML = savedList(this._profiles);
      const p = PROVIDERS[ev.target.value];
      root.querySelector("[data-provider-hint]").innerHTML = providerHint(ev.target.value);
      root.querySelector('[name="ai.base"]').placeholder = p.base;
      root.querySelector('[name="ai.model"]').placeholder = p.model;
      root.querySelector('[name="ai.key"]').placeholder = p.needsKey ? "erforderlich" : "nicht nötig";
    });
    root.querySelector("[data-img-provider]")?.addEventListener("change", (ev) => {
      const p = IMAGE_PROVIDERS[ev.target.value];
      root.querySelector("[data-img-hint]").innerHTML = imageHint(ev.target.value);
      root.querySelector('[name="img.base"]').placeholder = p.base ?? "";
      root.querySelector('[name="img.model"]').placeholder = p.model ?? "";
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
    await setSettings({ folderLang: f.folderLang, skipByName: !!f.skipByName, useTemplates: !!f.useTemplates, variants: !!f.variants, mirrorArt: !!f.mirrorArt, iconStyle: f.iconStyle || "foundry", iconSize: Number(f.iconSize) || 256, targetPacks, templatePacks, dataUrl: f.dataUrl?.trim() ?? "", imgUrl: f.imgUrl?.trim() ?? "" });
    const profiles = { ...(this._profiles ?? getAIRaw().profiles) };
    profiles[f["ai.provider"]] = { base: f["ai.base"]?.trim() ?? "", model: f["ai.model"]?.trim() ?? "", key: f["ai.key"]?.trim() ?? "", rpm: Number(f["ai.rpm"]) || 10, batch: Number(f["ai.batch"]) || 5, jsonMode: !!f["ai.jsonMode"] };
    for (const [k, p] of Object.entries(profiles)) if (!p.key && !p.model && !p.base && PROVIDERS[k]?.needsKey) delete profiles[k];
    await game.settings.set(ID, "ai", { enabled: !!f["ai.enabled"], provider: f["ai.provider"], mode: f["ai.mode"], icons: !!f["ai.icons"], profiles });
    const ik = f["img.key"]?.trim() ?? "";
    await setImageConfig({ provider: f["img.provider"], base: f["img.base"]?.trim() ?? "", model: f["img.model"]?.trim() ?? "", key: ik, sameKey: !ik, size: Number(f["img.size"]) || 256 });
    ui.notifications.info("Importer-Einstellungen gespeichert.");
  }
}

const step = (list) => `<ol>${list.map((x) => `<li>${x}</li>`).join("")}</ol>`;

/** Schritt-für-Schritt-Anleitung je Anbieter. */
function providerHint(k) {
  const common = `<p class="ki-note"><i class="fa-solid fa-circle-info"></i> Danach unten <b>„Modelle laden“</b> → Modell auswählen → <b>„Verbindung testen“</b> → <b>Speichern</b>. Die Einstellungen gelten nur für diesen Browser/Rechner.</p>`;
  const G = {
    strata: `<h4>Strata – lokal auf deinem Gaming-PC (kostenlos)</h4>
      <p><b>Wichtig zum NUC:</b> Die KI-Anfragen schickt nicht der Foundry-Server, sondern <b>dein Browser bzw. Foundry-Client auf deinem PC</b>. Der NUC rechnet nichts. Importiere also von deinem Gaming-PC aus.</p>
      <p>Weil dein Foundry über das Internet läuft (https), darf der Browser nicht direkt mit Strata sprechen. Dafür gibt es die <b>Ascandir KI-Brücke</b> (kleines Fenster, keine Installation):</p>${step([
        `Brücke herunterladen: <a href="https://github.com/Ascandir/Ascandir---Kompendium-Importer/releases/latest/download/Ascandir-KI-Bruecke.zip" target="_blank">Ascandir-KI-Bruecke.zip</a> → in einen beliebigen Ordner entpacken (z. B. auf D:).`,
        "Strata wie gewohnt starten und warten, bis das Modell geladen ist.",
        "In der Brücke doppelklicken auf <b>„Bruecke starten - Strata.bat“</b>. Das schwarze Fenster offen lassen. Die Brücke holt sich den Strata-Schlüssel selbst.",
        "Hier als Adresse eintragen: <code>http://localhost:8090/v1</code> (genau so, mit „localhost“). API-Schlüssel leer lassen.",
        "„Modelle laden“ → Modell auswählen → „Verbindung testen“ → Speichern. Fragt der Browser nach Zugriff aufs lokale Netzwerk: <b>Zulassen</b>."])}
      <p class="ki-note">Im Brücken-Fenster siehst du jede Anfrage. Läuft Strata auf einem anderen Port als 8080 (<code>strata launch --status</code>), die Zahl in der .bat-Datei anpassen. Empfohlen: „Einträge pro Anfrage“ 2–3, „Anfragen pro Minute“ 60.</p>`,
    local: `<h4>Andere lokale KI auf deinem PC (kostenlos)</h4>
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

/** Anleitung für die Bild-KI. */
function imageHint(k) {
  const G = {
    none: `<p>Ohne Bild-KI wählt die Werkstatt ein passendes Icon aus der Foundry-Sammlung (dieselben gemalten Icons wie bei dnd5e). Du kannst unter der Vorschau aus mehreren Vorschlägen wählen.</p>`,
    gemini: `<h4>Google Gemini – Bildmodell („Nano Banana“)</h4>${step([
      "Gleicher Schlüssel wie bei der Text-KI aus <code>aistudio.google.com</code> → „Get API key“. Ist oben schon Gemini eingetragen, Feld „API-Schlüssel“ hier leer lassen.",
      "Modell leer lassen (Standard <code>gemini-2.5-flash-image</code>) oder ein anderes Bildmodell aus „Modelle laden“ oben eintragen (Name enthält „image“).",
      "Hinweis: Bildmodelle sind im kostenlosen Tarif oft nicht oder nur sehr begrenzt freigeschaltet. Kommt eine Fehlermeldung zu Kontingent/Billing, musst du in AI Studio die Abrechnung aktivieren (ein Icon kostet dann ca. 3–4 Cent)."])}`,
    openai: `<h4>OpenAI – gpt-image (bezahlt)</h4>${step([
      "Schlüssel auf <code>platform.openai.com</code> → API keys (Guthaben nötig). Ist oben schon OpenAI eingetragen, hier leer lassen.",
      "Modell leer lassen (Standard <code>gpt-image-1</code>).",
      "Ein Icon kostet je nach Qualität ca. 1–17 Cent. Für Bildmodelle muss deine Organisation bei OpenAI ggf. einmalig verifiziert werden."])}`,
    a1111: `<h4>Lokal: Stable Diffusion (kostenlos, läuft auf deiner Grafikkarte)</h4>${step([
      "<b>Stable Diffusion WebUI Forge</b> installieren (Download-Paket für Windows auf GitHub: „lllyasviel/stable-diffusion-webui-forge“; für AMD-Karten die Variante mit DirectML/ZLUDA bzw. „SD.Next“ nutzen).",
      "In der Datei <code>webui-user.bat</code> die Zeile ändern zu: <code>set COMMANDLINE_ARGS=--api --cors-allow-origins=*</code> und Forge damit starten.",
      "Ein Modell im Fantasy-/Painting-Stil laden (z. B. ein SDXL-Modell mit „painterly“/„fantasy illustration“). Name des Modells optional hier bei „Modell“ eintragen, sonst wird das geladene genommen.",
      "Wie bei Strata die <b>KI-Brücke</b> nutzen: „Bruecke starten - Stable Diffusion (Bild-KI).bat“ starten und als Adresse <code>http://localhost:8091</code> eintragen. Forge muss auf dem PC laufen, auf dem du Foundry als SL geöffnet hast."])}`
  };
  return G[k] ?? "";
}

/** Übersicht der hinterlegten Zugänge. */
function savedList(profiles) {
  const names = Object.entries(profiles ?? {}).filter(([k, p]) => PROVIDERS[k] && (p.key || p.model || p.base)).map(([k]) => PROVIDERS[k].label.split(" (")[0]);
  return names.length ? `<i class="fa-solid fa-key"></i> Hinterlegt: ${names.join(", ")} – beim Wechsel des Anbieters werden Schlüssel und Modell automatisch geladen.` : `<i class="fa-solid fa-key"></i> Noch keine Zugänge hinterlegt. Jeder Anbieter merkt sich seinen eigenen Schlüssel und sein Modell.`;
}
