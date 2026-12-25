import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, symlinkSync } from "node:fs"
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

// Everything here was free once, and showed a password or a file outside the project in PowerShell or in Bash.
test("no way around to a password file or out of the project", async () => {
  const outside = home()
  const where = project(path.join(outside, "project"), { ".env": "KEY=1", "prod.env": "KEY=1", "a.md": "a", "src/.env": "KEY=1", "src/b.md": "b", "docs/c.md": "c", "docs/more/d.md": "d" })
  project(outside, { "x.md": "x" })
  symlinkSync(outside, path.join(where, "link"), "junction")
  const asks = [
    "cat a.md,.env", "cat a.md,../x.md", "cat 'a.md'../x.md", "cat 1,2/../../x.md", // PowerShell sees two files
    "cat prod.env", "cat *.env", "cat .[e]nv", "cat p*", "cat .e*", "cat PROD.ENV", "cat ENV~1", "cat src/.env.", "cat *",
    "grep -r KEY src", "grep -r KEY", "grep KEY src/*", "findstr /s KEY *.md", "diff src docs", "diff -r src docs", "grep -d recurse KEY src",
    "cat .\\env", "cat docs\\/..\\/..\\/x.md", "cat a.md\\ ../x.md",
    "findstr /d:.. KEY x.md", "findstr /f:x KEY", "findstr /g:x a.md", "grep -f x a.md", "grep -eKEY ../x.md", "wc --files0-from=x",
    "dir env:", "gc env:PATH", "gci HKCU:/Software", "cat C:x.md",
    "cat link/x.md", "cat link/../x.md", "cd link && ls", "ls link", "cat ~/x.md", "cat docs/../../x.md",
    "ls | cat", "gci -Recurse | sls KEY", "dir | gc -Tail 5", "dir /s -Recurse", "tail -f a.md", "gc -Wait a.md",
  ]
  for (const command of asks) assert.equal(await effect("read", command, { where, parts: [] }), "ask", command)
  const free = ["cat a.md", "cat ./a.md", "cat docs/c.md", "cat docs\\c.md", "ls docs", "ls *.md", "ls -la", "dir /b", "grep -rn KEY docs", "grep -n x docs/*.md", "cat docs/*.md", "findstr /s /i KEY docs\\*.md", 'findstr /c:"two words" a.md', "ls && cat a.md", "ls | head -3", "cat a.md | grep -A 3 '\\bx'", "gc a.md -Tail 5", 'grep -n "../x" a.md', "diff a.md docs/c.md", "wc -l a.md docs/c.md"]
  for (const command of free) assert.equal(await effect("read", command, { where, parts: [] }), "allow", command)
})
test("a password file inside Git asks, and says why", async () => {
  const where = repository("with-secret")
  project(where, { "config/.env": "KEY=1" })
  assert.equal(await effect("read", "git log -p", { where }), "allow", "not in Git yet")
  git(where, "add", "-f", "config/.env")
  const answer = await decide("read", "git diff", { where })
  assert.equal(answer.effect, "ask")
  assert.match(answer.message, /password file/)
})
test("versions of Git are no paths", async () => {
  const where = repository("versions")
  for (const command of ["git show HEAD~1:a.txt", "git diff HEAD~2 -- a.txt", "git log main..feature --oneline", 'git log --format="%h %s"', "git blame -L1,5 a.txt"]) assert.equal(await effect("read", command, { where }), "allow", command)
  for (const command of ["git show HEAD:.env", "git diff ../x", "git show HEAD:../x", "git diff --no-index a b", "git branch new"]) assert.equal(await effect("read", command, { where }), "ask", command)
})
test("nothing is free in cmd.exe", async () => {
  project(folder, { "opencode/opencode.json": JSON.stringify({ shell: "cmd" }) })
  assert.equal(await effect("read", "ls"), "ask")
  project(folder, { "opencode/opencode.json": "{}" })
  assert.equal(await effect("read", "ls"), "allow")
})
test("what is denied stays denied", async () => {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  for (const level of ["ask", "read", "all"]) {
    setLevel(level)
    assert.equal((await run("permission.evaluate", { action: "shell", resources: ["ls"], effect: "deny" })).effect, "deny")
  }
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
