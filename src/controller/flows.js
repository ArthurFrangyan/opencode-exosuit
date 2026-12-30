// The workflows that run right now and how far they are, for the card in the chat. The OpenCode with the list of turns keeps them.
// A program says it itself, see workflow/progress.js. What ComfyUI does for it comes from our file in ComfyUI.
const GONE = 10000 // ms without a word: its OpenCode was closed

// `job()`: what ComfyUI works on, { id, made, page, word, part, parts, step, steps, moved } or undefined, see engines/comfyui.js
export function flows(job, now = Date.now) {
  const all = new Map() // id -> { name, chat, needs, usual, began, done, total, moved, told, heard }

  function tidy() {
    for (const [id, f] of all) if (now() - f.heard > GONE) all.delete(id)
  }
  const alone = () => [...all.values()].filter((o) => o.needs === "comfyui" && o.began).length === 1
  const waiting = (f) => !f.began || (f.needs === "comfyui" && job()?.word === "waits")
  const ran = (f) => f.began && Math.round((now() - f.began - (f.waited ?? 0)) / 1000)
  // Nobody says which workflow sent a job. It is clear only if one of them uses ComfyUI, and the job is newer and does not come from the page
  function jobOf(f) {
    const j = job()
    if (f.needs !== "comfyui" || !f.began || !j || j.page || !(j.made >= f.began)) return
    return alone() ? j : undefined
  }
  function look(id, f) {
    const mine = jobOf(f)
    const waits = waiting(f)
    if (waits) f.since = now() // for its turn, so nothing can grow
    // Whatever ComfyUI does counts, because the job of this one may be next
    const moved = Math.max(f.moved, f.began ?? 0, f.since ?? 0, f.needs === "comfyui" ? (job()?.moved ?? 0) : 0)
    if (mine?.steps) f.steps = true
    return {
      id, chat: f.chat, name: f.name, state: f.stop ? "stops" : waits ? "waits" : "works", began: f.began, ran: ran(f), usual: f.usual, done: f.done, total: f.total, counted: f.counted, files: f.files ?? 0,
      told: Boolean(f.told || f.steps), esc: Boolean(f.esc), quiet: Math.round((now() - moved) / 1000),
      job: mine && mine.word !== "waits" ? { word: mine.word, part: mine.part, parts: mine.parts, step: mine.step, steps: mine.steps } : undefined,
    }
  }
  return {
    // Every second from the one that runs it. Gives back how it is seen from here
    hear(id, about) {
      tidy()
      const before = all.get(id)
      const f = { ...before, ...about, heard: now() }
      if (before?.began && waiting(f)) f.waited = (before.waited ?? 0) + now() - before.heard
      if (f.done !== before?.done) f.counted = ran(f)
      all.set(id, f)
      return look(id, f)
    },
    end: (id) => void all.delete(id),
    // The person wants it to end. The one that runs it hears it with its next word
    stop(id) {
      if (all.has(id)) all.get(id).stop = true
    },
    // It has ended. Since when are the jobs in ComfyUI its own? 0: it has none. Undefined: nobody can say
    own(id) {
      const f = all.get(id)
      if (f) f.heard = now()
      return f?.needs !== "comfyui" || !f.began ? 0 : alone() ? f.began : undefined
    },
    // { id, chat, name, state: "waits" | "works" | "stops", began, ran, usual, done, total, counted, files, told, esc, quiet, job: { word, part, parts, step, steps } }
    //   began    ms, when its program started, undefined before      usual   seconds it takes most of the time
    //   ran      seconds since then, without waiting for its turn
    //   counted  what `ran` was when `done` last changed. So `done` took this long, and the time since then belongs to the next one
    //   files    finished files. "2 of 4" alone does not mean that something is saved
    //   told     it says how far it is                             quiet   seconds without progress
    //   esc      the person pressed esc in its chat. ComfyUI goes on, so now they may want to stop it too
    //   word     "loads", "draws", "saves" or "works": what ComfyUI does for it. step and steps only while it counts them. part: of the parts that draw
    list: () => (tidy(), [...all].map(([id, f]) => look(id, f))),
  }
}
