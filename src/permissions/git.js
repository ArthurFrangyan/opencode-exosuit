// Git can start programs while it only reads: a project may name them in its own Git settings, as a hook,
// or in a repository inside the repository. `git clone` does not bring these along, but a ZIP file with a .git folder does.
// So reading with Git is only free when nothing of that kind is there, and no password file that Git would print.
import { execFile } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { secret } from "./secret.js"

// Settings that start nothing. A list of the dangerous ones would never be complete, some have freely chosen names.
const HARMLESS = new RegExp(
  `^(${[
    "core\\.(repositoryformatversion|filemode|bare|logallrefupdates|symlinks|ignorecase|precomposeunicode|autocrlf|eol|safecrlf|longpaths|quotepath|untrackedcache|preloadindex|hidedotfiles|hookspath|worktree|sparsecheckout|sparsecheckoutcone)",
    "extensions\\.(objectformat|refstorage|worktreeconfig)",
    "user\\.(name|email)",
    "remote\\.(pushdefault|.+\\.(url|pushurl|fetch|gh-resolved))",
    "branch\\..+\\.(remote|merge|rebase|pushremote|description|vscode-merge-base)",
    "submodule\\.(active|.+\\.(url|active))",
    "pull\\.(rebase|ff)",
    "push\\.(default|autosetupremote)",
    "(fetch\\.prune|init\\.defaultbranch|commit\\.gpgsign|gc\\.auto|lfs\\.repositoryformatversion)",
  ].join("|")})$`,
  "i",
)
const MOST = 20 // repositories inside the repository. With more than that, the user is asked

// Runs outside the project, so a file called "git" in the project is never started by us.
const git = (folder, ...args) =>
  new Promise((done) => {
    const options = { cwd: os.homedir(), env: { ...process.env, LC_ALL: "C" }, timeout: 5000, maxBuffer: 1 << 26, windowsHide: true }
    execFile("git", ["-C", folder, ...args], options, (error, out, problem) => done({ ok: !error, out, none: /not a git repository/i.test(problem) }))
  })

export const PROGRAM = "Git can start a program of this project, even while it only reads. Allow it only if you trust where the project comes from."
export const SECRET = "This project keeps a password file (.env) in Git, and Git may show what is in it."

// Why the user should be asked, or undefined if reading with Git is harmless here.
export async function gitRisk(folder, seen = new Set()) {
  const root = await git(folder, "rev-parse", "--show-toplevel")
  if (root.none) return // no repository, no settings of a project
  if (!root.ok) return PROGRAM
  const top = realpathSync.native(root.out.trim())
  if (path.relative(top, realpathSync.native(folder)).startsWith("..")) return PROGRAM // it would show files from somewhere else
  if (seen.has(top)) return
  if (seen.add(top).size > MOST) return PROGRAM

  const settings = await git(top, "config", "--includes", "--show-scope", "--name-only", "--list", "-z")
  const list = settings.out.split("\0") // where it comes from, name, where it comes from, name ...
  if (!settings.ok || list.some((name, i) => i % 2 && /^(local|worktree)$/.test(list[i - 1]) && !HARMLESS.test(name))) return PROGRAM

  const hook = await git(top, "rev-parse", "--git-path", "hooks/post-index-change") // the only hook that runs while reading
  if (!hook.ok || existsSync(path.resolve(top, hook.out.trim()))) return PROGRAM

  const files = await git(top, "ls-files", "--stage", "-z")
  if (!files.ok) return PROGRAM
  for (const line of files.out.split("\0")) {
    const name = line.slice(line.indexOf("\t") + 1)
    if (name.split("/").some(secret)) return SECRET
    if (!line.startsWith("160000 ") || !existsSync(path.join(top, name, ".git"))) continue // 160000 is Git's mark for a repository inside
    const inner = await gitRisk(path.join(top, name), seen)
    if (inner) return inner
  }
}
