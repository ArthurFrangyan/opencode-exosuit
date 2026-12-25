// Decides whether a command only looks at the project. Anything unusual counts as "no", then the user is asked.
import { existsSync } from "node:fs"
import path from "node:path"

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

function outside(word, folder) {
  if (/^(~|\\\\|\/\/)/.test(word)) return true
  const drive = word.match(/^\/([a-z])(\/|$)/i) // Git Bash writes C:\ as /c/
  const full = path.resolve(folder, drive ? `${drive[1]}:/${word.slice(3)}` : word)
  const from = path.relative(folder, full)
  return from.startsWith("..") || path.isAbsolute(from)
}

export function onlyLooks(command, folder) {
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
