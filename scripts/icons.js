/**
 * Einheitliche Icons aus game-icons.net (CC BY 3.0, Autoren siehe README).
 * Jedes Symbol wird im gleichen Stil gerendert (Farbverlauf je Kategorie, Bronzerahmen, weißes Motiv)
 * und als WebP im Foundry-Datenordner gespeichert. Gleiches Motiv + gleiche Farbe = eine Datei.
 */
import { ID, lc, slug } from "./convert/common.js";

const RAW = "https://raw.githubusercontent.com/game-icons/icons/master/";
export const ICON_ROOT = "ascandir-kompendium/icons";

/** Farbpaletten [innen, außen]. */
export const PALETTES = {
  abj: ["#5aa9ff", "#123a73"], con: ["#ffd65a", "#6e4a08"], div: ["#d9f2ff", "#3d5a6b"], enc: ["#ff8ad0", "#6b1648"],
  evo: ["#ff8a3d", "#7a1a07"], ill: ["#c79bff", "#33146b"], nec: ["#9be07a", "#17320d"], trs: ["#6fe0c8", "#0d4a40"],
  mundane: ["#c9a77a", "#4a3418"], common: ["#e0e0e0", "#4a4a4a"], uncommon: ["#7fe07a", "#164d12"], rare: ["#6fb2ff", "#0f2f66"],
  veryRare: ["#c88bff", "#3b1066"], legendary: ["#ffb347", "#6e3300"], artifact: ["#ff6b6b", "#5c0a0a"],
  monster: ["#e06b5a", "#3a0d08"], feat: ["#e8c07a", "#5a3a10"], class: ["#7ad1e0", "#0f3a45"], race: ["#a9e07a", "#2a4a12"],
  background: ["#d9b38c", "#4a2f18"], option: ["#f0a0ff", "#40184a"]
};

/** Grundausrüstung → passende Motive. */
const ALIASES = {
  longsword: "broadsword", shortsword: "gladius", greatsword: "two-handed-sword", scimitar: "scimitar", rapier: "stiletto", dagger: "plain-dagger",
  handaxe: "wood-axe", battleaxe: "battle-axe", greataxe: "battle-axe", "war pick": "war-pick", warhammer: "warhammer", maul: "flat-hammer", "light hammer": "claw-hammer",
  mace: "flanged-mace", morningstar: "spiked-mace", flail: "flail", club: "wood-club", greatclub: "spiked-bat", quarterstaff: "bo", spear: "barbed-spear",
  javelin: "thrown-spear", trident: "trident", pike: "sharp-halberd", halberd: "halberd", glaive: "glaive", lance: "stone-spear", sickle: "sickle", scythe: "scythe",
  whip: "whip", net: "fishing-net", longbow: "bow-arrow", shortbow: "pocket-bow", "light crossbow": "crossbow", "heavy crossbow": "crossbow", "hand crossbow": "crossbow",
  sling: "sling", dart: "dart", blowgun: "pan-flute", musket: "musket", pistol: "pistol-gun",
  shield: "shield", "leather armor": "leather-armor", "studded leather armor": "leather-vest", "padded armor": "leather-vest", "hide armor": "fur-shirt",
  "chain shirt": "chain-mail", "chain mail": "chain-mail", "scale mail": "scale-mail", breastplate: "breastplate", "half plate armor": "shoulder-armor", "half plate": "shoulder-armor",
  "ring mail": "chain-mail", "splint armor": "lamellar", splint: "lamellar", "plate armor": "plate-armor", plate: "plate-armor",
  arrow: "arrowhead", arrows: "arrow-cluster", bolt: "crossbow", "crossbow bolt": "crossbow", "sling bullet": "stone-pile", needle: "sewing-needle",
  potion: "potion-ball", scroll: "scroll-unfurled", ring: "ring", wand: "crystal-wand", rod: "orb-wand", staff: "wizard-staff",
  amulet: "gem-pendant", necklace: "necklace", cloak: "cloak", boots: "boots", gloves: "gloves", gauntlets: "gauntlet", belt: "belt", helm: "visored-helm", hat: "pointy-hat",
  robe: "robe", bag: "swap-bag", backpack: "backpack", rope: "rope-coil", torch: "torch", lantern: "lantern", tent: "camping-tent", rations: "meat", ale: "beer-stein",
  lute: "harp", drum: "drum", flute: "flute", horn: "hunting-horn", dice: "dice-twenty-faces-twenty", "thieves' tools": "lockpicks", book: "book-cover", tome: "book-cover",
  manual: "book-cover", gem: "gem-chain", coin: "two-coins", gold: "gold-bar", horse: "horse-head", cart: "cartwheel", ship: "sailboat", boat: "sailboat", carpet: "flying-carpet"
};

/** Stichworte je Kontext → Motiv-Wörter. */
const CONTEXT = {
  fire: ["fire", "flame", "burn", "fireball", "blaze", "inferno", "flaming"], cold: ["ice", "frost", "snow", "freeze", "icicles", "frozen"],
  lightning: ["lightning", "electric", "bolt", "spark"], thunder: ["thunder", "sound", "sonic", "shout", "wave"], acid: ["acid", "drip", "corrosion", "goo"],
  poison: ["poison", "toxic", "gas", "venom", "bottle"], necrotic: ["skull", "death", "grim", "decay", "bone", "reaper"], radiant: ["sun", "holy", "light", "angel", "halo", "beam"],
  psychic: ["brain", "mind", "psychic", "third-eye"], force: ["magic", "energy", "orb", "swirl"], bludgeoning: ["hammer", "fist", "punch"], piercing: ["spear", "arrow", "fang"], slashing: ["claw", "slash", "blade"],
  healing: ["heal", "heart", "health", "caduceus"], temphp: ["shield", "heart"],
  charmed: ["heart", "charm", "kiss"], frightened: ["fear", "scream", "terror"], paralyzed: ["frozen", "manacles", "shackles"], restrained: ["manacles", "web", "fishing-net", "shackles"], blinded: ["blind", "eye"],
  invisible: ["invisible", "ghost", "silhouette"], prone: ["fall", "trip"], stunned: ["stun", "dizzy"], poisoned: ["poison"], unconscious: ["sleep", "zzz"], petrified: ["stone", "statue"],
  abj: ["shield", "ward", "barrier", "protection"], con: ["portal", "summon", "teleport", "magic"], div: ["eye", "crystal-ball", "vision", "magnifying"], enc: ["charm", "heart", "mind", "puppet"],
  evo: ["blast", "explosion", "energy", "ray"], ill: ["mask", "illusion", "mirror", "ghost"], nec: ["skull", "death", "bone", "grave"], trs: ["transform", "metamorphosis", "spiral", "potion"],
  bite: ["fangs", "bite", "jaw"], claw: ["claw", "slashes"], tail: ["tail"], breath: ["breath"], wing: ["wing"], horn: ["horn"], tentacle: ["tentacle"], web: ["web", "spider"], multiattack: ["crossed", "swords"], gaze: ["eye"],
  weapons: ["sword"], armor: ["armor"], shields: ["shield"], potions: ["potion", "flask"], scrolls: ["scroll"], rings: ["ring"], wands: ["wand"], rods: ["wand", "orb"],
  staffs: ["staff"], tools: ["tools", "hammer"], treasure: ["gem", "coins", "jewel"], wondrous: ["magic", "gem", "orb"]
};

const DEFAULTS = { spell: "magic-swirl", item: "swap-bag", monster: "claw-slashes", feat: "medal", class: "spell-book", race: "person", background: "scroll-unfurled", option: "star-formation" };

const STOP = new Set(["of", "the", "a", "an", "and", "or", "to", "in", "on", "with", "from", "s", "1", "2", "3", "plus", "spell", "level", "version", "person", "creature", "monster", "greater", "lesser", "mass", "wounds", "minor", "major"]);
const stem = (w) => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "").replace(/ing$/, "");
const words = (s) => (lc(s).match(/[a-z0-9']+/g) ?? []).map((w) => w.replace(/'/g, "")).filter((w) => w.length > 1 && !STOP.has(w));

function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

export class IconMaker {
  constructor({ size = 256, upload = true } = {}) {
    this.size = size;
    this.upload = upload;
    this.index = null;      // [{path, name, tokens:Set}]
    this.byName = new Map();
    this.byToken = new Map();
    this.used = new Map();
    this.svgCache = new Map();
    this.done = new Map();  // Dateipfad → Promise
    this.dirs = new Set();
  }

  async load(list = null) {
    if (this.index) return;
    list ??= await (await fetch(`modules/${ID}/data/game-icons.json`)).json();
    this.index = list.map((path) => {
      const name = path.split("/").pop();
      const tokens = new Set(name.split("-").map(stem));
      return { path, name, tokens };
    });
    for (const ic of this.index) {
      if (!this.byName.has(ic.name)) this.byName.set(ic.name, ic);
      for (const t of ic.tokens) { if (!this.byToken.has(t)) this.byToken.set(t, []); this.byToken.get(t).push(ic); }
    }
  }

  /**
   * Bewertete Kandidaten für einen Eintrag.
   * @param {object} q { name, kind, context:[Stichworte], base:"longsword" }
   */
  candidates(q, limit = 25) {
    const scores = new Map();
    const bump = (ic, v) => scores.set(ic, (scores.get(ic) ?? 0) + v);
    const nameWords = words(q.name).map(stem);
    const full = slug(q.name);
    if (this.byName.has(full)) bump(this.byName.get(full), 60);
    // Ausrüstungs-Aliase nur für Gegenstände (sonst wird „Lightning Bolt“ zur Armbrust)
    const alias = ALIASES[lc(q.base ?? "")] ?? (q.kind === "item" ? (ALIASES[lc(q.name)] ?? Object.entries(ALIASES).find(([k]) => new RegExp(`\\b${k}\\b`, "i").test(q.name))?.[1]) : null);
    if (alias && this.byName.has(alias)) bump(this.byName.get(alias), 40);
    for (const w of nameWords) for (const ic of this.byToken.get(w) ?? []) bump(ic, 12 / Math.sqrt(ic.tokens.size));
    (q.context ?? []).forEach((c, i) => { for (const w of CONTEXT[c] ?? [c]) for (const ic of this.byToken.get(stem(w)) ?? []) bump(ic, i === 0 ? 5 : 3); });
    for (const [ic, s] of scores) scores.set(ic, s - 1.5 * (this.used.get(ic.path) ?? 0));
    return [...scores.entries()].sort((a, b) => b[1] - a[1] || hash(q.name + a[0].name) - hash(q.name + b[0].name)).slice(0, limit).map(([ic]) => ic);
  }

  /** Bestes Motiv (Pfad im game-icons-Repo). preferred = Name aus der KI-Auswahl. */
  choose(q, preferred = null) {
    let ic = preferred ? this.byName.get(preferred) : null;
    if (!ic) {
      const c = this.candidates(q, 6);
      // Unter fast gleich guten Kandidaten streuen, damit nicht alles gleich aussieht
      ic = c[0] ?? this.byName.get(DEFAULTS[q.kind] ?? "magic-swirl") ?? this.index[0];
    }
    this.used.set(ic.path, (this.used.get(ic.path) ?? 0) + 1);
    return ic;
  }

  async svg(path) {
    if (this.svgCache.has(path)) return this.svgCache.get(path);
    const p = fetch(`${RAW}${path}.svg`).then((r) => { if (!r.ok) throw new Error(`Icon ${path}: ${r.status}`); return r.text(); });
    this.svgCache.set(path, p);
    return p;
  }

  /** Motiv rendern → Blob (WebP). */
  async render(path, palette) {
    const [inner, outer] = PALETTES[palette] ?? PALETTES.mundane;
    let svg = await this.svg(path);
    // schwarzen Hintergrund entfernen, Motiv weiß lassen
    svg = svg.replace(/<path d="M0 0h512v512H0z"\s*\/>/, "");
    const S = this.size;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const g = canvas.getContext("2d");
    // Hintergrund
    const bg = g.createRadialGradient(S / 2, S * 0.42, S * 0.05, S / 2, S / 2, S * 0.72);
    bg.addColorStop(0, inner); bg.addColorStop(1, outer);
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);
    // weiches Licht oben
    const hl = g.createLinearGradient(0, 0, 0, S);
    hl.addColorStop(0, "rgba(255,255,255,0.18)"); hl.addColorStop(0.5, "rgba(255,255,255,0)"); hl.addColorStop(1, "rgba(0,0,0,0.35)");
    g.fillStyle = hl; g.fillRect(0, 0, S, S);
    // Motiv: Helligkeit des Original-SVGs wird zur Deckkraft → alles Schwarze (auch Innenflächen) wird durchsichtig
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const pad = Math.round(S * 0.16);
    const box = S - 2 * pad;
    const off = document.createElement("canvas");
    off.width = off.height = box;
    const o = off.getContext("2d");
    o.fillStyle = "#000"; o.fillRect(0, 0, box, box);
    o.drawImage(img, 0, 0, box, box);
    const px = o.getImageData(0, 0, box, box);
    for (let i = 0; i < px.data.length; i += 4) { const a = px.data[i]; px.data[i] = 255; px.data[i + 1] = 248; px.data[i + 2] = 236; px.data[i + 3] = a; }
    o.putImageData(px, 0, 0);
    g.save();
    g.shadowColor = "rgba(0,0,0,0.75)"; g.shadowBlur = S * 0.04; g.shadowOffsetY = S * 0.012;
    g.drawImage(off, pad, pad);
    g.restore();
    // Rahmen: dunkle Kante + Bronze + feine helle Linie
    const lw = S * 0.045;
    g.lineWidth = lw * 1.6; g.strokeStyle = "rgba(0,0,0,0.7)"; g.strokeRect(lw * 0.8, lw * 0.8, S - lw * 1.6, S - lw * 1.6);
    const br = g.createLinearGradient(0, 0, S, S);
    br.addColorStop(0, "#f3d08a"); br.addColorStop(0.45, "#9a6a2a"); br.addColorStop(0.55, "#c99a4e"); br.addColorStop(1, "#5e3c12");
    g.lineWidth = lw; g.strokeStyle = br; g.strokeRect(lw / 2, lw / 2, S - lw, S - lw);
    g.lineWidth = Math.max(1, S * 0.006); g.strokeStyle = "rgba(255,240,200,0.55)"; g.strokeRect(lw * 1.15, lw * 1.15, S - lw * 2.3, S - lw * 2.3);
    return new Promise((res) => canvas.toBlob(res, "image/webp", 0.86));
  }

  async _ensureDir(path) {
    const FP = foundry.applications.apps.FilePicker.implementation;
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join("/");
      if (this.dirs.has(p)) continue;
      try { await FP.createDirectory("data", p, {}); } catch (e) { /* existiert schon */ }
      this.dirs.add(p);
    }
  }

  /** Datei hochladen (still). */
  async store(dir, file) {
    await this._ensureDir(dir);
    const FP = foundry.applications.apps.FilePicker.implementation;
    const r = await FP.upload("data", dir, file, {}, { notify: false });
    return r?.path ?? `${dir}/${file.name}`;
  }

  /** Vorhandene Dateien eines Ordners (damit bei Neuimporten nichts doppelt gerendert wird). */
  async existing(dir) {
    if (this._existing?.has(dir)) return this._existing.get(dir);
    this._existing ??= new Map();
    let set = new Set();
    try {
      const FP = foundry.applications.apps.FilePicker.implementation;
      const r = await FP.browse("data", dir);
      set = new Set((r.files ?? []).map((f) => decodeURIComponent(f.split("/").pop())));
    } catch (e) { /* Ordner gibt es noch nicht */ }
    this._existing.set(dir, set);
    return set;
  }

  /**
   * Icon für einen Eintrag liefern (rendern + speichern, falls noch nicht vorhanden).
   * @returns {Promise<string>} Pfad für img
   */
  async iconFor(q, palette, preferred = null) {
    await this.load();
    const ic = this.choose(q, preferred);
    const dir = `${ICON_ROOT}/${palette}`;
    const file = `${ic.name}.webp`;
    const path = `${dir}/${file}`;
    if (!this.done.has(path)) {
      this.done.set(path, (async () => {
        const have = await this.existing(dir);
        if (have.has(file)) return path;
        const blob = await this.render(ic.path, palette);
        await this.store(dir, new File([blob], file, { type: "image/webp" }));
        have.add(file);
        return path;
      })().catch((e) => { console.warn(`${ID} | Icon fehlgeschlagen`, ic.path, e); this.done.delete(path); return `icons/svg/mystery-man.svg`; }));
    }
    return this.done.get(path);
  }

  /** Bild von 5e.tools (Token/Porträt) lokal speichern. */
  async mirror(url, dir, name) {
    const file = `${slug(name)}.webp`;
    const have = await this.existing(dir);
    if (have.has(file)) return `${dir}/${file}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const blob = await r.blob();
    const path = await this.store(dir, new File([blob], file, { type: blob.type || "image/webp" }));
    have.add(file);
    return path;
  }
}
