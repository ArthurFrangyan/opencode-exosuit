// The questions of this chat together with their answers, and the search in them.
import path from "node:path"
import { QUESTION, UNKNOWN, words } from "../history/search.js"

const MOST = 2 // question-answer pairs added to one message
const LONGEST = 600 // a longer message is a task, not a question about earlier

const flat = (text) => text.replace(/\s+/g, " ").trim()
const cut = (text, max) => (flat(text).length > max ? `${flat(text).slice(0, max)} [...]` : flat(text))
export const pair = (t, asked, said) => `User: ${cut(t.text, asked)}\nYou: ${[t.answer && cut(t.answer, said), t.stopped && "(stopped)"].filter(Boolean).join(" ") || "(no answer)"}${t.from.length ? `\n(from ${t.from.slice(0, 5).map((f) => path.basename(f)).join(", ")})` : ""}`

// A question nobody could answer would hide the real answer, because it uses the same words.
export const useful = (t) => !(QUESTION.test(t.text) && (!t.answer || UNKNOWN.test(t.answer.slice(0, 200))))

const stems = (text) => new Set(words(text).map((w) => w.toLowerCase().slice(0, 5))) // "recommend" and "recommended" are the same

// What was said earlier in this chat and is no longer visible, if it fits the message. A small AI does not think of searching for it.
export function earlier(chat, question) {
  const wanted = [...stems(question)]
  if (!chat.shortened || !wanted.length || question.length > LONGEST) return ""
  const old = chat.turns.slice(0, -1).filter((t) => (!chat.away || chat.away.has(t.id)) && useful(t)).map((t) => ({ t, has: stems(`${t.text} ${t.answer} ${t.notes.join(" ")}`) }))
  const weight = new Map(wanted.map((w) => [w, Math.log(1 + old.length / (old.filter((o) => o.has.has(w)).length || 1))])) // a rare word says more
  const fits = old.map(({ t, has }) => ({ t, score: wanted.reduce((sum, w) => sum + (has.has(w) ? weight.get(w) : 0), 0) })).filter((f) => f.score).sort((a, b) => b.score - a.score)
  const best = fits.slice(0, MOST).filter((f) => f.score > fits[0].score / 2).map(({ t }) => pair(t, 300, 900) + t.notes.slice(0, 5).map((n) => `\nYour note: ${cut(n, 300)}`).join(""))
  return best.length ? `\n\n<earlier-in-this-chat>\nFrom the older part of this chat. Only use it if it answers the message above.\n${best.join("\n\n")}\n</earlier-in-this-chat>` : ""
}
