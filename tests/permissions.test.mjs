import assert from "node:assert/strict"
import test from "node:test"
import { home, opencode } from "./fake.mjs"

const folder = home()
const { default: plugin } = await import("../src/permissions/index.js")
const { setLevel } = await import("../src/permissions/level.js")

async function decide(level, action, ...resources) {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  setLevel(level)
  return (await run("permission.evaluate", { action, resources, effect: "ask" })).effect
}

test("looking around is free", async () => assert.equal(await decide("read", "shell", "git status"), "allow"))
test("everything that changes something still asks", async () => {
  for (const command of ["rm notes.md", "git push", "git status && rm notes.md", "echo hi > notes.md"]) assert.equal(await decide("read", "shell", command), "ask", command)
})
test("'ask everything' asks before reading too", async () => assert.equal(await decide("ask", "read", "notes.md"), "ask"))
