import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { open, quote } from "../src/engines/hidden.js"

const windows = process.platform === "win32"
const until = async (ready, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((done) => setTimeout(done, 50))) if (ready()) return true
}

test("a program is opened with its options as they are, and what it starts itself gets no window", async () => {
  const folder = path.join(mkdtempSync(path.join(os.tmpdir(), "hidden-")), "a [new] folder")
  mkdirSync(folder)
  // Asks Windows for its console window like pip or git would get one. 0: there is none
  writeFileSync(path.join(folder, "main.mjs"), `
    import { spawnSync } from "node:child_process"
    import { renameSync, writeFileSync } from "node:fs"
    const ask = 'Add-Type -Name W -Namespace K -MemberDefinition \\'[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();\\'; [K.W]::GetConsoleWindow().ToInt64()'
    const window = ${windows} ? Number(spawnSync("powershell", ["-NoProfile", "-Command", ask], { encoding: "utf8" }).stdout) : 0
    writeFileSync("new.json", JSON.stringify({ options: process.argv.slice(2), window, mine: process.env.MINE, ours: Object.keys(process.env).filter((name) => /^EXOSUIT_(PROGRAM|OPTIONS|FOLDER)$/.test(name)) }))
    renameSync("new.json", "said.json")
  `)
  const options = ["--port", "8188", "with space", 'a "word" & 100% ^', "ends with \\", "", "ü"]
  let over = 0
  open(process.execPath, ["main.mjs", ...options], { cwd: folder, env: { ...process.env, MINE: "1" } }, () => over++)
  assert.ok(await until(() => existsSync(path.join(folder, "said.json"))), "it was opened")
  assert.deepEqual(JSON.parse(readFileSync(path.join(folder, "said.json"), "utf8")), { options, window: 0, mine: "1", ours: [] })
  assert.ok(await until(() => over), "it is known that it ended")
  assert.equal(over, 1)
})

test("while it runs it is not over, and OpenCode is not kept waiting", async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "hidden-"))
  writeFileSync(path.join(folder, "main.mjs"), `import { writeFileSync } from "node:fs"; writeFileSync("here", ""); setTimeout(() => {}, 4000)`)
  // Its own program, like OpenCode's part in the background: it leaves although the other one still runs
  const code = `const { open } = await import(${JSON.stringify(new URL("../src/engines/hidden.js", import.meta.url).href)}); let over = false; open(process.execPath, ["main.mjs"], { cwd: process.cwd(), env: process.env }, () => (over = true)); const { existsSync } = await import("node:fs"); while (!existsSync("here")) await new Promise((done) => setTimeout(done, 50)); await new Promise((done) => setTimeout(done, 1500)); console.log(over)`
  const began = Date.now()
  const { stdout } = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: folder, encoding: "utf8", timeout: 20000 })
  assert.equal(stdout.trim(), "false")
  assert.ok(Date.now() - began < 20000)
})

test("a program that is not there is over at once", async () => {
  let over = 0
  open(path.join(os.tmpdir(), "not-there-at-all.exe"), [], { cwd: os.tmpdir(), env: process.env }, () => over++)
  assert.ok(await until(() => over))
})

test("options for Windows", () => {
  assert.deepEqual(["--lowvram", "C:\\a b\\", 'say "hi"', ""].map(quote), ["--lowvram", '"C:\\a b\\\\"', '"say \\"hi\\""', '""'])
})
