import assert from "node:assert/strict"
import test from "node:test"
import { arrange, FEW } from "../src/setup/choose.js"

const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Setting ${String(i).padStart(3, "0")}`, by: "somebody", model: i % 2 ? "a:4b" : "b:7b", card: "Card", memory: 8, context: 16 }))
const first = (n) => many(n).map((s) => s.id)
const headings = (list) => [...new Set(list.map((o) => o.category))]
const stars = (list) => list.filter((o) => o.title.startsWith("★")).length

test("a short list has no favorites at all", () => {
  const list = arrange(many(FEW), first(3))
  assert.deepEqual([stars(list), headings(list)], [0, [undefined]])
})
test("a favorite in a long list comes first", () => {
  const list = arrange(many(200), ["s150"])
  assert.equal(list[0].value, "s150")
  assert.deepEqual(headings(list), [undefined], "one favorite needs no heading")
})
test("headings only if both groups are worth it", () => {
  assert.deepEqual(headings(arrange(many(12), first(5))), ["Favorites", "All others"])
  assert.deepEqual(headings(arrange(many(12), first(11))), [undefined], "11 favorites and 1 other")
  assert.deepEqual(headings(arrange(many(12), first(2))), [undefined], "2 favorites and 10 others")
})
test("a favorite that no longer exists does not count", () => assert.equal(stars(arrange(many(12), ["gone", "s1"])), 1))
test("models that are already here come before the others", () => {
  const list = arrange(many(12), [], ["b:7b"])
  assert.deepEqual([list[0].footer, list.at(-1).footer], [undefined, "not downloaded"])
})
