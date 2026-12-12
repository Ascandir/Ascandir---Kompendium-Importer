/**
 * Laufzeit-Helfer für importierte/erstellte Inhalte:
 * - Umschalt-Aktivitäten (z. B. „Leuchten an/aus“) schalten einen Effekt des Gegenstands ein/aus.
 * - Effekte mit Licht (flags.<ID>.light) lassen die Token des Trägers leuchten; vorher gesetztes Licht wird gemerkt und wiederhergestellt.
 * dnd5e kann Token-Licht nicht selbst über Effekte steuern – deshalb übernimmt das dieses Modul.
 */
import { ID } from "./convert/common.js";

const isResponsible = () => (game.users.activeGM ? game.users.activeGM.isSelf : game.user.isGM);

/** Aktive Licht-Effekte eines Akteurs (inkl. Effekte von angelegten/eingestimmten Gegenständen). */
function activeLights(actor) {
  const out = [];
  const effects = typeof actor.allApplicableEffects === "function" ? [...actor.allApplicableEffects()] : [...actor.effects];
  for (const e of effects) {
    const light = e.getFlag?.(ID, "light") ?? e.flags?.[ID]?.light;
    if (!light) continue;
    if (e.disabled || e.isSuppressed) continue;
    out.push(light);
  }
  return out;
}

/** Token-Licht eines Akteurs an seine Licht-Effekte anpassen. */
export async function syncLight(actor) {
  if (!actor || !isResponsible()) return;
  const lights = activeLights(actor);
  const tokens = actor.getActiveTokens?.(false, true) ?? [];
  for (const token of tokens) {
    const doc = token.document ?? token;
    const saved = doc.getFlag(ID, "savedLight");
    if (lights.length) {
      // hellstes Licht gewinnt
      const l = lights.reduce((a, b) => (Math.max(b.bright, b.dim) > Math.max(a.bright, a.dim) ? b : a));
      const want = { bright: l.bright, dim: Math.max(l.dim, l.bright), color: l.color || null, alpha: l.alpha ?? 0.5, animation: { type: l.animation || null, speed: 3, intensity: 3 } };
      const cur = doc.light;
      if (cur.bright === want.bright && cur.dim === want.dim && (cur.color?.css ?? cur.color ?? null) === want.color && (cur.animation?.type ?? null) === want.animation.type) continue;
      const upd = { light: want };
      if (!saved) upd[`flags.${ID}.savedLight`] = { bright: cur.bright, dim: cur.dim, color: cur.color?.css ?? cur.color ?? null, alpha: cur.alpha, animation: { type: cur.animation?.type ?? null, speed: cur.animation?.speed ?? 5, intensity: cur.animation?.intensity ?? 5 } };
      await doc.update(upd);
    } else if (saved) {
      await doc.update({ light: saved, [`flags.${ID}.-=savedLight`]: null });
    }
  }
}

const actorOf = (doc) => (doc?.parent?.documentName === "Actor" ? doc.parent : doc?.parent?.parent?.documentName === "Actor" ? doc.parent.parent : doc?.documentName === "Actor" ? doc : null);

export function registerLightHooks() {
  // Umschalt-Aktivitäten
  Hooks.on("dnd5e.postUseActivity", async (activity) => {
    try {
      const item = activity?.item;
      const effId = item?.getFlag(ID, "toggles")?.[activity.id];
      if (!effId) return;
      const eff = item.effects.get(effId);
      if (!eff || !eff.isOwner) return;
      await eff.update({ disabled: !eff.disabled });
      ui.notifications.info(`${eff.name}: ${eff.disabled ? "aus" : "an"}`);
    } catch (e) { console.warn(`${ID} | Umschalten`, e); }
  });
  const sync = (doc) => { const a = actorOf(doc); if (a) setTimeout(() => syncLight(a), 50); };
  for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateItem", "createItem", "deleteItem"]) Hooks.on(h, sync);
  Hooks.on("createToken", (doc) => { if (doc.actor) setTimeout(() => syncLight(doc.actor), 200); });
}
