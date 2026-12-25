// Decides whether a command only looks at the project. Anything unusual counts as "no", then the user is asked.
import { existsSync } from "node:fs"
import path from "node:path"
import { startsNothing } from "./git.js"

const FOLDERS = ["ls", "dir", "pwd", "cd", "get-childitem", "gci", "get-location", "gl"]
const FILES = ["cat", "type", "head", "tail", "grep", "findstr", "wc", "diff", "get-content", "gc", "select-string", "sls"]
const SLASH_OPTIONS = ["dir", "findstr"] // Windows commands with options like /b
const GIT = ["status", "log", "diff", "show", "blame", "branch"]
// Only these options: `git show --output=file`, for example, would write a file.
const GIT_OPTIONS = /^(-\d+|-[abnprsvw]|-vv|-sb|-L\d+,\d+|--(oneline|stat|shortstat|numstat|name-only|name-status|cached|staged|short|porcelain|graph|all|decorate|patch|no-patch|follow|no-color|show-current|list|branch|word-diff|merges|no-merges|reverse|abbrev-commit|ignore-all-space)|--(max-count|since|until|after|before|author|grep|format|pretty|date|unified)=.*)$/

// Splits a command into words. Undefined when it contains anything that could start or write something.
function words(command) {
  const found = []
  let word
  for (let i = 0; i < command.length; i++) {
    const c = command[i]
    if (c === "'" || c === '"') {
      const end = command.indexOf(c, i + 1)
      if (end < 0) return
      const text = command.slice(i + 1, end)
      if (c === '"' && /[$`]/.test(text)) return
      word = (word ?? "") + text
      i = end
    } else if (/[<>|&;$`(){}@#%^!\r\n]/.test(c)) return
    else if (/\s/.test(c)) {
      if (word !== undefined) found.push(word)
      word = undefined
    } else word = (word ?? "") + c
  }
  if (word !== undefined) found.push(word)
  return found
}

const secret = (word) => word.split(/[\\/=:]/).some((name) => /^\.e/i.test(name) && !/^\.env\.example$/i.test(name) && !/^\.editorconfig$/i.test(name))

function resolve(folder, word) {
  const drive = process.platform === "win32" && word.match(/^\/([a-z])(\/|$)/i) // Git Bash writes C:\ as /c/
  return path.resolve(folder, drive ? `${drive[1]}:/${word.slice(3)}` : word)
}

function outside(word, folder) {
  if (/^(~|\\\\|\/\/)/.test(word)) return true
  const from = path.relative(folder, resolve(folder, word))
  return from.startsWith("..") || path.isAbsolute(from)
}

function onlyLooks(command, folder) {
  const [first, ...rest] = words(command) ?? []
  const name = first?.toLowerCase()
  if (!name) return false
  const git = name === "git"
  const args = git && rest[0] === "--no-pager" ? rest.slice(1) : rest
  if (!git && !FOLDERS.includes(name) && !FILES.includes(name)) return false
  const places = args.filter((a) => !(SLASH_OPTIONS.includes(name) && /^\/[a-z?-]{1,2}(:.*)?$/i.test(a)))
  // An option with a path inside, like -f../../x, is unusual enough to ask.
  if (places.some((a) => secret(a) || (a.startsWith("-") ? /\.\.|[\\/~]/.test(a) : outside(a, folder)))) return false
  if (git) {
    const [action, ...more] = args
    if (!GIT.includes(action) || more.some((a) => a.startsWith("-") && a !== "--" && !GIT_OPTIONS.test(a))) return false
    return action !== "branch" || more.every((a) => a.startsWith("-"))
  }
  if (name === "tail" && args.some((a) => /^(-\w*[fF]|--f)/.test(a))) return false // would never end
  if (/^(gc|get-content)$/.test(name) && args.some((a) => /^-w/i.test(a))) return false
  // Searching everything would also show a password file, if there is one.
  const everything = args.some((a) => /^(-\w*[rR]\w*|--recursive|\/s|\.|\*|\.\*|\.[\\/]\*?)$/.test(a))
  return !(FILES.includes(name) && everything && existsSync(path.join(folder, ".env")))
}

// Cuts a command line into its steps, at && || | & ; and line ends, but not inside quotes.
function split(command) {
  if (/\\['"]/.test(command)) return [] // an escaped quote is easy to misread
  const steps = [""]
  let quote
  for (const c of command) {
    if (quote ? c === quote : c === "'" || c === '"') quote = quote ? undefined : c
    if (!quote && /[;|&\r\n]/.test(c)) steps.push("")
    else steps[steps.length - 1] += c
  }
  return steps.map((step) => step.trim()).filter(Boolean)
}

const inside = (folder, project) => !/^\.\.|^[a-z]:/i.test(path.relative(project, folder))

export const GIT_REASON = "Git can start a program of this project, even while it only reads. Allow it only if you trust where the project comes from."

// The complete command line, for example `cd src && git status`. `parts` is what OpenCode asks about: it leaves out things
// like "cd" and "export", although they change what the rest does. So every step has to be one that we know.
// Answers { free } and, if there is something special to say, the reason for asking.
export async function reading({ command, workdir = "." }, parts, project) {
  const steps = split(command)
  if (!steps.length || !parts.every((part) => steps.includes(part.trim()))) return { free: false }
  const folders = [path.resolve(project, workdir)] // all folders the command may be in, because a "cd" can fail
  const git = []
  for (const step of steps) {
    if (folders.some((folder) => !inside(folder, project) || !onlyLooks(step, folder))) return { free: false }
    const [name, ...to] = words(step)
    if (/^cd$/i.test(name)) {
      if (to.length !== 1 || to[0].startsWith("-")) return { free: false }
      folders.push(...folders.map((folder) => resolve(folder, to[0])))
    } else if (/^git$/i.test(name)) git.push(...folders)
  }
  for (const folder of new Set(git)) if (!(await startsNothing(folder))) return { free: false, reason: GIT_REASON }
  return { free: true }
}
