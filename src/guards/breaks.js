// Some models write a line break as the two signs \n. In a file that is a mistake: `}\nexport function` in one line.
import { readFileSync } from "node:fs"
import path from "node:path"

const FIELD = { edit: "newString", write: "content" }

// Turns \n into real line breaks, but only outside of quotes, where it can hardly be meant. Text that has real line breaks
// already, paths such as C:\new and patterns such as /\n/ stay as they are.
export function breaks(text) {
  if (!text.includes("\\n") || /[\r\n]/.test(text) || /\b[a-z]:\\/i.test(text) || /[/[(|]\\n/.test(text)) return text
  let quote
  let out = ""
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "\\" && text[i + 1] === "n" && !quote) {
      out += "\n"
      i++
    } else if (c === "\\") out += c + (text[++i] ?? "")
    else {
      if (c === quote) quote = undefined
      else if (!quote && (c === '"' || c === "`" || (c === "'" && !/[\p{L}\p{N}]/u.test(text[i - 1] ?? "")))) quote = c
      out += c
    }
  }
  return quote ? text : out // an open quote: not understood, so nothing is changed
}

// The input of a tool with real line breaks, or the same input when there is nothing to repair.
export function repaired(tool, input, folder) {
  const field = FIELD[tool]
  if (typeof input?.[field] !== "string") return input
  const text = breaks(input[field])
  if (text === input[field] || input.oldString?.includes("\\n")) return input
  try {
    if (readFileSync(path.resolve(folder, String(input.path)), "utf8").includes("\\n")) return input // this file really uses \n
  } catch {} // a new file
  return { ...input, [field]: text }
}
