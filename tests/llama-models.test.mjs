import assert from "node:assert/strict"
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { freePort, gguf, home, opencode, project } from "./fake.mjs"

const folder = home()
const BASE = `http://127.0.0.1:${await freePort()}`
const INI = path.join(folder, "llama.ini")
const RUN = path.join(folder, "home", "llama-run.ini")
const MB = 1024 ** 2

const under = (arch, values) => ({ "general.architecture": arch, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [`${arch}.${k}`, v])) })
// The numbers from the files of these models
const QWEN = under("qwen35", { block_count: 32, embedding_length: 2560, context_length: 262144, "attention.head_count": 16, "attention.head_count_kv": 4, "attention.key_length": 256, "attention.value_length": 256, full_attention_interval: 4, "ssm.inner_size": 4096, "ssm.state_size": 128, "ssm.group_count": 16, "ssm.conv_kernel": 4 })
const GEMMA = under("gemma4", { block_count: 42, embedding_length: 2560, "attention.head_count": 8, "attention.head_count_kv": 2, "attention.key_length": 512, "attention.value_length": 512, "attention.key_length_swa": 256, "attention.value_length_swa": 256, "attention.sliding_window": 512, "attention.shared_kv_layers": 18, "attention.sliding_window_pattern": Array.from({ length: 42 }, (_, i) => i % 6 !== 5) })
const PHI = under("phi3", { block_count: 32, embedding_length: 3072, "attention.head_count": 24, "attention.head_count_kv": 8, "attention.sliding_window": 262144 })

const file = (name) => path.join(folder, name)
writeFileSync(file("qwen-Q4_K_M.gguf"), gguf({ ...QWEN, "general.name": "Qwen", "tokenizer.ggml.tokens": Array(3000).fill("word"), "tokenizer.chat_template": "{% if enable_thinking %} {{ tools }}" }))
writeFileSync(file("eyes.gguf"), gguf({ "clip.has_vision_encoder": true }))
writeFileSync(file("phi.UD-Q4_K_XL.gguf"), gguf(PHI))
writeFileSync(file("new.gguf"), gguf(under("other", { block_count: 4, embedding_length: 64, "attention.head_count": 4, "ssm.state_size": 16 })))
const START = `; a note\nversion = 1\n\n[*]\ncache-type-k = q8_0\nctv = q8_0\n\n[qwen]\nmodel = ${file("qwen-Q4_K_M.gguf")}\nmmproj = ${file("eyes.gguf")}\nc = 32768 \n; mine\n\n[phi]\nm = ${file("phi.UD-Q4_K_XL.gguf")}\nctx-size = 16384\n\n[new]\nmodel = ${file("new.gguf")}\nc = 4096\n\n[gone]\nmodel = ${file("gone.gguf")}\nc = 4096\n`
const fresh = () => writeFileSync(INI, START)
fresh()
project(folder, {
  "opencode/opencode.json": JSON.stringify({ providers: { llama: { settings: { baseURL: `${BASE}/v1`, apiKey: "secret" } } } }),
  "home/exosuit.json": JSON.stringify({ llama: { program: [process.execPath, fileURLToPath(new URL("llama-server.mjs", import.meta.url))], settings: INI, env: { ASKED: path.join(folder, "asked.txt") } } }),
})
const { chats, llama, models } = await import("../src/engines/llama.js")
const { bounds, growing, prepare } = await import("../src/engines/llama-models.js")
const { say, sizes } = await import("../src/engines/llama-sizes.js")
const { parse } = await import("../src/engines/gguf.js")
const tell = async (body) => await (await fetch(`${BASE}/test`, { method: "POST", headers: { Authorization: "Bearer secret" }, body: JSON.stringify(body) })).json()

test("the size of a chat is the one llama.cpp says for these models", () => {
  const mb = (...a) => Object.fromEntries(Object.entries(sizes(...a, "q8_0", "q8_0")).map(([k, v]) => [k, Math.round((v / MB) * 100) / 100]))
  assert.deepEqual(mb(QWEN, 32768), { chat: 544 + 50.25, each: 50.25 })
  assert.deepEqual(mb(QWEN, 16384), { chat: 272 + 50.25, each: 50.25 })
  assert.deepEqual(mb(PHI, 16384), { chat: 1088 })
  assert.deepEqual(mb({ ...PHI, "phi3.attention.sliding_window": 512 }, 256), { chat: 17 }, "a window larger than the context does nothing")
  assert.deepEqual(mb(GEMMA, 16384), { chat: 146.63, each: 10.63 })
  assert.equal(sizes(QWEN, 32768).chat - sizes(QWEN, 32768).each, 1024 * MB, "without a smaller type for the cache")
})

test("a size below 1 GB is said in MB", () => {
  assert.deepEqual([say(300 * MB), say(1023 * MB), say(1024 * MB), say(3061 * MB)], ["300 MB", "1023 MB", "1.0 GB", "3.0 GB"])
})

test("a model nobody has a calculation for gets none", () => {
  assert.equal(sizes(under("other", { block_count: 4, embedding_length: 64, "attention.head_count": 4, "ssm.state_size": 16 }), 4096), undefined)
  assert.equal(sizes({ ...PHI, "phi3.attention.sliding_window": 512 }, 4096), undefined)
  assert.equal(sizes(QWEN, 4096, "something"), undefined)
  assert.equal(sizes({}, 4096), undefined)
})

test("facts come from the files, and nothing is started", async () => {
  const [qwen, phi, , gone] = await models.facts()
  assert.deepEqual({ ...qwen, bytes: 0 }, { id: "qwen", file: file("qwen-Q4_K_M.gguf"), bytes: 0, eyes: statSync(file("eyes.gguf")).size, params: 42, quant: "Q4_K_M", most: 262144, context: 32768, thinks: true, tools: true, pictures: true, sound: false, name: "Qwen", maker: undefined, base: undefined })
  assert.equal(phi.quant, "UD-Q4_K_XL")
  assert.equal(phi.thinks, false)
  assert.equal(phi.eyes, undefined)
  assert.deepEqual(gone, { id: "gone", file: file("gone.gguf"), context: 4096, missing: true })
  assert.equal((await fetch(`${BASE}/health`).catch(() => undefined))?.ok, undefined)
  assert.throws(() => parse(gguf(QWEN).subarray(0, 300)), /more to read/)
  assert.throws(() => parse(Buffer.from("something else")), /no GGUF/)
})

writeFileSync(file("gemma.gguf"), gguf(GEMMA))
const save = (chat, count) => Math.ceil((chat + count * 50.25) * 1.01) * MB

test("levels: from the least RAM to the most, for every context at once", async () => {
  const qwen = await models.plan("qwen")
  assert.deepEqual(qwen.levels(32768), [
    { key: "least", checkpoints: 3, step: 8192, ram: 150.75 * MB, save: save(594.25, 3) },
    { key: "less", checkpoints: 7, step: 8192, ram: 351.75 * MB, save: save(594.25, 7) },
    { key: "balanced", checkpoints: 10, step: 8192, ram: 502.5 * MB, save: save(594.25, 10) },
    { key: "more", checkpoints: 14, step: 8192, ram: 703.5 * MB, save: save(594.25, 14) },
  ])
  const [small, large] = [16384, 65536].map((context) => qwen.levels(context))
  assert.deepEqual(small.map((l) => l.ram), large.map((l) => l.ram), "a checkpoint is as large in a long chat as in a short one")
  assert.equal(large[2].save, save(1138.25, 10))
  assert.deepEqual(qwen.at(65536, 16), { ram: 804 * MB, save: save(1138.25, 16) })
  const phi = await models.plan("phi")
  assert.deepEqual(phi.levels(16384), [], "it needs no checkpoints")
  assert.deepEqual(phi.at(16384, 5), { ram: 0, save: Math.ceil(1088 * 1.01) * MB })
  const other = await models.plan("new")
  assert.deepEqual([other.levels(4096), other.at(4096, 5)], [[], undefined], "not known, so nothing is said")
})

test("a level that makes next to no difference is not offered", async () => {
  writeFileSync(INI, `[gemma]\nmodel = ${file("gemma.gguf")}\nctk = q8_0\nctv = q8_0\nc = 16384\n; exosuit-level = least\n`)
  assert.deepEqual((await models.plan("gemma")).levels(16384).map((l) => l.key), ["balanced"])
  assert.equal((await models.settings("gemma")).level, "balanced")
  fresh()
})

test("a level stays a level, numbers of one's own stay as they are", async () => {
  assert.deepEqual(await models.settings("qwen"), { context: 32768, mapping: false, level: "balanced", checkpoints: 10, step: 8192, ram: 502.5 * MB, save: save(594.25, 10) })
  assert.deepEqual(await models.settings("phi"), { context: 16384, mapping: false, ram: 0, save: Math.ceil(1088 * 1.01) * MB })
  assert.deepEqual(await models.settings("new"), { context: 4096, mapping: false })
  await models.change({ qwen: { level: "less" } })
  await models.change({ qwen: { context: 16384 }, phi: { context: 8192 } })
  assert.deepEqual(await models.settings("qwen"), { context: 16384, mapping: false, level: "less", checkpoints: 7, step: 8192, ram: 351.75 * MB, save: save(322.25, 7) })
  await models.change({ qwen: { step: 4096 } })
  const { level, checkpoints, step } = await models.settings("qwen")
  assert.deepEqual([level, checkpoints, step], ["own", 7, 4096], "the number that was not touched stays")
  await models.change({ qwen: { context: 32768, level: "balanced" }, phi: { context: 16384 } })
  assert.equal(readFileSync(INI, "utf8"), START.replace("c = 32768 ", "c = 32768").replace("ctx-size = 16384", "c = 16384"), "everything else in the file stays")
})

test("memory mapping: off, unless somebody chose it", async () => {
  fresh()
  await models.change({ new: { mapping: true } })
  assert.equal((await models.settings("new")).mapping, true, "also for a model we cannot calculate")
  await prepare(INI)
  assert.match(readFileSync(RUN, "utf8"), /\[new\][^[]*load-mode = auto\n/)
  assert.match(readFileSync(RUN, "utf8"), /\[qwen\][^[]*load-mode = none\n/)
  writeFileSync(INI, START.replace("[*]\n", "[*]\nload-mode = mmap\n"))
  assert.equal((await models.settings("qwen")).mapping, true, "chosen for all models")
  await models.change({ qwen: { mapping: false } })
  assert.equal((await models.settings("qwen")).mapping, false)
  fresh()
})

test("the newest chat always finds room: no limit smaller than the largest chat", async () => {
  writeFileSync(INI, START.replace("[*]\n", `[*]\ncache-disk = ${file("chats")}\ncache-disk-max-size = 102400\n`))
  const { least } = await chats.state()
  assert.equal(least * 1024, save(594.25, 10) / MB, "Qwen with a full context here, Phi needs less")
  await assert.rejects(chats.limit(1), /can take 1\.1 GB\. .* would not be saved/)
  assert.equal((await chats.state()).limit, 100)
  await chats.limit(1.2)
  await assert.rejects(models.change({ qwen: { level: "more" } }), /would not be saved/)
  await assert.rejects(models.change({ qwen: { context: 65536 } }), /would not be saved/)
  await models.change({ qwen: { level: "less" } })
  await chats.limit(2)
  await models.change({ qwen: { level: "more" } })
  assert.equal((await models.settings("qwen")).checkpoints, 14)
  fresh()
})

test("a wrong value changes nothing", async () => {
  fresh()
  for (const edit of [{ checkpoints: 0 }, { checkpoints: 2.5 }, { step: "often" }, { context: null }, { save: 5 }, { level: "own" }, { level: "toString" }, { level: "less", step: 4096 }, { mapping: "auto" }]) await assert.rejects(models.change({ phi: { context: 4096 }, qwen: edit }), /cannot be/)
  await assert.rejects(models.change({ nobody: { context: 4096 } }), /no model/)
  await assert.rejects(models.change({ nobody: { step: 4096 } }), /no model/)
  assert.equal(readFileSync(INI, "utf8"), START)
})

test("llama.cpp gets the values filled in, the user's file stays as it is", async () => {
  writeFileSync(INI, START.replace("; mine", "cache-ram = 900\n; mine").replace("ctx-size = 16384", "ctx-size = 16384\nctxcp = 5"))
  const before = readFileSync(INI, "utf8")
  await prepare(INI)
  assert.equal(readFileSync(INI, "utf8"), before)
  const run = readFileSync(RUN, "utf8")
  assert.match(run, /\[qwen\][^[]*cache-ram = 900\n; mine\nload-mode = none\nctx-checkpoints = 10\ncheckpoint-min-step = 8192\n/, "an own limit counts")
  assert.match(run, /\[phi\][^[]*ctxcp = 5\nload-mode = none\ncache-ram = 1099\n/)
  assert.match(run, /\[new\]\nmodel = .*\nc = 4096\nload-mode = none\n\n/)
  fresh()
})

test("too little memory is known before a model is loaded, with the exact numbers", async (t) => {
  writeFileSync(file("big-qwen.gguf"), readFileSync(file("qwen-Q4_K_M.gguf")))
  writeFileSync(INI, `${START}\n[big]\nmodel = ${file("big-qwen.gguf")}\nmmproj = ${file("eyes.gguf")}\nc = 32768\nflash-attn = on\n`)
  let free = 100 * 1024 * MB
  t.mock.method(os, "freemem", () => free)
  const asked = () => readFileSync(file("asked.txt"), "utf8").trim().split("\n").map((l) => Number(/-c (\d+)/.exec(l)[1]))
  assert.deepEqual(await Promise.all([llama.room("qwen"), llama.room("qwen")]), [{ missing: 0 }, { missing: 0 }])
  assert.deepEqual(asked(), [32768, 49152], "plenty of RAM: only asked for what the next size takes, once for the question and its title")
  assert.equal(growing("qwen", 32768, 49152), 100 * MB)
  assert.equal(growing("qwen", 49152, 65536), undefined)
  await llama.room("qwen")
  assert.equal(asked().length, 2, "and never again")
  free = 1000 * MB
  const inRam = (2000 + 200 + 50 + 600 + 502.5) * MB // model, context, work, llama.cpp itself, 10 checkpoints
  assert.deepEqual(await llama.room("qwen"), { need: 4000 * MB + inRam, vram: 4000 * MB, ram: free, missing: inRam - free })
  assert.match(readFileSync(file("asked.txt"), "utf8"), /-m .*qwen-Q4_K_M.gguf --cache-type-k q8_0 -ctv q8_0 --mmproj .*eyes.gguf -c 32768 --host/, "with the settings that count, without the others")
  const big = await llama.room("big")
  assert.deepEqual(big, { need: 2400 * MB + inRam + 1000 * MB, vram: 2400 * MB, ram: free, missing: inRam + 1000 * MB - free }, "5 layers and 300 MB for the pictures on the card, the rest in RAM")
  assert.equal(big.need - big.vram - big.ram, big.missing, "the numbers add up")
  await models.change({ qwen: { mapping: true, level: "least" } })
  assert.equal((await llama.room("qwen")).need, (4000 + 200 + 50 + 600 + 150.75) * MB, "with memory mapping the model's part does not count")
  free = 3400 * MB
  assert.equal((await llama.room("phi")).missing, 0, "enough, no checkpoints")
  assert.equal(await llama.room("gone"), undefined)
  assert.equal((await fetch(`${BASE}/health`).catch(() => undefined))?.ok, undefined, "nothing was started for it")
  fresh()
})

test("how much memory a model takes: said at once for every context, and only as sure as it is", async (t) => {
  writeFileSync(INI, `${START}\n[big]\nmodel = ${file("big-qwen.gguf")}\nmmproj = ${file("eyes.gguf")}\nc = 32768\nub = 1024\nflash-attn = on\n`)
  rmSync(file("home/llama-needs.json"), { force: true })
  let free = 100 * 1024 * MB
  t.mock.method(os, "freemem", () => free)
  t.mock.method(os, "totalmem", () => 16000 * MB)
  const [k32, k40, k48, k128] = [32, 40, 48, 128].map((k) => k * 1024)
  const chat = (context, batch) => sizes(QWEN, context, "q8_0", "q8_0").chat + context * (7168 + 4 * batch)
  const files = (name) => statSync(file(name)).size + statSync(file("eyes.gguf")).size
  const kept = (count) => count * 50.25 * MB // checkpoints

  const before = await models.memory("qwen")
  assert.deepEqual([before.model, before.free, before.total], [files("qwen-Q4_K_M.gguf"), undefined, undefined], "llama.cpp was not asked yet, so nobody knows what is free on the card")
  assert.deepEqual(before.at(k128), { memory: before.model + chat(k128, 512) + 1100 * MB + kept(10), chat: chat(k128, 512), missing: undefined, never: false })

  await llama.room("big")
  free = 1000 * MB
  const card = (5105 - 1024 - 125) * MB // free, without the reserve and what stays empty
  const said = (2100 + 300 + 3000 + 200 + 50 + 600) * MB // on the card, for pictures, model, context, work, llama.cpp itself
  const big = await models.memory("big")
  assert.deepEqual([big.free, big.total], [card + free, card + 16000 * MB])
  assert.deepEqual(big.at(k32), { memory: said + kept(10), chat: chat(k32, 1024), missing: 3850 * MB + kept(10) - free, never: false }, "what llama.cpp said")
  assert.equal(big.at(k48).missing, 3950 * MB + kept(10) - free)
  const all = (context) => said - chat(k32, 1024) + chat(context, 1024)
  assert.equal(big.at(k128).memory, all(k128) + kept(10))
  assert.equal(big.at(k128).missing, Math.max(3950 * MB, all(k128) - card) + kept(10) - free, "calculated: what does not fit on the card")
  assert.ok(big.at(k40).missing >= big.at(k32).missing && big.at(k40).missing <= big.at(k48).missing, "a typed size lies between the ones llama.cpp was asked about")
  assert.equal(big.at(k32, { level: "least" }).memory, said + kept(3), "a level that was not saved yet")
  assert.equal(big.at(k32, { checkpoints: 5, step: 4096 }).missing, 3850 * MB + kept(5) - free)
  free = 9000 * MB
  assert.equal((await models.memory("big")).at(k32).missing, 0)
  assert.equal((await models.memory("qwen")).free, card + free, "the card is known now, also for a model that was not used yet")
  t.mock.method(os, "totalmem", () => 4000 * MB)
  assert.equal((await models.memory("big")).at(k32).never, true, "more than all RAM of this PC")

  free = 1000 * MB
  await llama.ready()
  await tell({ states: { big: "loaded" } })
  assert.equal((await models.memory("big")).free, card + free + 3850 * MB + kept(10), "it is loaded, so its RAM becomes free")
  assert.equal((await models.memory("big")).at(k48).missing, 0)
  await tell({ states: { big: "unloaded", small: "loaded" } })
  const unsure = await models.memory("big")
  assert.deepEqual([unsure.free, unsure.at(k32).missing], [undefined, undefined], "nobody knows what this one takes")
  await tell({ states: { small: "unloaded" } })
  await models.change({ big: { level: "least" } })
  assert.equal((await models.memory("big")).at(k32).missing, 3850 * MB + kept(3) - free, "other checkpoints, so llama.cpp is not asked again")
  await models.change({ big: { mapping: true } })
  assert.equal((await models.memory("big")).at(k32).missing, undefined, "asked with other settings")
  assert.equal(await models.memory("gone"), undefined)
  assert.equal(await models.memory("nobody"), undefined)
  const { qwen } = await bounds(INI)
  assert.equal(qwen.memory(k48) - qwen.memory(k32), before.at(k48).memory - before.at(k32).memory, "a full chat shows the same difference")
  assert.deepEqual(await llama.close(), { closed: true })
  fresh()
})

test("the whole context counts, also when there seems to be plenty of RAM", async (t) => {
  let free = 3000 * MB
  t.mock.method(os, "freemem", () => free)
  assert.equal((await llama.room("phi")).missing, 0)
  await models.change({ phi: { context: 128 * 1024 } })
  assert.ok((await llama.room("phi")).need, "llama.cpp was asked, because the chat alone may need all of it")
  fresh()
})

test("a chat that had more room gets it back at once. If RAM is missing for it, only somebody's choice counts", async (t) => {
  let free = 100 * 1024 * MB
  t.mock.method(os, "freemem", () => free)
  const kept = (choices) => (writeFileSync(file("home/llama-chats.json"), JSON.stringify({ a: { model: "qwen", grown: 49152 } })), writeFileSync(file("home/llama-choices.json"), JSON.stringify(choices)))
  const told = () => Number(/\[qwen\][^[]*?\nc = (\d+)/.exec(readFileSync(file("home/llama-run.ini"), "utf8"))[1])
  const inRam = (context) => (2000 + context + 50 + 600 + 502.5) * MB
  kept({})
  assert.deepEqual(await llama.room("qwen", { chat: "a" }), { missing: 0 })
  await llama.ready()
  assert.equal(told(), 49152, "loaded once, and not with the usual size first")
  assert.deepEqual(await llama.room("qwen", { chat: "b" }), { missing: 0 })
  assert.equal(told(), 32768, "another chat gets the usual size")
  free = 1000 * MB
  assert.equal((await llama.room("qwen", { chat: "a" })).missing, inRam(200) - free, "the setting alone does not take RAM that is missing")
  assert.equal(told(), 32768)
  kept({ a: { 32768: "grow" } })
  assert.equal((await llama.room("qwen", { chat: "a" })).missing, inRam(300) - free, "the numbers for the size that will be loaded")
  assert.equal(told(), 49152)
  assert.deepEqual(await llama.close(), { closed: true })
  kept({})
  writeFileSync(file("home/llama-chats.json"), "{}")
  fresh()
})

test("while it runs: a change is written at once, and the next question brings it along when the answer is finished", async () => {
  await llama.ready()
  const { preset, reloads } = await tell({ states: { small: "loaded" }, busy: true })
  assert.equal(preset, RUN)
  await models.change({ qwen: { checkpoints: 4 } })
  assert.match(readFileSync(INI, "utf8"), /ctx-checkpoints = 4\n/)
  const stop = new AbortController()
  const stopped = llama.room("small", { signal: stop.signal })
  setTimeout(() => stop.abort(), 300)
  await assert.rejects(stopped, { name: "AbortError" }, "esc while it waits")
  assert.equal((await tell({})).reloads, reloads, "the answer is not cut off")
  await tell({ busy: false })
  await llama.room("small")
  assert.match(readFileSync(RUN, "utf8"), /ctx-checkpoints = 4\n/)
  assert.equal((await tell({ states: { small: "unloaded" } })).reloads, reloads + 1)
  assert.deepEqual(await llama.close(), { closed: true })
  fresh()
})

test("a chat that gets more room: loaded again at once, what the user chose stays in the settings, and if it does not load everything is as before", async () => {
  fresh()
  const own = path.join(folder, "home", "exosuit.json")
  writeFileSync(own, JSON.stringify({ ...JSON.parse(readFileSync(own, "utf8")), grow: { qwen: 98304 } }))
  const real = os.freemem
  os.freemem = () => 64 * 1024 * MB
  const { ctx, run } = opencode(folder)
  const part = await llama.setup(ctx, { provider: "llama", working: new Set() })
  await llama.ready()
  const ask = async (tokens) => (await run("session.http.request", { sessionID: "a", kind: "primary", model: { id: "qwen" }, request: new Request(`${BASE}/v1/chat/completions`, { method: "POST", body: JSON.stringify({ model: "qwen", tokens }) }) })).response
  const block = () => readFileSync(RUN, "utf8").split("[qwen]")[1].split("[phi]")[0]
  assert.match(block(), /^c = 32768/m)
  assert.equal(await ask(30000), undefined)
  assert.match(block(), /^c = 49152$/m)
  assert.match(block(), /^ctx-checkpoints = 10$/m)
  assert.equal(readFileSync(INI, "utf8"), START)
  assert.deepEqual(await llama.loaded(), ["qwen"])
  await models.change({ phi: { mapping: true } })
  assert.match(block(), /^c = 49152$/m, "a change of another model takes nothing away")
  const refused = await ask(70000) // 96k, the stand-in does not load that
  assert.equal((await refused.json()).error.n_ctx, 49152)
  assert.match(block(), /^c = 49152$/m)
  os.freemem = real
  part.end()
  await llama.close()
  await llama.ready()
  assert.match(block(), /^c = 32768/m, "a new start begins with what was chosen")
  await llama.close()
  fresh()
})
