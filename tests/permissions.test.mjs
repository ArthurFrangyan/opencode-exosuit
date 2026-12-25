import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = home()
const { default: plugin } = await import("../src/permissions/index.js")
const { setLevel } = await import("../src/permissions/level.js")

// Like OpenCode: first the complete command, then a question that leaves out "cd" and "export".
async function decide(level, command, { workdir, where = folder, parts } = {}) {
  const { ctx, run } = opencode(where)
  await plugin.setup(ctx)
  setLevel(level)
  await run("tool.execute.before", { tool: "shell", id: "1", input: { command, workdir } })
  const resources = parts ?? command.split(/ && | \| |; /).filter((step) => !/^(cd|export) /.test(step))
  return run("permission.evaluate", { action: "shell", resources, effect: "ask", source: { type: "tool", id: "1" } })
}
const effect = async (...all) => (await decide(...all)).effect

const git = (where, ...args) => execFileSync("git", ["-C", where, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { stdio: "pipe" })
function repository(name) {
  const where = project(path.join(folder, name), { "a.txt": "hello\n" })
  git(where, "init", "-q")
  git(where, "add", "a.txt")
  git(where, "commit", "-q", "-m", "first")
  return where
}

test("looking around is free", async () => {
  for (const command of ["ls", "cat notes.md", 'grep -n "one|two" notes.md', "cd src && ls", "cat notes.md | head -5", "git status"]) assert.equal(await effect("read", command), "allow", command)
})
test("everything that changes something still asks", async () => {
  for (const command of ["rm notes.md", "git push", "git status && rm notes.md", "echo hi > notes.md", "git show --output=x", "cat ../other.md", "cat .env"]) assert.equal(await effect("read", command), "ask", command)
})
test("what OpenCode leaves out of its question still counts", async () => {
  for (const command of ["export PATH=./bin && ls", "export GIT_EXTERNAL_DIFF=./x && git diff", "cd .. && ls", "cd && ls"]) assert.equal(await effect("read", command), "ask", command)
  assert.equal(await effect("read", 'cat \\"a; rm b\\"', { parts: ['cat \\"a', 'rm b\\"'] }), "ask")
  assert.equal(await effect("read", "ls", { parts: ["ls", "rm b"] }), "ask")
})
test("'ask everything' asks before reading too", async () => assert.equal(await effect("ask", "ls"), "ask"))
test("'allow everything' allows", async () => assert.equal(await effect("all", "rm notes.md"), "allow"))

test("a normal repository is free, also with a remote and a branch", async () => {
  const where = repository("normal")
  for (const [name, value] of [["remote.origin.url", "https://example.invalid/x"], ["branch.main.remote", "origin"], ["user.email", "me@example.invalid"]]) git(where, "config", name, value)
  for (const command of ["git status", "git diff", "git log --oneline", "cat a.txt && git status"]) assert.equal(await effect("read", command, { where }), "allow", command)
})
test("a repository that can start a program asks, and says why", async () => {
  for (const [i, name] of ["core.fsmonitor", "diff.external", "filter.x.clean", "diff.x.textconv", "core.pager", "alias.x"].entries()) {
    const where = repository(`setting-${i}`)
    git(where, "config", name, "./program.sh")
    const answer = await decide("read", "git status", { where })
    assert.equal(answer.effect, "ask", name)
    assert.match(answer.message, /start a program/)
    assert.equal(await effect("read", "cat a.txt", { where }), "allow", "other reading stays free")
  }
})
test("a hook that runs while reading asks", async () => {
  const where = repository("hook")
  project(where, { ".git/hooks/post-index-change": "#!/bin/sh\n", "tools/post-index-change": "#!/bin/sh\n" })
  chmodSync(path.join(where, ".git/hooks/post-index-change"), 0o755)
  assert.equal(await effect("read", "git status", { where }), "ask")
  const other = repository("hooks-folder")
  project(other, { "tools/post-index-change": "#!/bin/sh\n", "src/b.txt": "b\n" })
  git(other, "config", "core.hooksPath", "tools")
  assert.equal(await effect("read", "git status", { where: other }), "ask")
  assert.equal(await effect("read", "cd src && git status", { where: other }), "ask", "also from a folder inside")
})
test("a repository inside counts too", async () => {
  const where = repository("outer")
  const inner = repository("outer/inner")
  git(where, "add", "inner")
  assert.equal(await effect("read", "git status", { where }), "allow", "harmless inside")
  git(inner, "config", "core.fsmonitor", "./program.sh")
  assert.equal(await effect("read", "git status", { where }), "ask")
})
test("the folder of the command counts, not only the project", async () => {
  const where = repository("project")
  git(repository("project/download"), "config", "core.fsmonitor", "./program.sh")
  assert.equal(await effect("read", "git status", { where }), "allow")
  assert.equal(await effect("read", "cd download && git status", { where }), "ask")
  assert.equal(await effect("read", "git status", { where, workdir: "download" }), "ask")
  assert.equal(await effect("read", "git status", { where, workdir: "../normal" }), "ask")
})
