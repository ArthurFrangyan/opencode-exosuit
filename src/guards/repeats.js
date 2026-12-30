// Finds out whether something is repeated again and again. No AI is used for this.

// Does the end of the text consist of one passage, written again and again? Any passage counts that comes at
// least 4 times in a row and fills at least 600 letters, so lines, tables and short lists are left alone.
export function repeating(text, longest = 2500) {
  const end = [...text.slice(-4 * longest)].reverse()
  const same = new Array(end.length).fill(0) // how many letters are the same when the end is moved by i letters
  for (let i = 1, from = 0, to = 0; i < end.length; i++) {
    if (i < to) same[i] = Math.min(to - i, same[i - from])
    while (i + same[i] < end.length && end[same[i]] === end[i + same[i]]) same[i]++
    if (i + same[i] > to) [from, to] = [i, i + same[i]]
    if (i <= longest && same[i] + i >= Math.max(600, 4 * i)) return true
  }
  return false
}

// Counts the same step. Looking twice at the same thing gives the same result, so there it counts even with other
// steps in between, until something was changed. Commands can have a new result, so there only a direct repeat counts.
const LOOKING = ["read", "glob", "grep", "list", "webfetch", "websearch", "show"]
const CHANGING = ["edit", "write", "patch", "apply_patch"]
const OWN = ["note", "plan", "mark", "part", "recall", "question"] // these are made to be called with the same words

// Chat -> its last steps. OpenCode loads every plugin separately, so session-notes finds the same map only this way.
export const steps = (globalThis[Symbol.for("guards.steps")] ??= new Map())

export class Steps {
  last = []
  now = new Set() // all steps since the chat was shortened
  before = new Set() // all steps before that
  idle = 0 // how often the chat got full with nothing but steps that were done before
  circles = 0 // steps that go on with such a circle
  pages = new Map() // place in a file -> how many lines of it fit into one answer

  // What was read is gone, so it may be read again. But when a whole round had nothing new, the next one will not have either.
  shortened() {
    if (this.now.size) this.idle = [...this.now].every((key) => this.before.has(key)) ? this.idle + 1 : 0
    for (const key of this.now) this.before.add(key)
    this.now = new Set()
    this.last = []
  }
  undo() { this.now.delete(this.last.pop()) } // the step was refused, so doing it again is right

  // A long file is shown in pages. Asking for more lines than one page has gives the same page again.
  page(input, count) {
    const old = this.name("read", input)
    this.pages.set(place(input), count)
    const key = this.name("read", input) // from now on without the limit, so the step just done gets this name as well
    if (this.now.delete(old)) this.now.add(key)
    this.last = this.last.map((k) => (k === old ? key : k))
  }
  name(tool, input) {
    const { limit, ...rest } = input ?? {}
    const same = tool === "read" && (limit ?? Infinity) >= this.pages.get(place(input))
    return `${tool} ${JSON.stringify(Object.entries(same ? rest : (input ?? {})).sort())}`
  }

  add(tool, input) {
    if (OWN.includes(tool)) return 0
    const key = this.name(tool, input)
    if (CHANGING.includes(tool) && this.last.at(-1) !== key) {
      this.last = []
      this.before = new Set()
    }
    if (!this.before.has(key) && !this.now.has(key)) this.idle = 0
    this.circles = this.idle && this.before.has(key) ? this.circles + 1 : 0
    this.now.add(key)
    this.last = [...this.last, key].slice(-10)
    if (this.circles) return 2 + this.circles
    if (LOOKING.includes(tool)) return this.last.filter((k) => k === key).length
    let n = 0
    while (this.last.at(-1 - n) === key) n++
    return n
  }
}

const place = (input) => `${input?.path}|${input?.offset ?? 1}`
