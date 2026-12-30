// JSON the way people write it: with comments, and with a comma too many. OpenCode reads its settings like this, so we do too.
//   parse(text)           throws a SyntaxError with `line`
//   edited(text, value)   the same text, but it says `value` now. Only what is different is written anew, so comments stay where they are
import { isDeepStrictEqual } from "node:util"

const STRING = /"(?:[^"\\\n]|\\.)*"/y
const OTHER = /"(?:[^"\\\n]|\\.)*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const QUIET = /(?:\s|\/\/[^\n]*|\/\*[^]*?\*\/)*/y // spaces and comments

// { start, end, value }, and for { } and [ ] also object (or list) and parts: [{ key, from, node, comma }]. from, start, end and comma are places in the text, comma: behind it
function tree(text) {
  let at = text.startsWith("\uFEFF") ? 1 : 0
  const fail = () => {
    throw Object.assign(new SyntaxError("This is not JSON"), { line: text.slice(0, at).split("\n").length })
  }
  const next = (pattern) => {
    pattern.lastIndex = at
    const found = pattern.exec(text)?.[0]
    if (found === undefined) fail()
    at += found.length
    return found
  }
  const word = (pattern) => {
    try {
      return JSON.parse(next(pattern))
    } catch {
      fail()
    }
  }
  const node = () => {
    next(QUIET)
    const start = at
    if (text[at] !== "{" && text[at] !== "[") return { start, value: word(OTHER), end: at }
    const object = text[at++] === "{"
    const last = object ? "}" : "]"
    const parts = []
    while ((next(QUIET), text[at] !== last)) {
      const part = { from: at, key: object ? word(STRING) : parts.length }
      if (object && (next(QUIET), text[at++] !== ":")) fail()
      part.node = node()
      parts.push(part)
      next(QUIET)
      if (text[at] === ",") part.comma = ++at
      else if (text[at] !== last) fail()
    }
    at++
    return { start, end: at, object, parts, value: object ? Object.fromEntries(parts.map((p) => [p.key, p.node.value])) : parts.map((p) => p.node.value) }
  }
  const all = node()
  next(QUIET)
  if (at < text.length) fail()
  return all
}

export function parse(text) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""))
  } catch {
    return tree(text).value
  }
}

export function edited(text, value) {
  const wanted = JSON.parse(JSON.stringify(value))
  const line = text.includes("\r\n") ? "\r\n" : "\n"
  const step = text.match(/^\uFEFF?\s*\{\s*?\n([ \t]+)/)?.[1] ?? "  "
  const before = (at) => text.slice(text.lastIndexOf("\n", at - 1) + 1, at) // what stands before it in its line
  const edge = (at) => before(at).match(/^[ \t]*/)[0]
  const say = (some, pad) => JSON.stringify(some, null, step).replaceAll("\n", line + pad)
  const cuts = [] // { from, to, text }
  const drop = ({ from, node, comma }) => {
    let to = comma ?? node.end
    const rest = text.slice(to).match(/^[ \t]*\r?\n/)?.[0] // it had the line for itself, so the line goes too
    if (rest && !before(from).trim()) (to += rest.length), (from -= before(from).length)
    cuts.push({ from, to, text: "" })
  }
  const add = ({ start, end, parts, object }, last, some) => {
    if (!some.length) return
    const pad = parts[0] && !before(parts[0].from).trim() ? before(parts[0].from) : edge(start) + step
    if (last && last === parts.at(-1) && !last.comma) cuts.push({ from: last.node.end, to: last.node.end, text: "," })
    const at = start + text.slice(start, end - 1).trimEnd().length
    const new_ = some.map(([key, one]) => `${line}${pad}${object ? `${JSON.stringify(key)}: ` : ""}${say(one, pad)}`).join(",")
    cuts.push({ from: at, to: at, text: at === end - 1 || !text.slice(at, end - 1).includes("\n") ? new_ + line + edge(start) : new_ })
  }
  const walk = (node, want) => {
    if (isDeepStrictEqual(node.value, want)) return
    const { parts, object } = node
    const whole = () => cuts.push({ from: node.start, to: node.end, text: say(want, edge(node.start)) })
    if (!parts || typeof want !== "object" || !want || Array.isArray(want) === object) return whole()
    if (!object) {
      if (parts.length === want.length) return parts.forEach((p, i) => walk(p.node, want[i]))
      let same = 0
      const kept = parts.filter((p) => same < want.length && isDeepStrictEqual(p.node.value, want[same]) && ++same)
      for (const p of parts) if (!kept.includes(p)) drop(p)
      return add(node, kept.at(-1), want.slice(same).map((one) => [undefined, one]))
    }
    const kept = parts.filter((p) => Object.hasOwn(want, p.key))
    // The order can mean something. If it changed, this part is written anew
    if (!kept.every((p, i) => Object.keys(want)[i] === p.key)) return whole()
    for (const p of parts) kept.includes(p) ? walk(p.node, want[p.key]) : drop(p)
    add(node, kept.at(-1), Object.entries(want).slice(kept.length))
  }
  walk(tree(text), wanted)
  let result = text
  for (const { from, to, text: put } of cuts.map((c, i) => ({ ...c, i })).toSorted((a, b) => b.from - a.from || b.i - a.i)) result = result.slice(0, from) + put + result.slice(to)
  if (!isDeepStrictEqual(parse(result), wanted)) throw new Error("The settings could not be changed without losing something.")
  return result
}
