import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import test, { beforeEach } from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = home()
const file = (id) => readFileSync(path.join(folder, "opencode", "agents", `${id}.md`), "utf8")
const start = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).default_agent
const { COLORS, modes, read, save, standard, STANDARD, tidy } = await import("../src/modes/list.js")
const { default: plugin } = await import("../src/modes/index.js")
const { saveConfig } = await import("../src/config.js")
const ids = (list = modes()) => list.map((m) => m.id).join(" ")
const one = (id, how) => modes().map((m) => (m.id === id ? { ...m, ...how } : m))
const OURS = "manual accept-edits auto plan"

beforeEach(() => {
  const ours = Object.entries(STANDARD).map(([id, color]) => [`opencode/agents/${id}.md`, `---\ndescription: x\nmode: primary\ncolor: "${color}"\n---\nText\ncolor: keep me\nhidden: keep me\n`])
  project(folder, {
    ...Object.fromEntries(ours),
    "opencode/agents/build.md": '---\nmode: primary\ncolor: "#5F90EA"\nhidden: true\n---\nOld\n',
    "opencode/agents/mine.md": "---\r\ndescription: my own\r\n---\r\ncolor: in the text\r\n",
    "opencode/agents/helper.md": "---\nmode: subagent\n---\nx\n",
    "opencode/agents/broken.md": "no settings\n",
    "opencode/opencode.json": '{ "theme": "mine", "default_agent": "manual" }',
  })
  saveConfig({ modes: undefined })
})

test("ours first, then the user's own. No helpers, broken files or old names", () => assert.equal(ids(), `${OURS} mine`))

test("a color changes only the settings at the top, and the old name Build follows Manual", () => {
  assert.equal(save(one("manual", { color: "#123456" })), true)
  assert.equal(file("manual"), '---\ndescription: x\nmode: primary\ncolor: "#123456"\n---\nText\ncolor: keep me\nhidden: keep me\n')
  assert.deepEqual(read("build"), { id: "build", color: "#123456", hidden: true })
})

test("hiding and showing leaves the file as it was", () => {
  const before = file("auto")
  save(one("auto", { hidden: true }))
  assert.match(file("auto"), /^---\nhidden: true\n/)
  assert.equal(ids(), `${OURS} mine`, "it stays in the list")
  save(one("auto", { hidden: false }))
  assert.equal(file("auto"), before)
})

test("Windows line ends stay", () => {
  save(one("mine", { color: "#ABCDEF", hidden: true }))
  assert.equal(file("mine"), '---\r\nhidden: true\r\ncolor: "#ABCDEF"\r\ndescription: my own\r\n---\r\ncolor: in the text\r\n')
})

test("the first visible mode is the start mode", () => {
  save([...modes()].reverse())
  assert.equal(ids(), "mine plan auto accept-edits manual")
  assert.equal(start(), "mine")
  save(one("mine", { hidden: true }))
  assert.equal(start(), "plan")
  assert.throws(() => save(modes().map((m) => ({ ...m, hidden: true }))), /has to stay/)
})

test("nothing changed, nothing written", () => assert.equal(save(modes()), false))

test("standard brings back order, colors and hidden modes, but not the color of an own mode", () => {
  save([...modes()].reverse().map((m) => ({ ...m, color: "#123456", hidden: m.id !== "mine" })))
  save(standard(modes()))
  assert.deepEqual(modes(), [...Object.entries(STANDARD).map(([id, color]) => ({ id, color, hidden: false })), { id: "mine", color: "#123456", hidden: false }])
  assert.equal(start(), "manual")
})

test("a new mode comes last, a deleted one is forgotten", () => {
  saveConfig({ modes: ["plan", "gone", "manual"] })
  assert.equal(ids(), "plan manual accept-edits auto mine")
})

test("OpenCode gets the modes in this order", async () => {
  saveConfig({ modes: ["auto", "plan"] })
  const { ctx, agents } = opencode(folder)
  const end = await plugin.setup(ctx)
  assert.deepEqual(agents, ["build", "auto", "plan", "manual", "accept-edits", "mine"])
  end()
})

test("a mode the user made before keeps its rules, ours start empty", async () => {
  const { ctx, rules } = opencode(folder)
  ;(await plugin.setup(ctx))()
  assert.deepEqual(rules.plan.permissions, ["no changes"]) // this plan.md does not have our line
  project(folder, { "opencode/agents/plan.md": readFileSync("setup-files/plan.md", "utf8") })
  const next = opencode(folder)
  ;(await plugin.setup(next.ctx))()
  assert.deepEqual(next.rules.plan.permissions, [])
})

test("only real colors can be typed", () => {
  assert.equal(tidy("5f90ea"), "#5F90EA")
  for (const wrong of ["#12345", "red", "#12345G", ""]) assert.equal(tidy(wrong), undefined)
})

test("no red in the list, and every color can be read on dark and on light", () => {
  for (const [name, color] of Object.entries(COLORS)) {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
    assert.ok(!(r > 180 && g < 110 && b < 110), `${name} is red`)
    const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    const light = 0.2126 * x + 0.7152 * y + 0.0722 * z
    assert.ok((light + 0.05) / 0.053 > 4.5 && 1.05 / (light + 0.05) > 3, name)
  }
})

test("sliders and codes fit together", async () => {
  const { CELLS, cellOf, contrast, SLIDERS, toCode, toSliders, valueAt } = await import("../src/modes/color.js")
  for (const code of [...Object.values(COLORS), "#000000", "#FFFFFF", "#808080", "#FF0000", "#01FE7A"]) assert.equal(toCode(toSliders(code)), code)
  for (const slider of SLIDERS) for (const cell of [0, 1, 17, CELLS - 1]) assert.equal(cellOf(slider, valueAt(slider, cell)), cell)
  assert.equal(contrast("#000000", "#FFFFFF"), 21)
  for (let cell = 0; cell < CELLS; cell++) {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(toCode({ color: valueAt(SLIDERS[0], cell), strong: 0.6, bright: 0.5 }).slice(i, i + 2), 16))
    assert.ok(!(r > 180 && g < 90 && b < 90), "no red on the slider")
  }
})

test("a chat hides and sorts for itself, and follows all others in the rest", async () => {
  const { forAll, inChat, onlyHere } = await import("../src/modes/chat.js")
  const base = ["manual", "edits", "auto", "plan"].map((id) => ({ id, color: "blue", hidden: false }))
  const set = (list, id, how) => list.map((m) => (m.id === id ? { ...m, ...how } : m))
  const see = (list) => list.filter((m) => !m.hidden).map((m) => m.id).join(" ")
  assert.equal(onlyHere(base, base), undefined)
  assert.deepEqual(inChat(base, undefined), base)
  const own = onlyHere(set(base, "auto", { hidden: true }), base)
  assert.deepEqual(own, { hidden: ["auto"] })
  assert.equal(see(inChat(base, own)), "manual edits plan")
  assert.equal(see(inChat([...base].reverse(), own)), "plan edits manual", "a new order for all chats counts here too")
  assert.equal(see(inChat(set(base, "plan", { hidden: true }), own)), "manual edits")
  assert.equal(see(inChat(base, onlyHere([...base].reverse(), base))), "plan auto edits manual")
  assert.equal(see(inChat(base, { hidden: base.map((m) => m.id) })), "manual edits auto plan", "one always has to be there")
  // Changed now: plan. Different here before: auto. Only plan goes to all chats.
  const before = inChat(base, own)
  const wanted = set(set(before, "plan", { hidden: true }), "edits", { color: "green" })
  assert.equal(see(forAll(wanted, before, base)), "manual edits auto")
  const colors = forAll(wanted, before, base, true)
  assert.deepEqual([see(colors), colors[1].color], ["manual edits auto plan", "green"], "only the colors")
})

test("Shift+Tab goes past what a chat hides", async () => {
  const { next, steps } = await import("../src/modes/chat.js")
  const all = ["manual", "edits", "auto", "plan"] // what OpenCode goes through
  const here = ["manual", "edits", "plan"]
  const walk = (from, by) => all[(all.indexOf(from) + steps(all, from, next(here, from, by))) % all.length]
  assert.deepEqual(["manual", "edits", "plan"].map((m) => walk(m, 1)), ["edits", "plan", "manual"])
  assert.deepEqual(["manual", "edits", "plan"].map((m) => walk(m, -1)), ["plan", "manual", "edits"])
  assert.deepEqual([next(here, "auto", 1), next(here, "auto", -1)], ["manual", "plan"])
  assert.deepEqual([steps(all, "gone", "manual"), steps(all, "gone", "plan"), steps(all, "auto", "auto")], [1, 4, 0], "from a hidden mode, the first step leads to the first one")
})
