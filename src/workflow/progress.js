// How far a program is, read from what it writes. Progress is something that grows: "3 of 10", "3/10", "30%" or a new file.
// The same line again is none, and neither is the same line with another number: "waiting 5 s", "waiting 6 s".
const COUNT = /(?<![\d/.:-])(\d+)\s*(?:of|\/)\s*(\d+)(?![\d/.:-])/gi
const PERCENT = /(?<![\d.])(\d{1,3}(?:\.\d+)?)\s?%/g

// { done, total } in this line. A bar like "30%|###   | 3/10" says both, then the pieces count.
export function read(line) {
  const count = [...line.matchAll(COUNT)].map(([, done, total]) => ({ done: Number(done), total: Number(total) })).filter((c) => c.total && c.done <= c.total)
  if (count.length) return count.at(-1)
  const percent = [...line.matchAll(PERCENT)].map(([, done]) => Number(done)).filter((p) => p <= 100)
  if (percent.length) return { done: percent.at(-1), total: 100 }
}

// `isFile(line)`: is this the place of a file that is there?
export function progress(isFile, now = Date.now) {
  const files = new Set()
  const kinds = new Set() // the lines there were, without their numbers
  let rest = ""
  let said // { done, total }
  let moved = now()

  function one(line) {
    line = line.trim()
    if (!line) return
    if (isFile(line)) return void (files.has(line) || (files.add(line), (moved = now())))
    const step = read(line)
    if (step && (step.done !== said?.done || step.total !== said.total)) (said = step), (moved = now())
    const kind = line.replace(/[\d.,]+/g, "0")
    if (!step && !kinds.has(kind) && kinds.size < 1000) kinds.add(kind), (moved = now())
  }
  return {
    // Call it with everything the program writes, in any pieces. A bar ends its line only when the next one comes, so an unfinished line counts too
    hear(text) {
      const lines = (rest + text).split(/[\r\n]+/)
      rest = lines.pop().slice(-1000)
      lines.forEach(one)
      if (rest && read(rest)) one(rest)
    },
    // moved: when it last grew. told: it said how far it is
    state: () => ({ done: said?.done ?? (files.size || undefined), total: said?.total, files: files.size, moved, told: Boolean(said || files.size) }),
  }
}
