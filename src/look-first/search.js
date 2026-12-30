// Searches the project for the words of a question, without AI. Rare words count more, file names and headings count extra.
import { readdir, readFile, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const TEXT = /\.(md|txt|py|js|ts|tsx|jsx|json|yaml|yml|toml|gd|rpy|cs|cpp|h|html|css|csv|ini|cfg)$/i
const SEEN = /\.(png|jpe?g|webp|gif|bmp|mp4|webm|mkv|mov|pdf|docx|xlsx)$/i // only the name counts, `show` opens them
const SKIP = /^(\..*|node_modules|__pycache__|venv|dist|build|cache|lib|renpy|tl|locales?|site-packages)$/i // also game engines and translations
const WRITTEN = /\.(md|txt|docx|pdf)$/i // written for people, so it counts double
const SECRET = /\.env|secret|passw|credential|token|private.?key|id_(rsa|dsa|ecdsa|ed25519)|\.(pem|key|pfx|p12|ppk|kdbx)$/i // never looked into
const KNOWN = /^((AGENTS|CLAUDE)\.md|(licen[cs]e|copying|notice).*)$/i // already in every chat, or never the answer
const LARGEST = 300000 // bytes, a bigger file is data and no text to read
const TIME = 2000 // milliseconds for reading the project at most
const PLACES = 4 // files named at most
const LETTERS = 90 // shown of one line
const SMALL = new Set("a about analyse analyze itself project sure most all already also and any are because been but can continue could did does each for from get give got had has have here hey how into its just know let like look make many mean more much need not now okay our please right say see she should show some tell than thank thanks that the their them then there these they this those too use used using was way were what when where which who why will with without word would write yes you your".split(" "))

// The files of the project, the ones near the top first. Of pictures, videos and documents only the name.
async function files(root) {
  const end = Date.now() + TIME
  const found = []
  let folders = [root]
  while (folders.length && Date.now() < end) {
    const next = []
    for (const folder of folders) {
      if (Date.now() >= end) break
      const here = await readdir(folder, { withFileTypes: true }).catch(() => [])
      next.push(...here.filter((e) => e.isDirectory() && !SKIP.test(e.name)).map((e) => path.join(folder, e.name)))
      found.push(...here.filter((e) => e.isFile() && SEEN.test(e.name) && !SECRET.test(e.name)).map((e) => ({ name: path.relative(root, path.join(folder, e.name)).replaceAll("\\", "/"), lines: [] })))
      const texts = here.filter((e) => e.isFile() && TEXT.test(e.name) && !SECRET.test(e.name) && !KNOWN.test(e.name)).map((e) => path.join(folder, e.name))
      found.push(...(await Promise.all(texts.map(async (file) => {
        if ((await stat(file).catch(() => ({ size: Infinity }))).size > LARGEST) return
        const text = await readFile(file, "utf8").catch(() => undefined)
        return text === undefined ? undefined : { name: path.relative(root, file).replaceAll("\\", "/"), lines: text.split("\n") }
      }))).filter(Boolean))
    }
    folders = next
  }
  return found
}

export const words = (text) => [...new Set(text.toLowerCase().match(/[\p{L}\d][\p{L}\d_-]{2,}/gu) ?? [])].filter((w) => !SMALL.has(w)).map((w) => (/[^s]s$/.test(w) && w.length > 4 ? w.slice(0, -1) : w))

export async function search(root, text) {
  const wanted = words(text)
  if (!wanted.length || path.resolve(root) === path.parse(path.resolve(root)).root || path.resolve(root) === os.homedir()) return []
  const all = await files(root)
  const scores = new Map()
  for (const word of wanted) {
    const start = new RegExp(`(?<![\\p{L}\\d])${word.replace(/[-_]/g, "[-_ ]?")}`, "iu")
    const hits = []
    for (const file of all) {
      const lines = file.lines.flatMap((l, i) => (start.test(l) ? [i] : []))
      const name = start.test(file.name.replace(/[-_/.]/g, " "))
      if (lines.length || name) hits.push({ file, lines, name })
    }
    const rare = Math.log(1 + all.length / (hits.length || 1))
    for (const { file, lines, name } of hits) {
      const score = scores.get(file) ?? { points: 0, words: 0, lines: new Map() }
      const title = lines.some((i) => /^\s*(#|title:|summary:)/.test(file.lines[i]))
      score.words++
      score.points += rare * (1 + (name ? 1 : 0) + (title ? 1 : 0) + Math.min(lines.length, 10) / 10)
      for (const i of lines) score.lines.set(i, (score.lines.get(i) ?? 0) + rare)
      scores.set(file, score)
    }
  }
  const total = ([file, { points, words }]) => (points * words * (WRITTEN.test(file.name) ? 2 : 1)) / wanted.length
  return [...scores].sort((a, b) => total(b) - total(a)).slice(0, PLACES).map(([file, score]) => {
    const best = [...score.lines].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 2).map(([i]) => i).sort((a, b) => a - b)
    return [file.name, ...best.map((i) => `line ${i + 1}: ${file.lines[i].trim().slice(0, LETTERS)}`)].join(" | ")
  })
}
