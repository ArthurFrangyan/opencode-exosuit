import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test, { after } from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = project(home(), {
  "work/notes.txt": "old text",
  "work/count.py": "print(1)",
  "work/clean.py": "import shutil\nshutil.rmtree('saves')",
  "work/calls.py": "import clean",
})
const work = `${folder}/work`
const { fixed } = await import("../src/modes/auto.js")
const { default: plugin, withoutSecrets } = await import("../src/modes/index.js")
const ends = [] // what the plugin watches is closed at the end, otherwise the test never stops
after(() => ends.forEach((end) => end()))
test("without our files OpenCode keeps its own modes", async () => {
  const { ctx, agents } = opencode(work)
  ends.push(await plugin.setup(ctx))
  assert.deepEqual(agents, ["build", "plan"])
})

const OURS = readFileSync("setup-files/auto.md", "utf8")
const autoFile = (text) => project(folder, { "opencode/agents/auto.md": text })
test("then our mode Auto is set up", () => void autoFile(OURS))
const rule = (command) => fixed({ action: "shell", command }, work)

test("what cannot be undone, or leaves the project, always asks", () => {
  for (const command of ["Remove-Item saves", "rm -r saves", "git push", "git reset --hard", "curl example.org", "npm install x", "Stop-Process -Name x", "type ..\\other.txt", "cat .env", "Move-Item a.txt b.txt", 'powershell -Command "ri saves"'])
    assert.ok(rule(command), command)
})
test("normal work goes on to the checker", () => {
  for (const command of [
    "git status",
    "dir",
    "python count.py",
    "npm test",
    "mkdir new",
    "Get-Content notes.txt",
    "echo hi > new.txt",
    "curl.exe -s http://127.0.0.1:8188/object_info/CheckpointLoaderSimple",
    "curl -s http://localhost:11434/api/tags",
    "Invoke-RestMethod http://[::1]:8188/system_stats",
  ])
    assert.equal(rule(command), undefined, command)
})
test("external URLs, spoofed localhost domains, and mixed loopback+external calls still ask", () => {
  for (const command of [
    "curl.exe -s https://example.com",
    "curl http://127.0.0.1.evil.com/x",
    "curl http://localhost@evil.example/x",
    "curl http://127.0.0.1:8188/a; curl https://evil.com",
    "curl http://127.0.0.1:8188/a example.com",
    "curl http://127.0.0.1:8188/a -d @.env",
    "curl http://127.0.0.1:8188/a > notes.txt",
  ])
    assert.ok(rule(command), command)
})
test("a file that is there is not overwritten without a question", () => assert.match(rule("echo hi > notes.txt"), /overwrite notes\.txt/))
test("a script is read first, also the scripts it loads", () => {
  assert.match(rule("python clean.py"), /Inside clean\.py/)
  assert.match(rule("python calls.py"), /Inside clean\.py/)
})
test("an unknown command asks", () => assert.match(rule("frobnicate now"), /frobnicate is not in the list/))
test("only commands are checked, everything else asks", () => assert.ok(fixed({ action: "webfetch" }, work)))

// What happens to one question of OpenCode, with a checker that always gives the same answer.
async function decide(command, answer, agent = "auto") {
  const { ctx, run } = opencode(work)
  ctx.experimental.generate.text = async () => ({ text: answer })
  ends.push(await plugin.setup(ctx))
  await run("tool.execute.before", { id: "1", tool: "shell", input: { command } })
  return run("permission.evaluate", { sessionID: "a", agent, action: "shell", effect: "ask", source: { id: "1" } })
}
const YES = '{"decision": "allow", "reason": "fits"}'

test("Auto: the checker may allow normal work", async () => assert.equal((await decide("git status", YES)).effect, "allow"))
test("Auto: the checker cannot allow what the fixed rules stop", async () => assert.equal((await decide("rm -r saves", YES)).effect, "ask"))
test("Auto: anything but a clear yes asks", async () => {
  for (const answer of ["", "allow", '{"decision": "block", "reason": "no"}', undefined]) assert.equal((await decide("git status", answer)).effect, "ask")
})
test("the other modes always ask", async () => assert.equal((await decide("git status", YES, "manual")).effect, "ask"))

test("a search does not show what is in files with keys", () => {
  const text = withoutSecrets("Found 3 matches\nnotes.txt:\n  Line 1: key of the door\n\n.env:\n  Line 1: KEY=1234\n  Line 2: KEY=5678\n")
  assert.match(text, /key of the door/)
  assert.doesNotMatch(text, /1234|5678/)
  assert.match(text, /^Found 1 /)
})


test("an own mode called auto asks as before, our checker stays out of it", async () => {
  autoFile("---\ndescription: mine\n---\nx\n")
  assert.equal((await decide("git status", '{"decision": "allow"}')).effect, "ask")
  autoFile(OURS)
  assert.equal((await decide("git status", '{"decision": "allow"}')).effect, "allow")
})
