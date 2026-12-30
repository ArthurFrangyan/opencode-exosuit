import assert from "node:assert/strict"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, opencode } from "./fake.mjs"

const folder = home()
const { fromApple, fromRegistry, elsewhere } = await import("../src/cards/hardware.js")
const { facts, hands, usable } = await import("../src/cards/facts.js")
const { fit, fitText, gb, need, roomFor, weight } = await import("../src/cards/fit.js")
const { source, suggest } = await import("../src/cards/suggest.js")
const { adapt, madeBy, madeName, rows } = await import("../src/cards/card.js")
const { busy, check, uses } = await import("../src/cards/check.js")
const { allowed, cleanFunctions, inModes, NOTHING, removed, state, summary, tokens } = await import("../src/cards/functions.js")
const { chosenSkills, closeSkills, forAI, functionsOf, keepFunctions, keepSkills, openSkills, opened, origin } = await import("../src/cards/kept.js")
const { default: plugin, clear, onlySkills } = await import("../src/cards/index.js")
const { default: models } = await import("../src/models/index.js")
const { saveConfig, config } = await import("../src/config.js")
const { SETTINGS, writeJson, HOME, readJson } = await import("../src/home.js")
const { broken, checked, lastMeasured, measuredOn, numbers, OWN, settings } = await import("../src/settings.js")
const { today } = await import("../src/measure.js")
const { choices, save, start } = await import("../src/setup/settings.js")
const { arrange } = await import("../src/setup/choose.js")
const { share } = await import("../src/setup/share.js")

// The numbers of a real Qwen 3.5 4B and a real Gemma 4 E4B, as Ollama gives them.
const QWEN = { size: 3324173934, pictures: { "general.parameter_count": 333513216 }, info: { "general.architecture": "qwen35", "qwen35.block_count": 32, "qwen35.embedding_length": 2560, "qwen35.attention.head_count": 16, "qwen35.attention.head_count_kv": 4, "qwen35.attention.key_length": 256, "qwen35.attention.value_length": 256, "qwen35.attention.recurrent_layers": Array.from({ length: 32 }, (_, i) => i % 4 !== 3) } }
const levels = [{ title: "off", value: "none" }, { title: "on", value: "low" }]
const six = { known: true, memory: 6 }

test("three answers: completely, partly, too big. A calculated one says so", () => {
  const model = "nobody:4b" // no measurement
  assert.equal(weight(QWEN).toFixed(1), "2.7") // without the part for pictures
  assert.ok(Math.abs(need(QWEN, 32) - 3.9) < 0.3) // measured: 3.5 with pressed memory
  assert.equal(fit(model, QWEN, 32, six, 17).is, "all")
  assert.match(fitText(fit(model, QWEN, 32, six, 17), six), /^Should fit completely: about 4\.\d GB of 6 GB$/)
  assert.equal(fit(model, QWEN, 64, six, 17).is, "part")
  assert.match(fitText(fit(model, QWEN, 64, six, 17), six), /^Should fit partly, slower/)
  assert.equal(fit(model, { ...QWEN, size: 40e9 }, 16, six, 17).is, "big")
  assert.match(fitText(fit(model, { ...QWEN, size: 40e9 }, 16, six, 17), six), /^Too big: it needs about 40 GB, this PC has about 17 GB/)
})
test("without a graphics card, or with one nobody knows, it says that", () => {
  assert.match(fitText(fit("nobody:4b", QWEN, 32, { memory: 0 }, 17), { memory: 0 }), /^Runs without a graphics card, slower/)
  const unknown = { known: false, memory: undefined }
  assert.match(fitText(fit("nobody:4b", QWEN, 32, unknown, 17), unknown), /^Needs about 4\.\d GB\. Your graphics card is not known/)
  assert.equal(fitText(fit("nobody:4b", {}, 32, six, 17), six), "") // nothing known about the model: rather no answer
})
test("the biggest context that fits completely is suggested, but not more than 64k", () => {
  const steps = [12, 16, 24, 32, 48, 64, 96, 128]
  assert.equal(roomFor("nobody:4b", QWEN, steps, six), 32)
  assert.equal(roomFor("nobody:4b", QWEN, steps, { memory: 24 }), 64)
  assert.equal(roomFor("nobody:4b", { ...QWEN, size: 9e9 }, steps, six), undefined)
})

test("the best source wins, and the word behind the value names it", () => {
  const known = { ...QWEN, most: 256, levels, temperature: 1, thinking: "low" }
  const tested = suggest("qwen3.5:4b", known, six)
  assert.deepEqual([tested.temperature.value, tested.temperature.from, tested.context.from], [0.7, "maker's advice", "tested"], "only the speed was measured")
  assert.equal(suggest("qwen3.5:4b", known, { memory: 0 }).context.from, "careful guess", "another PC's card does not use this card's speeds")
  const nobody = suggest("nobody:4b", known, six)
  assert.deepEqual([nobody.context.value, nobody.context.from], [32, "calculated"])
  assert.deepEqual([nobody.temperature.value, nobody.temperature.from], [1, "from the maker"])
  assert.deepEqual([nobody.thinking.value, nobody.thinking.from], ["low", "from the maker"])
  const guess = suggest("nobody:4b", { levels: [] }, { memory: undefined })
  assert.deepEqual([guess.context.value, guess.context.from, guess.thinking], [16, "careful guess", undefined])
  writeJson(path.join(HOME, "my-card.json"), { models: { "nobody:4b": { 16: { read: 900, write: 40 } } } })
  assert.deepEqual([suggest("nobody:4b", known, six).context.value, suggest("nobody:4b", known, six).context.from], [32, "calculated"]) // one small size says nothing about bigger ones
  writeJson(path.join(HOME, "my-card.json"), { models: { "nobody:4b": { 16: { read: 900, write: 40 }, 24: { read: 900, write: 20 } } } })
  assert.deepEqual([suggest("nobody:4b", known, six).context.value, suggest("nobody:4b", known, six).context.from], [16, "measured here"])
  writeJson(path.join(HOME, "my-card.json"), {})
  // Without a card with results the file about the model says it, also for a changed version of it
  const said = (id) => Object.values(suggest(id, { ...known, temperature: 1 }, six).temperature)
  assert.deepEqual(said("ministral-3:3b"), [0.1, "maker's advice", "Its maker recommends it."])
  assert.deepEqual(said("phi4-mini:latest"), [0, "maker's example", "Its maker uses it in the examples."])
  assert.deepEqual(said("gemma4:e4b"), [1, "maker's advice", "Its maker recommends it."])
  assert.deepEqual([suggest("hf.co/somebody/Qwen3.5-4B-Other-GGUF:Q4_K_M", known, six).temperature.value, suggest("hf.co/somebody/Qwen3.5-4B-Other-GGUF:Q4_K_M", known, six).thinking.value], [0.7, "none"])

  assert.equal(source("context", 32, nobody, known, {}), "calculated")
  assert.equal(source("context", 48, nobody, known, {}), "your choice")
  assert.equal(source("context", 48, nobody, known, { context: 48 }), "in use now")
  assert.equal(source("context", 48, nobody, known, { context: 48 }, { context: 48 }), "from the card")
  assert.equal(source("temperature", undefined, nobody, known, {}), "from the maker")
})

test("models that cannot use functions are recognized", async () => {
  assert.equal(hands("nobody:4b", { tools: false }).is, false)
  for (const id of ["nobody:4b", "qwen3.5:4b"]) assert.deepEqual([hands(id, { tools: true }).is, hands(id, { tools: true }).text], [undefined, "Has functions. How well it uses them is not known"])
  assert.match(hands("phi4-mini:latest", { tools: true }).text, /^Gets no functions in its shared setting/)
  writeJson(path.join(HOME, "my-card.json"), { functions: { "talker:4b": { right: 0, of: 5 }, "half:4b": { right: 3, of: 5 } } })
  assert.match(hands("talker:4b", { tools: true }).text, /^Only for talking: it used no function in 5 tries/)
  assert.equal(hands("half:4b", { tools: true }).is, "sometimes")
})

test("the check counts functions that were used in the right way, and keeps older measurements", async () => {
  writeJson(path.join(HOME, "my-card.json"), { models: { "a:4b": { 16: { read: 900, write: 40 } } } })
  const fake = await ollama(["a:4b"], (url, body) => {
    if (url === "/api/tags") return { models: [{ name: "a:4b", size: 3e9 }] }
    if (url === "/api/version") return { version: "1.0" }
    if (url === "/api/ps") return { models: [{ name: "a:4b", size: 3.2e9, size_vram: 3.2e9 }] }
    if (url !== "/api/chat") return
    if (!body.tools) return { prompt_eval_count: 1000, prompt_eval_duration: 1e9, eval_count: 50, eval_duration: 1e9 }
    const asked = body.messages.at(-1).content
    if (/notes\.txt/.test(asked)) return { message: { tool_calls: [{ function: { name: "read", arguments: { path: "notes.txt" } } }] } }
    if (/dragon/.test(asked)) return { message: { tool_calls: [{ function: { name: "read", arguments: { path: "dragon" } } }] } } // the wrong one
    return { message: { content: "I would open the file." } }
  })
  const said = []
  const { speed, functions } = await check(fake.url, "a:4b", { context: 32, thinks: false }, (text) => said.push(text))
  assert.deepEqual([speed.write, functions, checked("a:4b"), said.length], [50, { right: 1, of: 5 }, { right: 1, of: 5 }, 2])
  assert.deepEqual(Object.keys(readJson(path.join(HOME, "my-card.json")).models["a:4b"]), ["16", "32"])
  assert.equal(fake.calls.find(([url, body]) => url === "/api/chat" && body.tools)[1].think, false)
  const day = today()
  assert.deepEqual([lastMeasured("a:4b"), measuredOn(numbers("a:4b"), 32)], [day, day], "a number without a day cannot be judged later")
  assert.equal(measuredOn(numbers("a:4b"), 16), undefined, "it was there before, without a day. A new one next to it says nothing about it")
  assert.equal(lastMeasured("b:4b"), undefined)
  fake.close()
  const no = await ollama([], (url) => (url === "/api/chat" ? 400 : undefined))
  await assert.rejects(uses(no.url, "b:4b", { context: 16 }), /Ollama said/) // another error is not "it cannot"
  no.close()
})
test("models that somebody uses right now are named before a check", async () => {
  const fake = await ollama([], () => ({ models: [{ name: "a:4b-32k" }, { name: "other:9b" }] }))
  assert.deepEqual(await busy(fake.url, "a:4b"), ["other:9b"])
  fake.close()
})
test("a size that cannot be true is not written down", async () => {
  const { measure } = await import("../src/measure.js")
  const fake = await ollama([], (url) => (url === "/api/tags" ? { models: [{ name: "g:4b", size: 6e9 }] } : url === "/api/version" ? { version: "1.0" } : url === "/api/ps" ? { models: [{ name: "g:4b", size: 0.4e9, size_vram: 0.4e9 }] } : { prompt_eval_count: 1000, prompt_eval_duration: 1e9, eval_count: 50, eval_duration: 1e9 }))
  assert.deepEqual((await measure(fake.url, "g:4b", { sizes: [16] }))[16], { read: 1000, write: 50, day: today(), engine: "Ollama" })
  fake.close()
})

test("what a model cannot do is left out, and it is said", () => {
  const card = { context: 512, opencode: { body: { temperature: 0.2 }, settings: { reasoningEffort: "low" }, variants: [{ id: "thinking", settings: { reasoningEffort: "low" } }, { id: "strict", body: { temperature: 0.1 } }] } }
  const { setting, notes } = adapt(card, { most: 256, levels: [], info: { a: 1 } })
  assert.deepEqual([setting.context, setting.opencode.settings, setting.opencode.variants.map((v) => v.id), notes.length], [256, undefined, ["strict"], 2])
  const other = adapt({ context: 16, opencode: { settings: { reasoningEffort: "high" } } }, { most: 256, levels, info: { a: 1 } })
  assert.deepEqual([other.setting.opencode.settings.reasoningEffort, other.notes], ["low", []])
  assert.deepEqual(adapt(card, { levels: [], info: {} }), { setting: card, notes: [] }) // Ollama is silent: nothing is judged
})
test("a card shows its values next to the ones in use", () => {
  const card = { context: 32, opencode: { body: { temperature: 0.2 } } }
  assert.deepEqual(rows(card, { context: 16, temperature: undefined, thinking: undefined }, { levels, temperature: 1, thinking: "low" }), [["Context", "32k", "now 16k"], ["Temperature", "0.2", "now 1, from the maker"], ["Thinking", "on, from the maker", ""]])
})
test("a name nobody has to type", () => {
  assert.equal(madeName({ model: "a:latest", memory: 6 }), "a, 6 GB")
  assert.equal(madeName({ model: "a:4b", label: "A 4B", memory: undefined }), "A 4B")
  assert.equal(madeName({ model: "a:4b", memory: 6 }, (name) => ["a:4b, 6 GB", "a:4b, 6 GB (2)"].includes(name)), "a:4b, 6 GB (3)")
})

test("a card can be saved without any question, and shared later", async () => {
  const model = "qwen3.5:4b"
  const { setting, file } = save({ ...start(model), name: "Mine", memory: undefined })
  assert.deepEqual([setting.by, setting.tested, madeBy(setting, undefined), madeBy(setting, "Emma")], [undefined, undefined, "you", "you"])
  assert.equal(path.basename(file), "mine.json")
  const saved = settings().find((s) => s.id === "my/mine")
  assert.throws(() => share(saved, "", folder), /cannot be shared yet/)
  assert.match(share({ ...saved, by: "Emma", memory: 6, tested: "a little" }, "good", folder), /emma-mine\.json$/)
  // The file name of a card from somebody else is not taken over
  writeJson(path.join(OWN, "yours.json"), { name: "Other", by: "Emma", model, context: 16 })
  assert.equal(path.basename(save({ ...start(model), name: "Yours" }).file), "yours-2.json")
})
test("a card of somebody else is not called yours", () => {
  assert.equal(madeBy({ own: true, by: "Emma" }, undefined), "Emma")
  assert.equal(madeBy({ own: true, by: "Emma" }, "Emma"), "you")
  assert.equal(madeBy({ by: "exosuit" }, undefined), "exosuit")
})
test("one broken file is named, the others still work", () => {
  mkdirSync(OWN, { recursive: true })
  writeFileSync(path.join(OWN, "half.json"), "{ \"name\": ")
  writeFileSync(path.join(OWN, "strange.json"), '{ "model": "a:4b", "context": "much" }')
  assert.deepEqual(broken().map((b) => path.basename(b.file)), ["half.json", "strange.json"])
  assert.ok(settings().some((s) => s.name === "Mine"))
})
test("cards for a bigger graphics card come later, the nearest one first", () => {
  const card = (id, memory) => ({ id, name: id, model: "a:4b", memory, context: 16, by: "x" })
  const list = arrange([card("big", 24), card("eight", 8), card("six", 6), card("none", 0)], [], ["a:4b"], undefined, 8)
  assert.deepEqual(list.map((x) => x.value), ["eight", "six", "none", "big"])
  assert.equal(list.at(-1).footer, "for a bigger card")
})

test("the memory of other graphics cards", () => {
  const key = String.raw`HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}`
  const sizes = `\r\n${key}\\0000\r\n    HardwareInformation.qwMemorySize    REG_QWORD    0x400000000\r\n\r\n${key}\\0001\r\n    HardwareInformation.qwMemorySize    REG_QWORD    0x20000000\r\n`
  const names = `\r\n${key}\\0000\r\n    DriverDesc    REG_SZ    AMD Radeon RX 7800 XT\r\n\r\n${key}\\0001\r\n    DriverDesc    REG_SZ    AMD Radeon(TM) Graphics\r\n`
  assert.deepEqual(fromRegistry(sizes, names), { name: "AMD Radeon RX 7800 XT", memory: 16 })
  assert.equal(fromRegistry("", ""), undefined)
  assert.deepEqual([fromApple("Apple M3", 16 * 1024 ** 3).memory, fromApple("Apple M3 Max", 64 * 1024 ** 3).memory], [10, 48])
  assert.deepEqual([elsewhere("http://127.0.0.1:11434/v1"), elsewhere("http://192.168.1.5:11434/v1")], [false, true])
})

const ask = [{ action: "*", resource: "*", effect: "deny" }, { action: "read", resource: "*", effect: "allow" }, { action: "shell", resource: "*", effect: "ask" }]
test("a card can never allow more than the mode, and it says what is missing", () => {
  assert.deepEqual(["read", "shell", "skill"].map((a) => allowed(ask, a)), [true, true, false])
  assert.equal(allowed([{ action: "skill", resource: "*", effect: "deny" }, { action: "skill", resource: "tidy", effect: "allow" }], "skill"), true)
  const modes = [{ title: "Manual", permissions: ask }, { title: "Plan", permissions: [...ask, { action: "shell", resource: "*", effect: "deny" }] }]
  assert.deepEqual(inModes(modes, "commands"), { not: ["Plan"], none: false })
  assert.equal(state({ helpers: "on" }, "helpers", modes), "off")
  assert.equal(summary(undefined, modes), "files, commands")
  assert.equal(summary({ skills: "ai" }, modes), "files, commands, skills") // this can be allowed from the window
  assert.equal(summary({ skills: "hand", helpers: "off" }, []), "all but helpers and skills")
  assert.equal(summary(NOTHING, modes), "none, only for talking")
  assert.ok(tokens(undefined, modes) < tokens(undefined, []))
})
test("only known functions get in, also from a newer version", () => {
  assert.deepEqual(cleanFunctions({ files: "read", web: "maybe", future: "on", toString: "off" }), { files: "read" })
  assert.equal(cleanFunctions({ web: 1 }), undefined)
  assert.deepEqual([...removed({ files: "read" }).tools], ["edit", "write", "patch"])
})

const list = (...ids) => `<available_skills>\n${ids.map((id) => `  <skill>\n    <id>${id}</id>\n    <name>${id}</name>\n    <description>does ${id}</description>\n  </skill>`).join("\n")}\n</available_skills>`
const request = (model, providerID = "ollama") => {
  const text = `Skills provide specialized instructions.\n${list("tidy", "letter")}`
  return { model: { providerID, id: model }, tools: Object.fromEntries(["read", "edit", "shell", "question", "skill", "note"].map((name) => [name, {}])), system: [{ text: `Rules.\n\n${text}\n\nToday.`, metadata: { experimental: { instructions: [{ key: "core/skill-guidance", text }, { key: "core/date", text: "Today." }] } } }], messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }, { role: "system", content: [{ type: "text", text: `${text}\n\nA new day.` }] }, { role: "system", content: [{ type: "text", text }] }] }
}
test("what is switched off goes out of the request, only for this model", async () => {
  const { ctx, run } = opencode(folder)
  ctx.skill = { list: async () => ({ data: [{ id: "tidy", description: "x", path: "/a/.claude/skills/tidy/SKILL.md" }, { id: "letter", description: "x", path: "/a/opencode/skills/letter/SKILL.md" }] }) }
  await plugin.setup(ctx)
  const untouched = JSON.stringify(request("a:4b"))
  assert.equal(JSON.stringify(await run("session.context", request("a:4b"))), untouched)

  keepFunctions("a:4b", { questions: "off", files: "read", skills: "hand" })
  const event = await run("session.context", request("a:4b"))
  assert.deepEqual(Object.keys(event.tools), ["read", "shell", "note"])
  assert.equal(event.system[0].text, "Rules.\n\nToday.")
  assert.equal(event.messages.length, 2) // the date stays
  assert.equal(event.messages[1].content[0].text, "A new day.")
  for (const other of [request("b:4b"), request("a:4b", "openai")]) assert.equal(JSON.stringify(await run("session.context", other)), untouched.replace("a:4b", other.model.id).replace('"ollama"', `"${other.model.providerID}"`))

  keepFunctions("a:4b", { skills: "ai" }) // skills of other programs are not offered on their own
  const ai = await run("session.context", request("a:4b"))
  assert.match(ai.system[0].text, /<id>letter/)
  assert.doesNotMatch(ai.system[0].text + JSON.stringify(ai.messages), /tidy/)
  keepSkills(["tidy"])
  assert.match((await run("session.context", request("a:4b"))).system[0].text, /<id>tidy/)
  keepSkills([])
  assert.equal((await run("session.context", request("a:4b"))).tools.skill, undefined)

  keepFunctions("a:4b", NOTHING)
  assert.deepEqual((await run("session.context", request("a:4b"))).tools, {})
  keepFunctions("a:4b", undefined)
  assert.equal(functionsOf("a:4b"), undefined)
})
test("a model without functions gets none, also if OpenCode sends them", async () => {
  const [one, other] = [opencode(folder), opencode(folder)]
  await plugin.setup(one.ctx)
  writeJson(SETTINGS, { providers: { ollama: { models: { "a:4b": { capabilities: { tools: false } }, "b:4b": {} } } } })
  const names = async (id) => Object.keys((await one.run("session.context", request(id))).tools)
  assert.deepEqual([await names("a:4b"), (await names("b:4b")).length], [[], 6])
  keepFunctions("a:4b", { files: "read" }) // chosen in /models, that counts more
  assert.deepEqual(await names("a:4b"), ["read", "shell", "question", "skill", "note"])
  keepFunctions("a:4b", undefined)
  // Ollama answers with an error if a model gets functions it was not made for
  const fake = await ollama(["talker:4b", "worker:4b"], (url, body) => (url === "/api/show" ? { capabilities: ["completion", ...(body.model === "worker:4b" ? ["tools"] : [])] } : undefined))
  writeJson(SETTINGS, { providers: { ollama: { settings: { baseURL: fake.url }, models: {} } } })
  other.ctx.model = { transform: async () => {}, reload: async () => {} }
  await models.setup(other.ctx)
  await new Promise((done) => setTimeout(done, 200))
  const left = async (id, provider) => Object.keys((await other.run("session.context", request(id, provider))).tools).length
  assert.deepEqual([await left("talker:4b"), await left("worker:4b"), await left("unknown:4b"), await left("talker:4b", "openai")], [0, 6, 6, 6])
  fake.close()
})
test("allowing skills adds one line, the others do not get them, and the last one takes the line away", async () => {
  const rules = [{ action: "*", resource: "*", effect: "deny" }]
  writeJson(SETTINGS, { permissions: rules })
  openSkills()
  keepFunctions("a:4b", { skills: "ai" })
  assert.deepEqual([readJson(SETTINGS).permissions.length, opened()], [2, true])
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  assert.equal((await run("session.context", request("b:4b"))).tools.skill, undefined)
  assert.equal((await run("session.context", request("x", "openai"))).tools.skill, undefined)
  keepFunctions("a:4b", { skills: "hand" })
  assert.deepEqual([readJson(SETTINGS).permissions, opened()], [rules, false])
})
test("where a skill came from", () => {
  assert.deepEqual([String.raw`C:\me\.claude\skills\a\SKILL.md`, "/me/.agents/skills/a/SKILL.md", "/me/opencode/skills/a/SKILL.md", "opencode:a"].map(origin), ["Claude", ".agents", undefined, undefined])
  keepSkills(undefined) // nobody decided yet
  const skills = [{ id: "a", description: "x", path: "/.claude/skills/a" }, { id: "b", description: "x", path: "/b" }, { id: "c", path: "/c" }, { id: "d", description: "x", autoinvoke: false, path: "/d" }]
  assert.deepEqual(forAI(skills).map((s) => s.id), ["b"])
  assert.deepEqual(forAI(skills, ["a", "c", "d"]).map((s) => s.id), ["a"])
})

test("only models that can answer are offered, and what Ollama says is read", async () => {
  const fake = await ollama([], (url) => (url === "/api/tags" ? { models: [{ name: "a:4b", size: 5, capabilities: ["completion"] }, { name: "search:latest", capabilities: ["embedding"] }, { name: "old:1b" }] } : { capabilities: ["completion"], thinking: { values: [false, true], default: true }, parameters: "temperature 0.6", model_info: { "x.context_length": 131072 } }))
  writeJson(SETTINGS, { providers: { ollama: { settings: { baseURL: fake.url }, models: {} } } })
  assert.deepEqual(await choices(), ["a:4b", "old:1b"])
  assert.deepEqual(await usable(["search:latest"]), [])
  const { most, temperature, thinking, tools, size } = await facts("a:4b")
  assert.deepEqual({ most, temperature, thinking, tools, size }, { most: 128, temperature: 0.6, thinking: "low", tools: false, size: 5 })
  fake.close()
  assert.deepEqual((await facts("a:4b")).levels, []) // no answer: the window still opens
  await assert.rejects(choices(), (error) => error.code === "NO_OLLAMA")
})
test("less than 1 GB is said in MB", () => assert.deepEqual([gb(0.31), gb(0.04), gb(1), gb(9.94), gb(12.4)], ["310 MB", "40 MB", "1.0 GB", "9.9 GB", "12 GB"]))
