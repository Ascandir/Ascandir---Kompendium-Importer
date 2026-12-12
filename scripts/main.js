/**
 * Ascandir - Kompendium Importer
 * Importiert Inhalte von 5e.tools (inkl. Partnered) in eigene Kompendien – sortiert, mit Icons und funktionierender Automatisierung.
 */
import { ID } from "./convert/common.js";
import { registerSettings, ImporterSettings } from "./settings.js";
import { ImporterApp } from "./app/importer-app.js";
import { registerLightHooks } from "./light.js";

const open = () => {
  if (!game.user.isGM) return ui.notifications.warn("Nur der Spielleiter kann importieren.");
  try { return ImporterApp.open(); }
  catch (e) { console.error(`${ID} |`, e); ui.notifications.error(`Kompendium Importer: ${e.message}`); }
};

Hooks.once("init", () => {
  registerSettings();
  registerLightHooks();
  const mod = game.modules.get(ID);
  mod.api = { open, settings: () => new ImporterSettings().render({ force: true }) };
});

// Knopf in der Kompendium-Seitenleiste
Hooks.on("renderCompendiumDirectory", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector(".ascandir-ki-open")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ascandir-ki-open";
  btn.innerHTML = '<i class="fa-solid fa-file-import"></i> 5e.tools Import';
  btn.addEventListener("click", open);
  const target = root.querySelector(".header-actions") ?? root.querySelector(".directory-header") ?? root;
  target.append(btn);
});

// Ascandir Manager
Hooks.on("ascandirManager.register", (manager) => {
  // Das Einstellungs-Menü übernimmt der Manager selbst als Knopf – hier nur das Import-Fenster.
  manager.registerTools(ID, [
    { name: "open", title: "Kompendium Importer öffnen", icon: "fa-solid fa-file-import", gm: true, onClick: () => open() }
  ]);
});
