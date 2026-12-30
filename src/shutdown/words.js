// What the window of /shutdown says. No numbers of memory: somebody who wants to end everything only has to know what runs, and if it is working.
//   a program   { id, windows, model, working, loading }, see programs.js
const NAMES = { opencode: "OpenCode", llama: "llama.cpp", ollama: "Ollama", comfyui: "ComfyUI", server: "OpenCode in the background" }
const WIDE = 13 // cells for the names

const several = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`)
export const nameOf = (id) => NAMES[id] ?? id
const fits = (texts, room) => texts.find((text) => text.length <= room) ?? texts.at(-1)

// It may be working if it does not answer, so then it is asked for too.
export const busy = (p) => p.working === undefined || p.working > 0 || Boolean(p.loading)

// What a program does, the longest text first.
//   step   while everything is ended: "closing", "closed", "open"
export function says(p, step) {
  if (step) return [{ closing: "closing …", closed: "closed", open: "stays open" }[step]]
  if (p.gone) return ["closed"]
  if (p.working === undefined) return ["not known, it does not answer", "not known"]
  if (p.id === "opencode") {
    const windows = several(p.windows, "window", "windows")
    return p.working ? [`${windows} · ${several(p.working, "is", "are")} answering`, `${windows} · ${p.working} working`] : [windows]
  }
  if (p.id === "comfyui") return p.working > 1 ? [`working · ${p.working - 1} waiting`, "working"] : [p.working ? "working" : "open · not working"] // not only pictures: also video, sound and text
  const does = p.loading ? "loading" : p.working ? "working" : "not working"
  return p.model ? [`${p.model} · ${does}`, does] : [p.loading ? "loads a model" : "no model loaded"]
}
export const line = (p, width, step) => `  ${nameOf(p.id).padEnd(WIDE)}${fits(says(p, step), width - WIDE - 2)}`

// The choices. "Go back" is always the first one, and the pointer begins there. If something begins to work meanwhile, the second one turns into the careful one.
//   does   the word beside enter        note   what it means
export function choices(list, width) {
  const working = list.some((p) => !p.gone && busy(p))
  const kept = "Your chats are kept."
  const all = [
    { id: "back", texts: ["Go back"], does: "Go back", note: kept },
    ...(working
      ? [
          { id: "wait", texts: ["Wait until they are done, then end everything", "Wait, then end everything"], does: "Wait", note: `New questions are not taken meanwhile. ${kept}` },
          { id: "now", texts: ["Stop them and end everything now", "Stop and end everything"], does: "End now", note: `An answer that is being written ends where it is. ${kept}` },
        ]
      : [{ id: "now", texts: ["End everything"], does: "End", note: kept }]),
  ]
  return all.map((one) => ({ ...one, text: fits(one.texts, width - 2) }))
}

// The last words. They stand in the terminal, because all windows are closed then.
//   results   [{ id, windows, closed, why }]
export function result(results) {
  const called = (p) => (p.id === "opencode" && p.windows ? several(p.windows, "OpenCode window", "OpenCode windows") : nameOf(p.id))
  const ended = results.filter((p) => p.closed).map(called)
  const open = results.filter((p) => !p.closed).map((p) => `${called(p)}${p.why ? `, because ${p.why}` : ""}`)
  return [...(ended.length ? [`Ended:       ${ended.join(", ")}`] : []), ...open.map((text, i) => `${i ? "             " : "Still open:  "}${text}`)].join("\n")
}
