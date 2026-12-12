/**
 * Import-Fenster: Inhaltstyp wählen, filtern wie auf 5e.tools, auswählen, importieren.
 */
import { ID, lc } from "../convert/common.js";
import { Catalog, FILTERS } from "../catalog.js";
import { GROUPS } from "../data/sources.js";
import { Importer, ORDER } from "../importer.js";
import { KINDS, createPack } from "../packs.js";
import { getSettings, setSettings, ImporterSettings, getAIConfig } from "../settings.js";
import { html as entryHtml } from "../convert/common.js";
import { Workshop } from "../workshop.js";
import { getImageConfig, switchAIProvider, configuredProviders } from "../settings.js";
import { PROVIDERS } from "../ai.js";

const { ApplicationV2 } = foundry.applications.api;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PAGE = 150;
const SUB_LABEL = { spell: "Grad → Schule", item: "Art → Seltenheit", monster: "Kreaturtyp → Herausforderungsgrad", feat: "Kategorie", optfeature: "Art (Invocations, Manöver …)", race: "Spezies → Merkmale", background: "Hintergründe / Merkmale", class: "Klasse → Merkmale / Unterklassen" };

const TABS = [
  { kind: "spell", label: "Zauber", icon: "fa-wand-sparkles" },
  { kind: "item", label: "Gegenstände", icon: "fa-gem" },
  { kind: "monster", label: "Bestiarium", icon: "fa-dragon" },
  { kind: "feat", label: "Talente", icon: "fa-star" },
  { kind: "optfeature", label: "Klassenoptionen", icon: "fa-list-check" },
  { kind: "race", label: "Spezies", icon: "fa-people-group" },
  { kind: "background", label: "Hintergründe", icon: "fa-scroll" },
  { kind: "class", label: "Klassen", icon: "fa-shield-halved" },
  { kind: "workshop", label: "KI-Werkstatt", icon: "fa-wand-magic-sparkles" }
];

/** Spalten der Liste je Typ. */
const COLUMNS = {
  spell: [["Level", (e) => e.f.Level[0]], ["School", (e) => e.f.School[0]], ["Classes", (e) => e.f.Class.slice(0, 4).join(", ")]],
  item: [["Type", (e) => e.f.Type[0]], ["Rarity", (e) => e.f.Rarity[0]], ["Attune", (e) => (e.raw.reqAttune ? "✓" : "")]],
  monster: [["Type", (e) => e.f.Type[0]], ["CR", (e) => e.f["Challenge Rating"][0]]],
  feat: [["Category", (e) => e.f.Category[0]], ["Prerequisite", (e) => e.f.Prerequisite.join(", ")]],
  optfeature: [["Type", (e) => e.f["Feature Type"].join(", ")]],
  race: [["Size", (e) => e.f.Size.join(", ")], ["Speed", (e) => e.f.Speed.join(", ")]],
  background: [],
  class: [["Kind", (e) => e.f.Kind[0]], ["Class", (e) => e.f.Class[0]]]
};

export class ImporterApp extends ApplicationV2 {
  static #instance = null;
  static open() { this.#instance ??= new ImporterApp(); this.#instance.render({ force: true }); return this.#instance; }

  static DEFAULT_OPTIONS = {
    id: "ascandir-kompendium-importer", tag: "div", classes: ["ascandir-ki"],
    window: { title: "Ascandir – Kompendium Importer", icon: "fa-solid fa-file-import", resizable: true },
    position: { width: 1280, height: 860 }
  };

  constructor(...args) {
    super(...args);
    this.catalog = null;
    this.kind = "spell";
    this.search = "";
    this.filters = {};          // kind → { Kategorie: { Wert: 1|2 } }
    this.selected = {};         // kind → Set(uid)
    this.showFilters = false;
    this.hideExisting = false;
    this.page = 1;
    this.existing = {};         // kind → Set(uid) / Set(name)
    this.preview = null;
    this.running = false;
    this.cancel = false;
    this.logLines = [];
    this.loading = null;
  }

  /* ---------------- Daten ---------------- */

  async ensureData() {
    const s = getSettings();
    if (!this.catalog) this.catalog = new Catalog({ data: s.dataUrl || undefined, img: s.imgUrl || undefined });
    if (!this.catalog.ft.db || this._partneredKey !== s.partnered.join(",")) {
      this.loading = "5e.tools-Daten werden geladen …";
      this._setLoading();
      await this.catalog.loadBase(s.partnered ?? [], (t) => { this.loading = t; this._setLoading(); });
      this._partneredKey = s.partnered.join(",");
      this.catalog.loaded = new Set([...this.catalog.loaded].filter((k) => k.startsWith("base")));
    }
    if (["monster", "item"].includes(this.kind)) await this.catalog.loadExtra(this.kind, (t) => { this.loading = t; this._setLoading(); });
    if (this.kind !== "workshop") await this.loadExisting(this.kind);
    this.loading = null;
  }

  _setLoading() { const el = this.element?.querySelector("[data-loading]"); if (el) el.textContent = this.loading ?? ""; }

  /** Was liegt schon im Ziel-Kompendium? */
  async loadExisting(kind) {
    const s = getSettings();
    const pack = game.packs.get(s.targetPacks?.[kind] || `world.${KINDS[kind].name}`);
    const set = new Set();
    if (pack) {
      const idx = await pack.getIndex({ fields: ["flags"] });
      for (const e of idx) { const u = foundry.utils.getProperty(e, `flags.${ID}.uid`); if (u) set.add(u); set.add(`name|${lc(e.name)}`); }
    }
    this.existing[kind] = set;
  }

  isExisting(e) {
    const set = this.existing[this.kind];
    if (!set) return false;
    if (set.has(e.uid)) return true;
    return getSettings().skipByName !== false && this.kind !== "item" && set.has(`name|${lc(e.name)}`);
  }

  get list() {
    if (!this.catalog?.ft.db) return [];
    return this.catalog.list(this.kind, { variants: getSettings().variants !== false });
  }

  /** Einträge nach Suche + Filtern. */
  filtered() {
    const f = this.filters[this.kind] ?? {};
    const q = lc(this.search).trim();
    const terms = q ? q.split(/\s+/) : [];
    return this.list.filter((e) => {
      if (terms.length && !terms.every((t) => lc(e.name).includes(t) || lc(e.source) === t)) return false;
      for (const [cat, states] of Object.entries(f)) {
        const vals = e.f[cat] ?? [];
        const inc = Object.entries(states).filter(([, v]) => v === 1).map(([k]) => k);
        const exc = Object.entries(states).filter(([, v]) => v === 2).map(([k]) => k);
        if (inc.length && !vals.some((v) => inc.includes(v))) return false;
        if (exc.length && vals.some((v) => exc.includes(v))) return false;
      }
      if (this.hideExisting && this.isExisting(e)) return false;
      return true;
    });
  }

  sel(kind = this.kind) { return (this.selected[kind] ??= new Set()); }

  /* ---------------- Darstellung ---------------- */

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "ki-root";
    if (!this.catalog?.ft.db || this.loading) {
      root.innerHTML = `<div class="ki-loading"><i class="fa-solid fa-spinner fa-spin"></i> <span data-loading>${esc(this.loading ?? "Wird vorbereitet …")}</span></div>`;
      if (!this.loading && !this._booting) {
        this._booting = true;
        setTimeout(() => this.ensureData().then(() => { this._booting = false; this.render(); })
          .catch((e) => { this._booting = false; this.loading = `Fehler: ${e.message}`; this._setLoading(); console.error(e); }), 0);
      }
      return root;
    }
    if (this.kind === "workshop") { root.innerHTML = this.tabsHtml() + this.workshopHtml(); return root; }
    const items = this.filtered();
    const sel = this.sel();
    const cols = COLUMNS[this.kind];
    const shown = items.slice(0, PAGE * this.page);
    const totalSel = ORDER.reduce((s, k) => s + (this.selected[k]?.size ?? 0), 0);
    const ai = getAIConfig();
    const activeFilters = Object.values(this.filters[this.kind] ?? {}).reduce((s, o) => s + Object.values(o).filter(Boolean).length, 0);
    root.innerHTML = `
      ${this.tabsHtml()}
      <div class="ki-toolbar">
        <input type="search" data-search placeholder="Suchen … (Name oder Quellenkürzel, z. B. XPHB)" value="${esc(this.search)}">
        <button type="button" data-act="filters" class="${this.showFilters ? "on" : ""}"><i class="fa-solid fa-filter"></i> Filter${activeFilters ? ` (${activeFilters})` : ""}</button>
        <button type="button" data-act="reset" title="Alle Filter zurücksetzen"><i class="fa-solid fa-rotate-left"></i></button>
        <button type="button" data-act="partnered"><i class="fa-solid fa-handshake"></i> Partnered (${getSettings().partnered.length})</button>
        <label class="ki-toggle"><input type="checkbox" data-hide-existing ${this.hideExisting ? "checked" : ""}> Vorhandene ausblenden</label>
        <span class="ki-spacer"></span>
        ${aiSwitch(ai)}
        <button type="button" data-act="settings"><i class="fa-solid fa-gears"></i></button>
      </div>
      ${this.targetHtml()}
      ${this.showFilters ? `<div class="ki-filters">${this.filterHtml()}</div>` : ""}
      <div class="ki-main">
        <div class="ki-list">
          <table>
            <thead><tr>
              <th class="ki-cb"><input type="checkbox" data-all title="Alle ${items.length} gefilterten auswählen" ${items.length && items.every((e) => sel.has(e.uid)) ? "checked" : ""}></th>
              <th>Name</th>${cols.map(([h]) => `<th>${h}</th>`).join("")}<th>Source</th><th></th>
            </tr></thead>
            <tbody>${shown.map((e) => this.rowHtml(e, cols, sel)).join("")}</tbody>
          </table>
          ${items.length > shown.length ? `<button type="button" class="ki-more" data-act="more">Weitere ${Math.min(PAGE, items.length - shown.length)} von ${items.length - shown.length} anzeigen</button>` : ""}
          ${!items.length ? `<p class="ki-empty">Keine Einträge – Filter oder Suche anpassen.</p>` : ""}
        </div>
        <aside class="ki-preview">${this.previewHtml()}</aside>
      </div>
      <footer class="ki-footer">
        <span class="ki-count">${items.length} angezeigt · ${sel.size} hier ausgewählt · ${totalSel} insgesamt</span>
        <button type="button" data-act="sel-filtered" ${this.running ? "disabled" : ""}><i class="fa-solid fa-check-double"></i> Gefilterte auswählen</button>
        <button type="button" data-act="sel-none" ${this.running ? "disabled" : ""}><i class="fa-solid fa-eraser"></i> Auswahl leeren</button>
        <span class="ki-spacer"></span>
        <button type="button" data-act="reicon" ${this.running ? "disabled" : ""} title="Icons aller bereits importierten Einträge dieses Reiters im aktuellen Icon-Stil neu zuweisen"><i class="fa-solid fa-images"></i> Icons erneuern</button>
        <button type="button" data-act="reprocess" ${this.running || !ai.enabled ? "disabled" : ""} title="Markierte Einträge im Kompendium mit der KI fertigstellen"><i class="fa-solid fa-robot"></i> KI-Nachbearbeitung</button>
        ${this.running ? `<button type="button" data-act="cancel" class="ki-danger"><i class="fa-solid fa-stop"></i> Abbrechen</button>`
          : `<button type="button" data-act="import" class="ki-primary" ${totalSel ? "" : "disabled"}><i class="fa-solid fa-file-import"></i> ${totalSel} importieren</button>`}
      </footer>
      <div class="ki-progress ${this.running || this.logLines.length ? "" : "hidden"}">
        <div class="ki-bar"><div data-bar style="width:${this._pct ?? 0}%"></div><span data-bar-text>${esc(this._ptext ?? "")}</span></div>
        <ol class="ki-log" data-log>${this.logLines.slice(-60).map((l) => `<li class="${l.level}">${esc(l.msg)}</li>`).join("")}</ol>
      </div>`;
    return root;
  }

  tabsHtml() {
    return `<nav class="ki-tabs">${TABS.map((t) => `<a class="${t.kind === this.kind ? "active" : ""} ${t.kind === "workshop" ? "ki-tab-ws" : ""}" data-tab="${t.kind}"><i class="fa-solid ${t.icon}"></i> ${t.label}${this.selected[t.kind]?.size ? ` <b>${this.selected[t.kind].size}</b>` : ""}</a>`).join("")}</nav>`;
  }

  /* ---------------- KI-Werkstatt ---------------- */

  workshopHtml() {
    const ws = (this.ws ??= new Workshop(this.catalog));
    const ai = getAIConfig();
    const img = getImageConfig();
    const msgs = ws.messages.map((m) => `<li class="ki-msg ${m.role}">${m.role === "user" ? "" : '<i class="fa-solid fa-robot"></i> '}${esc(m.content).replace(/\n/g, "<br>")}</li>`).join("");
    const doc = ws.doc;
    const where = doc ? (() => { const st = getSettings(); const k = ws.draft.kind; const pk = game.packs.get(st.targetPacks?.[k] || `world.${KINDS[k].name}`); return `${pk ? pk.title : `Ascandir: ${KINDS[k].label}`} → KI-Werkstatt`; })() : "";
    return `<div class="ki-ws">
      <section class="ki-chat">
        <ol class="ki-msgs" data-msgs>${msgs || `<li class="ki-msg assistant intro"><i class="fa-solid fa-robot"></i> Beschreib mir, was du brauchst – Gegenstand, Zauber, Talent, Klassenoption oder Monster. Zum Beispiel:<br><em>„Ich brauche eine schwere Rüstung, Grundlage Plattenrüstung, +2, und sie kann leuchten: 20 ft hell, dann 20 ft dämmrig. Name: Radiant Plate Armor.“</em><br>Danach kannst du einfach weiter Änderungen schreiben („mach sie legendär“, „Leuchten als Bonusaktion“ …).</li>`}
          ${ws.busy ? `<li class="ki-msg assistant"><i class="fa-solid fa-spinner fa-spin"></i> denkt nach …</li>` : ""}</ol>
        ${ai.enabled ? "" : `<p class="ki-warn"><i class="fa-solid fa-triangle-exclamation"></i> Keine KI eingerichtet – oben rechts auf das Zahnrad.</p>`}
        <div class="ki-input">
          <textarea data-ws-input rows="3" placeholder="Nachricht an die KI … (Enter = senden, Umschalt+Enter = neue Zeile)" ${ws.busy || !ai.enabled ? "disabled" : ""}></textarea>
          <div class="ki-input-btns">
            <button type="button" data-ws="send" class="ki-primary" ${ws.busy || !ai.enabled ? "disabled" : ""}><i class="fa-solid fa-paper-plane"></i> Senden</button>
            <button type="button" data-ws="reset" ${ws.busy ? "disabled" : ""}><i class="fa-solid fa-broom"></i> Neu</button>
            <button type="button" data-act="settings"><i class="fa-solid fa-gears"></i></button>
          </div>
          ${aiSwitch(ai)}
        </div>
      </section>
      <aside class="ki-ws-preview">${doc ? `
        <div class="ki-ws-head">
          <img src="${esc(doc.img)}" class="ki-ws-img">
          <div><h3>${esc(doc.name)}</h3><p class="ki-src-line">${esc(previewType(doc))}</p></div>
        </div>
        <div class="ki-ws-stats">${previewStats(doc)}</div>
        <div class="ki-ws-icons"><b>Icon wählen:</b><div class="ki-ws-grid">${ws.iconCandidates.map((p) => `<img src="${esc(p)}" data-ws-icon="${esc(p)}" class="${p === doc.img ? "on" : ""}" title="${esc(p.split("/").pop())}">`).join("")}</div>
          <div class="ki-ws-iconbtns">
            <button type="button" data-ws="genicon" ${ws.busy || !img.provider || img.provider === "none" ? "disabled" : ""} title="${img.provider === "none" ? "Bild-KI in den Einstellungen einrichten" : "Eigenes Icon mit der Bild-KI malen lassen"}"><i class="fa-solid fa-paintbrush"></i> Icon mit Bild-KI erzeugen</button>
            <button type="button" data-ws="pickicon"><i class="fa-solid fa-folder-open"></i> Eigenes Bild wählen</button>
          </div></div>
        <div class="ki-body">${doc.system?.description?.value ?? ""}</div>
        <div class="ki-ws-save"><span>Speichern in: <b>${esc(where)}</b></span>
          <button type="button" data-ws="save" class="ki-primary" ${ws.busy ? "disabled" : ""}><i class="fa-solid fa-floppy-disk"></i> Im Kompendium speichern</button></div>`
        : `<p class="ki-hint">Hier erscheint die Vorschau, sobald die KI etwas erstellt hat.</p>`}</aside>
    </div>`;
  }

  async wsAction(act) {
    const ws = this.ws;
    const run = async (fn) => {
      ws.busy = true; this.render();
      try { await fn(); } catch (e) { console.error(e); ui.notifications.error(e.message); ws.messages.push({ role: "assistant", content: `Fehler: ${e.message}` }); }
      ws.busy = false; this.render();
    };
    if (act === "send") {
      const ta = this.element.querySelector("[data-ws-input]");
      const text = ta?.value.trim();
      if (!text) return;
      return run(() => ws.send(text));
    }
    if (act === "reset") { ws.reset(); return this.render(); }
    if (act === "genicon") return run(() => ws.generateIcon());
    if (act === "pickicon") {
      const FP = foundry.applications.apps.FilePicker.implementation;
      return new FP({ type: "image", current: ws.doc?.img, callback: (p) => { ws.setIcon(p); this.render(); } }).render(true);
    }
    if (act === "save") return run(async () => {
      const d = await ws.save();
      ui.notifications.info(`„${d.name}“ gespeichert.`);
      ws.messages.push({ role: "assistant", content: `Gespeichert: „${d.name}“ liegt jetzt im Kompendium (Ordner „KI-Werkstatt“).` });
    });
  }

  /** Zeile „Ziel“: Kompendium, Startordner, Unterordner. */
  targetHtml() {
    const s = getSettings();
    const def = KINDS[this.kind];
    const cur = s.targetPacks?.[this.kind] ?? "";
    const packs = game.packs.filter((p) => p.documentName === def.type && p.metadata.packageType === "world");
    const auto = game.packs.get(`world.${def.name}`);
    const opts = [`<option value="">${auto ? esc(auto.title) : `Automatisch: „Ascandir: ${esc(def.label)}“ (wird angelegt)`}</option>`,
      ...packs.filter((p) => p.collection !== `world.${def.name}`).map((p) => `<option value="${esc(p.collection)}" ${cur === p.collection ? "selected" : ""}>${esc(p.title)}</option>`),
      `<option value="__new__">+ Neues Kompendium anlegen …</option>`].join("");
    return `<div class="ki-target">
      <span class="ki-target-label"><i class="fa-solid fa-box-archive"></i> Ziel für ${esc(def.label)}:</span>
      <select data-target-pack ${this.running ? "disabled" : ""}>${opts}</select>
      <label title="Alles landet in diesem Ordner im Kompendium. Mehrere Ebenen mit / trennen, z. B. 5e.tools/PHB 2024">Startordner
        <input type="text" data-base-folder value="${esc(s.baseFolders?.[this.kind] ?? "")}" placeholder="keiner (direkt im Kompendium)" ${this.running ? "disabled" : ""}></label>
      <label class="ki-toggle"><input type="checkbox" data-subfolders ${s.flatFolders?.[this.kind] ? "" : "checked"} ${this.running ? "disabled" : ""}> Unterordner: ${esc(SUB_LABEL[this.kind])}</label>
    </div>`;
  }

  rowHtml(e, cols, sel) {
    const ex = this.isExisting(e);
    const info = this.catalog.sources.info(e.source);
    return `<tr data-uid="${esc(e.uid)}" class="${ex ? "ki-exists" : ""} ${this.preview === e.uid ? "ki-active" : ""}">
      <td class="ki-cb"><input type="checkbox" data-pick ${sel.has(e.uid) ? "checked" : ""}></td>
      <td class="ki-name">${esc(e.name)}</td>${cols.map(([, fn]) => `<td>${esc(fn(e) ?? "")}</td>`).join("")}
      <td class="ki-src" title="${esc(info.name)}"><span class="ki-src-${info.group}">${esc(info.abv || e.source)}</span></td>
      <td>${ex ? '<i class="fa-solid fa-circle-check" title="Schon im Kompendium"></i>' : ""}</td></tr>`;
  }

  previewHtml() {
    const e = this.preview ? this.list.find((x) => x.uid === this.preview) : null;
    if (!e) return `<p class="ki-hint">Klicke auf einen Namen für die Vorschau.<br><br>Filterknöpfe: einmal klicken = <span class="ki-pill inc">einschließen</span>, zweimal = <span class="ki-pill exc">ausschließen</span>, dreimal = aus.</p>`;
    const r = e.raw;
    const info = this.catalog.sources.info(e.source);
    const body = entryHtml([...(r.entries ?? []), ...(r.entriesHigherLevel ?? [])], this.catalog.ft);
    const meta = Object.entries(e.f).filter(([k, v]) => k !== "Source" && v.length).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v.join(", "))}</div>`).join("");
    return `<h3>${esc(e.name)}</h3><p class="ki-src-line">${esc(info.name)}${r.page ? `, S. ${r.page}` : ""}</p><div class="ki-meta">${meta}</div><div class="ki-body">${body || "<em>Kein Text</em>"}</div>`;
  }

  filterHtml() {
    const values = this.catalog.filterValues(this.kind, this.list);
    const st = this.filters[this.kind] ?? {};
    const pill = (cat, v, label = v, title = "") => `<span class="ki-pill ${st[cat]?.[v] === 1 ? "inc" : st[cat]?.[v] === 2 ? "exc" : ""}" data-cat="${esc(cat)}" data-val="${esc(v)}" title="${esc(title)}">${esc(label)}</span>`;
    const head = (cat) => `<div class="ki-fhead"><b>${esc(cat)}</b><span><a data-fall="${esc(cat)}">Alle</a> · <a data-fnone="${esc(cat)}">Keine</a>${cat === "Source" ? ` · <a data-fcore>Nur Offizielle Regelwerke</a>` : ""}</span></div>`;
    return FILTERS[this.kind].map((cat) => {
      const vals = values[cat] ?? [];
      if (!vals.length) return "";
      if (cat === "Source") {
        const grouped = this.catalog.sources.grouped(vals);
        return `<div class="ki-fcat">${head(cat)}${grouped.map(([g, list]) => `<div class="ki-fgroup"><i>${esc(GROUPS[g]?.label ?? g)}</i>${list.map((s) => pill(cat, s.id, s.abv || s.id, `${s.name}${s.legacy ? " (Legacy)" : ""}`)).join("")}</div>`).join("")}</div>`;
      }
      return `<div class="ki-fcat">${head(cat)}<div class="ki-fgroup">${vals.map((v) => pill(cat, v)).join("")}</div></div>`;
    }).join("");
  }

  _replaceHTML(result, content) {
    const list = content.querySelector(".ki-list");
    const top = list?.scrollTop ?? 0;
    const ftop = content.querySelector(".ki-filters")?.scrollTop ?? 0;
    const focus = document.activeElement?.matches?.("[data-search]") ? document.activeElement.selectionStart : null;
    content.replaceChildren(result);
    const nl = content.querySelector(".ki-list"); if (nl) nl.scrollTop = top;
    const nf = content.querySelector(".ki-filters"); if (nf) nf.scrollTop = ftop;
    if (focus != null) { const s = content.querySelector("[data-search]"); s?.focus(); s?.setSelectionRange(focus, focus); }
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    root.querySelectorAll("[data-tab]").forEach((a) => a.addEventListener("click", async () => {
      this.kind = a.dataset.tab; this.page = 1; this.preview = null;
      if (["monster", "item"].includes(this.kind) && !this.catalog.loaded.has(`extra|${this.kind}`)) {
        this.loading = "Daten werden geladen …"; await this.render();
        try { await this.ensureData(); } catch (e) { this.loading = null; ui.notifications.error(e.message); }
      }
      else if (this.kind !== "workshop") await this.loadExisting(this.kind);
      this.render();
    }));
    const s = root.querySelector("[data-search]");
    s?.addEventListener("input", () => { clearTimeout(this._st); this._st = setTimeout(() => { this.search = s.value; this.page = 1; this.render(); }, 250); });
    root.querySelector("[data-hide-existing]")?.addEventListener("change", (ev) => { this.hideExisting = ev.target.checked; this.render(); });
    root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (ev) => this.onAction(b.dataset.act, ev)));
    root.querySelectorAll("[data-ai-switch]").forEach((sel) => sel.addEventListener("change", async () => { await switchAIProvider(sel.value); this.render(); }));
    root.querySelectorAll("[data-ws]").forEach((b) => b.addEventListener("click", () => this.wsAction(b.dataset.ws)));
    root.querySelectorAll("[data-ws-icon]").forEach((im) => im.addEventListener("click", () => { this.ws.setIcon(im.dataset.wsIcon); this.render(); }));
    const ta = root.querySelector("[data-ws-input]");
    ta?.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); this.wsAction("send"); } });
    const ml = root.querySelector("[data-msgs]"); if (ml) ml.scrollTop = ml.scrollHeight;
    if (ta && !this.ws?.busy) ta.focus();
    root.querySelector("[data-target-pack]")?.addEventListener("change", async (ev) => {
      let val = ev.target.value;
      if (val === "__new__") {
        const label = await foundry.applications.api.DialogV2.prompt({
          window: { title: "Neues Kompendium" },
          content: `<label>Name des Kompendiums für ${esc(KINDS[this.kind].label)}<input type="text" name="label" value="${esc(KINDS[this.kind].labelEn)} (5e.tools)" autofocus></label>`,
          ok: { label: "Anlegen", callback: (e2, btn) => btn.form.elements.label.value.trim() }
        }).catch(() => null);
        if (!label) return this.render();
        try { val = (await createPack(this.kind, label)).collection; ui.notifications.info(`Kompendium „${label}“ angelegt.`); }
        catch (e) { ui.notifications.error(e.message); return this.render(); }
      }
      const s = getSettings();
      await setSettings({ targetPacks: { ...s.targetPacks, [this.kind]: val } });
      await this.loadExisting(this.kind);
      this.render();
    });
    root.querySelector("[data-base-folder]")?.addEventListener("change", async (ev) => {
      const s = getSettings();
      await setSettings({ baseFolders: { ...s.baseFolders, [this.kind]: ev.target.value.trim() } });
    });
    root.querySelector("[data-subfolders]")?.addEventListener("change", async (ev) => {
      const s = getSettings();
      await setSettings({ flatFolders: { ...s.flatFolders, [this.kind]: !ev.target.checked } });
    });
    // Filterknöpfe: aus → einschließen → ausschließen → aus
    root.querySelectorAll(".ki-pill[data-cat]").forEach((p) => {
      p.addEventListener("click", () => this.cycle(p.dataset.cat, p.dataset.val, 1));
      p.addEventListener("contextmenu", (ev) => { ev.preventDefault(); this.cycle(p.dataset.cat, p.dataset.val, -1); });
    });
    root.querySelectorAll("[data-fall]").forEach((a) => a.addEventListener("click", () => this.setAll(a.dataset.fall, 1)));
    root.querySelectorAll("[data-fnone]").forEach((a) => a.addEventListener("click", () => this.setAll(a.dataset.fnone, 0)));
    root.querySelector("[data-fcore]")?.addEventListener("click", () => {
      const values = this.catalog.filterValues(this.kind, this.list).Source;
      const st = ((this.filters[this.kind] ??= {}).Source = {});
      for (const v of values) if (this.catalog.sources.info(v).group === "core" && !this.catalog.sources.info(v).legacy) st[v] = 1;
      this.page = 1; this.render();
    });
    const sel = this.sel();
    root.querySelector("[data-all]")?.addEventListener("change", (ev) => {
      for (const e of this.filtered()) ev.target.checked ? sel.add(e.uid) : sel.delete(e.uid);
      this.render();
    });
    root.querySelectorAll("tbody tr").forEach((tr) => {
      tr.querySelector("[data-pick]")?.addEventListener("change", (ev) => { ev.target.checked ? sel.add(tr.dataset.uid) : sel.delete(tr.dataset.uid); this.render(); });
      tr.querySelector(".ki-name")?.addEventListener("click", () => { this.preview = tr.dataset.uid; this.render(); });
    });
  }

  cycle(cat, val, dir) {
    const st = ((this.filters[this.kind] ??= {})[cat] ??= {});
    st[val] = (((st[val] ?? 0) + dir) + 3) % 3;
    if (!st[val]) delete st[val];
    this.page = 1;
    this.render();
  }

  setAll(cat, v) {
    const values = this.catalog.filterValues(this.kind, this.list)[cat] ?? [];
    const st = ((this.filters[this.kind] ??= {})[cat] = {});
    if (v) for (const x of values) st[x] = v;
    this.page = 1;
    this.render();
  }

  async onAction(act) {
    if (act === "filters") { this.showFilters = !this.showFilters; return this.render(); }
    if (act === "reset") { this.filters[this.kind] = {}; this.search = ""; this.page = 1; return this.render(); }
    if (act === "more") { this.page++; return this.render(); }
    if (act === "settings") return new ImporterSettings().render({ force: true });
    if (act === "partnered") return this.partneredDialog();
    if (act === "sel-filtered") { for (const e of this.filtered()) this.sel().add(e.uid); return this.render(); }
    if (act === "sel-none") { this.sel().clear(); return this.render(); }
    if (act === "cancel") { this.cancel = true; this.log("Wird nach dem aktuellen Paket angehalten …", "warn"); return; }
    if (act === "import") return this.runImport();
    if (act === "reprocess") return this.runReprocess();
    if (act === "reicon") return this.runReicon();
  }

  /* ---------------- Partnered ---------------- */

  async partneredDialog() {
    let index;
    try { index = await this.catalog.ft.partneredIndex(); }
    catch (e) { return ui.notifications.error(`Partnered-Liste nicht ladbar: ${e.message}`); }
    const cur = new Set(getSettings().partnered);
    const content = `<div class="ki-partnered"><p>Partnered-Inhalte aus dem 5e.tools-Homebrew-Repository. Angehakte Dateien werden geladen und erscheinen im Quellenfilter unter „Partnered“.</p>
      <div class="ki-partnered-list">${index.map((f) => `<label><input type="checkbox" name="${esc(f.file)}" ${cur.has(f.file) ? "checked" : ""}> ${esc(f.sources.map((s) => s.name).join(", "))} <small>${esc(f.kinds.join(", "))}</small></label>`).join("")}</div></div>`;
    const res = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Partnered-Inhalte" }, content, position: { width: 620 },
      ok: { label: "Übernehmen", callback: (ev, btn) => [...btn.form.querySelectorAll("input[type=checkbox]:checked")].map((i) => i.name) }
    }).catch(() => null);
    if (!res) return;
    await setSettings({ partnered: res });
    this.catalog.loaded.clear();
    this.catalog.lists = {};
    this.catalog.ft.db = null;
    this.loading = null;
    this.render();
  }

  /* ---------------- Import ---------------- */

  log(msg, level = "info") {
    this.logLines.push({ msg, level });
    if (this.logLines.length > 400) this.logLines.splice(0, this.logLines.length - 400);
    const ol = this.element?.querySelector("[data-log]");
    if (ol) {
      const li = document.createElement("li"); li.className = level; li.textContent = msg; ol.append(li);
      while (ol.children.length > 60) ol.firstElementChild.remove();
      ol.scrollTop = ol.scrollHeight;
    }
  }

  setProgress(text, done, total) {
    if (total) this._pct = Math.round((done / total) * 100);
    if (text) this._ptext = text;
    const bar = this.element?.querySelector("[data-bar]");
    if (bar) bar.style.width = `${this._pct ?? 0}%`;
    const t = this.element?.querySelector("[data-bar-text]");
    if (t) t.textContent = `${this._ptext ?? ""}${total ? ` (${this._pct}%)` : ""}`;
  }

  async runImport() {
    const selection = {};
    for (const k of ORDER) {
      const set = this.selected[k];
      if (!set?.size) continue;
      if (["monster", "item"].includes(k)) await this.catalog.loadExtra(k);
      selection[k] = this.catalog.list(k, { variants: getSettings().variants !== false }).filter((e) => set.has(e.uid));
    }
    const total = Object.values(selection).reduce((s, l) => s + l.length, 0);
    if (!total) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Import starten" },
      content: `<p>${total} Einträge werden importiert:</p><ul>${Object.entries(selection).map(([k, l]) => {
          const st = getSettings();
          const pk = game.packs.get(st.targetPacks?.[k] || `world.${KINDS[k].name}`);
          const where = `${pk ? pk.title : `Ascandir: ${KINDS[k].label} (neu)`}${st.baseFolders?.[k] ? ` → ${st.baseFolders[k]}` : ""}`;
          return `<li>${KINDS[k].label}: ${l.length} <small>→ ${esc(where)}</small></li>`;
        }).join("")}</ul>
        <p>Vorhandene werden übersprungen. Große Importe dauern beim ersten Mal (Icons werden erzeugt, ggf. KI). Du kannst jederzeit abbrechen – beim nächsten Mal geht es weiter.</p>`
    });
    if (!ok) return;
    this.running = true; this.cancel = false; this.logLines = []; this._pct = 0;
    this.render();
    const imp = new Importer(this.catalog, { progress: (t, d, n) => this.setProgress(t, d, n), log: (m, l) => this.log(m, l), isCancelled: () => this.cancel });
    try {
      const st = await imp.run(selection);
      this.log(`Fertig: ${st.created} neu (${st.templates} aus SRD-Vorlagen, ${st.ai} mit KI), ${st.skipped} übersprungen${st.aiOpen ? `, ${st.aiOpen} warten noch auf die KI` : ""}${st.errors ? `, ${st.errors} Fehler (siehe Konsole)` : ""}.`, st.errors ? "warn" : "ok");
      for (const k of Object.keys(selection)) { await this.loadExisting(k); this.selected[k]?.clear(); }
    } catch (e) { this.log(`Abbruch: ${e.message}`, "error"); console.error(e); }
    this.running = false;
    this.render();
  }

  async runReicon() {
    const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Icons erneuern" }, content: `<p>Alle Einträge im Ziel-Kompendium für „${esc(KINDS[this.kind].label)}“, die der Importer angelegt hat, bekommen ein neues Icon im eingestellten Stil. Einträge aus der KI-Werkstatt und selbst geänderte Bilder (außerhalb der Importer-Ordner) bleiben unverändert.</p>` });
    if (!ok) return;
    this.running = true; this.cancel = false; this.logLines = []; this._pct = 0;
    this.render();
    const imp = new Importer(this.catalog, { progress: (t, d, n) => this.setProgress(t, d, n), log: (m, l) => this.log(m, l), isCancelled: () => this.cancel });
    try { const n = await imp.reicon(this.kind); this.log(`${n} Icons erneuert.`, "ok"); }
    catch (e) { this.log(e.message, "error"); console.error(e); }
    this.running = false;
    this.render();
  }

  async runReprocess() {
    this.running = true; this.cancel = false; this.logLines = []; this._pct = 0;
    this.render();
    const imp = new Importer(this.catalog, { progress: (t, d, n) => this.setProgress(t, d, n), log: (m, l) => this.log(m, l), isCancelled: () => this.cancel });
    try { const st = await imp.reprocess(this.kind); this.log(`KI-Nachbearbeitung: ${st.ai} Einträge fertiggestellt.`, "ok"); }
    catch (e) { this.log(e.message, "error"); }
    this.running = false;
    this.render();
  }
}

/* ---------------- Vorschau-Helfer ---------------- */

function previewType(doc) {
  const s = doc.system ?? {};
  const R = { common: "Common", uncommon: "Uncommon", rare: "Rare", veryRare: "Very Rare", legendary: "Legendary", artifact: "Artifact" };
  if (doc.type === "spell") return `${s.level ? `Level ${s.level}` : "Cantrip"} · ${s.school ?? ""}`;
  if (doc.type === "npc") return `CR ${s.details?.cr ?? "?"} · ${s.details?.type?.value ?? ""}`;
  return [doc.type, s.type?.value, R[s.rarity], s.attunement === "required" ? "Attunement" : ""].filter(Boolean).join(" · ");
}

function previewStats(doc) {
  const s = doc.system ?? {};
  const rows = [];
  if (s.armor?.value) rows.push(`RK ${s.armor.value}${s.armor.magicalBonus ? ` (+${s.armor.magicalBonus})` : ""}`);
  if (s.damage?.base?.denomination) rows.push(`Schaden ${s.damage.base.number}d${s.damage.base.denomination} ${(s.damage.base.types ?? []).join("/")}${s.magicalBonus ? ` (+${s.magicalBonus})` : ""}`);
  if (s.uses?.max) rows.push(`Ladungen/Nutzungen ${s.uses.max}`);
  if (doc.type === "npc") rows.push(`RK ${s.attributes?.ac?.flat} · TP ${s.attributes?.hp?.max} · ${(doc.items ?? []).length} Aktionen/Merkmale`);
  const acts = Object.values(s.activities ?? {}).map((a) => `<li><i class="fa-solid fa-bolt"></i> ${esc(a.name || a.type)} <small>(${esc(a.type)}${a.activation?.type ? `, ${esc(a.activation.type)}` : ""})</small></li>`);
  const fx = (doc.effects ?? []).map((e) => {
    const l = e.flags?.[ID]?.light;
    const ch = (e.system?.changes ?? []).map((c) => `${c.key.replace(/^system\./, "")} ${c.value}`).join(", ");
    return `<li><i class="fa-solid fa-wand-sparkles"></i> ${esc(e.name)} <small>${e.transfer ? "(am Träger)" : "(aufs Ziel)"}${e.disabled ? " · aus" : ""}${l ? ` · Licht ${l.bright}/${l.dim} ft` : ""}${ch ? ` · ${esc(ch)}` : ""}${e.statuses?.length ? ` · ${esc(e.statuses.join(", "))}` : ""}</small></li>`;
  });
  return `${rows.length ? `<p>${rows.map(esc).join(" · ")}</p>` : ""}${acts.length || fx.length ? `<ul class="ki-ws-list">${acts.join("")}${fx.join("")}</ul>` : ""}`;
}

/** Schnellwahl der KI (nur Anbieter mit hinterlegtem Zugang). */
function aiSwitch(ai) {
  const list = configuredProviders();
  if (!list.length) return `<span class="ki-ai-state" title="KI in den Einstellungen einrichten"><i class="fa-solid fa-robot"></i> KI aus</span>`;
  return `<label class="ki-ai-state ${ai.enabled ? "on" : ""}" title="KI wechseln"><i class="fa-solid fa-robot"></i>
    <select data-ai-switch><option value="" ${ai.enabled ? "" : "selected"}>KI aus</option>${list.map((k) => `<option value="${k}" ${ai.enabled && ai.provider === k ? "selected" : ""}>${esc(PROVIDERS[k].label.split(" (")[0])}</option>`).join("")}</select></label>`;
}
