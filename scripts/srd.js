/**
 * Vorlagen aus vorhandenen Kompendien (dnd5e-SRD 5.1/5.2 und optional weitere, z. B. von anderen Modulen).
 * Ist ein Eintrag dort schon fertig automatisiert, übernehmen wir Aktivitäten und Effekte.
 */
import { ID, lc, stripTags } from "./convert/common.js";

const norm = (s) => lc(stripTags(s)).replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

export class TemplateIndex {
  /** @param {string[]} extraPacks  zusätzliche Kompendium-IDs, die als Vorlage dienen dürfen */
  constructor(extraPacks = []) {
    this.extra = extraPacks;
    this.map = new Map(); // "type|name" → [{uuid, rules, level, pack}]
    this.loaded = false;
  }

  async load() {
    if (this.loaded) return;
    const packs = game.packs.filter((p) => (p.metadata.packageName === "dnd5e" || this.extra.includes(p.collection)) && ["Item", "Actor"].includes(p.documentName));
    for (const p of packs) {
      const fields = p.documentName === "Item" ? ["system.level", "system.source.rules", "system.source.book", "type"] : ["system.source.rules", "type"];
      let idx;
      try { idx = await p.getIndex({ fields }); } catch (e) { continue; }
      const rules = p.metadata.flags?.dnd5e?.sourceBook === "SRD 5.2" ? "2024" : (p.metadata.flags?.dnd5e?.sourceBook === "SRD 5.1" ? "2014" : null);
      for (const e of idx) {
        const k = `${p.documentName === "Actor" ? "npc" : e.type}|${norm(e.name)}`;
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push({ uuid: e.uuid, rules: foundry.utils.getProperty(e, "system.source.rules") || rules, level: foundry.utils.getProperty(e, "system.level"), pack: p.collection, own: p.metadata.packageName !== "dnd5e" });
      }
    }
    this.loaded = true;
  }

  /**
   * Passende Vorlage finden.
   * @param {string} type  dnd5e-Typ (spell, weapon, equipment, feat, npc …) oder "*" für alle Item-Typen
   * @param {string} name
   * @param {object} o { rules:"2014"|"2024", level, srdOnly:boolean (nur wenn 5e.tools den Eintrag als SRD markiert) }
   */
  find(type, name, { rules = null, level = null, types = null } = {}) {
    const keys = types ?? [type];
    const hits = keys.flatMap((t) => this.map.get(`${t}|${norm(name)}`) ?? []);
    if (!hits.length) return null;
    const ok = hits.filter((h) => level == null || h.level == null || h.level === level);
    if (!ok.length) return null;
    ok.sort((a, b) => (Number(b.rules === rules) - Number(a.rules === rules)) || (Number(b.own) - Number(a.own)));
    return ok[0].uuid;
  }

  /** Vorlage als Daten (ohne IDs/Ordner), Aktivitäten und Effekte bleiben erhalten. */
  async data(uuid) {
    const doc = await fromUuid(uuid);
    if (!doc) return null;
    const d = doc.toObject();
    delete d._id; delete d.folder; delete d.sort; delete d.ownership; delete d._stats;
    d.flags ??= {};
    d.flags[ID] = { template: uuid };
    return d;
  }
}
