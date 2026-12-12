/**
 * Icons aus der Foundry-Icon-Sammlung (dieselben gemalten Icons, die dnd5e benutzt).
 * Die Sammlung liegt auf jedem Foundry-Server unter „icons/“ – es wird nichts hochgeladen.
 *
 * Reihenfolge: SRD-Name (Liste aus den dnd5e-Kompendien) → Stichwort-Suche in den Dateinamen
 * (z. B. icons/magic/fire/projectile-fireball-orange.webp) mit Bevorzugung passender Ordner und Farben.
 */
import { ID, lc } from "./convert/common.js";

const CACHE_KEY = `${ID}.coreIcons`;

/** Bevorzugte Ordner je Kontext. */
const DIRS = {
  // Zauberschulen
  abj: ["magic/defensive", "magic/symbols", "magic/light"], con: ["magic/movement", "magic/symbols", "magic/nature", "magic/air"],
  div: ["magic/perception", "magic/symbols", "magic/light"], enc: ["magic/control", "magic/perception"],
  evo: ["magic/fire", "magic/lightning", "magic/light", "magic/sonic"], ill: ["magic/perception", "magic/control", "magic/air"],
  nec: ["magic/death", "magic/unholy"], trs: ["magic/nature", "magic/earth", "magic/movement", "magic/water"],
  // Schadensarten / Zustände
  fire: ["magic/fire"], cold: ["magic/water", "magic/air"], lightning: ["magic/lightning"], thunder: ["magic/sonic", "magic/lightning"],
  acid: ["magic/acid", "magic/earth"], poison: ["magic/acid", "consumables/potions", "magic/unholy"], necrotic: ["magic/death", "magic/unholy"],
  radiant: ["magic/light", "magic/holy"], psychic: ["magic/control", "magic/perception"], force: ["magic/symbols", "magic/defensive", "magic/light"],
  healing: ["magic/life"], temphp: ["magic/life", "magic/defensive"], charmed: ["magic/control"], frightened: ["magic/control", "magic/death"],
  paralyzed: ["magic/control"], restrained: ["magic/control", "magic/nature"], invisible: ["magic/perception"], blinded: ["magic/perception"],
  // Gegenstandsarten
  weapons: ["weapons"], armor: ["equipment/chest"], shields: ["equipment/shield"], ammunition: ["weapons/ammunition"], potions: ["consumables/potions"],
  scrolls: ["sundries/scrolls"], rings: ["equipment/finger"], rods: ["weapons/wands", "weapons/staves"], wands: ["weapons/wands"], staffs: ["weapons/staves"],
  tools: ["tools"], treasure: ["commodities/treasure", "commodities/gems"], mounts: ["environment/creatures", "creatures"], food: ["consumables/food", "consumables/drinks"],
  spellcasting: ["weapons/wands", "commodities/gems", "sundries/books"], wondrous: ["equipment", "commodities/treasure"], poisons: ["consumables/potions"],
  adventuring: ["sundries", "containers", "tools"],
  // Merkmale
  monster: ["creatures/abilities", "skills/melee", "creatures"], feat: ["skills", "magic/symbols"], class: ["skills", "magic/symbols"],
  race: ["environment/people", "creatures"], background: ["sundries/documents", "sundries/books"], option: ["skills", "magic/symbols"],
  bite: ["creatures/abilities"], claw: ["creatures/abilities", "skills/melee"], breath: ["magic/fire", "creatures/abilities"]
};

/** Farbwörter je Kontext (stehen in vielen Dateinamen). */
const COLORS = {
  fire: ["orange", "red", "yellow"], cold: ["blue", "white", "teal"], lightning: ["blue", "yellow", "purple"], thunder: ["blue", "gray", "grey"],
  acid: ["green", "yellow"], poison: ["green", "purple"], necrotic: ["green", "black", "purple"], radiant: ["yellow", "gold", "white"],
  psychic: ["pink", "purple"], force: ["purple", "blue"], healing: ["green", "red", "pink"],
  abj: ["blue", "white"], con: ["yellow", "orange"], div: ["white", "blue"], enc: ["pink", "purple"], evo: ["orange", "red"], ill: ["purple", "pink"], nec: ["green", "black"], trs: ["teal", "green"]
};

/** Häufige Begriffe → Wörter in den Dateinamen. */
const SYN = {
  longsword: "sword", shortsword: "sword", greatsword: "sword", broadsword: "sword", scimitar: "scimitar", rapier: "rapier", dagger: "dagger", knife: "knife",
  handaxe: "axe", battleaxe: "axe", greataxe: "axe", warhammer: "hammer", maul: "hammer", mace: "mace", morningstar: "morningstar", flail: "flail",
  club: "club", greatclub: "club", quarterstaff: "staff", spear: "spear", javelin: "javelin", trident: "trident", pike: "pike", halberd: "halberd", glaive: "glaive",
  lance: "lance", sickle: "sickle", scythe: "scythe", whip: "whip", longbow: "bow", shortbow: "bow", crossbow: "crossbow", sling: "sling", dart: "dart", net: "net",
  plate: "breastplate", breastplate: "breastplate", chain: "chain", scale: "scale", leather: "leather", hide: "fur", padded: "padded", splint: "banded", studded: "studded",
  shield: "shield", helm: "helmet", helmet: "helmet", cloak: "cloak", cape: "cloak", boots: "boot", gloves: "glove", gauntlets: "gauntlet", bracers: "bracer",
  belt: "belt", amulet: "amulet", necklace: "necklace", pendant: "pendant", ring: "ring", wand: "wand", rod: "rod", staff: "staff", orb: "orb", crystal: "crystal",
  potion: "potion", elixir: "potion", philter: "potion", oil: "oil", scroll: "scroll", tome: "book", book: "book", manual: "book", bag: "bag", sack: "sack",
  rope: "rope", torch: "torch", lantern: "lantern", candle: "candle", horn: "horn", drum: "drum", lute: "lute", flute: "flute", dice: "dice", cards: "card",
  arrow: "arrow", arrows: "arrow", bolt: "bolt", bullet: "bullet", coin: "coin", gem: "gem", diamond: "diamond", ruby: "ruby", pearl: "pearl", key: "key",
  bite: "bite", claw: "claw", claws: "claw", tail: "tail", wing: "wing", wings: "wing", tentacle: "tentacle", horns: "horn", gore: "horn", slam: "fist", fist: "fist",
  breath: "breath", web: "web", sting: "stinger", gaze: "eye", roar: "roar", spit: "spit", hooves: "hoof",
  heal: "heal", healing: "heal", cure: "heal", wounds: "heart", bless: "holy", guidance: "light", shield_: "shield", missile: "projectile", bolt_: "bolt",
  ray: "beam", beam: "beam", blast: "blast", explosion: "explosion", wall: "wall", storm: "storm", cloud: "cloud", fog: "fog", darkness: "dark", light: "light",
  teleport: "portal", step: "movement", door: "portal", invisibility: "invisible", charm: "heart", fear: "skull", sleep: "sleep", hold: "chain", web_: "web",
  armor: "armor", glowing: "glow", radiant: "glow", flaming: "flame", frost: "ice", thunder: "lightning"
};

const STOP = new Set(["of", "the", "a", "an", "and", "or", "to", "in", "on", "with", "from", "s", "1", "2", "3", "plus", "spell", "level", "version", "greater", "lesser", "mass", "minor", "major", "x", "webp", "icons"]);
const stem = (w) => w.replace(/ies$/, "y").replace(/(?<=[a-z]{3})(es|s)$/, "").replace(/(?<=[a-z]{3})ing$/, "");
const words = (s) => (lc(s).match(/[a-z]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

export class CoreIcons {
  constructor() {
    this.list = null;
    this.entries = [];
    this.byToken = new Map();
    this.used = new Map();
    this.srd = null;
  }

  /** Alle Icons unter icons/ einsammeln (einmalig, danach im Browser zwischengespeichert). */
  async load(list = null, progress = () => {}) {
    if (this.list) return;
    if (!list) {
      const ver = globalThis.game?.version ?? "";
      try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null"); if (c?.v === ver && c.list?.length > 500) list = c.list; } catch (e) { /* egal */ }
      if (!list) {
        try { list = await this.walk(progress); localStorage.setItem(CACHE_KEY, JSON.stringify({ v: ver, list })); }
        catch (e) { console.warn(`${ID} | Icon-Sammlung nicht lesbar, nutze mitgelieferte Liste`, e); }
      }
      if (!list?.length) list = await (await fetch(`modules/${ID}/data/core-icons-fallback.json`)).json();
    }
    this.list = list;
    for (const path of list) {
      const parts = path.replace(/^icons\//, "").replace(/\.webp$|\.png$|\.svg$/, "").split("/");
      const file = parts.pop();
      const dir = parts.join("/");
      const tokens = new Set(words(file.replace(/-/g, " ")));
      const dirTokens = new Set(words(dir.replace(/[/-]/g, " ")));
      const e = { path, dir, file, tokens, dirTokens };
      this.entries.push(e);
      for (const t of tokens) { if (!this.byToken.has(t)) this.byToken.set(t, []); this.byToken.get(t).push(e); }
      for (const t of dirTokens) { if (!this.byToken.has(`d:${t}`)) this.byToken.set(`d:${t}`, []); this.byToken.get(`d:${t}`).push(e); }
    }
    try { this.srd = await (await fetch(`modules/${ID}/data/srd-icons.json`)).json(); } catch (e) { this.srd = {}; }
  }

  async walk(progress) {
    const FP = foundry.applications.apps.FilePicker.implementation;
    const out = [];
    const queue = ["icons"];
    let n = 0;
    while (queue.length) {
      const dir = queue.shift();
      const r = await FP.browse("public", dir);
      for (const f of r.files ?? []) if (/\.(webp|png)$/i.test(f)) out.push(decodeURIComponent(f).replace(/^\/+/, ""));
      for (const d of r.dirs ?? []) if (!/\/svg$|\/vtt|\/dice/i.test(d)) queue.push(decodeURIComponent(d).replace(/^\/+/, ""));
      if (++n % 20 === 0) progress(`Icon-Sammlung wird gelesen … ${out.length}`);
    }
    return out;
  }

  /** Eintrag aus der SRD-Namensliste (exakter Name). */
  srdIcon(kind, name) {
    const n = lc(name).replace(/\s*\(.*?\)\s*/g, " ").replace(/^\+\d\s+/, "").trim();
    const s = this.srd ?? {};
    const maps = kind === "spell" ? [s.spell] : kind === "item" ? [s.item] : kind === "feat" ? [s.feat, s.feature] : [s.feature, s.feat, s.class, s.subclass, s.race, s.background];
    for (const m of maps) if (m?.[n]) return m[n];
    return null;
  }

  /**
   * Kandidaten bewerten.
   * @param {object} q { name, kind, context:[…], base, magic:boolean, keywords:[…] }
   */
  candidates(q, limit = 24) {
    const scores = new Map();
    const bump = (e, v) => scores.set(e, (scores.get(e) ?? 0) + v);
    const nameWords = [...words(q.name), ...(q.base ? words(q.base) : [])];
    // Name + Grundgegenstand zählen voll, Stichworte der KI halb
    const weights = new Map();
    const add = (w, v) => { w = stem(w); weights.set(w, (weights.get(w) ?? 0) + v); };
    for (const w of nameWords) { add(w, 1); if (SYN[w] && SYN[w] !== w) add(SYN[w], 1); }
    for (const w of (q.keywords ?? []).flatMap((k) => words(k))) { add(w, 0.5); if (SYN[w] && SYN[w] !== w) add(SYN[w], 0.5); }
    for (const [w, c] of weights) {
      for (const e of this.byToken.get(w) ?? []) bump(e, 10 * Math.min(c, 2) / Math.sqrt(e.tokens.size));
      for (const e of this.byToken.get(`d:${w}`) ?? []) bump(e, 4);
    }
    const ctx = (q.context ?? []).filter(Boolean);
    const prefDirs = ctx.flatMap((c) => DIRS[c] ?? []);
    const colors = new Set(ctx.flatMap((c) => COLORS[c] ?? []));
    // Wenn noch nichts gefunden: ganze Ordner als Kandidaten
    if (!scores.size) for (const e of this.entries) if (prefDirs.some((d) => e.dir.startsWith(d))) bump(e, 1);
    for (const [e, s] of scores) {
      let v = s;
      const di = prefDirs.findIndex((d) => e.dir.startsWith(d));
      if (di >= 0) v += 8 - Math.min(di, 4);
      else if (prefDirs.length) v -= 3;
      for (const c of colors) if (e.tokens.has(c)) { v += 2; break; }
      if (q.magic && /glow|jewel|engrav|gold|magic|rune|glyph|ornate|blue|purple/.test(e.file)) v += 1.5;
      v -= 2 * (this.used.get(e.path) ?? 0);
      scores.set(e, v);
    }
    return [...scores.entries()].sort((a, b) => b[1] - a[1] || hash(q.name + a[0].file) - hash(q.name + b[0].file)).slice(0, limit).map(([e]) => e.path);
  }

  /** Bestes Icon (Pfad). */
  pick(q, preferred = null) {
    let path = preferred && this.list.includes(preferred) ? preferred : null;
    path ??= q.useSrd !== false ? this.srdIcon(q.kind, q.name) : null;
    path ??= this.candidates(q, 4)[0];
    path ??= { spell: "icons/magic/symbols/runes-star-pentagon-blue.webp", item: "icons/containers/bags/pack-leather-brown.webp", monster: "icons/creatures/abilities/fang-tooth-blood-red.webp" }[q.kind] ?? "icons/sundries/books/book-red-exclamation.webp";
    this.used.set(path, (this.used.get(path) ?? 0) + 1);
    return path;
  }
}
