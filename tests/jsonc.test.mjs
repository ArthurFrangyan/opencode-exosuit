import assert from "node:assert/strict"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { home } from "./fake.mjs"

const folder = home()
const { edited, parse } = await import("../src/jsonc.js")

const TEXT = `{
  // which model new chats start with
  "model": "ollama/small", // the small one
  "providers": {
    /* on this PC */
    "ollama": { "settings": { "baseURL": "http://127.0.0.1:1/v1" }, "models": { "small": {} } },
  },
  "permissions": [
    // never these
    { "action": "read", "resource": "*.key", "effect": "deny" },
    { "action": "edit", "resource": "*", "effect": "ask" }
  ],
  "url": "https://here/*not a comment*/", // the end
}
`

test("comments, a comma too many and signs inside of a text are read", () => {
  const all = parse(TEXT)
  assert.equal(all.model, "ollama/small")
  assert.equal(all.url, "https://here/*not a comment*/")
  assert.equal(all.permissions.length, 2)
  assert.deepEqual(parse("\uFEFF{ \"a\": [1, -2.5e3, true, null, \"\\\"x\\u00e4\"], }"), { a: [1, -2500, true, null, "\"xä"] })
  for (const [text, line] of [["{\n\"a\": 1\n\"b\": 2 }", 3], ["{ \"a\": tru }", 1], ["{\n\n", 3], ["", 1], ["{} x", 1], ["{ \"a\": 1,, }", 1]]) assert.throws(() => parse(text), (e) => e.line === line, text)
})

test("a change leaves the comments and everything else as it was", () => {
  const all = parse(TEXT)
  assert.equal(edited(TEXT, all), TEXT)
  assert.equal(edited(TEXT, { ...all, model: "ollama/big" }), TEXT.replace("ollama/small", "ollama/big"))
  const more = edited(TEXT, { ...all, permissions: [...all.permissions, { action: "skill" }], compaction: { buffer: 6000 } })
  assert.ok(more.includes('"effect": "ask" },\n    {\n      "action": "skill"\n    }\n  ],'), more)
  assert.ok(more.endsWith('// the end\n  "compaction": {\n    "buffer": 6000\n  }\n}\n'), more)
  for (const words of ["// which model", "// the small one", "/* on this PC */", "// never these", "// the end"]) assert.ok(more.includes(words), words)
  const { model, ...less } = all
  assert.ok(edited(TEXT, { ...less, permissions: all.permissions.slice(0, 1) }).includes("// never these"))
  const deep = structuredClone(all)
  deep.providers.ollama.models.big = { limit: { context: 32768 } }
  assert.equal(parse(edited(TEXT, deep)).providers.ollama.models.big.limit.context, 32768)
})

test("whatever is changed, the result says exactly that", () => {
  let seed = 7
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n
  const some = (deep) => [() => pick(100), () => `// ${pick(9)} "`, () => null, () => ({ [`k${pick(4)}`]: deep ? some(deep - 1) : 1, z: 2 }), () => Array.from({ length: pick(4) }, () => (deep ? some(deep - 1) : pick(3)))][pick(5)]()
  const shake = (v, deep = 3) => {
    if (!v || typeof v !== "object" || !deep) return pick(3) ? v : some(2)
    if (Array.isArray(v)) return [...v.filter(() => pick(5)).map((x) => shake(x, deep - 1)), ...(pick(2) ? [some(1)] : [])]
    return Object.fromEntries([...Object.entries(v).filter(() => pick(6)).map(([k, x]) => [k, shake(x, deep - 1)]), ...(pick(2) ? [[`n${pick(5)}`, some(2)]] : [])])
  }
  for (let i = 0; i < 3000; i++) {
    let text = pick(2) ? TEXT : pick(2) ? TEXT.replaceAll("\n", "\r\n") : '{/*a*/"a":1,"b":[1,2,/*c*/],"c":{}}'
    for (let n = 0; n < 3; n++) {
      const now = shake(parse(text))
      text = edited(text, now) // throws if it says something else
      assert.deepEqual(parse(text), JSON.parse(JSON.stringify(now)))
    }
  }
})

test("only opencode.jsonc is there: it is read and changed, with its comments", async () => {
  const at = path.join(folder, "with-c")
  mkdirSync(at)
  writeFileSync(path.join(at, "opencode.jsonc"), TEXT)
  const before = [process.env.OPENCODE_CONFIG, process.env.OPENCODE_CONFIG_DIR]
  delete process.env.OPENCODE_CONFIG
  process.env.OPENCODE_CONFIG_DIR = at
  const { readJson, SETTINGS, writeJson } = await import("../src/home.js?c")
  ;[process.env.OPENCODE_CONFIG, process.env.OPENCODE_CONFIG_DIR] = before.map((v) => v ?? "")
  assert.equal(path.basename(SETTINGS), "opencode.jsonc")
  writeJson(SETTINGS, { ...readJson(SETTINGS), model: "ollama/big" })
  assert.equal(readFileSync(SETTINGS, "utf8"), TEXT.replace("ollama/small", "ollama/big"))
  writeFileSync(SETTINGS, "{\n  \"a\": 1\n  \"b\": 2\n}")
  assert.throws(() => readJson(SETTINGS), /opencode\.jsonc could not be read\. Something is wrong in line 3, or just before it\./)
})
