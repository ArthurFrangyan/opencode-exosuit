// A good first example: a small project, one question, and what the model gets to see.
import assert from "node:assert/strict"
import test from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = project(home(), { "work/people.md": "# People\nOrla keeps the lighthouse.\n", "work/boats.md": "# Boats\nThe ferry is red.\n", "work/.env": "ORLA_PASSWORD=1234\n" })
const { default: plugin } = await import("../src/look-first/index.js")

async function ask(text) {
  const { ctx, run } = opencode(`${folder}/work`)
  await plugin.setup(ctx)
  await run("session.prompt", { sessionID: "a", messageID: "1", prompt: { text } })
  const { messages } = await run("session.context", { sessionID: "a", messages: [{ id: "1", role: "user", content: text }] })
  return JSON.stringify(messages)
}

test("names the file that has the answer", async () => assert.match(await ask("Who is Orla?"), /people\.md \| line 2: Orla keeps the lighthouse/))
test("never looks into files with secrets", async () => assert.doesNotMatch(await ask("What is the password of Orla?"), /1234/))
test("adds nothing to small talk", async () => assert.doesNotMatch(await ask("Thanks!"), /The program searched/))
