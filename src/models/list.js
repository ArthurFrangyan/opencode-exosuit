// The list of models: the name, how it is packed or that it is online, and who packed it, nothing else. All the rest stands on the right side, see right.js.
// The groups: the last used ones, then one for each program or service. A model stands only in one of them.
import { say } from "../engines/llama-sizes.js"
import { abilities } from "./abilities.js"
import { full } from "./facts.js"
import { LLAMA, titleOf } from "./llama.js"
import { parted, words } from "./names.js"
import { bars, fits, oneBar } from "../ui/keys.js"
import { homeOf } from "./runs.js"
import { AWAY, PLACE, place, RUNNERS } from "./where.js"

export const cut = (text, most) => (text.length > most ? `${text.slice(0, Math.max(0, most - 1)).trimEnd()}…`.slice(0, Math.max(0, most)) : text)
const key = (does, key, ...on) => ({ does, key, off: on.length > 0 && !on[0] })

// The keys of /models. Each one always means the same. One that does nothing at the moment leaves its place empty.
//   star              the key of the favorites, OpenCode knows which one
//   enter             its word: Use, Open, Create ...  Undefined: it does nothing. A short word gets more room behind it, so the next key never moves
//   save, all         what is seen waits to be saved, something else does. The window hears a click on them, see frame.tsx
//   option, change, favorite   if these work now
//   turned            "original": the original of this option can be shown. "mine": it is shown, and the own change can come back
//   fresh             what is seen can be saved as a variant of its own
//   adding, moves, delete   while a model is being added, see add.js
const LONGEST = "Measure".length
// The first line moves around and always looks the same. The second one is what can be done with what is seen: use it, save it, save it as a new one, look at the original
const KEYS = ({ enter, change, save, all, option, favorite, turned, fresh, adding, moves, delete: del }, star) =>
  adding
    ? [[key("Line", "↑/↓", moves)], [key(enter ?? "Choose", "enter", enter), ...(del ? [key(del, "del")] : [])]]
    : [[key("Model", "tab"), key("Option", "↑/↓", option), key("Change", "←/→", change), key("Favorite", star, favorite)], [key(enter ?? "Use", "enter".padEnd(LONGEST + 5 - (enter ?? "Use").length), enter), { ...key("Save", "ctrl+s", save), id: "save" }, key("Save as new", "ctrl+n", fresh), key(turned === "mine" ? "Changed" : "Original", "ctrl+r", turned), { ...key("Save all", "ctrl+l", all), id: "all" }]] // the last one is seldom there and would leave a hole
const FULLEST = { enter: "Open", change: true, option: true, save: true, all: true, favorite: true, turned: "original", fresh: true }
export function keysAt({ width, star, esc, ...state }) {
  const [top] = KEYS(FULLEST, star)
  const tight = !fits(top, [key("Back", "esc")], width) // then the favorite goes to the end, which saves a whole line
  const keys = (what) => {
    const [first, second] = KEYS(what, star)
    return tight && !what.adding ? [first.slice(0, -1), [...second, first.at(-1)]] : [first, second]
  }
  if (oneBar(keys(FULLEST).flat(), width)) return oneBar(keys(state).flat(), width, esc)
  return bars(...keys(state), width, bars(...keys(FULLEST), width).length, esc)
}
export const same = (a) => (b) => a?.providerID === b?.providerID && a?.modelID === b?.modelID
const byName = (a, b) => a.name.localeCompare(b.name, "en", { numeric: true })

export const billions = (n) => (n ? `${n >= 1e10 ? Math.round(n / 1e9) : (n / 1e9).toFixed(1)}B` : "")
// Below 1 GB in MB, as everywhere a person sees a size
// Counted like Windows does it, and like the memory in the same window. Nobody needs the decimals of a whole drive
const GB = 1024 ** 3
export const gigabytes = (bytes) => (!bytes ? "" : bytes >= 1000 * GB ? `${(bytes / 1024 / GB).toFixed(1)} TB` : bytes >= 100 * GB ? `${Math.round(bytes / GB)} GB` : say(bytes))

// What is known about one model, in one place. `facts` is null when Ollama does not answer.
function one(m, provider, { facts, llama, cards, titles, coming }) {
  const ollama = m.providerID === "ollama"
  const file = m.providerID === LLAMA ? llama?.[m.id] : undefined // llama.cpp: what its file says
  const soon = ollama && Boolean(coming?.(m.id))
  const f = ollama ? (facts?.[full(m.modelID ?? m.id)] ?? (soon && facts?.[full(m.id)] ? { ...facts[full(m.id)], context: undefined } : undefined)) : file?.missing ? undefined : file
  const at = f?.online ? "online" : place(provider)
  const card = ollama || f ? cards?.[m.id] : undefined
  const by = RUNNERS[m.providerID] ?? provider?.name ?? m.providerID
  const title = (at !== "online" && (file ? titleOf(file) : ollama && titles?.[m.id])) || { name: at === "online" ? m.name.replace(AWAY, "") : m.name, by }
  return {
    value: { providerID: m.providerID, modelID: m.id },
    id: m.id,
    name: title.name,
    written: title,
    at,
    by,
    ollama,
    f,
    inside: at !== "online" && (ollama || Boolean(f)), // the model is here, so its file says what it can do
    card,
    can: at !== "online" && (ollama || f) ? abilities(card, f?.has) : [],
    told: m.capabilities, // what OpenCode believes. Good for services, a guess for Ollama
    asleep: ollama && facts === null,
    gone: ollama ? Boolean(facts) && !f && !soon : m.providerID === LLAMA && Boolean(llama) && !f,
    entry: ollama && facts?.[full(m.id)] ? m.modelID : undefined, // only the small entry for its context size can be missing
    context: m.limit?.context,
    price: m.cost?.[0],
  }
}

// Words that find a model although they are not in its name: "pictures", "stories", "permissive", "online", "fast" ...
const hints = (r) => {
  const can = r.can.filter((a) => a.made && a.works !== "no").map((a) => a.name)
  const told = r.can.length ? [] : [r.told?.input?.includes("image") && "pictures", r.told?.tools && "tools"]
  return [...words(r.id), r.id, r.written.packing, r.written.by, PLACE[r.at], r.by, ...can, ...told, r.f?.permissive && "permissive", r.card?.for, r.card?.maker].filter(Boolean).join(" ").toLowerCase()
}

const RECENT = 5
//   models, providers   as OpenCode gives them        favorites   { providerID, modelID }. They have a mark, and stand first in their group
//   recent              the model in use, then the others in the order they were last used. So one step and enter is the model from before, like alt+tab
//   first               the favorites when the window was opened: a new one gets its mark at once, but its place only the next time
//   facts               by name of the model          cards               the files about the models, by name
//   titles              the full names of those in Ollama, see title.js        coming(id)   its entry in Ollama is just being made, so it is not missing
//   pairs, on           the models that are there twice, and which program runs them, see runs.js. Each one is shown once
export function rows({ models, providers, favorites, first = favorites, recent, pairs = {}, on = {}, ...known }) {
  const there = (v) => models.some((m) => same(v)({ providerID: m.providerID, modelID: m.id }))
  const shown = (v) => (there(homeOf(pairs, on, v)) ? homeOf(pairs, on, v) : v) // OpenCode does not know it yet: then the other one stays
  ;[favorites, first, recent] = [favorites, first, recent].map((list) => list.map(shown))
  const used = same(recent[0])
  // Only a size of another model. Asked by its own name: a model with a saved context uses such an entry itself, and has to stay. The one in use is always seen.
  const size = (r) => r.ollama && known.facts?.[full(r.id)]?.sizeOf
  const all = models.filter((m) => same(shown({ providerID: m.providerID, modelID: m.id }))({ providerID: m.providerID, modelID: m.id })).map((m) => one(m, providers.find((p) => p.id === m.providerID), known)).filter((r) => !size(r) || used(r.value))
  const last = [...new Set(recent.flatMap((v) => all.filter((r) => same(v)(r.value) && !r.gone)))].slice(0, RECENT)
  const loved = (r) => first.some(same(r.value))
  const others = all.filter((r) => !last.includes(r)).toSorted((a, b) => (a.at === "online") - (b.at === "online") || a.by.localeCompare(b.by) || a.gone - b.gone || loved(b) - loved(a) || byName(a, b))
  const show = (group) => (r) => ({
    name: r.name,
    value: r.value,
    group: group ?? `${r.by}${r.asleep ? " (not running)" : ""}`,
    star: favorites.some(same(r.value)),
    place: r.gone ? "Missing" : r.written.packing || PLACE[r.at], // a packing also says that it is on this PC
    from: r.written.by,
    hints: hints(r),
    twin: all.find((o) => o !== r && r.f?.file && o.f?.file === r.f.file)?.name,
    model: r,
  })
  return [...last.map(show("Recent")), ...others.map(show())]
}

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")
// Every typed word has to fit. First the model that is called exactly like this, then the names that begin with it, then the names that have it, then the other words, then "q35" for qwen3.5.
const loosely = (word, text) => {
  let at = -1
  return [...word].every((c) => (at = text.indexOf(c, at + 1)) >= 0)
}
export function find(list, query) {
  const typed = query.toLowerCase().split(/[\s-]+/).filter(Boolean)
  if (!typed.length) return list
  const whole = plain(query)
  const rank = (o) => {
    if ([o.name, words(o.model.id).join("")].some((text) => plain(text) === whole)) return -1
    const name = o.name.toLowerCase()
    return Math.max(...typed.map((w, i) => (!i && name.startsWith(w) ? 0 : name.includes(w) ? 1 : o.hints.includes(w) ? 2 : loosely(w, plain(name)) ? 3 : 9)))
  }
  const ranked = list.map((o) => [rank(o), o]).filter(([n]) => n < 9)
  const best = ranked.some(([n]) => n < 3) ? 3 : 9 // loose ones only if nothing else fits
  return ranked.filter(([n]) => n < best).toSorted(([a], [b]) => a - b).map(([, o]) => o)
}

// The lines on the screen: a title above each group, an empty line between them. A search has no groups, the best one stands first.
export const lined = (list, grouped) => list.flatMap((o, i) => (!grouped || o.group === list[i - 1]?.group ? [{ row: o }] : [...(i ? [{}] : []), { title: o.group }, { row: o }]))

// A model with a long name has more than one line. All of them are there all the time, so nothing jumps.
export const spread = (lines, width) => lines.flatMap((l) => (l.row ? parted(l.row.name, width).map((text, part) => ({ row: l.row, text, part })) : [l]))

// Which line stands at the top, so that line `at` can be seen. It only moves if it has to.
export function top(before, at, height, count) {
  const least = at <= 1 ? 0 : at // the first model takes its title along
  return Math.max(0, Math.min(least, Math.max(before, at - height + 1), Math.max(0, count - height)))
}
