// The keys at the lower edge of a window, written like OpenCode does it: what it does, then the key.
//   left, right   two groups of { does, key, id }. id: only for a key that can be clicked, see frame.tsx. What belongs together stands together. The first one of the right group stands in the corner
// With enough room they stand in one line. Otherwise each group is a column, and their beginnings stand below each other.
const JOIN = "   "
const GAP = 2 // the least between two columns
const long = ({ does, key }) => does.length + 1 + key.length
const wide = (group) => group.reduce((sum, k) => sum + long(k), 0) + JOIN.length * Math.max(0, group.length - 1)

export const fits = (left, right, width) => wide(left) + (right.length ? wide(right) + JOIN.length : 0) <= width

const space = (n) => ({ text: " ".repeat(Math.max(0, n)) })
const pieces = (k) => (k.off ? [space(long(k))] : [{ text: `${k.does} `, id: k.id }, { text: k.key, quiet: true, id: k.id }])

// One array for each line, of { text, quiet, id }.
//   narrow   true: always two lines, so that a window keeps its height when the keys change
//   corner   where the right column begins, counted from the right end
export function layout(left, right, width, { narrow = !fits(left, right, width), corner = Math.max(0, ...right.map(long)) } = {}) {
  if (!narrow) {
    const group = (keys) => keys.flatMap((k, i) => [...(i ? [space(JOIN.length)] : []), ...pieces(k)])
    return [[...group(left), space(width - wide(left) - wide(right)), ...group([...right].reverse())]]
  }
  const start = Math.max(width - corner, ...left.map((k, i) => (right[i] ? long(k) + GAP : 0)))
  return Array.from({ length: Math.max(2, left.length, right.length) }, (_, i) => [
    ...(left[i] ? pieces(left[i]) : []),
    ...(right[i] ? [space(start - (left[i] ? long(left[i]) : 0)), ...pieces(right[i])] : []),
  ])
}

// Two lines: on top how to move, with esc in the corner, below what can be done. `off` keeps the place of a key that does nothing at the moment.
// In a narrow window each of them takes more lines, and what is off only keeps its place if the window says how many lines it needs at most: `least`.
//   esc   its word, if it does something else than going back. As long as "Back", so nothing moves
const back = (does = "Back") => ({ does, key: "esc" })
export function bars(top, bottom, width, least = 0, esc) {
  const BACK = back(esc)
  const line = (keys) => flow(keys, Infinity)[0]
  const kept = (keys) => (least ? keys : keys.filter((k) => !k.off))
  const lines =
    wide([...top, BACK]) <= width && wide(bottom) <= width
      ? [[...line(top), space(width - wide(top) - long(BACK)), ...pieces(BACK)], line(bottom)]
      : [...flow([...kept(top), BACK], width), ...flow(kept(bottom), width)]
  return [...lines, ...Array.from({ length: Math.max(0, least - lines.length) }, () => [space(1)])]
}

// The same in one line. Undefined if there is no room for it.
export function oneBar(keys, width, esc) {
  const BACK = back(esc)
  if (wide([...keys, BACK]) > width) return
  return [[...flow(keys, Infinity)[0], space(width - wide(keys) - long(BACK)), ...pieces(BACK)]]
}

// As many as fit into each line. For windows with many keys.
export function flow(keys, width) {
  const lines = [[]]
  for (const k of keys) {
    if (lines.at(-1).length && wide([...lines.at(-1), k]) > width) lines.push([])
    lines.at(-1).push(k)
  }
  return lines.map((line) => line.flatMap((k, i) => [...(i ? [space(JOIN.length)] : []), ...pieces(k)]))
}
export const plain = (lines) => lines.map((line) => line.map((p) => p.text).join("").trimEnd())
