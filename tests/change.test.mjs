// Everything that can be set for one model on the right side of /models: reading, showing, going through the steps, and writing only what was changed.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, opencode, project } from "./fake.mjs"

const folder = home()
const { default: guard } = await import("../src/guards/index.js")
const { watched } = await import("../src/guards/reply.js")
const { different, NORMAL, save, saveFor, settings: guards } = await import("../src/guards/settings.js")
const { moved, pages, sketch, stepsOf } = await import("../src/models/pages.js")
const { below, foot, meaning, right, signs, written } = await import("../src/models/right.js")
const { uses } = await import("../src/models/abilities.js")
const { card, keep, noteOf, problems, shared } = await import("../src/models/files.js")
const { drafted, noted, read, saved, waits, write } = await import("../src/models/values.js")
const { named, variantValues } = await import("../src/setup/variants.js")
const { fitting } = await import("../src/setup/four.js")
const { labelOf, saying } = await import("../src/setup/variant-row.js")
const { NEW } = await import("../src/setup/variant-view.js")
const { parse } = await import("../src/jsonc.js")

const M = "qwen3.5:4b"
const store = (model, more = {}) => project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: "http://127.0.0.1:1/v1" }, models: { [M]: model } } }, ...more }) })
const entry = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).providers.ollama.models[M]
const usual = () => ({ settings: { reasoningEffort: "none" }, body: { temperature: 0.2, top_k: 20, extra: "mine" }, limit: { context: 32768, output: 4096 }, variants: [{ id: "direct" }, { id: "thoughtful", settings: { reasoningEffort: "low" } }, { id: "creative", body: { temperature: 0.7 } }] })
const LEVELS = [{ title: "off", value: "none" }, { title: "on", value: "low" }]
const kit = (more = {}) => pages({ row: { name: "Qwen 3.5 4B", value: { providerID: "ollama", modelID: M }, ollama: true, f: { has: ["tools", "thinking"] }, card: { can: ["tools"] } }, id: "direct", mark: "direct", known: { levels: LEVELS, most: 256 }, best: { context: { value: 32 }, temperature: { value: 0.2 } }, here: {}, modes: [], skills: [], all: NORMAL, parts: { guards: true, functions: true }, ...more })
const line = (all, page, key, now) => all(page, now).find((l) => l.key === key)

test("one model, and one variant of it, can have other guards than all the others", () => {
  assert.deepEqual(guards(M, "direct"), NORMAL)
  saveFor(M, "creative", { thinking: 3000, steps: false, text: true, files: true })
  assert.deepEqual(guards(M, "creative"), { ...NORMAL, steps: false, thinking: 3000 })
  assert.deepEqual(guards(M, "direct"), { ...NORMAL, steps: false }, "the cap only counts for the one variant")
  assert.deepEqual([guards("another:4b", "creative"), guards()], [NORMAL, NORMAL])
  assert.deepEqual(different(), [M])
  save({ files: false })
  assert.deepEqual(guards(M, "creative"), { steps: false, text: true, files: false, thinking: 3000 }, "what was not changed follows /guards")
  save({ files: true })
  saveFor(M, "creative", { thinking: NORMAL.thinking, steps: true })
  assert.deepEqual(different(), [], "the same as for all: nothing is kept")
})

test("a cap from the time when the variant was called thinking still counts", () => {
  saveFor(M, "thinking", { thinking: 500 })
  assert.deepEqual([guards(M, "thoughtful").thinking, guards(M, "creative").thinking], [500, NORMAL.thinking])
  saveFor(M, "thoughtful", { thinking: NORMAL.thinking })
  assert.equal(guards(M, "thoughtful").thinking, NORMAL.thinking, "the old one does not come back")
  saveFor(M, "thinking", { thinking: NORMAL.thinking })
  saveFor(M, "thoughtful", { thinking: NORMAL.thinking })
  assert.deepEqual(different(), [])
})

test("the guards ask for the values of the model that answers", async () => {
  store(usual())
  saveFor(M, "direct", { steps: false })
  const { ctx, run } = opencode(folder)
  await guard.setup(ctx)
  const same = async (id, model) => {
    await run("session.context", { sessionID: id, model, tools: {}, system: [], messages: [] })
    for (let i = 0; i < 4; i++) await run("tool.execute.before", { sessionID: id, tool: "shell", input: { command: "dir" } })
  }
  await same("free", { providerID: "ollama", id: M })
  await assert.rejects(same("held", { providerID: "ollama", id: "another:4b" }), /3rd time/)
  saveFor(M, "direct", { steps: true })
})

test("after the thinking was stopped, the limit has the name that Ollama takes", async () => {
  const stream = (delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`
  let sent
  const server = await ollama([], (url, body) => ((sent = body), 200))
  const first = new Response(new ReadableStream({ start: (out) => (out.enqueue(new TextEncoder().encode(stream({ reasoning: "x".repeat(4000) }).repeat(2))), out.close()) }))
  await watched(first, { url: server.url, headers: {}, body: { messages: [], max_completion_tokens: 4096 }, cap: 1000, text: false }).text()
  assert.equal(sent.max_completion_tokens, 4096)
  const again = new Response(new ReadableStream({ start: (out) => (out.enqueue(new TextEncoder().encode(stream({ reasoning: "x".repeat(9000) }))), out.close()) }))
  await watched(again, { url: server.url, headers: {}, body: { messages: [], max_tokens: 8192 }, cap: 2000, text: false }).text()
  assert.deepEqual([sent.max_completion_tokens, sent.max_tokens, sent.reasoning_effort], [3700, undefined, "none"], "thoughts and answer have to fit together")
  server.close()
})

test("only what was changed is written, and no other variant changes", async () => {
  store(usual())
  const before = read(M, "direct")
  assert.deepEqual([before.temperature, before.thinking, before.cap, before.context, before.output, before.top_k, before.keep], [0.2, "none", 2000, 32, 4096, 20, undefined])
  const others = () => ["creative", "thoughtful"].map((id) => variantValues(M, id))
  const were = others()
  await write(M, "direct", before, { ...before, temperature: 0.3, output: 6144, keep: "15m", presence_penalty: 1 })
  assert.deepEqual(entry().body, { temperature: 0.3, top_k: 20, extra: "mine", keep_alive: "15m", presence_penalty: 1 })
  assert.deepEqual(entry().limit, { context: 32768, output: 6144 })
  assert.deepEqual(others(), were, "the others had these values too, now they write them down")
  assert.equal(named(M).mark, "direct")
  const now = read(M, "direct")
  await write(M, "direct", now, { ...now, keep: undefined, presence_penalty: undefined })
  assert.deepEqual(entry().body, { temperature: 0.3, top_k: 20, extra: "mine" }, "nothing set is really nothing")
})

test("another variant keeps to itself", async () => {
  store(usual())
  const before = read(M, "creative")
  await write(M, "creative", before, { ...before, temperature: 0.9, cap: 1000 })
  assert.deepEqual([entry().body.temperature, variantValues(M, "creative").temperature, guards(M, "creative").thinking, guards(M, "direct").thinking], [0.2, 0.9, 1000, 2000])
  await assert.rejects(write(M, "creative", before, { ...before, temperature: 0.2 }), /same as "direct"/)
})

test("the default can not become the same as another variant", async () => {
  store(usual())
  const before = read(M, "direct")
  await assert.rejects(write(M, "direct", before, { ...before, temperature: 0.7 }), /same as "creative"/)
  assert.deepEqual(entry(), usual(), "and then nothing is written")
})

test("a new variant gets its name, its values and its cap", async () => {
  store(usual())
  const before = read(M, "direct")
  assert.equal(await write(M, "direct", before, { ...before, temperature: 1, cap: 500 }, "My Stories"), "my-stories")
  assert.deepEqual([variantValues(M, "my-stories").temperature, guards(M, "my-stories").thinking], [1, 500])
  assert.deepEqual([[{}], [{ temperature: 0.7 }, 0.7], [{ thinking: "low", temperature: 0.6 }, 0.7], [{ temperature: 0.8, thinking: "none" }, 0.7], [{ temperature: 1, thinking: "low" }, 0.7], [{ temperature: 1, thinking: "none" }, 1]].map((v) => fitting(...v)), ["direct", "direct", "thoughtful", "creative", "exploratory", "direct"], "freer means freer than the default of this model")
})

test("without Ollama nothing is written when Ollama is needed", async () => {
  store(usual())
  const before = read(M, "direct")
  await assert.rejects(write(M, "direct", before, { ...before, context: 48, temperature: 0.4 }), { code: "NO_OLLAMA" })
  assert.deepEqual(entry(), usual())
})

test("what is not saved yet stays with its model, or with its variant only", () => {
  store(usual())
  const [work, creative] = [read(M, "direct"), read(M, "creative")]
  let draft = noted(undefined, "direct", work, { ...work, temperature: 0.4, context: 24 })
  assert.deepEqual([drafted(work, draft, "direct").temperature, drafted(creative, draft, "creative").temperature, drafted(creative, draft, "creative").context], [0.4, 0.7, 24])
  draft = noted(draft, "creative", creative, { ...drafted(creative, draft, "creative"), temperature: 0.9 })
  assert.deepEqual([drafted(work, draft, "direct").temperature, drafted(creative, draft, "creative").temperature], [0.4, 0.9])
  draft = saved(draft, "direct")
  assert.deepEqual([waits(draft), drafted(creative, draft, "creative").temperature, drafted(creative, draft, "creative").context], [true, 0.9, 32], "the other variant was not saved")
  assert.equal(waits(noted(saved(draft, "creative"), "direct", work, { ...work })), false, "back to the old value is no change")
  assert.equal(waits(undefined), false)
  const then = noted(undefined, "direct", work, { ...work, temperature: 0.4, context: 24 })
  const later = noted(then, "direct", work, { ...work, temperature: 0.6, context: 24 })
  assert.deepEqual(saved(later, "direct", then), { model: {}, variants: { direct: { temperature: 0.6 } } }, "what was changed while it was being saved still waits")
  assert.equal(drafted(work, noted(undefined, undefined, work, { ...work, temperature: 0.4 })).temperature, 0.4, "a model without variants")
})

test("left and right go through the steps, also from a number between two of them", () => {
  store(usual())
  const now = read(M, "direct"), all = kit()
  const context = line(all, "main", "context", now)
  assert.deepEqual([moved(context, { ...now, context: 40 }, 1), moved(context, { ...now, context: 40 }, -1)], [48, 32])
  const output = line(all, "more", "output", now)
  assert.equal(stepsOf(output, now).at(-1), 8192, "not more than a quarter of the context")
  assert.equal(stepsOf(output, { ...now, context: 16 }).at(-1), 4096)
  const top = line(all, "numbers", "top_p", now)
  assert.deepEqual([moved(top, now, 1), moved(top, { ...now, top_p: 0.5 }, -1)], [0.5, undefined])
  assert.deepEqual([line(all, "main", "temperature", now).read("3").wrong, top.read("0.92").value], ["From 0 to 2", 0.92])
})

test("thinking and its limit are one line, from off to no limit", () => {
  store(usual())
  const now = read(M, "direct"), all = kit()
  const thinking = line(all, "main", "thinking", now)
  assert.deepEqual(stepsOf(thinking, now).map(thinking.show), ["off", "500", "1,000", "2,000", "3,000", "no limit"])
  const go = (v, by) => { const { thinking: on, cap } = thinking.set(v, moved(thinking, v, by)); return [on, cap] }
  assert.deepEqual(go(now, 1), ["low", 500])
  assert.deepEqual(go({ ...now, thinking: "low", cap: 3000 }, 1), ["low", 0])
  assert.deepEqual(go({ ...now, thinking: "low", cap: 0 }, 1), ["low", 0], "no limit is the last one")
  assert.deepEqual(go({ ...now, thinking: "low", cap: 500 }, -1), ["none", 500], "off keeps the limit for the next time")
  assert.equal(thinking.long({ thinking: "none" }.thinking), "off")
  assert.equal(thinking.long(2000), "up to 2,000")
  const there = thinking.set(now, 500, now)
  assert.deepEqual(thinking.set(there, "none", now), now, "from off to 500 and back is no change at all")
  assert.deepEqual(thinking.set({ ...now, thinking: "low", cap: 500 }, "none", { ...now, thinking: "low", cap: 3000 }), { ...now, thinking: "none", cap: 3000 }, "only the thinking is different")
  const [saved, first] = [{ ...now, thinking: "low", cap: 500 }, { ...now, thinking: "none", cap: 2000 }]
  assert.deepEqual(thinking.set(saved, "none", saved, first), first, "it was off at first: then off is the original again")
  assert.equal(thinking.set(saved, "none", saved, { ...first, thinking: "low" }).cap, 500, "it was on at first: off is a change")
  const own = { ...now, thinking: undefined }
  assert.deepEqual([thinking.show(thinking.get(own)), moved(thinking, own, 1)], ["own", "none"], "nothing set: the model decides")
  const three = kit({ known: { levels: [...LEVELS.slice(0, 1), ...["low", "medium", "high"].map((value) => ({ title: value, value }))], most: 256 } })
  assert.deepEqual(line(three, "main", "thinking", now).steps, ["none", "low", "medium", "high"], "a model with levels shows them")
  assert.ok(line(three, "more", "cap", now), "and its limit stands behind More")
  const more = three("more", now).map((l) => l.head ?? l.key)
  assert.ok(more.indexOf("cap") > more.indexOf('Variant "direct"') && more.filter((x) => x === "cap").length === 1, "in the group of the variant")
  assert.equal(line(kit({ parts: {} }), "main", "thinking", now).steps.length, 2, "without guards there is no limit")
})

test("only what has an effect is offered, and the first page always has the same lines", () => {
  store(usual())
  const now = read(M, "direct")
  const keys = (more, page = "main") => kit(more)(page, now).flatMap((l) => l.key ?? [])
  assert.deepEqual(keys(), ["thinking", "temperature", "context", "guards", "note", "more"])
  assert.deepEqual(kit({ known: { levels: [], most: 128 } })("main", now).map((l) => l.name), ["Thinking", "Temperature", undefined, "Context", "Guards", "Note", "More ..."], "a model that can not think says so, and nothing moves")
  assert.deepEqual(keys({ known: { levels: [], most: 128 } }), ["temperature", "context", "guards", "note", "more"])
  assert.deepEqual(keys({ parts: {} }), ["thinking", "temperature", "context", "note", "more"], "parts that are switched off")
  assert.deepEqual(keys({}, "more"), ["output", "functions", "guards", "keep", "numbers", "works"], "the default can not be deleted")
  assert.deepEqual(keys({ mark: "creative" }, "more").slice(-2), ["works", "remove"])
  assert.equal(keys({ fresh: true, mark: "creative" }, "more").includes("remove"), false, "what does not exist yet can not be deleted")
  assert.deepEqual(kit({ known: sketch({ thinks: true, now: "none" }), best: {} })("main", now).map((l) => l.name), kit()("main", now).map((l) => l.name), "before Ollama has answered it looks the same")
})

test("the guards are one line: all on or all off, single ones stand behind More", () => {
  store(usual())
  const now = read(M, "direct")
  const guards = line(kit(), "main", "guards", now)
  const off = guards.set(now, 0)
  assert.deepEqual([off.steps, off.text, off.files], [false, false, false])
  const some = { ...now, text: false }
  assert.deepEqual([guards.show(guards.get(now)), guards.show(guards.get(off)), guards.show(guards.get(some))], ["on", "off", "2 of 3 on"])
  assert.equal(stepsOf(guards, some).length, 3, "some of them is a step of its own")
})

const ROW = { name: "Qwen 3.5 4B", model: { at: "local", ollama: true, inside: true, can: [], f: { params: 4.2e9, bytes: 3.3 * 1024 ** 3 }, card: {}, written: { by: "somebody" } } }
const USED = { files: true, commands: true, web: true, questions: true, helpers: false, skills: true, pictures: undefined, sound: false, video: false }
const VARIANT = { key: "variant", name: "Variant", around: true, get: () => undefined, show: () => "creative", count: "2/3", widest: 8 }

test("whatever the window is like, the right side fits, no line moves, and the active one is seen", () => {
  store(usual())
  const before = read(M, "direct"), all = kit()
  const now = { ...before, temperature: 0.4, functions: { web: "off" }, steps: false, note: "a note that is much longer than the place that it has on the right side" }
  for (const page of ["main", "more", "guards", "functions", "numbers", "works"])
    for (const width of [32, 34, 44, 60])
      for (const height of [6, 8, 9, 11, 14, 18, 26]) {
        const items = page === "main" ? [VARIANT, ...all(page, now, width)] : all(page, now, width)
        const keys = items.filter((l) => l.key).map((l) => l.key)
        const spots = new Set()
        for (const at of [...keys, undefined]) {
          const lines = right({ row: ROW, page, items, uses: USED, say: "Many words. ".repeat(20), at, alone: width === 60, first: before, now }, { width, height })
          const where = `${page} ${at} ${width}x${height}`
          assert.equal(lines.length, height, where)
          for (const l of lines) assert.ok(l.text.length <= width, `${where}: ${l.text}`)
          for (const l of lines) if (l.parts) assert.equal(l.parts.map((p) => p.text).join(""), l.text, where)
          assert.equal(lines.filter((l) => (l.text + (l.start ?? "")).startsWith("┃")).length, at ? 1 : 0, where)
          if (at) assert.equal(lines.filter((l) => l.key === at).length, 1, `${where}: seen`)
          assert.ok(lines.filter((l) => /‹| ›/.test(l.text)).length <= 1, `${where}: only one switch`)
          if (items.length < height - 4) spots.add(lines.findIndex((l) => l.key === keys[0]))
        }
        if (items.length < height - 4) assert.equal(spots.size, 1, `${page} ${width}x${height}: nothing moves`)
      }
})

test("the switch stands around the value that left and right change, and an arrow without a step is not there", () => {
  store(usual())
  const before = read(M, "direct")
  const text = (at, now = before, width = 44, more = {}) => right({ row: ROW, page: "main", items: [VARIANT, ...kit()("main", now, width)], uses: USED, say: "", at, first: before, now, ...more }, { width, height: 18 }).map((l) => l.text.trimEnd()).join("\n")
  assert.match(text("variant"), /\n┃ Variant {7}‹ creative › {13}2\/3\n {4}Thinking {6}off\n {4}Temperature {3}0\.2\n\n {2}Context/, "what belongs to the variant stands further in, then an empty line")
  assert.match(text("temperature"), /\n {2}Variant {9}creative {15}2\/3\n/, "the number is always there")
  assert.match(text("temperature", { ...before, temperature: 0.4 }), /\n┃ {3}Temperature {1}‹ 0\.4 › {2}original 0\.2\n/)
  assert.match(text("thinking"), /\n┃ {3}Thinking {6}off ›\n/, "off is the first step")
  assert.match(text("thinking", { ...before, thinking: "low", cap: 0 }), /‹ no limit\n|‹ no limit {2,}original off\n/, "no limit the last one")
  assert.doesNotMatch(text("thinking", { ...before, cap: 500 }), /original/, "off beside off says nothing")
  assert.match(text("thinking", { ...before, thinking: "low", cap: 500 }), /‹ up to 500 › {2}original off\n/)
  assert.match(text("context", { ...before, temperature: 0.4 }), /\n {4}Temperature {3}0\.4 {4}original 0\.2\n/, "the value keeps its place")
  assert.match(text("temperature", before, 44, { typed: "0.6" }), /‹ 0\.6_ ›/)
  const hot = (width, at) => written({ ...VARIANT, hot: "ctrl+t" }, { at, first: before, now: before, width }, 14).text
  assert.deepEqual([hot(50, "variant"), hot(50)], ["┃ Variant       ‹ creative ›           2/3  ctrl+t", "  Variant         creative             2/3  ctrl+t"], "its number and its key stand at the end of the line, whichever option is in use")
  assert.equal(hot(36, "variant"), "┃ Variant       ‹ creative ›     2/3", "with less room the key goes first")
  for (let width = 34; width <= 70; width++) {
    const ends = ["direct", "creative", "thoughtful"].map((name, i) => written({ ...VARIANT, show: () => name, count: `${i + 1}/3`, widest: 10, hot: "ctrl+t" }, { at: "variant", first: before, now: before, width }, 14).text.slice(28))
    assert.ok(ends.every((text, i) => text.includes(`${i + 1}/3`) && text.includes("ctrl+t") === ends[0].includes("ctrl+t")), `${width}: the same for every variant: ${ends.join("|")}`)
  }
  assert.match(text(), /\n {2}Note {12}write a note\n {2}More \.\.\.\n/)
  assert.match(text(), /· from somebody\nExplain: copy a question {14}ctrl\+y\n/, "it belongs to the name, not to the options")
  const note = (writing) => right({ row: ROW, page: "main", items: [VARIANT, ...kit()("main", before, 44)], uses: USED, say: "", at: "note", first: before, now: before, writing }, { width: 44, height: 20 }).find((l) => l.key === "note")
  assert.deepEqual([note(false).field, note(true).field], [undefined, "note"], "only enter opens it for typing")
  const gone = right({ row: { ...ROW, model: { ...ROW.model, gone: true } }, page: "main", items: [], say: "" }, { width: 44, height: 20 })
  assert.ok(!gone.some((l) => l.act) && gone[2].text === "", "nobody can ask about a model that is gone, and its place stays empty")
})

test("in a small window the options stand below the list, at least two, and what works behind More", () => {
  store(usual())
  const before = read(M, "direct"), items = [VARIANT, ...kit()("main", before, 56)]
  const keys = items.filter((l) => l.key).map((l) => l.key)
  const draw = (at, height, more, width = 56) => foot({ items, say: "Free: for stories and ideas.", at, first: before, now: before, ...more }, { width, height })
  for (const [height, many] of [[4, 1], [6, 1], [7, 2], [11, 2], [12, 2], [15, 3], [20, 4]])
    for (const width of [30, 40, 56])
      for (const at of keys) {
        const lines = draw(at, height, {}, width), seen = lines.flatMap((l) => l.key ?? [])
        assert.equal(lines.length, below(height), `${height} ${at}: always as high`)
        assert.ok(lines.every((l) => l.text.length <= width), `${width} ${at}: ${lines.map((l) => l.text).join("|")}`)
        assert.equal(seen.length, many)
        assert.equal(lines.filter((l) => l.text.startsWith("┃")).length, 1)
        assert.ok(seen.includes(at) && (many === 1 || at === keys.at(-1) || seen.includes(keys[keys.indexOf(at) + 1])), `${height} ${at}: the next one is seen, so it is clear where down goes`)
      }
  assert.deepEqual(draw("temperature", 12).map((l) => l.text.trimEnd()), ["", "┃   Temperature ‹ 0.2 ›", "  Context         32k    of 256k", "Free: for stories and ideas.", ""])
  assert.equal(draw(undefined, 12, { items: [] }).length, below(12), "on the row with the + it stays as high")
  const other = [{ key: "context", name: "Context", fixed: "32k" }, { name: "  Memory", fixed: "not known" }, { name: "When full", fixed: "shorten" }, { key: "guards", name: "Guards", fixed: "on" }]
  assert.match(draw("context", 15, { items: other }).map((l) => l.text).join("\n"), /Context.*\n +Memory +not known\n +When full +shorten/, "with another program these lines can be changed, so they keep their place")
  const also = (width) => draw("variant", 12, { also: "And one more sentence that is long." }, width).slice(3).map((l) => l.text).join(" ").trim()
  assert.deepEqual([also(40), also(30)], ["Free: for stories and ideas. And one more sentence that is long.", "Free: for stories and ideas."], "one more sentence only if all of it fits")
  const now = read(M, "direct")
  const page = (alone) => right({ row: ROW, page: "more", items: kit()("more", now, 50), uses: USED, say: "", at: "output", alone, first: now, now }, { width: 50, height: 18 }).map((l) => l.text).join("\n")
  assert.match(page(true), /4\.2B · 3\.3 GB · from somebody\nExplain: copy a question +ctrl\+y\n✓ Files .*\n/)
  assert.doesNotMatch(page(false), /✓ Files/, "in a bigger window it is always there")
})

test("a sign says what the model can use now, always at the same place", () => {
  const has = ["completion", "vision", "tools", "thinking"]
  const row = (more) => ({ inside: true, card: { can: ["tools", "pictures", "video"] }, f: { has }, ...more })
  const on = (all) => Object.keys(all).filter((key) => all[key])
  assert.deepEqual(on(uses(row(), undefined, [])), ["files", "commands", "web", "questions", "helpers", "skills", "pictures"], "video never arrives")
  assert.deepEqual(on(uses(row(), { web: "off", helpers: "off", skills: "hand" }, [])), ["files", "commands", "questions", "skills", "pictures"], "a skill can always be called by the person")
  assert.deepEqual(on(uses(row({ f: { has: ["completion"] } }), undefined, [])), [], "this version can only talk")
  assert.deepEqual(on(uses(row({ card: { can: ["tools"], tried: { tools: { works: "no", note: "" } } } }), undefined, [])), ["pictures"], "it was made for tools, but they do not work")
  assert.deepEqual(on(uses(row(), undefined, [{ title: "Ask", permissions: [{ action: "subagent", effect: "deny", resource: "*" }] }])), ["files", "commands", "web", "questions", "skills", "pictures"], "no mode allows helpers")
  assert.equal(uses({ inside: true, f: undefined, card: undefined }, undefined, []).files, undefined, "nobody knows")
  assert.deepEqual(on(uses({ ollama: false, told: { tools: true, input: ["text", "image"] } }, undefined, [])).at(-1), "pictures")
  const text = (width) => signs(USED, width).map((l) => l.text)
  assert.equal(text(44)[0].trimEnd(), "✓ Files       ✓ Commands   ✓ Web")
  assert.match(text(44)[2], /^\? Pictures +– Sound +– Video *$/)
  for (let width = 32; width < 60; width++) for (const l of text(width)) assert.ok(l.length <= width, `${width}: ${l}`)
  assert.equal(signs(undefined, 44).length, 3, "a model that is gone keeps the place empty")
})

test("the note belongs to one model only, and the shared file never has one", async () => {
  store(usual())
  const before = read(M, "direct")
  assert.equal(before.note, "")
  await write(M, "direct", before, { ...before, note: "  mine for code " })
  assert.deepEqual([noteOf(M), noteOf("qwen3.5-free:4b"), read(M, "creative").note], ["mine for code", "", "mine for code"])
  assert.ok(card(M).maker, "the rest of the shared file still counts")
  keep("cloudy/large", { note: "expensive" })
  assert.equal(noteOf("cloudy/large"), "expensive")
  await write(M, "direct", read(M, "direct"), { ...read(M, "direct"), note: "" })
  assert.equal(noteOf(M), "")
  assert.ok(problems({ ...shared()[0], note: "mine" }).includes('"note" is not known'))
})

test("the words say what a value does, what is usual, and for what it counts", () => {
  store(usual())
  const now = read(M, "direct")
  const said = (key, v = now, more = {}, all = kit()) => meaning(line(all, "main", key, v), v, { id: "direct", ...more })
  assert.equal(said("thinking"), 'Answers right away. Counts for "direct" only.')
  assert.equal(said("temperature", { ...now, temperature: 0.5 }), 'Higher than usual: answers vary more. Usual: 0.2. Counts for "direct" only.')
  assert.doesNotMatch(said("temperature", { ...now, temperature: 0.7 }, { id: "creative" }, kit({ id: "creative" })), /Usual/, "what is usual for the model is not usual for its creative variant")
  assert.match(said("context"), /Counts for all variants/)
  assert.equal(said("temperature", now, { wrong: "From 0 to 2" }), "From 0 to 2")
  assert.equal(said("note", { ...now, note: "all of it" }), "all of it")
})

test("a variant is told in one sentence", () => {
  const choice = { own: true, mark: "direct", used: "creative", thinks: true, list: [{ id: "direct", first: true, temperature: 0.2, thinking: "off" }, { id: "creative", freer: 1, temperature: 0.7, thinking: "off" }, { id: "thoughtful", temperature: 0.2, thinking: "on" }] }
  assert.deepEqual([labelOf("direct"), labelOf(NEW)], ["direct", "+ New"])
  assert.equal(saying(choice, "thoughtful"), "Thinks first: for hard questions, slower.")
  assert.equal(saying(choice, "creative"), "Freer than the default: for stories and ideas. In use now.")
  assert.match(saying({ list: [{ id: "default" }, { id: "high" }] }, "high", "Cloudy AI"), /Thinks a lot/)
  assert.match(saying({ list: [{ id: "default" }, { id: "odd" }] }, "odd", "Cloudy AI"), /Cloudy AI/)
  assert.match(saying(undefined), /only one way/)
})

test("the end of the context is what the model was made for, and nobody makes one up", () => {
  store(usual())
  const end = (known) => line(kit({ known: { levels: LEVELS, ...known }, best: {} }), "main", "context", read(M, "direct"))
  assert.equal(end({ most: 256 }).steps.at(-1), 256)
  assert.match(end({ most: 256 }).notes(256)[0], /The most this model was made for/)
  assert.match(end({ most: 256 }).read("512").wrong, /256k at most/)
  assert.ok(end({}).steps.at(-1) > 256)
  assert.match(end({}).notes(32)[0], /not known/)
  assert.doesNotMatch(end({ asking: true }).notes(32)[0], /not known/) // Ollama is just being asked
})

test("a model that somebody only wrote down, without any values, is set up when it is saved. Own values and comments stay", async (t) => {
  const server = await ollama([M])
  t.after(server.close)
  const file = path.join(folder, "opencode", "opencode.json")
  const text = (own) => `{\n  // by hand\n  "providers": { "ollama": { "settings": { "baseURL": "${server.url}" }, "models": {\n    "${M}": ${own}, // mine\n  } } },\n}\n`
  for (const [own, temperature] of [["{}", undefined], ['{ "name": "Mine" }', undefined], ['{ "body": { "temperature": 0.45 } }', 0.45]]) {
    project(folder, { "opencode/opencode.json": text(own) })
    const before = read(M)
    if (temperature) assert.equal(before.temperature, temperature)
    await write(M, undefined, before, before)
    const now = readFileSync(file, "utf8")
    const { limit, variants, name, body } = parse(now).providers.ollama.models[M]
    assert.ok(limit.context >= 16384 && variants.length > 1, now)
    assert.equal(name, own.includes("Mine") ? "Mine" : undefined)
    if (temperature) assert.equal(body.temperature, temperature)
    for (const words of ["// by hand", "// mine"]) assert.ok(now.includes(words), words)
    assert.ok(server.calls.some(([url]) => url === "/api/create"))
  }
})
