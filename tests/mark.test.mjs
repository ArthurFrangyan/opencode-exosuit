import assert from "node:assert/strict"
import test from "node:test"
import { right, short } from "../tools/mark.mjs"

const say = (content) => ({ content })

test("only the last answer counts", () => {
  assert.equal(short("Answer: 12\nWait, that is wrong.\n**Answer: 15**"), "15")
  assert.equal(short("I think it is 15.\nSo there are 15."), "So there are 15.")
  assert.equal(right({ right: "\\b12\\b" }, say("Answer: 12\nNo.\nAnswer: 15")), false)
})
test("naming everything is not a right answer", () => {
  const q = { right: "\\bgreen\\b", wrong: "\\b(black|both)\\b" }
  assert.equal(right(q, say("Answer: the green wagon")), true)
  assert.equal(right(q, say("Answer: both the green and the black wagon")), false)
})
test("the right tool, or none at all", () => {
  const use = (name) => ({ content: "", tool_calls: [{ function: { name } }] })
  assert.equal(right({ tool: ["read"] }, use("read")), true)
  assert.equal(right({ tool: ["read"] }, say("I would open it.")), false)
  assert.equal(right({ tool: [] }, use("read")), false)
  assert.equal(right({ tool: [] }, say("You are welcome!")), true)
})
test("no answer is not right", () => assert.equal(right({ right: "\\b12\\b" }, say("")), false))
