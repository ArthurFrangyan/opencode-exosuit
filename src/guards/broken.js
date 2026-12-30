// Small models break a file with one sign, read it again and do not see it. The program sees it at once.
import { readFileSync } from "node:fs"
import path from "node:path"
import { places } from "./places.js"

const CODE = { ".js": "jsx", ".mjs": "jsx", ".cjs": "jsx", ".jsx": "jsx", ".ts": "ts", ".mts": "ts", ".cts": "ts", ".tsx": "tsx" }
const BIG = 1_000_000 // letters. Longer files are not checked, that would take too long

// JSON.parse says that something is wrong, this says where. Gives back the place and the reason.
function wrongJson(text) {
  let i = 0
  const fail = (why, at = i) => {
    throw { at, why }
  }
  const space = () => {
    while (i < text.length && " \t\r\n".includes(text[i])) i++
  }
  const take = (pattern, why) => {
    pattern.lastIndex = i
    const found = pattern.exec(text)
    if (!found) fail(why)
    i += found[0].length
  }
  const string = () => take(/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-f]{4}))*"/iy, 'a text in "double quotes" is expected here')
  const value = () => {
    space()
    const open = text[i]
    if (open === '"') return string()
    if (open !== "{" && open !== "[") return take(/(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w.])/y, "a value is missing or not allowed here")
    const close = open === "{" ? "}" : "]"
    i++
    space()
    if (text[i] === close) return void i++
    while (true) {
      if (open === "{") {
        string()
        space()
        if (text[i++] !== ":") fail("a colon is missing", i - 1)
      }
      value()
      space()
      if (text[i] === close) return void i++
      if (text[i] !== ",") fail(`a comma or ${close} is missing`)
      const comma = i++
      space()
      if (text[i] === close) fail(`there must be no comma before ${close}`, comma)
    }
  }
  try {
    value()
    space()
    if (i < text.length) fail("there is something after the end")
  } catch (e) {
    if (typeof e?.at !== "number") throw e
    return { line: text.slice(0, e.at).split("\n").length, why: e.why }
  }
}

// What is wrong with this text: { line, why }, or nothing. Nothing also when nobody here can tell.
export function broken(file, text, Reader = globalThis.Bun?.Transpiler) {
  if (text.length > BIG) return
  const kind = path.extname(file).toLowerCase()
  if (kind === ".json") {
    try {
      JSON.parse(text.replace(/^\uFEFF/, ""))
      return
    } catch {
      return wrongJson(text.replace(/^\uFEFF/, "")) ?? { line: 1, why: "this is not JSON" }
    }
  }
  if (!CODE[kind] || !Reader) return
  try {
    new Reader({ loader: CODE[kind] }).transformSync(text)
  } catch (e) {
    const { message, position } = e.errors?.[0] ?? e
    return position?.line ? { line: position.line, why: message } : undefined
  }
}

const read = (file) => {
  try {
    return readFileSync(file, "utf8")
  } catch {} // not there, or not readable
}

// Looks at a file before and after each change. Only a file that was fine before, or new, or broken by the AI itself is
// reported. So settings files with comments and files that were broken already are left alone.
export class Files {
  fine = new Map() // call -> was the file fine before
  mine = new Set() // files the AI has broken
  texts = new Map() // call -> the text before

  before(id, file) {
    const text = read(file)
    this.fine.set(id, text === undefined || !text.trim() || !broken(file, text))
    this.texts.set(id, text)
  }

  // Where the edit landed, and whether the file is broken now.
  after(id, file, input) {
    const before = this.texts.get(id)
    this.texts.delete(id)
    const now = before !== undefined && input?.oldString ? read(file) : undefined
    return [now !== undefined && places(file, before, now, input), this.wrong(id, file, input?.path)].filter(Boolean).join("\n")
  }

  wrong(id, file, name) {
    const fine = this.fine.get(id)
    this.fine.delete(id)
    const text = read(file)
    const now = text === undefined ? undefined : broken(file, text)
    if (!now) return void this.mine.delete(file)
    if (!fine && !this.mine.has(file)) return
    this.mine.add(file)
    const lines = text.split(/\r?\n/)
    const from = Math.max(1, now.line - 2)
    const part = lines.slice(from - 1, now.line + 1).map((l, n) => `${from + n}: ${l.slice(0, 200)}`)
    return `But ${name} is broken now. Line ${now.line}: ${now.why}.\n${part.join("\n")}\nRepair this before you go on.`
  }
}
