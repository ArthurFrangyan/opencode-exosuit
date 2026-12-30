// The questions to a local model that wait, for the card in the chat, see src/notices/room.js. The OpenCode with the list of turns keeps them.
// What belongs together is one card: the question of the person and the one for the title of the chat wait at the same time. A title alone is not shown, nobody waits for it.
const GONE = 10000 // ms without a word: its OpenCode was closed
const SOON = 2000 // ms. When the graphics card changes hands it takes a moment, nobody has to read about that
const AWAY = 5000 // ms: a window that did not look for so long was closed
const FIRST = ["primary", "compaction", "generate", "title"] // which one of them is seen

export function asks(now = Date.now) {
  const all = new Map() // order -> { id, chat, kind, model, since, heard, state, why, short, said }
  const over = new Map() // order -> when it ended. A word that was still on its way does not bring it back
  const taken = new Map() // id -> { window, at }: only this window opens the options by itself

  function tidy() {
    for (const [order, a] of all) if (now() - a.heard > GONE) all.delete(order)
    for (const [order, at] of over) if (now() - at > GONE) over.delete(order)
    for (const [id, t] of taken) if (now() - t.at > AWAY) taken.delete(id)
  }
  const together = (id) => [...all.values()].filter((a) => a.id === id)

  return {
    // It still waits, or its model is loaded. `about`: { chat, kind, model, state, why, short: { need, vram } }. Gives back what the person chose for it since the last word.
    hear(order, { chat, kind, model, state = "waits", why, short }) {
      tidy()
      if (over.has(order)) return
      const before = all.get(order)
      const id = before?.id ?? [...all.values()].find((a) => a.chat === chat && a.model === model)?.id ?? order
      all.set(order, { id, chat, kind, model, state, why, short, since: before?.since ?? now(), heard: now() })
      return before?.said
    },
    end(order) {
      if (all.delete(order)) over.set(order, now())
    },
    clear() {
      all.clear()
    },
    // "start" or "back", for everything on this card
    choose: (id, what) => together(id).forEach((a) => (a.said = what)),
    // May this window open the options by itself? One window for each card, as long as it is open.
    take(id, window) {
      tidy()
      if (!taken.has(id)) taken.set(id, { window, at: now() })
      return taken.get(id).window === window
    },
    short: () => (tidy(), [...all.values()].some((a) => a.short && a.state === "waits")),
    // One for each card, with its order: { order, id, chat, model, state, why, short }. `window` has looked.
    list(window) {
      for (const t of taken.values()) if (t.window === window) t.at = now()
      tidy()
      const cards = new Map()
      for (const [order, a] of all) {
        const seen = cards.get(a.id)
        if (!seen || FIRST.indexOf(a.kind) < FIRST.indexOf(seen.kind)) cards.set(a.id, { order, ...a, since: Math.min(a.since, seen?.since ?? Infinity) })
      }
      return [...cards.values()].filter((a) => a.kind !== "title" && (a.short || a.state === "loads" || now() - a.since >= SOON))
    },
  }
}
