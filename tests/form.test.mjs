import assert from "node:assert/strict"
import test from "node:test"
import { ask, numberFrom } from "../src/setup/form.js"

// Plays the person: what they type, one answer after the other.
function person(texts) {
  const seen = []
  return { seen, ui: { dialog: { prompt: async (q) => (seen.push(q.title), texts.shift()) } } }
}

test("a wrong number is asked again, and 0,7 is fine too", async () => {
  const me = person(["hot", "9", "0,7"])
  assert.equal(await ask(me, { title: "Temperature?" }, numberFrom(0, 2)), 0.7)
  assert.deepEqual(me.seen, ["Temperature?", "Please a number from 0 to 2", "Please a number from 0 to 2"])
})
test("escape ends the question", async () => assert.equal(await ask(person(["hot", undefined]), { title: "Temperature?" }, numberFrom(0, 2)), undefined))
