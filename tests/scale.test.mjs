import assert from "node:assert/strict"
import test from "node:test"
import { bar, contextSteps, move, readContext, readTemperature, temperatureSteps, withDot } from "../src/values/scale.js"

test("steps grow, and end where the model ends", () => {
  assert.deepEqual(contextSteps(256), [12, 16, 24, 32, 48, 64, 96, 128, 192, 256])
  assert.deepEqual(contextSteps(40), [12, 16, 24, 32, 40], "an odd end is a step too")
  assert.deepEqual(contextSteps(8), [8], "a very small model has one step")
  assert.equal(contextSteps(10240).at(-1), 10240, "a very big one")
})
test("arrows go to the next step, also from a typed number, and stop at the ends", () => {
  const steps = contextSteps(256)
  assert.deepEqual([move(steps, 32, 1), move(steps, 32, -1), move(steps, 20, 1), move(steps, 20, -1)], [48, 24, 24, 16])
  assert.deepEqual([move(steps, 256, 1), move(steps, 12, -1), move(steps, 999, -1), move(steps, 5, 1)], [256, 12, 256, 12])
  assert.equal(move(temperatureSteps(), undefined, 1), 0)
})
test("every step moves the dot, and the bar keeps its width", () => {
  for (const steps of [contextSteps(256), contextSteps(8192), temperatureSteps(), [8]]) {
    const bars = steps.map((s) => bar(steps, s, 18))
    assert.ok(bars.every((b) => b.length === 18))
    assert.equal(new Set(bars).size, steps.length)
  }
  assert.equal(bar(contextSteps(256), 9999, 18).at(-1), "●")
  assert.doesNotMatch(bar(temperatureSteps(), undefined, 18), /●/)
})
test("typed context sizes", () => {
  assert.deepEqual(["32", "32k", "32K", "20", "32768", "31.6"].map((t) => readContext(t, 256).value), [32, 32, 32, 20, 32, 32])
  assert.match(readContext("512", 256).wrong, /256k at most/)
  assert.match(readContext("4", 256).wrong, /At least 12k/)
  assert.ok(["", "k", "1.2.3"].every((t) => readContext(t, 256).wrong))
  assert.equal(readContext("2048", 10240).value, 2048, "a very big model")
})
test("a comma that got lost does not change the number", () => {
  assert.deepEqual(["0", "03", "035", "12", "1.", "0.35", "2"].map(withDot), ["0", "0.3", "0.35", "1.2", "1.", "0.35", "2"])
})
test("typed temperatures", () => {
  assert.deepEqual(["0.35", "0,35", ".5", "1", "0"].map((t) => readTemperature(t).value), [0.35, 0.35, 0.5, 1, 0])
  assert.ok(["3", "", ".", "0..5"].every((t) => readTemperature(t).wrong))
})

test("without a known limit there is none of ours", () => {
  assert.equal(contextSteps().at(-1), 8192)
  assert.deepEqual(["384", "32768", "9000"].map((t) => readContext(t, undefined).value), [384, 32, undefined]) // 9000 tokens are too few for OpenCode
})
