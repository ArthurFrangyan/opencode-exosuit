import assert from "node:assert/strict"
import { test } from "node:test"
import { like } from "../src/setup/variant-view.js"

test("a variant is explained without needing to know what a temperature is", () => {
  assert.equal(like({ first: true, temperature: 0.7, thinking: "off" }), "The default: answers right away.", "0.7 is normal for this model, and not free")
  assert.match(like({ freer: 1, temperature: 0.7, thinking: "off" }), /stories/)
  assert.match(like({ freer: 1, temperature: 1, thinking: "on" }), /Thinks first.*freer/)
  assert.match(like({ freer: -1, temperature: 0.2 }), /More exact than the default/)
  assert.match(like({ freer: 1, temperature: 1.5 }), /stop making sense/)
})
