// Checks the files that people contribute: node tools/check.mjs
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { clean, TESTED } from "../src/settings.js"
import { short } from "../src/setup/form.js"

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

for (const [name, s] of read("settings")) {
  const key = short(s.name ?? "")
  if (name !== `settings/${short(s.by ?? "")}-${key}.json`) wrong.push(`${name}: the file has to be called ${short(s.by ?? "")}-${key}.json`)
  for (const key of ["name", "by", "model", "card"]) if (typeof s[key] !== "string" || !s[key]) wrong.push(`${name}: "${key}" is missing`)
  if (!number(s.memory)) wrong.push(`${name}: "memory" has to be the GB of the card`)
  if (!(s.context >= 1 && s.context <= 1024)) wrong.push(`${name}: "context" is in thousands of tokens, for example 32`)
  if (!TESTED.includes(s.tested)) wrong.push(`${name}: "tested" has to be one of: ${TESTED.join(", ")}`)
  if (!isDeepStrictEqual(clean(s.opencode), s.opencode)) wrong.push(`${name}: "opencode" has something in it that is not used. Allowed is: ${JSON.stringify(clean(s.opencode))}`)
  for (const [k, one] of Object.entries(s.speed ?? {})) if (!/^\d+$/.test(k) || !(one.read > 0 && one.write > 0) || one.over > one.total) wrong.push(`${name}: the speed for "${k}" looks wrong`)
  for (const r of s.results ?? []) if (!/\d/.test(r.result ?? "")) wrong.push(`${name}: a result needs a number: ${r.tried}`)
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
