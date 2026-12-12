/**
 * Bild-KI für eigene Icons (KI-Werkstatt).
 * Anbieter: Google Gemini (Bildmodell), OpenAI (gpt-image), lokal Stable Diffusion (AUTOMATIC1111 / Forge, API).
 * Ergebnis wird auf Icon-Größe gebracht und als WebP im Datenordner gespeichert.
 */
import { ID, slug } from "./convert/common.js";

export const IMAGE_PROVIDERS = {
  none: { label: "Keine (Icon aus der Foundry-Sammlung wählen)" },
  gemini: { label: "Google Gemini (Bildmodell)", base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash-image", needsKey: true },
  openai: { label: "OpenAI (gpt-image)", base: "https://api.openai.com/v1", model: "gpt-image-1", needsKey: true },
  a1111: { label: "Lokal: Stable Diffusion (AUTOMATIC1111 / Forge)", base: "http://127.0.0.1:7860", model: "", needsKey: false }
};

/** Stil passend zu den gemalten dnd5e/Foundry-Icons. */
export const STYLE = "Painted fantasy RPG inventory icon in the style of classic Dungeons & Dragons item and spell icons: a single centered subject filling most of the square, "
  + "rich hand-painted digital painting, dramatic rim lighting, slightly desaturated colors with a glowing accent, dark smoky vignette background. "
  + "No text, no letters, no frame, no border, no watermark, no UI.";

const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, "image/webp", 0.9));

async function b64ToImage(b64, mime = "image/png") {
  const img = new Image();
  img.src = `data:${mime};base64,${b64}`;
  await img.decode();
  return img;
}

export class ImageGen {
  /** cfg: { provider, base, model, key, size } */
  constructor(cfg) {
    this.cfg = cfg;
    const p = IMAGE_PROVIDERS[cfg.provider] ?? IMAGE_PROVIDERS.none;
    this.base = String(cfg.base || p.base || "").replace(/\/+$/, "");
    this.model = cfg.model || p.model;
  }

  get ready() { return this.cfg.provider && this.cfg.provider !== "none" && (!IMAGE_PROVIDERS[this.cfg.provider]?.needsKey || !!this.cfg.key); }

  /** Bild erzeugen → HTMLImageElement */
  async generate(subject) {
    const prompt = `${STYLE} Subject: ${subject}`;
    const key = this.cfg.key;
    let r;
    if (this.cfg.provider === "gemini") {
      r = await fetch(`${this.base}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } } })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message ?? `Fehler ${r.status}`);
      const part = (j.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
      if (!part) throw new Error("Gemini hat kein Bild geliefert (evtl. ist das Bildmodell im kostenlosen Tarif nicht freigeschaltet).");
      return b64ToImage(part.inlineData.data, part.inlineData.mimeType);
    }
    if (this.cfg.provider === "openai") {
      r = await fetch(`${this.base}/images/generations`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: this.model, prompt, size: "1024x1024", n: 1 })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message ?? `Fehler ${r.status}`);
      const d = j.data?.[0];
      if (d?.b64_json) return b64ToImage(d.b64_json);
      if (d?.url) { const img = new Image(); img.crossOrigin = "anonymous"; img.src = d.url; await img.decode(); return img; }
      throw new Error("OpenAI hat kein Bild geliefert.");
    }
    if (this.cfg.provider === "a1111") {
      r = await fetch(`${this.base}/sdapi/v1/txt2img`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, negative_prompt: "text, letters, watermark, frame, border, photo, blurry, multiple objects", width: 512, height: 512, steps: 25, cfg_scale: 6.5, ...(this.model ? { override_settings: { sd_model_checkpoint: this.model } } : {}) })
      }).catch((e) => { throw new Error(`Stable Diffusion nicht erreichbar (${e.message}). Mit --api und --cors-allow-origins gestartet?`); });
      const j = await r.json();
      if (!r.ok || !j.images?.[0]) throw new Error(j.error ?? j.detail ?? `Fehler ${r.status}`);
      return b64ToImage(j.images[0]);
    }
    throw new Error("Keine Bild-KI eingerichtet.");
  }

  /** Erzeugen, auf Icon-Größe bringen, speichern → Pfad */
  async icon(subject, name) {
    const img = await this.generate(subject);
    const S = Number(this.cfg.size) || 256;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - side) / 2;
    const sy = ((img.naturalHeight || img.height) - side) / 2;
    g.drawImage(img, sx, sy, side, side, 0, 0, S, S);
    const blob = await toBlob(c);
    const FP = foundry.applications.apps.FilePicker.implementation;
    const dir = "ascandir-kompendium/generated";
    for (const d of ["ascandir-kompendium", dir]) { try { await FP.createDirectory("data", d, {}); } catch (e) { /* existiert */ } }
    const file = new File([blob], `${slug(name) || "icon"}-${Date.now().toString(36)}.webp`, { type: "image/webp" });
    const res = await FP.upload("data", dir, file, {}, { notify: false });
    return res?.path ?? `${dir}/${file.name}`;
  }
}

export { ID };
