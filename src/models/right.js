// The right side of /models, as lines of text. From top to bottom: which model it is, what it can use in the chat, the lines that can be changed
// (first the variant with what belongs to it, then what counts for the whole model), and a few words about the line that is in use. The switch ‹ › stands around the value that left and right change, always only one.
//   { text, parts, tone, key }   parts: the same text in pieces, { text, quiet, by }. A click on a piece with `by` goes one step that way
//   { key, field, start }        a line for typing: `start` stands before the field        { act }   a click on it does something, it has a key of its own
import { ABILITIES, TOOLS, USES } from "./abilities.js"
import { head, wrap } from "./details.js"
import { cut } from "./list.js"
import { parted } from "./names.js"
import { NEVER } from "./originals.js"
import { differs, stepsOf } from "./pages.js"

const WIDE = 40 // cells. With fewer the names stand closer to the values
const NAMES = 14 // cells for the names on the first page. What belongs to the variant stands two cells further in
export const EXPLAIN = "ctrl+y"
const LINES = 10 // the most lines on the first page. As many for every model, so nothing moves
const empty = () => ({ text: "", tone: "quiet" }) // a new one for each line, because the window tells its lines apart by the object
const joined = (parts, more) => ({ tone: "text", ...more, parts, text: parts.map((p) => p.text).join("") })

// Three signs side by side, always the same ones at the same place. ✓ it can use this now, – it can not or it is switched off, ? nobody knows
const COLUMNS = [11, 10, 8]
const sign = (is) => (is === undefined ? "?" : is ? "✓" : "–")
export function signs(uses, width) {
  const gap = Math.max(1, Math.min(3, Math.floor((width - 29) / 2)))
  return [0, 3, 6].map((from) =>
    uses ? joined(USES.slice(from, from + 3).map((key, i) => ({ text: `${sign(uses[key])} ${(TOOLS[key] ?? ABILITIES[key]).name}`.padEnd(COLUMNS[i] + (i < 2 ? gap : 0)), quiet: !uses[key] }))) : empty(),
  )
}

// It is no option: it belongs to the name above it, and its key works everywhere.
const explained = (row, width) =>
  row.model.gone ? empty() : joined([{ text: cut("Explain: copy a question", width - EXPLAIN.length - 1).padEnd(width - EXPLAIN.length) }, { text: EXPLAIN, quiet: true }], { act: "explain" })

// One line that can be changed: its name, its value with or without the switch, and the original if somebody changed it. first: the original values, see originals.js
export function written(line, { at, first, now, typed, writing, width, grouped }, names) {
  const active = line.key !== undefined && line.key === at
  const start = `${active ? "┃" : " "} ${`${grouped && line.scope === "variant" ? "  " : ""}${line.name ?? ""}`.padEnd(names)}`
  const field = line.field ?? (writing ? line.writes : undefined)
  if (line.fixed !== undefined) return { text: cut(`${start}  ${line.fixed}`, width), tone: "quiet" }
  if (line.text !== undefined) return { ...line, text: cut(`${active ? "┃" : " "} ${line.text}`, width) } // already written: the table of what works
  const steps = line.steps && active ? stepsOf(line, now) : []
  const spot = steps.indexOf(line.get(now))
  const [less, more] = line.around ? [active, active] : [spot > 0, spot >= 0 && spot < steps.length - 1] // no arrow where there is nothing more
  if (active && field) return { key: line.key, field, start: `${start}${less ? "‹ " : "  "}`, tone: "text", text: start }
  const value = active && typed ? `${typed}_` : (line.long ?? line.show)(line.get(now))
  const wordy = line.opens || line.field || line.writes // too long to stand beside it
  const other = Boolean(line.key) && differs(line, first, now)
  const twice = other && !wordy && line.show(line.get(first)) === line.show(line.get(now)) // "off, original off" says nothing
  const old = other && !twice ? [wordy ? "" : `${NEVER.includes(line.key) ? "was" : "original"} ${line.show(line.get(first))}`, "changed", "*"].filter(Boolean) : []
  const ends = line.steps || line.around ? 2 : 0 // cells for the arrow behind the value
  const room = width - start.length - 2 - ends
  const texts = line.texts?.(line.get(now)) ?? [value || line.hint || ""]
  const shown = cut(texts.find((text) => text.length <= room) ?? texts.at(-1), room)
  // At the end of the line, always at the same place: which one of how many, and a key of its own. With less room the key goes, for all values of the line at once
  const [many, hot] = [line.count ?? "", line.hot ?? ""]
  const all = [many, hot].filter(Boolean).join("  ")
  const end = [Math.max(shown.length, line.widest ?? 0) + 2 + all.length <= room && all, shown.length + 1 + many.length <= room && many].find(Boolean) || ""
  const after = line.after && shown.length + 2 + line.after.length <= room - (end && end.length + 2) ? `  ${line.after}` : "" // always there, whatever the value is
  const said = old.find((text) => shown.length + after.length + 3 + text.length <= room - (end && end.length + 2))
  const parts = [{ text: start }, { text: less ? "‹ " : "  ", quiet: true, by: less ? -1 : undefined }, { text: shown, quiet: !value && Boolean(line.hint) }, { text: more ? " ›" : " ".repeat(ends), quiet: true, by: more ? 1 : undefined }]
  if (after) parts.push({ text: after, quiet: true })
  if (said) parts.push({ text: ` ${said === "*" ? "" : " "}${said}`, quiet: true })
  const used = parts.reduce((sum, p) => sum + p.text.length, 0)
  return joined(end ? [...parts, { text: end.padStart(width - used), quiet: true }] : parts, { key: line.key })
}

// Words for `many` lines. What does not fit is cut, and that can be seen. `also`: one more sentence, only if there is room for all of it.
function told(say, also, width, many) {
  const both = [say, also].filter(Boolean).join(" ")
  const text = wrap(both, width).length > many ? say : both
  const lines = text ? wrap(text, width) : []
  const seen = lines.length > many && many > 0 ? [...lines.slice(0, many - 1), `${wrap(lines[many - 1], width - 2)[0]} …`] : lines
  return Array.from({ length: many }, (_, i) => ({ text: seen[i] ?? "", tone: "quiet" }))
}
// The lines around the active one, if there is no room for all. The next one is always seen, and also those set further in that follow: they belong together.
function around(items, at, room) {
  const spot = items.findIndex((l) => l.key !== undefined && l.key === at)
  const next = items.findIndex((l, i) => i > spot && !l.name?.startsWith("  "))
  const end = Math.max(spot + 1, (next < 0 ? items.length : next) - 1)
  const first = Math.max(0, Math.min(items.length - room, Math.min(end, spot + room - 1) - room + 1))
  return items.slice(first, first + room)
}
// What gets a place on the first page, the most important first. It only depends on the height, never on the model.
const ORDER = [["say", 1], ["facts", 1], ["signs", 3], ["say", 1], ["explain", 1], ["end", 1], ["b", 1], ["a", 1], ["say", 1]] // a, b, end: the empty lines between them
const most = (height) => (height < LINES + 7 ? LINES - 1 : LINES) // in a low window the second line of the words counts more
function places(height) {
  const got = { say: 0, facts: 0, explain: 0, signs: 0, a: 0, b: 0, end: 0 }
  let left = height - 1 - most(height)
  for (const [what, n] of ORDER) if (n <= left) (got[what] += n), (left -= n)
  return got
}

//   row, page, items   the model, and the lines of the page        first, now    the original values, and the ones of now with the changes that are not saved
//   uses               see abilities.js                             say, also     words about the line in use
//   at                 the line in use                              alone         a small window: what works stands behind "More ..."
export function right({ row, page, items: all, uses, say, also, ...state }, { width, height }) {
  const lines = all.flatMap((l) => (l.head === undefined ? [l] : parted(l.head, width).map((head) => ({ head })))) // a title can have a long name in it
  if (lines[1]?.head !== undefined && page !== "main") lines.splice(lines.findIndex((l) => l.gap), 1) // its second line takes the place of the empty one, so nothing below it moves
  const [facts] = head(row, width).slice(-1)
  const items = page === "more" && state.alone ? lines.toSpliced(lines.findIndex((l) => l.say !== undefined) + 1, 0, ...[facts, explained(row, width), ...signs(uses, width)].map((made) => ({ made }))) : lines
  const how = { ...state, width }
  if (page === "main") {
    const got = places(height)
    const names = head(row, width, !state.from)
    const facts = names.pop()
    const room = Math.min(most(height), height - 1)
    const lines = around(items.length > room ? items.filter((l) => !l.gap) : items, state.at, room).map((l) => (l.gap ? empty() : written(l, { ...how, grouped: true }, NAMES)))
    const gap = (n) => Array.from({ length: Math.max(0, n) }, empty)
    const about = [...(got.facts ? [facts] : []), ...(got.explain ? [explained(row, width)] : []), ...gap(got.a)]
    const upper = [...[...names, ...about].slice(0, 1 + about.length), ...(got.signs ? signs(uses, width) : []), ...gap(got.b), ...lines]
    return [...upper, ...gap(height - upper.length - got.say), ...told(say, also, width, got.say)]
  }
  const names = Math.max(...items.map((l) => (l.name ? l.name.length : 0))) + (width < WIDE ? 1 : 2)
  const many = height > 13 ? 3 : height > 9 ? 2 : height > 5 ? 1 : 0
  const room = height - many - (height > 11 ? 1 : 0)
  const text = (line) => (line.made ? line.made : line.head !== undefined ? { text: line.head, tone: "strong" } : line.say !== undefined ? { text: cut(line.say, width), tone: "quiet" } : line.gap ? empty() : written(line, how, names))
  const [first, ...rest] = items
  const seen = items.length <= room ? items : [first, ...around(rest.filter((l) => !l.gap), state.at, room - 1)]
  return [...seen.map(text), ...Array.from({ length: height - many - seen.length }, empty), ...told(say, also, width, many)]
}

// In a small window the list stands alone. Then the options stand below it: the one in use and the next ones, with a few words about it.
// How many lines they get only depends on the height. At least two options are seen, so it is clear where down goes. Only a very low window has one.
const seen = (height) => (height > 6 ? Math.min(LINES - 1, Math.max(2, Math.floor(height / 5))) : 1)
const words = (height) => (height > 11 ? 2 : 1)
export const below = (height) => (height > 11 ? 1 : 0) + seen(height) + words(height)
export function foot({ items, say, also, ...state }, { width, height }) {
  const wide = width >= WIDE
  // Also the ones that can not be changed right now: with another program they can, and nothing may move by that
  const lines = around(items.filter((l) => l.key || l.fixed !== undefined), state.at, seen(height)).map((l) => written(l, { ...state, width, grouped: wide }, wide ? NAMES : NAMES - 2))
  const upper = [...(height > 11 ? [empty()] : []), ...lines, ...Array.from({ length: seen(height) - lines.length }, empty)]
  return [...upper, ...told(say, also, width, words(height))]
}

// What the active line means: what the value does, what is usual, and for what it counts. id: the variant, undefined for a new one.
export function meaning(line, all, { id, typed, wrong, first = all }) {
  if (wrong) return wrong
  if (typed) return "Enter sets the number, esc forgets it."
  const value = line.get(all)
  if (line.field || line.writes) return line.notes(value)[0] || value
  return [
    ...line.notes(value, all),
    line.usual === undefined || !line.steps || line.usual === value || line.usual === line.get(first) ? "" : `Usual: ${line.show(line.usual)}.`,
    line.scope === "variant" ? `Counts for ${id === undefined ? "the new variant" : `"${id}"`} only.` : line.scope === "model" ? "Counts for all variants." : "",
  ].filter(Boolean).join(" ")
}
