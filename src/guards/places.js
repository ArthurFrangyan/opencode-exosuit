// OpenCode only says "2 replacements" after an edit. So a small model does not notice when it changed the right line for the
// wrong person, or the sound and the music although only one was meant. Here it hears which lines were changed, and under what.
import path from "node:path"

const MOST = 6 // places that are listed
const short = (line) => (line.length > 100 ? `${line.slice(0, 100)}…` : line)
const indent = (line) => /^\s*/.exec(line)[0].replaceAll("\t", "    ").length

// What a line belongs to: the next line above that is less indented, or in a text the heading.
function above(lines, at, kind) {
  const heading = [".md", ".markdown", ".txt", ""].includes(kind) ? /^#{1,6}\s/ : [".ini", ".toml", ".cfg", ".conf"].includes(kind) ? /^\[.+\]/ : undefined
  if (heading?.test(lines[at])) return
  for (let i = at - 1; i >= 0; i--) {
    if (!/[\p{L}\p{N}]/u.test(lines[i])) continue
    if (heading?.test(lines[i]) || (!/^\.(md|markdown)$/.test(kind) && indent(lines[i]) < indent(lines[at]))) return lines[i].trim()
  }
}

// `before` and `after` are the whole file. Says nothing when the places are not certain, for example after a formatter.
export function places(file, before, after, { oldString, newString, replaceAll }) {
  const [was, now, from, to] = [before, after, oldString, newString].map((t) => String(t ?? "").replaceAll("\r\n", "\n"))
  if (!from) return
  const found = []
  for (let i = was.indexOf(from); i !== -1; i = was.indexOf(from, i + from.length)) found.push(i)
  if (!found.length || (found.length > 1 && replaceAll !== true)) return
  const [old, fresh] = [from.split("\n"), to.split("\n")]
  const first = Math.max(0, fresh.findIndex((line, i) => line !== old[i])) // the AI often sends some lines around the change as well
  const lines = now.split("\n")
  const list = []
  for (const [n, i] of found.entries()) {
    const start = i + n * (to.length - from.length)
    if (!now.startsWith(to, start)) return
    const at = now.slice(0, start).split("\n").length - 1 + first
    const under = above(lines, at, path.extname(file).toLowerCase())
    list.push(`line ${at + 1}${under ? `, under \`${short(under)}\`` : ""}: \`${short(lines[at].trim())}\``)
  }
  if (list.length === 1) return `Changed ${list[0]}`
  const more = list.length - MOST
  return `This changed ${list.length} places:\n${list.slice(0, MOST).join("\n")}${more > 0 ? `\nand ${more} more` : ""}\nIf the user meant only one of them, change the others back now.`
}
