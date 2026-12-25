// Decides whether a command only looks at the project. Anything unusual counts as "no", then the user is asked.
// PowerShell and Bash read the same line differently, and we are not told which one will run it.
// So a command is only free when it is harmless in both.
import { readdirSync, realpathSync, statSync } from "node:fs"
import path from "node:path"
import { gitRisk } from "./git.js"
import { secret } from "./secret.js"

const WINDOWS = process.platform === "win32"
const LISTS = ["ls", "dir", "get-childitem", "gci"] // show names, not contents
const WHERE = ["pwd", "cd", "get-location", "gl"]
const PRINTS = ["cat", "type", "get-content", "gc"]
const GIT = ["status", "log", "diff", "show", "blame", "branch"]

// Only options from these lists are free. `git show --output=file`, for example, writes a file,
// `grep -f` and `findstr /d:` read other places, and `tail -f` never ends.
const NAMES = /^(-[a-z0-9]+|--[a-z-]+(=[\w-]+)?)$/i
const OPTIONS = {
  print: /^(-(?!w)[a-z0-9]+|--(number|show-all|squeeze-blank))$/i,
  head: /^(-[cnqvz]?\d*|--(lines|bytes)=\d+)$/,
  tail: /^(-[cnqvz]?\d*|--(lines|bytes)=\d+)$/,
  wc: /^(-[clmwL]+|--(lines|words|chars|bytes))$/,
  grep: /^(-\d+|-[abchHiIlLnoPEFGqrRsvwxzZTU]*([ABCm]\d*)?|--(ignore-case|line-number|count|files-with-matches|files-without-match|invert-match|word-regexp|line-regexp|only-matching|recursive|extended-regexp|fixed-strings|perl-regexp|with-filename|no-filename|text|quiet|colou?r(=\w+)?|(max-count|(after-|before-)?context)=\d+|(include|exclude|exclude-dir)=[^\\/~]+))$/,
  findstr: /^\/([beilmnoprsvx]+|c:.*)$/i,
  "select-string": /^-(pattern|path|literalpath|casesensitive|simplematch|allmatches|list|quiet|notmatch|context|include|exclude|encoding|raw)$/i,
  diff: /^(-[abBiNpqrsuwy]+|-U\d+|--(brief|recursive|side-by-side|ignore-all-space|unified(=\d+)?|color(=\w+)?))$/,
  git: /^(--|-\d+|-[abnprsvw]|-vv|-sb|-L\d+,\d+|--(oneline|stat|shortstat|numstat|name-only|name-status|cached|staged|short|porcelain|graph|all|decorate|patch|no-patch|follow|no-color|show-current|list|branch|word-diff|merges|no-merges|reverse|abbrev-commit|ignore-all-space)|--(max-count|since|until|after|before|author|grep|format|pretty|date|unified)=.*)$/,
}
OPTIONS.sls = OPTIONS["select-string"]
for (const name of PRINTS) OPTIONS[name] = OPTIONS.print
const DEEP = { grep: /^(-[a-z]*r|--recursive)/i, findstr: /^\/(?!c:)[a-z]*s/i, diff: /^(-[a-z]*r|--recursive)/i }
const MOST = 20_000 // files to look through for a password file. With more, the user is asked

// Splits a command into words. Undefined when it contains anything that could start or write something,
// or that the shells understand differently: a,b is two files in PowerShell, and so is 'a'b.
function words(command) {
  const found = []
  let word
  for (let i = 0; i < command.length; i++) {
    const c = command[i]
    const next = command[i + 1] ?? " "
    if (c === "'" || c === '"') {
      const end = command.indexOf(c, i + 1)
      const text = command.slice(i + 1, end)
      if (end < 0 || !/^(--[a-z-]+=|\/c:)?$/i.test(word ?? "") || !/[ \t]/.test(command[end + 1] ?? " ")) return
      if (/[\u2018-\u201f\r\n\0]/.test(text) || (c === '"' && /[$`]/.test(text))) return // ‘ ’ “ ” are quotes for PowerShell
      word = (word ?? "") + text
      i = end
    } else if (c === " " || c === "\t") {
      if (word !== undefined) found.push(word)
      word = undefined
    } else if (c === "," ? !/^-L\d+$/.test(word) : !/[\p{L}\p{N}_.:=+*?[\]\\/~-]/u.test(c)) return
    else if (c === "\\" && /[ \t'"]/.test(next)) return // "a\ b" is one word in Bash
    else word = (word ?? "") + c
  }
  if (word !== undefined) found.push(word)
  return found
}

// Where a path really leads, also through links. Undefined if that is not in the project, or if it is a password file.
function real(word, folder, root) {
  const drive = WINDOWS && word.match(/^\/([a-z])(\/.*)?$/i) // Git Bash writes C:\ as /c/
  const name = drive ? `${drive[1]}:${drive[2] ?? "/"}` : word
  // "~" is the home folder or a short name on Windows, "env:" and "HKCU:" are places in PowerShell.
  if (/~|^[\\/]{2}/.test(name) || name.replace(/^[a-z]:(?=[\\/])/i, "").includes(":")) return
  const steps = name.split(/[\\/]+/)
  if (steps.slice(0, Math.max(0, steps.lastIndexOf(".."))).some((s) => s && !/^\.\.?$/.test(s))) return // link/../x is somewhere else than x
  let at = path.resolve(folder, name)
  let rest = ""
  while (true) {
    try {
      at = path.join(realpathSync.native(at), rest)
      break
    } catch {
      if (path.dirname(at) === at) return
      rest = path.join(path.basename(at), rest)
      at = path.dirname(at)
    }
  }
  const from = path.relative(root, at)
  if (from.startsWith("..") || path.isAbsolute(from)) return
  return [...steps, ...from.split(path.sep)].some(secret) ? undefined : at
}

// Bash drops a "\", PowerShell takes it as "/". Both have to be fine.
function lead(word, folder, root) {
  const at = real(word.replaceAll("\\", "/"), folder, root)
  if (!word.includes("\\") || at === undefined) return at
  const dropped = word.replaceAll("\\", "")
  return secret(dropped) || (dropped.includes("/") && !real(dropped, folder, root)) ? undefined : at
}

// No password file and no link to the outside in this folder, or, if `deep`, in everything below.
function clean(folder, deep, root) {
  const open = [folder]
  const seen = new Set(open)
  let count = 0
  while (open.length) {
    for (const one of readdirSync(open.pop(), { withFileTypes: true })) {
      if (secret(one.name) || ++count > MOST) return false
      let at = path.join(one.parentPath, one.name)
      if (one.isSymbolicLink() && !(at = real(at, folder, root))) return false
      if (deep && !seen.has(at) && statSync(at, { throwIfNoEntry: false })?.isDirectory()) open.push(at) && seen.add(at)
    }
  }
  return true
}

function gitLooks([action, ...args], folder, root) {
  if (!GIT.includes(action)) return false
  const names = args.filter((a) => !a.startsWith("-"))
  if (args.some((a) => a.startsWith("-") && !OPTIONS.git.test(a)) || (action === "branch" && names.length)) return false
  // HEAD~2:src/a.js is a version and a path, main..feature are two versions
  const parts = names.flatMap((n) => (/^[a-z]:[\\/]/i.test(n) ? [n] : n.split(":"))).map((n) => n.replace(/(?<=[\w)])~\d*(?=$|\.\.)/g, ""))
  return parts.every((n) => lead(n, folder, root))
}

function onlyLooks(list, folder, root, listed) {
  const name = list[0].toLowerCase()
  let args = list.slice(1)
  if (name === "grep") args = args.filter((a, i) => !(/^\d+$/.test(a) && /^-[a-zA-Z]*[ABCm]$/.test(args[i - 1]))) // the 3 of `-A 3`
  if (name === "git") return gitLooks(args[0] === "--no-pager" ? args.slice(1) : args, folder, root)
  const [isList, prints] = [LISTS.includes(name), PRINTS.includes(name)]
  if (!isList && !WHERE.includes(name) && !Object.hasOwn(OPTIONS, name)) return false
  const known = isList || WHERE.includes(name) ? NAMES : OPTIONS[name]
  const slash = (a) => name === "findstr" || (name === "dir" && /^\/[a-z?-]{1,2}(:[a-z-]+)?$/i.test(a) && !(/^\/[a-z]$/i.test(a) && statSync(`${a[1]}:/`, { throwIfNoEntry: false })))
  const option = (a) => a.startsWith("-") || (a.startsWith("/") && slash(a))
  const options = args.filter(option)
  if (options.some((a) => !known.test(a) && !(name === "dir" && a.startsWith("/")))) return false
  // For PowerShell, /s is a folder. With -Recurse it would look for it on the whole drive.
  if (name === "dir" && options.some((a) => a.startsWith("/")) && options.some((a) => a.startsWith("-"))) return false
  let places = args.filter((a) => !option(a))
  // PowerShell hands over files, not names: `ls | cat` prints them all.
  if (listed && (name === "sls" || name === "select-string" || (prints && (options.length || !places.length)))) return false
  if (name === "grep" || (name === "findstr" && !options.some((a) => /^\/c:/i.test(a)))) places = places.slice(1) // the first one is the text to look for
  const deep = options.some((a) => DEEP[name]?.test(a))
  if (deep && !places.length) places = ["."]
  return places.every((word) => {
    const steps = word.split(/(?<=[\\/])/)
    const pattern = /[*?[\]]/
    if (steps.slice(0, -1).some((s) => pattern.test(s))) return false
    const many = pattern.test(steps.at(-1))
    if (many && secret(word)) return false
    const at = lead(many ? steps.slice(0, -1).join("") || "." : word, folder, root)
    if (!at || isList || WHERE.includes(name)) return Boolean(at)
    const isFolder = statSync(at, { throwIfNoEntry: false })?.isDirectory()
    return many || deep || isFolder ? clean(isFolder ? at : path.dirname(at), deep || name === "diff" || (isFolder && !many), root) : true
  })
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

// The complete command line, for example `cd src && git status`. `parts` is what OpenCode asks about: it leaves out things
// like "cd" and "export", although they change what the rest does. So every step has to be one that we know.
// Answers { free } and, if there is something special to say, the reason for asking.
export async function reading({ command, workdir = "." }, parts, project) {
  const steps = split(command)
  if (!steps.length || !parts.every((part) => steps.includes(part.trim()))) return { free: false }
  try {
    const root = realpathSync.native(project)
    const start = real(path.isAbsolute(workdir) ? workdir : workdir.replaceAll("\\", "/"), project, root)
    if (!start) return { free: false }
    const folders = new Set([start]) // all folders the command may be in, because a "cd" can fail
    const git = new Set()
    let listed = false
    for (const step of steps) {
      const list = words(step)
      if (!list?.length || [...folders].some((folder) => !onlyLooks(list, folder, root, listed))) return { free: false }
      const name = list[0].toLowerCase()
      listed ||= LISTS.includes(name)
      if (name === "git") folders.forEach((folder) => git.add(folder))
      if (name !== "cd") continue
      if (list.length !== 2 || /^-|[*?[\]]/.test(list[1])) return { free: false }
      // After a link, PowerShell stands at the name of the link and Bash where it leads.
      for (const folder of [...folders]) folders.add(lead(list[1], folder, root)).add(path.resolve(folder, list[1].replaceAll("\\", "/")))
    }
    for (const folder of git) {
      const reason = await gitRisk(folder)
      if (reason) return { free: false, reason }
    }
    return { free: true }
  } catch {
    return { free: false } // for example a folder that may not be opened
  }
}
