// How adding a model looks, on the right side of /models. Only text, what the keys do stands in add.js.
import { wrap } from "./details.js"
import { cut, gigabytes } from "./list.js"
import { parted } from "./names.js"

export const LOCAL = "local"
export const ONLINE = "online"
const REST = 2e9 // bytes that should stay free on the drive
const SMALL = 40 // with fewer cells there is no column for the card, the sentence below says it
const SAY = 4 // lines for the explanation
const FITS = { all: "fits", part: "partly", big: "too big", "no card": "no card" }

const empty = { text: "", tone: "quiet" }
const strong = (text, width) => parted(text, width).map((line) => ({ text: line, tone: "strong" })) // a title can have a long name in it, so it can have more lines
const quiet = (text, width) => ({ text: cut(text, width), tone: "quiet" })
const address = (text, width) => parted(text, width).map((line) => ({ text: line, tone: "quiet" }))
const say = (text, width) => wrap(text, width).map((line) => ({ text: line, tone: "text" }))
const line = (key, text, at, width) => ({ key, tone: "text", text: cut(`${key === at ? "┃" : " "}  ${text}`, width) })
// In a low window the empty lines go first, then the last sentences.
function fitting(lines, height) {
  if (lines.length <= height) return lines
  const close = lines.filter((l) => l !== empty)
  const seen = close.slice(0, height)
  const last = seen.at(-1)
  if (close.length > height && last?.tone === "text" && !last.key) seen[height - 1] = { ...last, text: `${last.text.slice(0, last.text.lastIndexOf(" ")).trimEnd()} …` }
  return seen
}
// The part of a long list with the marked line in it. The explanation keeps its place below, whatever is marked.
function part(rows, at, room) {
  const first = Math.max(0, Math.min(rows.length - room, rows.findIndex((r) => r.key === at) - Math.floor(room / 2)))
  return rows.slice(first, first + room)
}

export const sentence = (is, memory) =>
  ({
    all: `Should fit on your graphics card (${memory} GB).`,
    part: `Only a part should fit on your graphics card (${memory} GB), so it is slower.`,
    big: "Too big for this PC.",
    "no card": "Runs without a graphics card, so it is slower.",
  })[is] ?? ""

export function whatLines({ at, services }, { width, height }) {
  const about = {
    [LOCAL]: "Free and private. It is downloaded once, that is a few GB.",
    [ONLINE]: services ? "Opens OpenCode's window for services. What you write is sent there." : "Online models are switched off. /online switches them on.",
  }
  return fitting([...strong("Add a model", width), empty, line(LOCAL, "Local    runs on this PC", at, width), line(ONLINE, "Online   a service on the internet", at, width), empty, ...say(about[at], width)], height)
}

const many = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

// Below the search field.
//   list    { id, name, page, is, downloads, about }
//   state   "tried" before something is typed, "searching", "found", or why it does not work
//   more    there are more of them, these are only the most downloaded ones
export function findLines({ list, at, state, more, memory }, { width, height }) {
  const small = width < SMALL
  const name = width - 3 - (small ? 0 : 11)
  const place = list.findIndex((m) => m.id === at) + 1
  const head = state === "searching" ? "Searching …" : state === "tried" ? "Tried with this plugin" : state !== "found" ? "" : list.length ? `${more ? `The ${list.length} most downloaded` : `Found ${list.length}`}${place ? `, this is ${place}` : ""}` : "Nothing found"
  const rows = list.flatMap((m) => parted(m.name, name).map((text, i) => line(m.id, `${text.padEnd(name)}${small || i ? "" : `  ${FITS[m.is] ?? ""}`}`.trimEnd(), at, width)))
  const now = list[place - 1]
  const about = now
    ? [[now.downloads !== undefined && `${many(now.downloads)} downloads.`, sentence(now.is, memory), now.about].filter(Boolean).join(" ")]
    : [state === "tried" ? "You have all models that were tried with this plugin. Type a name to find others." : state === "found" ? "Fewer or other words often help. An exact name from ollama.com works too, for example qwen3.5:4b." : state === "searching" ? "" : state]
  const room = Math.max(1, height - 2 - SAY)
  return [
    quiet(small ? head : `${head.padEnd(name + 5)}${list.length ? "Your card" : ""}`.trimEnd(), width),
    ...(rows.length ? part(rows, at, room) : []),
    empty,
    ...[...(now ? address(now.page, width) : []), ...about.flatMap((text) => say(text, width))].slice(0, SAY),
  ].slice(0, height)
}

const SIZE = (id) =>
  /^(ud-)?i?q[12]/i.test(id) ? "Very small. It makes clearly more mistakes."
  : /q3/i.test(id) ? "Smaller and faster, but it makes more mistakes."
  : /q4/i.test(id) ? "The usual one: small, and hardly worse than the big ones."
  : /q[56]/i.test(id) ? "A little more exact, and a little slower."
  : /q8/i.test(id) ? "Almost as exact as the original, and twice as big as the usual one."
  : "The original. Only for very big cards."

// The same model in several sizes. `list` is undefined while they are looked up.
export function sizeLines({ name, page, list, mark, at, memory, error }, { width, height }) {
  const top = [...strong(name, width), ...address(page, width), empty]
  if (error) return fitting([...top, ...say(error, width)], height)
  if (!list) return fitting([...top, quiet("Looking up its sizes …", width)], height)
  const small = width < SMALL
  const row = (id, size, card) => `${id.padEnd(14)}${size.padEnd(small ? 0 : 10)}${small ? "" : card}`.trimEnd()
  const now = list.find((s) => s.id === at)
  return fitting([...top, quiet(`   ${row("Which size?", "Size", "Your card")}`, width), ...list.map((s) => line(s.id, row(s.id === mark ? `${s.id} ★` : s.id, gigabytes(s.bytes), FITS[s.is] ?? ""), at, width)), empty, ...say([SIZE(at), now && sentence(now.is, memory)].filter(Boolean).join(" "), width)], height)
}

const HEAD = 10
const field = (name, value, width) => {
  const room = width - HEAD
  const parts = value.length <= room || value.includes(" ") ? wrap(value, room) : value.match(new RegExp(`.{1,${room}}`, "g"))
  return parts.map((text, i) => ({ text: `${(i ? "" : name).padEnd(HEAD)}${text}`, tone: "text" }))
}
// The end of a folder says more than its middle.
const folder = (text, room) => (text.length <= room ? text : `${text.slice(0, 3)}…${text.slice(-(room - 4))}`)

export const enough = ({ bytes, free }) => free === undefined || bytes === undefined || free - bytes >= REST

//   one   what is known before the download. `error`: it cannot be downloaded
export function beforeLines({ name, page, bytes, weight = bytes, licence, folder: where, free, is, memory, about, error, elsewhere }, { width, height }) {
  if (error) return fitting([...strong(`Download ${name}?`, width), empty, ...say(error, width)], height)
  if (bytes === undefined) return fitting([...strong(`Download ${name}?`, width), empty, quiet("Looking it up …", width)], height)
  const lines = [
    ...strong(`Download ${name}?`, width),
    empty,
    ...field("Size", `${gigabytes(bytes)}${bytes - weight > 5e7 ? `, ${gigabytes(bytes - weight)} of it for pictures` : ""}`, width),
    ...field("Licence", licence === undefined ? "…" : (licence ?? "not named, look at its page"), width),
    ...field("From", page, width),
    ...field("Goes to", elsewhere ? "the PC where Ollama runs" : folder(where ?? "Ollama's folder", width - HEAD), width),
    ...(free === undefined ? [] : field("Free", `${Math.floor(free / 1024 ** 3)} GB`, width)),
    empty,
  ]
  if (!enough({ bytes, free })) return fitting([...lines, ...say("Not enough room. 2 GB should stay free on the drive.", width)], height)
  return fitting([...lines, ...say([sentence(is, memory), about].filter(Boolean).join(" ") || "Nobody knows if it fits on your graphics card.", width), empty, ...say("Keep OpenCode open until it is done. If it stops, the next try goes on from there.", width)], height)
}

// While it is downloaded, and if it stopped.
export function busyLines({ name, percent, failed }, { width, height }) {
  const cells = Math.max(10, Math.min(30, width - 8))
  const done = Math.round((cells * (percent ?? 0)) / 100)
  if (failed) return fitting([...strong(name, width), empty, ...say(`The download stopped: ${failed}.`, width), empty, ...say("What is there already stays, so the next try goes on from there.", width)], height)
  return fitting([...strong(name, width), empty, { text: `${"━".repeat(done)}${"─".repeat(cells - done)}  ${percent} %`, tone: "text" }, empty, ...say("It is being downloaded. You can go on working, only keep OpenCode open.", width)], height)
}
