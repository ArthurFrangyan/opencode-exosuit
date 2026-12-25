// Checks the files that people contribute: node tools/check.mjs
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const wrong = []
const number = (x) => typeof x === "number" && x >= 0
const read = (folder) => readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith(".json")).map((f) => {
  try {
    return [`${folder}/${f}`, JSON.parse(readFileSync(path.join(ROOT, folder, f), "utf8"))]
  } catch (error) {
    wrong.push(`${folder}/${f}: no valid JSON (${error.message})`)
    return [f, undefined]
  }
}).filter(([, x]) => x)

for (const [name, p] of read("profiles")) {
  for (const key of ["card", "system", "ollama", "date"]) if (typeof p[key] !== "string" || !p[key]) wrong.push(`${name}: "${key}" is missing`)
  if (!number(p.memory)) wrong.push(`${name}: "memory" has to be the GB of the card`)
  if (!Object.keys(p.models ?? {}).length) wrong.push(`${name}: no model`)
  for (const [id, sizes] of Object.entries(p.models ?? {})) for (const [k, s] of Object.entries(sizes)) {
    if (!/^\d+$/.test(k)) wrong.push(`${name}: ${id}: "${k}" has to be a size like "32"`)
    if (!(s.read > 0 && s.write > 0)) wrong.push(`${name}: ${id}, ${k}k: "read" and "write" are needed`)
    if (s.over > s.total) wrong.push(`${name}: ${id}, ${k}k: "over" is bigger than "total"`)
  }
}
for (const [name, m] of read("models")) {
  for (const key of ["id", "name", "license"]) if (!m[key]) wrong.push(`${name}: "${key}" is missing`)
  if (!["only speed", "a little", "a lot"].includes(m.tested)) wrong.push(`${name}: "tested" has to be "only speed", "a little" or "a lot"`)
  if (!m.opencode?.limit?.context) wrong.push(`${name}: "opencode.limit.context" is missing`)
  for (const r of m.results ?? []) if (!/\d/.test(r.result ?? "")) wrong.push(`${name}: a result needs a number: ${r.tried}`)
}

for (const [name, s] of read("samples")) {
  if (!s.about) wrong.push(`${name}: "about" is missing`)
  for (const q of s.questions ?? []) {
    if (!q.ask || (!q.right && !q.tool)) wrong.push(`${name}: every question needs "ask", and "right" or "tool"`)
    if (q.right && !new RegExp(q.right, "i").test(q.answer ?? "")) wrong.push(`${name}: "right" does not fit the own "answer": ${q.ask}`)
  }
}

// Nothing private: no folder of a user, no e-mail address.
const files = (folder) => readdirSync(folder).filter((f) => ![".git", "node_modules"].includes(f)).flatMap((f) => (statSync(path.join(folder, f)).isDirectory() ? files(path.join(folder, f)) : [path.join(folder, f)]))
for (const file of files(ROOT)) {
  const text = readFileSync(file, "utf8")
  for (const [what, found] of [["a user folder", text.match(/(?:[A-Z]:\\+Users\\+|\/home\/|\/Users\/)[\w.-]+/i)], ["an e-mail address", text.match(/[\w.+-]+@[\w-]+\.(?:com|net|org|io|de|ru|dev)\b/i)]]) if (found) wrong.push(`${path.relative(ROOT, file)}: contains ${what}: ${found[0]}`)
}

console.log(wrong.length ? wrong.join("\n") : "Everything is fine.")
process.exitCode = wrong.length ? 1 : 0
