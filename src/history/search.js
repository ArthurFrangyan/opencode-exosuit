// Looks in the earlier chats of this project whenever the user asks something, and adds at most two places that fit, word for word.
// A small AI does not think of searching at the right moment, so this program does it.
// The search is OpenCode's own (its index of all chats, the setting "sqlite_fts"). This program only reads it and never writes to the chat file.
import { existsSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const FILE = path.join(process.env.HISTORY_CHATS || process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "opencode", "opencode.db")
const MOST = 2 // chats
const LONGEST = 400 // letters: a longer message is a task, not a question about earlier
const CLIP = 300 // letters of one message
const FILLER = new Set("a an the is are was were be been do does did we i you our my me us they he she it its of on in at to for from with and or not no how what which who where when why should would could can say said about much many long far use used have has had get gets go goes out up run old decide decided choose chose want wanted reason name while people this that there here".split(" "))

export const QUESTION = /\?\s*$|^\s*(who|what|when|where|which|why|how|do|does|did|is|are|was|were|can|could|should|has|have)\b/i
export const UNKNOWN = /(do(es)?n.t|do(es)? not|can.t|cannot|couldn.t|no) (\w+ ){0,3}(have|find|see|know|determine|information|details|record|mention)|could you (please )?(clarify|provide|tell|give|specify|share)/i
// The question uses words of this project, but the answer was never said. Without this, the AI answers from general knowledge as if it were about the user.
const nothing = (missing) => `\n\n[The program searched the earlier chats of this project. Nothing was found${missing.length ? ` about: ${missing.join(", ")}` : ""}. Unless a file of the project answers it, begin with "I found nothing about this in our earlier chats." If you add general knowledge, call it general.]`
export const words = (text) => (text.match(/[\p{L}\p{N}_-]+/gu) ?? []).filter((w) => !FILLER.has(w.toLowerCase()))
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
const clip = (text) => (text.length > CLIP ? `${text.slice(0, CLIP)}…` : text).replace(/\s+/g, " ").trim()

const ago = (date) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000)
  return `${new Date(date).toISOString().slice(0, 10)}, ${days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`}`
}

// Everything the user and the AI said in one chat, in order. The AI's text before a tool ("Let me look...") is no answer.
function talk(db, id) {
  const parts = Map.groupBy(db.prepare("select message_id as id, type, json_extract(data, '$.text') as text from session_part where session_id = ? and type in ('text', 'tool') order by message_id, ordinal").all(id), (p) => p.id)
  return db
    .prepare("select id, type as role, data from session_message where session_id = ? and type in ('user', 'assistant') order by seq")
    .all(id)
    .map((m) => {
      const data = JSON.parse(m.data)
      const last = (parts.get(m.id) ?? data.content ?? []).at(-1)
      return { id: m.id, role: m.role, stopped: data.error?.type === "aborted", text: (m.role === "user" ? data.text : last?.type === "text" ? last.text : "") ?? "" }
    })
    .filter((m) => m.text.trim())
}

export async function search(question, { directory, sessionID }) {
  const wanted = [...new Set(words(question).map((w) => w.toLowerCase()))]
  if (!wanted.length || question.length > LONGEST || !existsSync(FILE)) return ""
  const { DatabaseSync } = await import("node:sqlite")
  const db = new DatabaseSync(FILE, { readOnly: true })
  try {
    const chats = new Map(db.prepare("select id, title, directory, time_created as started from session_v2").all().filter((c) => c.id !== sessionID && same(c.directory, directory)).map((c) => [c.id, c]))
    const index = db.prepare("select d.source_id as id, d.session_id as chat from session_search join session_search_document d on d.id = session_search.rowid where session_search match ? order by bm25(session_search, 3.0, 2.0, 1.5, 1.0) limit 400")
    const find = (list) => index.all(list.map((w) => `"${w}"`).join(" OR ")).filter((h) => chats.has(h.chat))
    const known = new Set() // words of the question that were ever used in this project
    const has = new Map() // place -> how many of the words are in it
    for (const w of wanted) for (const h of find([w])) known.add(w) && has.set(h.id, (has.get(h.id) ?? 0) + 1)
    const hits = known.size ? find(wanted).sort((a, b) => has.get(b.id) - has.get(a.id)) : [] // with the same number of words OpenCode's own order stays
    const asked = new Set()
    const places = new Map()
    for (const hit of hits.slice(0, 30)) {
      if (places.size === MOST) break
      if (places.has(hit.chat)) continue
      const said = talk(db, hit.chat)
      const at = Math.max(0, said.findIndex((m) => m.id === hit.id)) // a hit in the title has no place, so the beginning is shown
      // A question nobody answered is no knowledge. Without this, asking twice hides the real answer.
      const after = said.slice(at + 1).find((m) => m.role === "assistant")
      if (said[at]?.role === "user" && QUESTION.test(said[at].text) && (!after || UNKNOWN.test(after.text))) continue
      if (said[at]?.role === "assistant" && UNKNOWN.test(said[at].text)) continue
      const same = said[at]?.role === "user" && clip(said[at].text).toLowerCase()
      if (same && asked.has(same)) continue // the same question in another chat
      if (same) asked.add(same)
      // The message before a hit and the ones after it: "yes, do that" means nothing alone.
      const part = said.slice(Math.max(0, at - 1), at + 4).map((m) => `${m.role === "user" ? "user" : "you"}: ${clip(m.text)}${m.stopped ? " (stopped)" : ""}`)
      const chat = chats.get(hit.chat)
      if (part.length) places.set(hit.chat, `[${ago(chat.started)}, chat "${chat.title ?? "without a name"}"]\n${part.join("\n")}`)
    }
    return places.size ? `\n\n<earlier-chats>\nFound in earlier chats of this project. Only use what answers the message above. It may be out of date: what the user says in this chat counts more. If the answer is not in there, say first that you found nothing about it in the earlier chats.\n${[...places.values()].join("\n\n")}\n</earlier-chats>` : known.size && QUESTION.test(question) ? nothing(wanted.filter((w) => !known.has(w))) : ""
  } catch {
    return "" // no index yet, or a new OpenCode changed its chat file
  } finally {
    db.close()
  }
}
