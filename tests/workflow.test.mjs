import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = project(home(), { "work/a.txt": "" })
process.env.SHOW_LOG = path.join(folder, "shown.txt") // only writes down what would be opened
project(folder, { "opencode/agents/auto.md": "---\n# opencode-exosuit made this mode.\nmode: primary\n---\n" })
const { command, keep, kept, read, workflows } = await import("../src/workflow/list.js")
const { default: plugin } = await import("../src/workflow/index.js")
const { ctx, tools, run } = opencode(path.join(folder, "work"))
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const asked = []
let says = () => {} // the user's answer
ctx.permission.assert = async (question) => {
  const event = await run("permission.evaluate", { ...question, effect: "ask" })
  if (event.effect === "allow") return
  asked.push(question.resources[0])
  says()
}
const end = await plugin.setup(ctx)

const NODE = `"${process.execPath}"`
const workflow = (name, lines, code) => project(folder, { [`home/workflows/${name}/workflow.md`]: lines, ...(code && { [`home/workflows/${name}/make.mjs`]: code }) })
let count = 0
const call = (input, { agent = "manual", signal = new AbortController().signal, sessionID = "s" } = {}) => tools.workflow.execute(input, { sessionID, agent, messageID: "m", id: `c${++count}`, signal })
const sees = async () => (await run("session.context", { tools: { workflow: { description: "", input: {} }, read: {} } })).tools.workflow
const PICTURE = `about: makes one picture from any text
run: ${NODE} make.mjs --prompt {prompt} --folder {project}/pictures
needs: nothing
fields:
  prompt: what is seen in the picture, in English

Name the main thing first.

Then the light.`
const MAKE = `import { mkdirSync, writeFileSync } from "node:fs"
const [, , , prompt, , folder] = process.argv
mkdirSync(folder, { recursive: true })
writeFileSync(folder + "/one.png", prompt)
console.log("drawing")
console.log(folder + "/one.png")`

test("reads a workflow, and names what is wrong in it", () => {
  const w = read(PICTURE)
  assert.deepEqual([w.about, w.needs, w.limit, w.fields, w.guide, w.wrong], ["makes one picture from any text", "nothing", undefined, { prompt: "what is seen in the picture, in English" }, "Name the main thing first.\n\nThen the light.", []])
  assert.equal(read("---\nabout: x\nrun: a.exe\n---\n\nText").guide, "Text")
  assert.equal(read("run: a.exe\r\n\r\nText").needs, "card", "the safe choice")
  assert.deepEqual(read("run: a.exe {size}\nneeds: gpu\nlimit: long\nfields:\n  name: x").wrong.length, 4)
  assert.match(read("run: a.bat x").wrong[0], /\.bat/)
  assert.match(read("about: x").wrong[0], /"run:" is missing/)
})

test("a value stays one option, whatever is in it", () => {
  const nasty = '" & del x; $(y) {project}'
  assert.deepEqual(command('"C:/My Programs/a.exe" --text {prompt} -o={project}/x', { prompt: nasty, project: "E:/p" }), ["C:/My Programs/a.exe", "--text", nasty, "-o=E:/p/x"])
})

test("without a workflow there is no tool. A new one is there at once", async () => {
  assert.equal(await sees(), undefined)
  workflow("free-picture", PICTURE, MAKE)
  workflow("wrong", "about: x")
  const tool = await sees()
  assert.match(tool.description, /- free-picture: makes one picture from any text\n- wrong: does not work yet/)
  assert.deepEqual(tool.input.properties.name.enum, ["free-picture", "wrong"])
  assert.equal(tool.input.properties.prompt.description, "free-picture: what is seen in the picture, in English")
})

test("only with its name: the instructions, and nothing starts", async () => {
  const { content } = await call({ name: "free-picture" })
  assert.match(content, /^Not started yet: `prompt` is missing\.[\s\S]*Then the light[\s\S]*again with everything: name "free-picture", `prompt`\.$/)
  assert.deepEqual(asked, [])
  await assert.rejects(call({ name: "nothing" }), /There are: free-picture, wrong/)
  await assert.rejects(call({ name: "wrong" }), /workflow\.md has a mistake: the line "run:" is missing/)
})

test("the user sees the prompt before it starts. The new file is opened once", async () => {
  const { content } = await call({ name: "free-picture", prompt: 'an old "stone" bridge' })
  assert.deepEqual(asked.splice(0), ['workflow free-picture  prompt: an old "stone" bridge'])
  const file = path.join(folder, "work", "pictures", "one.png")
  assert.equal(readFileSync(file, "utf8"), 'an old "stone" bridge')
  assert.match(content, /New: .*one\.png\nIt is open now[\s\S]*The program wrote:\ndrawing$/)
  assert.equal(readFileSync(process.env.SHOW_LOG, "utf8").trim(), file)
  assert.match((await call({ name: "free-picture" })).content, /It takes about \d s/)
  assert.doesNotMatch(content, /progress/, "for a short run nobody misses it")
})

test("somebody who wants a story gets no picture. One short question per message finds out", async () => {
  const { load, newTurn } = await import("../src/session-notes/chat.js")
  const chat = await load("wish")
  const heard = []
  let answer = "B"
  ctx.experimental = { generate: { text: async ({ prompt }) => (heard.push(prompt), answer instanceof Error ? Promise.reject(answer) : { text: Array.isArray(answer) ? answer.shift() : answer }) } }
  const says = (text) => chat.turns.push(newTurn(`m${chat.turns.length}`, text))
  const draw = () => call({ name: "free-picture", prompt: "a bridge" }, { sessionID: "wish" })
  says("write a short story about a bridge")
  assert.match((await draw()).content, /^Wrong tool: the user does not want this job\. The user wrote: "write a short story about a bridge"/)
  assert.match((await draw()).content, /^Wrong tool/)
  assert.deepEqual([heard.length, asked.length], [1, 0], "asked once for each message, and the user sees nothing of it")
  assert.match(heard[0], /The user wrote: "write a short story about a bridge"[\s\S]*A: what this job makes: makes one picture from any text/)
  answer = "A"
  says("now draw it")
  assert.match((await draw()).content, /New: /)
  assert.match(heard[1], /^Before, the user wrote: "write a short story about a bridge"\nThe user wrote: "now draw it"/)
  assert.equal(heard.splice(0).length, 4, "a yes is asked three times")
  answer = ["A", "A", "B"]
  says("and a story about it")
  assert.match((await draw()).content, /^Wrong tool/, "it is not sure, and the first no counts")
  answer = new Error("the model does not answer")
  says("and once more")
  assert.match((await draw()).content, /New: /, "only a clear no counts")
  heard.length = 0
  answer = "B"
  says(`make a picture ${"and many other things ".repeat(40)}`)
  assert.match((await draw()).content, /New: /, "one wish of many")
  assert.equal(heard.length, 0)
  asked.length = 0
})

test("no from the user: nothing starts", async () => {
  says = () => { throw new Error("rejected") }
  await assert.rejects(call({ name: "free-picture", prompt: "no" }), /rejected/)
  says = () => {}
  assert.notEqual(readFileSync(path.join(folder, "work", "pictures", "one.png"), "utf8"), "no")
  asked.length = 0
})

test("Auto asks only for a workflow that is new or was changed", async () => {
  const auto = { agent: "auto" }
  await call({ name: "free-picture", prompt: "b" }, auto)
  assert.deepEqual(asked, [], "the user allowed it before")
  workflow("free-picture", PICTURE, `${MAKE}\n// changed`)
  await call({ name: "free-picture", prompt: "c" }, auto)
  assert.equal(asked.length, 1, "its program was changed")
  await call({ name: "free-picture", prompt: "d" }, auto)
  assert.equal(asked.length, 1)
  await call({ name: "free-picture", prompt: "e" })
  assert.equal(asked.length, 2, "Manual always asks")
  workflow("free-picture", PICTURE.replace("make.mjs", "make.mjs gone.py"), MAKE)
  await call({ name: "free-picture", prompt: "f" }, auto)
  await call({ name: "free-picture", prompt: "g" }, auto)
  assert.equal(asked.length, 4, "a part of it cannot be read")
})

test("a broken one: the AI gets the error and the place, can repair it, and then it works", async () => {
  const lines = `run: ${NODE} make.mjs\nneeds: nothing`
  workflow("sums", lines, `console.log("start"); throw new Error("no such number")`)
  await assert.rejects(call({ name: "sums" }), (error) => /failed after \d s \(exit code 1\)/.test(error.message) && /no such number/.test(error.message) && error.message.includes("workflows/sums/workflow.md") && !error.message.includes("make.mjs {"))
  workflow("sums", lines, `console.log("x".repeat(9000) + "=42")`)
  const { content } = await call({ name: "sums" })
  assert.match(content, /=42$/)
  assert.ok(content.length < 6200)
  assert.deepEqual(kept(workflows().find((w) => w.name === "sums")).runs.map((r) => r.ok), [false, true])
  workflow("lost", "run: no-such-program\nneeds: nothing")
  await assert.rejects(call({ name: "lost" }), /no-such-program was not found/)
})

// Writes a sign of life every moment, from a second program that it started.
const HANGS = `import { spawn } from "node:child_process"
import { writeFileSync } from "node:fs"
if (process.argv[2]) setInterval(() => writeFileSync("alive.txt", String(Date.now())), 50)
else spawn(process.execPath, ["make.mjs", "x"], { stdio: "ignore" }), setInterval(() => {}, 1000)`
const alive = (name) => path.join(folder, "home", "workflows", name, "alive.txt")
// Windows needs 0.2 s to end a program, and more when a lot is running
const isDead = async (name) => {
  for (let i = 0; i < 8; i++) {
    const before = readFileSync(alive(name), "utf8")
    await sleep(300)
    if (readFileSync(alive(name), "utf8") === before) return true
  }
  return false
}

test("one that hangs is ended after its time, with everything it started", async () => {
  workflow("hangs", `run: ${NODE} make.mjs\nneeds: nothing\nlimit: 0.03`, HANGS)
  await assert.rejects(call({ name: "hangs" }), /took longer than 0\.03 minutes and was stopped/)
  assert.ok(await isDead("hangs"))
})

test("read accepts a leading title heading and blank lines between header keys", () => {
  const w = read("# My Workflow\n\nabout: makes photos\n\nrun: a.exe --prompt {prompt}\n\nneeds: comfyui\n\nfields:\n  prompt: what to draw\n\nExtra guide text.")
  assert.deepEqual(w.wrong, [])
  assert.equal(w.about, "makes photos")
  assert.equal(w.needs, "comfyui")
  assert.deepEqual(w.fields, { prompt: "what to draw" })
  assert.equal(w.guide, "Extra guide text.")
})

test("execute.after warns when workflow.md run: script does not match the created script file", async () => {
  const wfDir = path.join(folder, "home", "workflows", "mismatch-check")
  const wfPath = path.join(wfDir, "workflow.md")
  const pyPath = path.join(wfDir, "make_sdxl.py")
  project(folder, { "home/workflows/mismatch-check/workflow.md": `about: test\nrun: ${NODE} script.py --prompt {prompt}\nneeds: nothing\nfields:\n  prompt: text\n` })
  const e1 = { status: "completed", tool: "write", input: { path: wfPath }, result: { content: "ok" } }
  await run("tool.execute.after", e1)
  assert.match(e1.result.content[1].text, /"script\.py" in run: does not exist/)

  project(folder, { "home/workflows/mismatch-check/make_sdxl.py": "print('hi')\n" })
  const e2 = { status: "completed", tool: "write", input: { path: pyPath }, result: { content: "ok" } }
  await run("tool.execute.after", e2)
  assert.match(e2.result.content[1].text, /has "script\.py" in run:.*you wrote "make_sdxl\.py"/)

  project(folder, { "home/workflows/mismatch-check/workflow.md": `about: test\nrun: ${NODE} make_sdxl.py --prompt {prompt}\nneeds: nothing\nfields:\n  prompt: text\n` })
  const e3 = { status: "completed", tool: "edit", input: { path: wfPath }, result: { content: "ok" } }
  await run("tool.execute.after", e3)
  assert.equal(e3.result.content, "ok", "no warning once run: matches the script file")
  keep(workflows().find((w) => w.name === "mismatch-check"), { off: true })
})

test("switching workflows off hides them from the AI, and adding a new one makes it appear on the next step", async () => {
  for (const w of workflows()) keep(w, { off: true })
  assert.equal(await sees(), undefined, "no workflow tool when all workflows are switched off")
  await assert.rejects(call({ name: "free-picture", prompt: "x" }), /switched off/)
  keep(workflows().find((w) => w.name === "free-picture"), { off: false })
  const tool = await sees()
  assert.deepEqual(tool.input.properties.name.enum, ["free-picture"])
  assert.doesNotMatch(tool.description, /never start its program with `shell`/i)
  assert.match(tool.description, /use ComfyUI directly with `shell`/i)
  assert.match(tool.description, /add a new workflow/i)
  workflow("custom-job", PICTURE, MAKE)
  assert.deepEqual((await sees()).input.properties.name.enum, ["custom-job", "free-picture"])
  for (const w of workflows()) keep(w, { off: false })
})

test("optional fields marked with ? may be omitted or filled in", async () => {
  const OPT = `about: makes one picture with optional output
run: ${NODE} make.mjs --prompt {prompt} --output {output}
needs: nothing
fields:
  prompt: what is seen
  output?: optional folder or file`
  const w = read(OPT)
  assert.deepEqual(w.wrong, [])
  assert.deepEqual(w.optional, ["output"])
  assert.deepEqual(Object.keys(w.fields), ["prompt", "output"])
  assert.deepEqual(command(w.run, { prompt: "fox" }), [process.execPath, "make.mjs", "--prompt", "fox", "--output", ""])
  workflow("opt-pic", OPT, `import { writeFileSync } from "node:fs"
const args = process.argv.slice(2)
console.log("OUT=" + (args[3] || "DEFAULT"))`)
  const ask = await call({ name: "opt-pic" })
  assert.match(ask.content, /Not started yet: `prompt` is missing/)
  assert.match(ask.content, /- output \(optional\):/)
  assert.doesNotMatch(ask.content, /`output` is missing/)
  const r1 = await call({ name: "opt-pic", prompt: "fox" })
  assert.match(r1.content, /OUT=DEFAULT/)
  const r2 = await call({ name: "opt-pic", prompt: "fox", output: "E:/custom/out.png" })
  assert.match(r2.content, /OUT=E:\/custom\/out\.png/)
  keep(workflows().find((x) => x.name === "opt-pic"), { off: true })
})

test("esc ends the program, but what ComfyUI works on is finished and saved", async () => {
  const stop = async (name, ready) => {
    const esc = new AbortController()
    const waits = call({ name }, { signal: esc.signal })
    waits.catch(() => {})
    while (!existsSync(ready)) await sleep(20)
    esc.abort()
    await assert.rejects(waits, /Stopped by the user/)
  }
  workflow("long", `run: ${NODE} make.mjs\nneeds: nothing`, HANGS)
  await stop("long", alive("long"))
  assert.ok(await isDead("long"))
  const place = path.join(folder, "home", "workflows", "picture")
  workflow("picture", `run: ${NODE} make.mjs\nneeds: comfyui`, `import { writeFileSync } from "node:fs"
writeFileSync("began.txt", ""); setTimeout(() => writeFileSync("picture.png", ""), 400)`)
  await stop("picture", path.join(place, "began.txt"))
  assert.equal(existsSync(path.join(place, "picture.png")), false)
  await sleep(900)
  assert.equal(existsSync(path.join(place, "picture.png")), true)
  end()
})
