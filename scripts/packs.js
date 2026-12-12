/**
 * Ziel-Kompendien: anlegen, Ordner bauen, Vorhandenes erkennen, Dokumente in Paketen schreiben.
 */
import { ID, lc, stripTags } from "./convert/common.js";

export const KINDS = {
  spell: { label: "Zauber", labelEn: "Spells", type: "Item", name: "ascandir-zauber" },
  item: { label: "Gegenstände", labelEn: "Items", type: "Item", name: "ascandir-gegenstaende" },
  monster: { label: "Monster & NSC", labelEn: "Bestiary", type: "Actor", name: "ascandir-monster" },
  feat: { label: "Talente", labelEn: "Feats", type: "Item", name: "ascandir-talente" },
  optfeature: { label: "Klassenoptionen", labelEn: "Class Options", type: "Item", name: "ascandir-klassenoptionen" },
  race: { label: "Spezies", labelEn: "Species", type: "Item", name: "ascandir-spezies" },
  background: { label: "Hintergründe", labelEn: "Backgrounds", type: "Item", name: "ascandir-hintergruende" },
  class: { label: "Klassen & Unterklassen", labelEn: "Classes", type: "Item", name: "ascandir-klassen" }
};

/** Deutsche Ordnernamen (Ordner sind nur Sortierung – die Einträge bleiben englisch wie bei 5e.tools). */
const DE = {
  "Cantrips (0)": "Zaubertricks (0)", Abjuration: "Bannmagie", Conjuration: "Beschwörung", Divination: "Erkenntnismagie", Enchantment: "Verzauberung",
  Evocation: "Hervorrufung", Illusion: "Illusion", Necromancy: "Nekromantie", Transmutation: "Verwandlung", Other: "Sonstige",
  Weapons: "Waffen", Armor: "Rüstungen", Shields: "Schilde", Ammunition: "Munition", Potions: "Tränke", Scrolls: "Schriftrollen", Rings: "Ringe", Rods: "Zepter",
  Wands: "Zauberstäbe", Staffs: "Stäbe", Tools: "Werkzeuge", "Treasure & Trade Goods": "Schätze & Handelswaren", "Mounts & Vehicles": "Reittiere & Fahrzeuge",
  "Food & Drink": "Essen & Trinken", "Spellcasting Foci": "Zauberfokusse", "Wondrous Items": "Wundersame Gegenstände", Poisons: "Gifte", "Adventuring Gear": "Abenteuerausrüstung",
  Mundane: "Gewöhnlich (nicht magisch)", Common: "Gewöhnlich", Uncommon: "Ungewöhnlich", Rare: "Selten", "Very Rare": "Sehr selten", Legendary: "Legendär", Artifact: "Artefakt",
  Varies: "Variiert", Unknown: "Unbekannt", "Unknown (Magic)": "Unbekannt (magisch)",
  Aberration: "Aberration", Beast: "Tier", Celestial: "Himmlischer", Construct: "Konstrukt", Dragon: "Drache", Elemental: "Elementar", Fey: "Feenwesen", Fiend: "Unhold",
  Giant: "Riese", Humanoid: "Humanoid", Monstrosity: "Monstrosität", Ooze: "Schlick", Plant: "Pflanze", Undead: "Untoter",
  Origin: "Herkunft", General: "Allgemein", "Fighting Style": "Kampfstil", "Epic Boon": "Epische Gabe", Dragonmark: "Drachenmal", "Dark Gift": "Dunkle Gabe",
  Subclasses: "Unterklassen", Features: "Merkmale", "Species Traits": "Spezies-Merkmale", "Background Features": "Hintergrund-Merkmale", "Class Features": "Klassenmerkmale"
};
export const folderLabel = (n, lang) => (lang === "de" ? (DE[n] ?? n.replace(/^Level (\d)$/, "Grad $1").replace(/^CR /, "HG ")) : n);

/** Neues Welt-Kompendium mit eigenem Namen anlegen. */
export async function createPack(kind, label) {
  const CC = foundry.documents.collections.CompendiumCollection;
  const base = String(label).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || KINDS[kind].name;
  let name = base;
  for (let i = 2; game.packs.get(`world.${name}`); i++) name = `${base}-${i}`;
  const pack = await CC.createCompendium({ label, name, type: KINDS[kind].type, package: "world" });
  await new PackTarget(kind)._sidebarFolder(pack);
  return pack;
}

export class PackTarget {
  constructor(kind, { packId = null, lang = "de", baseFolder = "", flat = false } = {}) {
    this.kind = kind;
    this.base = String(baseFolder ?? "").split("/").map((x) => x.trim()).filter(Boolean).map((name) => ({ name, raw: true }));
    this.flat = !!flat;
    this.def = KINDS[kind];
    this.packId = packId;
    this.lang = lang;
    this.pack = null;
    this.folders = new Map();     // Pfad → Folder-ID
    this.uids = new Map();        // uid → _id
    this.names = new Map();       // "typ|name" → _id
  }

  /** Kompendium suchen oder als Welt-Kompendium anlegen. */
  async ensure() {
    const CC = foundry.documents.collections.CompendiumCollection;
    let pack = this.packId ? game.packs.get(this.packId) : game.packs.get(`world.${this.def.name}`);
    if (!pack) {
      pack = await CC.createCompendium({ label: `Ascandir: ${this.lang === "de" ? this.def.label : this.def.labelEn}`, name: this.def.name, type: this.def.type, package: "world" });
      await this._sidebarFolder(pack);
    }
    if (!pack) throw new Error(`Kompendium ${this.packId} nicht gefunden`);
    if (pack.locked) await pack.configure({ locked: false });
    this.pack = pack;
    await this.refreshIndex();
    return pack;
  }

  /** Kompendien im Sidebar-Ordner „Ascandir Kompendium Importer“ sammeln. */
  async _sidebarFolder(pack) {
    try {
      let f = game.folders.find((x) => x.type === "Compendium" && x.getFlag(ID, "root"));
      f ??= await Folder.create({ name: "Ascandir Kompendium Importer", type: "Compendium", color: "#6b3f1d", flags: { [ID]: { root: true } } });
      await pack.setFolder(f);
    } catch (e) { /* ältere Versionen ohne Kompendium-Ordner */ }
  }

  get collection() { return this.pack.collection; }
  uuid(id) { return `Compendium.${this.pack.collection}.${this.def.type}.${id}`; }

  async refreshIndex() {
    const idx = await this.pack.getIndex({ fields: ["flags", "type"] });
    this.uids.clear(); this.names.clear();
    for (const e of idx) {
      const uid = foundry.utils.getProperty(e, `flags.${ID}.uid`);
      if (uid) this.uids.set(uid, e._id);
      this.names.set(`${e.type}|${lc(e.name)}`, e._id);
    }
    this.folders.clear();
    for (const f of this.pack.folders) this.folders.set(this._pathOf(f), f.id);
  }

  _pathOf(f) {
    const parts = [];
    let cur = f;
    while (cur) { parts.unshift(cur.name); cur = cur.folder; }
    return parts.join("/");
  }

  /** Schon vorhanden? (ID-Flag, sonst gleicher Name & Typ) */
  has(uid, { name = null, type = null, byName = true } = {}) {
    if (this.uids.has(uid)) return true;
    if (byName && name && type) return this.names.has(`${type}|${lc(stripTags(name))}`);
    return false;
  }
  idOf(uid) { return this.uids.get(uid) ?? null; }

  /** Ordnerpfad [{name, sort}] anlegen, letzte Ordner-ID zurück. */
  async folder(path) {
    let parent = null;
    let key = "";
    const max = (CONST.FOLDER_MAX_DEPTH ?? 4) - 1;
    const full = [...this.base, ...(this.flat ? [] : path)];
    for (const [i, seg] of full.slice(0, max + 1).entries()) {
      const name = seg.raw ? seg.name : folderLabel(seg.name, this.lang);
      key = key ? `${key}/${name}` : name;
      if (!this.folders.has(key)) {
        const f = await Folder.create({ name, type: this.def.type, folder: parent, sorting: seg.sort != null ? "m" : "a", sort: seg.sort != null ? (seg.sort + 1) * 100 : 0 }, { pack: this.pack.collection });
        this.folders.set(key, f.id);
      }
      parent = this.folders.get(key);
      void i;
    }
    return parent;
  }

  /** Ordnerbaum und offene Kompendium-Fenster neu aufbauen (Einträge werden still angelegt). */
  refreshView() {
    try { this.pack.initializeTree?.(); } catch (e) { /* ältere Versionen */ }
    try { this.pack.indexed = true; } catch (e) { /* schreibgeschützt */ }
    for (const app of [...(this.pack.apps ?? []), ...Object.values(this.pack._apps ?? {})]) { try { app.render(); } catch (e) { /* egal */ } }
    try { ui.compendium?.render(); } catch (e) { /* egal */ }
  }

  /** Dokumente schreiben (mit festen IDs, damit Verweise stimmen). */
  async write(docs, onError = null) {
    const cls = this.def.type === "Actor" ? Actor.implementation : Item.implementation;
    const out = [];
    const opts = { pack: this.pack.collection, keepId: true };
    for (let i = 0; i < docs.length; i += 40) {
      const chunk = docs.slice(i, i + 40);
      let created;
      try { created = await cls.createDocuments(chunk, opts); }
      catch (e) {
        // Paket fehlgeschlagen → einzeln versuchen, damit nur der fehlerhafte Eintrag fehlt
        created = [];
        for (const d of chunk) {
          try { created.push(...await cls.createDocuments([d], opts)); }
          catch (err) { console.error(`${ID} | ${d.name}`, err, d); onError?.(d, err); }
        }
      }
      for (const d of created) {
        const uid = d.getFlag(ID, "uid");
        if (uid) this.uids.set(uid, d.id);
        this.names.set(`${d.type}|${lc(d.name)}`, d.id);
      }
      out.push(...created);
    }
    return out;
  }
}
