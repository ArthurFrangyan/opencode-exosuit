import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

const folder = home()
const { online, save } = await import("../src/online/settings.js")
const read = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8"))
const write = (value) => project(folder, { "opencode/opencode.json": JSON.stringify(value) })
const all = (value) => ({ models: value, web: value, update: value })

test("off and on again brings back what the user had", () => {
  const mine = { websearch: { provider: "mine" }, update: "notify", policies: [{ action: "tool.use", resource: "x", effect: "deny" }] }
  write(mine)
  save(all(false))
  assert.deepEqual([online(), read().websearch, read().update], [all(false), false, "disable"])
  save(all(false)) // a second "off" must not forget the first values
  save(all(true))
  assert.deepEqual(read(), mine)
  assert.ok(readdirSync(path.join(process.env.EXOSUIT_HOME, "backups")).length)
})
test("models on this PC keep working, also when they are set up later", () => {
  write({ providers: { cloud: { settings: { baseURL: "https://example.com/v1" } }, mine: { settings: { baseURL: "http://localhost:1234/v1" } } } })
  save({ models: false })
  assert.deepEqual(read().policies.filter((p) => p.effect === "allow").map((p) => p.resource).sort(), ["mine", "ollama"])
  write({ providers: { ollama: { settings: { baseURL: "https://example.com/v1" } } } })
  save({ models: false })
  assert.deepEqual(read().policies.filter((p) => p.effect === "allow"), [], "an Ollama on another computer is online too")
  assert.ok(existsSync(process.env.EXOSUIT_HOME))
})
