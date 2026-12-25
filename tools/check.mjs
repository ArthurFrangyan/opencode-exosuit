// Checks the files that people contribute: node tools/check.mjs
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { clean, problems } from "../src/settings.js"
import { short } from "../src/setup/form.js"

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const wrong = []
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
  wrong.push(...problems(s).map((problem) => `${name}: ${problem}`))
  if (!isDeepStrictEqual(clean(s.opencode), s.opencode)) wrong.push(`${name}: "opencode" has something in it that is not used. Allowed is: ${JSON.stringify(clean(s.opencode))}`)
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
