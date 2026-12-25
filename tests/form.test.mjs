import assert from "node:assert/strict"
import test from "node:test"
import { ask, form, numberFrom } from "../src/setup/form.js"

// Plays the person: what they pick in the lists, and what they type.
function person(picks, texts) {
  const seen = []
  return { seen, ui: { dialog: { select: async (q) => (seen.push(q.options.map((o) => o.title)), picks.shift()), prompt: async (q) => (seen.push(q.title), texts.shift()) } } }
}
const fields = (context) => [
  { key: "name", title: "Name", show: (v) => v.name, ask: () => ask(context, { title: "Name?" }, (t) => t) },
  { key: "context", title: "Context", show: (v) => `${v.context}k`, ask: () => ask(context, { title: "Size?" }, numberFrom(1, 100)) },
]

test("saving with a missing name asks for it, everything else is filled in", async () => {
  const me = person(["save", "save"], ["Mine"])
  assert.deepEqual(await form(me, "New", { context: 32 }, fields(me)), { context: 32, name: "Mine" })
  assert.deepEqual(me.seen, [["Name: (needed)", "Context: 32k", "Save"], "Name?", ["Name: Mine", "Context: 32k", "Save"]])
})
test("escape in a question goes back to the form, escape in the form cancels", async () => {
  const me = person(["context", undefined], [undefined])
  assert.equal(await form(me, "New", { context: 32 }, fields(me)), undefined)
  assert.equal(me.seen.length, 3)
})
test("a wrong number is asked again, and 0,7 is fine too", async () => {
  const me = person([], ["hot", "9", "0,7"])
  assert.equal(await ask(me, { title: "Temperature?" }, numberFrom(0, 2)), 0.7)
  assert.deepEqual(me.seen, ["Temperature?", "Please a number from 0 to 2", "Please a number from 0 to 2"])
})
