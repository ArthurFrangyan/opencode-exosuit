// The place of our own files, and choosing a folder by typing
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { home, project } from "./fake.mjs"

const folder = home()
delete process.env.EXOSUIT_HOME
process.env.USERPROFILE = process.env.HOME = path.join(folder, "person")
const settings = path.join(folder, "opencode", "opencode.json")
const NAME = "github:somebody/opencode-exosuit"
let n = 0
// A new start of OpenCode
const start = async () => ({ ...(await import(`../src/home.js?${++n}`)) })

test("our files belong to OpenCode: beside its chats. An older folder goes on being used, and a chosen one counts more", async () => {
  const usual = path.join(folder, "data", "opencode", "exosuit")
  project(folder, { "opencode/opencode.json": JSON.stringify({ plugins: [NAME] }) })
  assert.equal((await start()).HOME, usual)
  const old = path.join(folder, "person", ".opencode-exosuit")
  mkdirSync(old, { recursive: true })
  assert.equal((await start()).HOME, old)
  mkdirSync(usual, { recursive: true })
  assert.equal((await start()).HOME, usual, "somebody moved to it")
  writeFileSync(settings, JSON.stringify({ plugins: [{ package: NAME, options: { home: "D:/brain" } }] }))
  assert.equal((await start()).HOME, path.normalize("D:/brain"))
})

test("another place is written down, with the notebook and /remember. The old files stay, and come along if somebody wants it", async () => {
  project(folder, { "opencode/opencode.json": JSON.stringify({ plugins: [NAME] }) })
  const { HOME, USUAL } = await import("../src/home.js")
  assert.equal(HOME, USUAL)
  const { check, moveTo, sizeOf, used } = await import("../src/folders/move.js")
  const book = (home) => path.join(home, "INDEX.md").replaceAll("\\", "/")
  project(HOME, { "INDEX.md": "# mine", "exosuit.json": "{}", "chats/a.md": "note", "card.json": "{}", "comfyui.json": "{}", "backups/old.json": "{}" })
  const fresh = () => project(folder, { "opencode/opencode.json": `{\n  // by hand\n  "plugins": ["other", "${NAME}"],\n  "instructions": ["mine.md", "${book(HOME)}"]\n}\n`, "opencode/commands/remember.md": `Write to \`${book(HOME)}\`.` })
  fresh()
  const now = async () => (await import("../src/jsonc.js")).parse(readFileSync(settings, "utf8"))
  const first = path.join(folder, "one")
  moveTo(first)
  assert.deepEqual(await now(), { plugins: ["other", { package: NAME, options: { home: first.replaceAll("\\", "/") } }], instructions: ["mine.md", book(first)] })
  assert.ok(readFileSync(settings, "utf8").includes("// by hand"))
  assert.equal(readFileSync(path.join(folder, "opencode", "commands", "remember.md"), "utf8"), `Write to \`${book(first)}\`.`)
  assert.ok(!existsSync(path.join(first, "chats")) && existsSync(book(first)), "it begins fresh")
  assert.deepEqual(readFileSync(path.join(first, "exosuit.json"), "utf8"), readFileSync(path.join(HOME, "exosuit.json"), "utf8"), "the choices always come along")
  assert.ok(existsSync(path.join(first, "comfyui.json")) && !existsSync(path.join(HOME, "comfyui.json")), "only one folder may have it")
  assert.equal(readFileSync(book(HOME), "utf8"), "# mine")

  const second = path.join(folder, "two")
  moveTo(second, { copy: true })
  assert.equal(readFileSync(book(second), "utf8"), "# mine")
  assert.ok(existsSync(path.join(second, "chats", "a.md")) && !existsSync(path.join(second, "card.json")), "what belongs to running programs stays")
  assert.ok(existsSync(path.join(second, "comfyui.json")) && !existsSync(path.join(first, "comfyui.json")))
  assert.ok(used(second) && !used(path.join(folder, "nothing")) && sizeOf(second) > 10)

  moveTo(HOME)
  assert.deepEqual(await now(), { plugins: ["other", NAME], instructions: ["mine.md", book(HOME)] }, "as before")

  assert.throws(() => check(path.join(HOME, "deeper")), /inside of the other/)
  assert.throws(() => check(path.dirname(HOME)), /inside of the other/)
  assert.throws(() => check(path.join(folder, "no", "such", "place")), /There is no folder .*such$/)
  writeFileSync(settings, '{ "plugins": ["other"] }')
  assert.throws(() => check(second), /does not stand in opencode\.json/)
})

test("typing a folder: what fits, going into it, a new one, and the forms people paste", async () => {
  const { above, brief, fitting, folded, into, missing, tail, tidy, whole } = await import("../src/folders/typed.js")
  const at = path.join(folder, "disk")
  for (const name of ["Programs/ComfyUI", "Programs (x86)", "Projects", ".git", "Pictures 2", "Pictures 10"]) mkdirSync(path.join(at, name), { recursive: true })
  writeFileSync(path.join(at, "Program.txt"), "")
  const names = async (text, how) => (await fitting(text, how)).map(({ folder: one, tag }) => path.relative(at, one) + (tag ? ` (${tag})` : ""))
  assert.deepEqual(await names(path.join(at, "pro")), ["Programs", "Programs (x86)", "Projects"])
  assert.deepEqual(await names(into(at)), [" (this folder)", "Pictures 2", "Pictures 10", "Programs", "Programs (x86)", "Projects"])
  assert.deepEqual(await names(path.join(at, ".g")), [".git"])
  assert.deepEqual(await names(`"${path.join(at, "Programs", "ComfyUI")}"`), [path.join("Programs", "ComfyUI")])
  assert.deepEqual(await names(path.join(at, "Pro"), { fresh: true }), ["Programs", "Programs (x86)", "Projects", "Pro (new)"], "a new one comes last")
  assert.deepEqual(await names(path.join(at, "Projects"), { fresh: true }), ["Projects"])
  assert.deepEqual(await names(path.join(at, "no", "such"), { fresh: true }), [])
  assert.deepEqual(await fitting("Programs"), [], "only whole paths")
  const all = await fitting("", { shortcuts: [{ folder: at, tag: "with OpenCode" }] })
  assert.deepEqual(all, [{ folder: at, tag: "with OpenCode" }], "no list of drives")
  assert.equal(tidy("~"), process.env.USERPROFILE)
  assert.ok(whole(at) && !whole("x"))
  assert.deepEqual(folded(["one", "two", "three"].join(path.sep), 9), [`one${path.sep}two${path.sep}`, "three"])
  assert.equal(await missing(path.join(folder, "nothere", "deep")), path.join(folder, "nothere"), "the one that is missing, not the last one")
  assert.equal(await missing(folder), undefined)
  const { root } = path.parse(folder)
  const deep = root + Array.from({ length: 30 }, (_, i) => `folder-${i}`).join(path.sep)
  for (const text of [`There is no ComfyUI in ${deep}`, `There is more than one ComfyUI in ${deep}. Choose the folder of one of them`]) {
    const said = brief(text, 52)
    assert.ok(said.length <= 104 && said.includes("folder-29"), said)
    assert.ok(said.endsWith(text.slice(text.indexOf(deep) + deep.length)))
  }
  assert.equal(brief("Nothing to shorten here.", 52), "Nothing to shorten here.")
  const join = (...parts) => root + parts.join(path.sep)
  assert.equal(above([join("a", "one"), join("a", "two")]), join("a"))
  assert.equal(above([join("a")]), join("a"))
  assert.equal(above([join("a"), join("a", "one")]), join("a"))
  assert.equal(above([join("ab"), join("ac")]), root, "whole names only")
  const long = ["C:", "Users", "somebody", "Downloads", "ComfyUI"].join(path.sep)
  assert.deepEqual([tail(long, 60), tail(long, 24), tail(long, 6)], [long, ["…", "Downloads", "ComfyUI"].join(path.sep), "…mfyUI"])
})
