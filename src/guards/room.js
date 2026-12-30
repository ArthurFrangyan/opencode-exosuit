// One opened file must not fill the whole chat. OpenCode gives up to 50 KB at once, more than a small model can keep in
// mind. Then the chat is shortened, the file is gone, the model opens it again, and so on.
import { readFileSync, statSync } from "node:fs"

const SHARE = 1 / 4 // of the context
const LETTERS = 2.5 // per token, careful: numbers and code need more tokens than normal text
const BIG = 20_000_000 // bytes. The lines of longer files are not counted, that would take too long
const NUMBER = /^(\d+): /
const END = /^\[Output truncated\. Continue reading with offset: (\d+)\]$/ // OpenCode's own words

function linesOf(file) {
  try {
    const { size } = statSync(file)
    if (size > BIG) return
    const lines = readFileSync(file, "utf8").split("\n")
    return lines.at(-1) === "" ? lines.slice(0, -1) : lines
  } catch {} // a folder, or not readable
}

// OpenCode only says that there is more. Small models then take the first page for the whole file, or read page after page
// until the first one is forgotten. So here they also hear how much is missing, and where the end is.
function more(first, next, most, file) {
  const all = file && linesOf(file)
  if (!all || all.length < next) return `[Output truncated. Continue reading with offset: ${next}. To find something, use \`grep\`.]`
  let end = all.length
  for (let size = 0; end > next && (size += all[end - 1].length + `${end}: `.length + 1) < most * 0.9; ) end--
  return `[This is only a part: lines ${first}-${next - 1} of ${all.length}. Continue reading with offset: ${next}.${end > next ? ` The end of the file starts at offset: ${end + 1}.` : ""} To find something, use \`grep\`.]`
}

// Keeps the first lines of a file that was read, and says what is missing. `next` is the first line that is not shown.
export function cut(text, k, file) {
  const most = k * 1024 * SHARE * LETTERS
  const lines = text.split("\n")
  const first = NUMBER.exec(lines.find((line) => NUMBER.test(line)) ?? "")?.[1]
  const theirs = END.exec(lines.at(-1))?.[1]
  if (text.length <= most) return first && theirs ? { text: [...lines.slice(0, -1), more(first, Number(theirs), most, file)].join("\n"), next: Number(theirs) } : { text }
  let size = 0
  let end = lines.findIndex((line) => (size += line.length + 1) > most)
  while (end > 0 && !NUMBER.test(lines[end])) end--
  const next = Number(NUMBER.exec(lines[end])?.[1])
  if (!next || !NUMBER.test(lines[end - 1])) return { text } // no numbered lines, or only one very long one
  return { text: [...lines.slice(0, end), more(first, next, most, file)].join("\n"), next }
}
