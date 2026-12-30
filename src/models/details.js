// What a model is, as lines of text: the two lines on top of the right side of /models, what has to be said about it, and the table of what works. What can be changed stands in pages.js.
//   { text, tone }          tone: strong, text, quiet or head
//   { text, key }           a line that can be corrected
import { abilities, ABILITIES, tools, WORKS } from "./abilities.js"
import { billions, cut, gigabytes } from "./list.js"
import { parted } from "./names.js"

const TABLE = 42 // cells for the whole table, beside the mark of the active line
const SHORT = 32 // the least it needs, for three signs side by side
const COLUMNS = [15, 8, 10, 9]
const columns = (width) => (name, trained, installed, works) => (width < TABLE ? [name, works] : [name, trained, installed, works]).map((t = "", i) => t.padEnd(COLUMNS[i])).join("").trimEnd()
const yes = (value) => (value === undefined ? "unknown" : value ? "yes" : "no")
const k = (tokens) => (tokens >= 1e6 ? `${Number((tokens / 1e6).toFixed(1))}M` : `${Math.round(tokens / (tokens % 1000 ? 1024 : 1000))}k`) // services count in 1000, Ollama in 1024
const join = (parts) => parts.filter(Boolean).join(" · ")

export function wrap(text, width) {
  const lines = [""]
  for (const word of text.split(" ")) {
    if (lines.at(-1) && `${lines.at(-1)} ${word}`.length > width) lines.push("")
    lines[lines.length - 1] = lines.at(-1) ? `${lines.at(-1)} ${word}` : cut(word, width)
  }
  return lines
}
// How many lines the longest of these texts needs. A window keeps this room, so that it does not grow and shrink.
export const tallest = (texts, width) => Math.max(1, ...texts.map((text) => [text].flat().reduce((sum, t) => sum + wrap(t, width).length, 0)))

// The same texts in parts that fit into so many lines. A text is never torn, so one that is longer stands alone.
export function split(texts, width, height) {
  const parts = []
  let left = 0
  for (const text of texts) {
    const lines = wrap(text, width).length
    if (lines > left) parts.push([]), (left = height)
    parts.at(-1).push(text)
    left -= lines
  }
  return parts
}

// What somebody has to know before using the model. Most of them have nothing here.
// Ollama has a small entry for each context size. If it is gone, or smaller than OpenCode believes, enter in /models makes it again. In llama.cpp a chat may grow, so there a larger number is right
export const torn = (r) => r.ollama && r.at !== "online" && Boolean(r.gone ? r.entry : r.f?.context < r.context)

export function warnings({ model: r, twin }) {
  if (r.at === "online") return [r.f?.online ? "Ollama passes this one on to its own online service. What you write is sent there." : `What you write is sent to ${r.by}.`]
  if (r.gone) return [r.entry ? `Its entry "${r.entry}" is missing in Ollama. Enter makes it again.` : "It was deleted or has another name now. Choose another one, or download it again."]
  return [
    r.at === "unknown" && `The address of ${r.by} is on this PC, but it may send your text on.`,
    r.asleep && "Ollama is not running.",
    torn(r) && `Ollama only gives it ${k(r.f.context)} and forgets the beginning of longer chats. Enter repairs it.`,
    twin && `The same file as "${twin}".`,
  ].filter(Boolean)
}

export const price = (p) => (!p ? "" : p.input || p.output ? `$${p.input} in, $${p.output} out` : "free")
const works = (value) => (value ? WORKS[value] : "not tried")

// One line for each ability, the same ones in the same order for every model. For a model that is not in Ollama nobody can look inside,
// there only counts what OpenCode says about it.
const TOLD = { pictures: (c) => c.input?.includes("image"), sound: (c) => c.input?.includes("audio"), video: (c) => c.input?.includes("video"), tools: (c) => c.tools, draw: (c) => c.output?.includes("image") }
function ability(r, key, cells) {
  const { name } = ABILITIES[key]
  if (!r.inside) {
    const said = yes(r.told && TOLD[key] ? Boolean(TOLD[key](r.told)) : undefined)
    return { text: cells(name, said, "", cells.short ? said : ""), tone: "text" }
  }
  const a = r.can.find((a) => a.key === key)
  if (!a?.made) return { text: cells(name, yes(a?.made), "", cells.short ? yes(a?.made) : ""), tone: "text" }
  return { text: cells(name, "yes", yes(a.installed), works(a.works)), tone: "text", key }
}
const tool = (r, cells) => (t) => ({ text: cells.short ? cells(t.name, "", "", works(t.works)) : `${t.name.padEnd(COLUMNS[0])}${t.need.padEnd(COLUMNS[1] + COLUMNS[2])}${works(t.works)}`, tone: "text", ...(r.inside && { key: t.key }) }) // only our own models have a file

// All abilities and tools of one model, for the page where they can be corrected.
export function table(r, width) {
  const cells = Object.assign(columns(width), { short: width < TABLE })
  return [
    { text: cells("Abilities", "trained", "installed", "works"), tone: "head" },
    ...Object.keys(ABILITIES).map((key) => ability(r, key, cells)),
    { text: cells("Tools", "", "", "works"), tone: "head" },
    ...tools(r.card, r.f?.has).map(tool(r, cells)),
  ]
}
// The same table with corrections that are not saved yet: { pictures: "good" }. null takes a correction away again.
export function tableOf(r, corrected, width) {
  const tried = { ...r.card?.tried, ...Object.fromEntries(Object.entries(corrected).map(([key, is]) => [key, is ? { works: is } : r.card?.others?.[key]])) }
  const card = { ...r.card, tried }
  return table({ ...r, card, can: abilities(card, r.f?.has) }, width)
}

// Its name, how big it is, and where it is from. A long name needs two lines.
// With llama.cpp the part for pictures is a file of its own. Ollama counts it in, so it is counted in here too.
export function head({ model: r, name }, width, from = true) {
  const facts = r.at === "online" ? [price(r.price), r.context && `${k(r.context)} context`] : [billions(r.f?.params), gigabytes(r.f && r.f.bytes + (r.f.eyes ?? 0)), from && r.f && (r.written.by ? `from ${r.written.by}` : "origin not known")]
  return [...parted(name, width).map((text) => ({ text, tone: "strong" })), { text: cut(join(facts), width), tone: "text" }]
}

// How the window is divided. With less room first the third column goes, then the names take more lines.
// In a small window the list stands alone, with one line that can be changed below it.
const GAP = 3
const NAME = 36 // a longer name takes a second line. So one very long name does not push the packing away from all the short ones
const LEAST = 28 // the same with little room
const ROOMY = 42 // the third column only comes if the right side keeps this much, the table of what works needs it
const STAR = 3 // cells between the name and the packing: ● for changes that are not saved, then the * of the favorites
export const TALL = 21 // lines that show all that matters, see right.js
//   froms   who packed them, if that gets a column of its own
export function plan({ width, height, names, places, froms = [] }) {
  const most = (texts) => Math.max(0, ...texts.map((t) => t.length))
  const [side, from] = [most(places), most(froms)]
  const longest = Math.min(NAME, most(names))
  const behind = (from) => STAR + side + (from && 2 + from)
  const room = (from) => Math.min(longest, width - (from ? ROOMY : SHORT) - GAP - 3 - behind(from))
  const found = from && room(from) === longest ? from : 0
  const all = { height, side }
  if (room(found) >= Math.min(longest, LEAST)) {
    const list = 3 + room(found) + behind(found)
    return { list: { ...all, width: list, name: room(found), from: found }, right: { width: width - list - GAP, height } }
  }
  return { alone: true, list: { ...all, width, name: Math.max(1, Math.min(longest, width - 3 - STAR - side)), from: 0 }, right: { width, height } }
}
