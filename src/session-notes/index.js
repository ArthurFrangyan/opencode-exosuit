// Session notes: the memory of one chat. The program does the work, so the AI needs no extra rules.
//   History and notes   every message, the AI's answer, its notes and the changed files are kept in one folder per chat (chat.js)
//   Long chats          the older part is replaced by an exact list, not by a summary, because a small AI makes things up.
//                       The list has a fixed size: the current task, then the questions before it together with their answers.
//                       Older things can be looked up with `recall`
//   Notes               after reading a lot, the next file stays closed until the AI wrote down what it needs
//   Reading documents   during a big task each document is read in a separate short question. In a long chat a small AI
//                       misses facts and makes some up, but with only the document in front of it, it finds them
//   Long documents      that do not fit in one read are opened by section, with a table of contents first
//   Big tasks           the AI writes a to-do list and the user checks it. Then the program hands over one point at a time:
//                       when the AI stops, the point is ticked off, its steps leave the chat and the next point follows
//   Very long messages  are handed over in parts, word for word
// It never goes online, and an error here never stops the chat.
import { readdir, readFile, stat } from "node:fs/promises"
import path from "node:path"
import { fresh, known, list, load, newTurn, save } from "./chat.js"
import { contents, title } from "./text.js"
import { steps } from "../guards/repeats.js"
import { earlier, pair, useful } from "./earlier.js"

const BIG = 2000 // a message longer than this gets a to-do list
const CHECK = 2 // a list with more points than this is shown to the user before the work starts
const ROOM = { notes: 4000, talk: 5500, recall: 3000, message: 600, files: 1000, said: 2500 } // letters given back beside the current task
const UNSAVED = 10000 // letters read without a note before the AI has to write one
const REFUSALS = 2 // how often the next file stays closed before it is opened anyway
const FINDING = 600 // a longer text is no finding about one file
const SHORT = 2000 // a shorter document is simply shown
const DOCUMENT = 12000 // a longer document does not fit in one read (tool_output in opencode.json), so it is opened by section
const RESULT = 2000 // letters kept of what the AI says at the end of a point
const GO = /^\W*(go|go on|go ahead|yes|ok|okay|start|continue|right|looks good)\W*$/i // the user agrees with the list
const STOP = /^\W*(stop|cancel|quit|never ?mind|(stop|forget|drop|cancel) (it|this|the list|the to-?do list))\W*$/i // the list rests until the user agrees again
const IDLE = 2 // how often the AI is asked "is this point done?" without doing anything more
const ASKS = 15 // and how often at most for one point, then the user has to say something
const OWN = ["note", "plan", "mark", "part", "recall"]

const count = (n) => n.toLocaleString("en-US")
const line = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max)
const lines = (value) => (Array.isArray(value) ? value : String(value ?? "").split("\n")).map((x) => line(x, 300).replace(/^(\d+[.)]|[-*]) +/, "").replace(/\.$/, "")).filter(Boolean)
const names = (read) => [...new Set(read.map((r) => path.basename(r.file)))].join(", ") || "what you read"

// All readable text inside a message or a result.
function texts(value, out = []) {
  if (typeof value === "string") out.push(value)
  else if (Array.isArray(value)) for (const v of value) texts(v, out)
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) if (!["metadata", "type", "id"].includes(k)) texts(v, out)
  return out
}

// ---- Big tasks ----

// Where the newest big task stands: "plan", "show" (the user checks the list), "work", "report" (tell the user what was done) or nothing.
function stage(chat) {
  const last = chat.turns.at(-1)
  const turn = chat.turns.findLast((t) => t.text.length > BIG)
  if (!turn || turn.plan?.stopped) return {}
  if (!turn.plan?.ready) return turn === last || turn.parts.length ? { is: "plan", turn } : {}
  const now = turn.plan.points.findIndex((p) => !p.done)
  if (now < 0) return turn.plan.report ? { is: "report", turn, now } : { turn }
  return { is: turn === last && turn.plan.points.length > CHECK ? "show" : "work", turn, now }
}

function todo({ points }, now) {
  const from = points.length > 14 ? Math.max(0, now - 3) : 0
  const shown = points.slice(from, from + 14).map((p, i) => `${from + i + 1}. [${p.done ? "x" : " "}] ${p.text}`)
  if (points.length > 14) shown.unshift(`(${points.filter((p) => p.done).length} of ${points.length} points are done, these are the nearest)`)
  return shown.join("\n")
}

const section = (heading, text) => (text ? `\n\n${heading}\n${text.trimEnd()}` : "")

// The newest entries that fit into the room, and how many had to stay out.
function newest(items, room) {
  let from = items.length
  while (from > 0 && (room -= items[from - 1].length + 3) >= 0) from--
  return { text: list(items.slice(from)), left: from }
}
const older = (n, what) => (n ? `(${n} older ${what} not shown. Search them with \`recall\` if you need them.)\n` : "")
const changed = (turns) => newest([...new Set(turns.flatMap((t) => t.files))], ROOM.files).text
function notes(turns) {
  const { text, left } = newest(turns.flatMap((t) => t.notes), ROOM.notes)
  return older(left, "notes are") + text
}

const state = (turn, turns, now) =>
  `Your to-do list:\n${todo(turn.plan, now)}${section("Your notes:", notes(turns))}${section("Files already changed:", changed(turns))}`

// Before the work: write the list, show it.
function before({ is, turn, now }) {
  if (is === "show") return `Here is my to-do list:\n${todo(turn.plan, now).replaceAll("[ ] ", "")}${section("Rules for every point:", list(turn.plan.rules))}\n\nIs it right? Say "go", or tell me what to change.`
  if (!turn.parts.length) return "This is a big task. Do not start with the work yet. First call `plan` and write the to-do list."
  return `Part ${turn.marked + 1} of ${turn.parts.length} of the user's long message, word for word:\n<part>\n${turn.parts[turn.marked]}\n</part>\nDo not start with the work yet. Call \`mark\` for this part.`
}

// What to do now. This stands at the end of the chat before each step.
const order = ({ is, turn, now }, missing = []) =>
  is === "report"
    ? `All points are done. Tell the user in a few lines what you did, and what is still open or uncertain.${section("Also tell the user that this was not found:", list(missing))}`
    : `Your work now is only point ${now + 1}: ${turn.plan.points[now].text}\nDo all of it, then stop and write what came out. The program ticks the point off and gives you the next one. If the user's last message asks something else, answer that first.`

// What the AI gets at the start of a point. It stays the same until the point is done: a text that changes at every step
// would make Ollama read the whole chat again at every step.
function start(chat, at, key) {
  const { is, turn, now } = at
  if (chat.start?.key === key) return chat.start.text
  const part = is === "work" && turn.plan.points[now].part
  const text = state(turn, chat.turns, now) +
    section("Opened before, but there is no note about it. Read it again if you need it, do not guess:", list(chat.lost)) +
    (is === "work" ? section("Rules for every point:", list(turn.plan.rules)) + section("The user's words for this point:", part ? `<part>\n${turn.parts[part - 1]}\n</part>` : "") : "") +
    `\n\n${order(at, unknown(chat.turns.slice(chat.turns.indexOf(turn))))}`
  chat.start = { key, text }
  return text
}

// The program's own messages. "Point ..." and "All ..." begin something new, so the steps before them are not needed any more.
const NEXT = "[to-do list]"
const own = (m) => m.role === "user" && !!texts(m.content)[0]?.startsWith(NEXT)
const begins = (m) => own(m) && /^\[to-do list\] (Point|All) /.test(texts(m.content)[0])
const byUser = (m) => m.role === "user" && !own(m)
const say = (text) => ({ role: "user", content: [{ type: "text", text }] })

// A finished big task: its steps stay out of the chat. The user's messages, the list, the notes and the last answer stay.
function withoutFinished(messages, chat) {
  const big = chat.turns.filter((t) => t.plan?.ready)
  for (const turn of big.filter((t) => !t.plan.report && t.plan.points.every((p) => p.done))) {
    const first = Math.max(0, messages.findIndex((m) => m.id === turn.id))
    const nextBig = big[big.indexOf(turn) + 1]
    const following = nextBig ? messages.findIndex((m) => m.id === nextBig.id) : -1
    const last = messages.findLastIndex((m, i) => begins(m) && i > first && (following < 0 || i < following))
    if (last < 0) continue
    const after = messages.findIndex((m, i) => i > last && byUser(m))
    const end = after < 0 ? messages.length : after
    const until = after < 0 ? -1 : chat.turns.findIndex((t) => t.id === messages[after].id)
    const turns = chat.turns.slice(chat.turns.indexOf(turn), until < 0 ? undefined : until)
    const answer = messages[end - 1].role === "assistant" ? [messages[end - 1]] : []
    messages = [...messages.slice(0, first + 1), ...messages.slice(first + 1, end).filter(byUser), say(`${NEXT} Finished.\n${state(turn, turns, 0)}`), ...answer, ...messages.slice(end)]
  }
  return messages.filter((m, i) => !begins(m) || i > 0)
}

// While a big task is running: everything before the current point, then the list, then the steps of this point.
function working(messages, chat, at) {
  const first = messages.findIndex((m) => m.id === at.turn.id)
  const go = messages.findIndex((m, i) => i > first && m.role === "user")
  const from = Math.max(go, messages.findLastIndex(begins))
  // What the AI said before it was asked "is it done?" stays hidden: if it claimed too much, it would believe itself.
  const steps = messages.slice(from + 1).filter((m, i, all) => !(m.role === "assistant" && all[i + 1] && own(all[i + 1])))
  const past = messages.slice(0, from + 1).filter((m, i) => i <= first || byUser(m))
  const key = [at.turn.id, at.is, at.now, past.at(-1)?.id].join()
  return [...past, say(start(chat, at, key)), ...steps, ...(steps.length && !own(steps.at(-1)) ? [say(order(at))] : [])]
}

const overview = (turn) =>
  `[The user sent a very long message: ${count(turn.text.length)} letters. The program cut it into ${turn.parts.length} parts and shows you the part you need.]\nIt begins with:\n${turn.text.slice(0, 400)}`

// ---- Long chats ----

// The final answer to each message, and the files it came from. The AI does not have to write it down, OpenCode knows it.
// This message and everything after it was taken back.
function drop(chat, id) {
  const from = id ? chat.turns.findIndex((t) => t.id === id) : -1
  if (from < 0) return
  const gone = new Set(chat.turns.splice(from).map((t) => t.id))
  for (const p of chat.turns.flatMap((t) => t.plan?.points ?? [])) if (gone.has(p.turn)) p.done = false
  Object.assign(chat, fresh(), { lost: [] })
}

function keep(chat, messages) {
  const at = (turn) => messages.findIndex((m) => m.id === turn.id)
  chat.turns.forEach((turn, i) => {
    const last = i === chat.turns.length - 1
    const from = at(turn)
    if (from < 0 && !last) return // no longer in the visible part, it was kept before
    const next = last ? -1 : at(chat.turns[i + 1])
    const mine = messages.slice(from + 1, next < 0 ? undefined : next).filter((m) => (m.role ?? m.type) === "assistant" && Array.isArray(m.content))
    const parts = mine.flatMap((m) => m.content).filter((c) => c.type !== "reasoning")
    for (const c of parts) {
      const file = c.type !== "text" && (c.name ?? c.toolName) === "read" && (c.input ?? c.state?.input)?.path
      if (file && !turn.from.includes(file)) turn.from.push(file)
    }
    // A text before a tool only says what comes next ("Let me look..."), so only the last one counts.
    const end = parts.at(-1)
    if (end?.type === "text" && end.text.trim()) turn.answer = end.text.trim()
    // Only the saved messages say that the user pressed esc, the ones for the AI do not.
    if (mine.at(-1)?.type) turn.stopped = mine.at(-1).error?.type === "aborted"
  })
}

// The questions before the current task together with their answers. The newest ones keep more of their text.
function talked(chat, turns) {
  let room = ROOM.talk
  const out = []
  for (const t of [...turns].reverse()) {
    const text = out.length < 4 ? pair(t, 600, 600) : pair(t, 200, 250)
    if ((room -= text.length + 2) < 0) break
    out.unshift(text)
  }
  chat.away = new Set(turns.slice(0, turns.length - out.length).map((t) => t.id))
  return older(turns.length - out.length, "questions are") + out.join("\n\n")
}

// The text that replaces the older part of a long chat. Only exact facts, nothing written by the AI except its own notes.
// Its size does not grow with the chat: the current task is complete, everything else has a fixed room.
function shortened(chat, messages) {
  // "continue" or "yes" is no task of its own, it belongs to the message before it.
  const { is, turn = chat.turns.findLast((t) => !GO.test(t.text)) ?? chat.turns.at(-1) } = stage(chat)
  const after = is ? [] : chat.turns.slice(chat.turns.indexOf(turn) + 1)
  const words = (t) => (t.parts.length ? overview(t) : t.text)
  const others = chat.turns.filter((t) => t !== turn && !after.includes(t))
// A running to-do list has its results in the notes, so there only the last answer counts.
  const begin = messages.findIndex((m) => m.id === turn.id) // what was said before it stands with its question
  const answers = messages.slice(begin + 1).filter((m) => m.role === "assistant").map((m) => m.content?.filter?.((c) => c.type === "text").map((c) => c.text).join("\n").trim().slice(0, ROOM.message)).filter(Boolean)
  const said = newest(answers.slice(is ? -1 : -8), ROOM.said).text
  // One or two files are read again. More would only fill the chat again, so then the AI goes on with the task.
  const few = chat.lost.length <= 2
  const next = is ? "Go on with the to-do list." : chat.lost.length && few ? `Next step: read ${chat.lost[0]}. Then go on with what is not in this list yet.` : "Next step: go on with the current task. Do only what is not in this list yet."
  return "This chat got long, so its older part was replaced by this exact list." +
    section("## Earlier in this chat, oldest first", talked(chat, others)) +
    section("## The user's current task, word for word", `<message>\n${words(turn)}\n</message>${after.length ? `\nAfter that the user said: ${after.map((t) => t.text).join(", ")}` : ""}`) +
    section("## Done already: these are your notes", is ? "" : notes(chat.turns)) +
    section(few ? "## Not done: read again, nothing was noted" : "## Opened before, nothing was noted. Open one again only if this step needs it", list(chat.lost)) +
    section("## Files already changed", is ? "" : changed(chat.turns)) +
    section("## What you said last", said) +
    `\n\n${next}`
}

// "Kettle Moor: ..." names the file 11_Kettle_Moor.md.
const words = (value) => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
function named(chat, text) {
  const inText = new Set(words(text))
  return chat.read.filter((r) => {
    const all = words(path.parse(r.file).name)
    const letters = all.filter((w) => /\p{L}/u.test(w))
    return (letters.length ? letters : all).every((w) => inText.has(w))
  })
}
// Saves a note, together with the file it belongs to.
function addNote(chat, text) {
  const files = named(chat, text)
  const from = files.length ? files : chat.read.length === 1 ? chat.read : []
  chat.read = chat.read.filter((r) => !from.includes(r))
  const full = (from.length === 1 && !text.startsWith(from[0].label) ? `${from[0].label}: ` : "") + text
  if (text && chat.turns.length && !chat.turns.some((t) => t.notes.includes(full))) chat.turns.at(-1).notes.push(full)
}
// A small AI often writes what it found as normal text instead of using the note tool. If a paragraph comes after
// reading and names exactly one of the files, it is saved as a note as well.
function collect(chat, messages) {
  const opened = new Set()
  const changed = new Set(chat.turns.flatMap((t) => t.files).map((f) => path.basename(f)))
  for (const m of messages) {
    if ((m.role ?? m.type) !== "assistant" || !Array.isArray(m.content)) continue
    const parts = m.content.filter((c) => c.type === "text").flatMap((c) => c.text.split(/\n\s*\n/)).map((part) => line(part, 2000))
    for (const part of parts) {
      const files = named(chat, part).filter((r) => opened.has(r.file) && !changed.has(path.basename(r.file)))
      if (files.length === 1 && part.length <= FINDING && !/^(let me|now|next|i'll|i will|i need)\b/i.test(part)) addNote(chat, part)
    }
    for (const c of m.content) opened.add((c.input ?? c.state?.input)?.path)
  }
  if (!chat.read.length) Object.assign(chat, { unsaved: 0, refused: 0 })
}
// Files that were opened, but no note tells what was in them. The AI must know this, or it makes something up later.
const forgotten = (chat) => {
  const files = chat.turns.flatMap((t) => t.files)
  return [...new Set([...chat.lost, ...chat.waiting, ...chat.read.filter((r) => !files.includes(r.file)).map((r) => r.label)])].slice(-20)
}

// Reading a document separately takes two short questions. The first one is asked once for each point: what is needed from
// the documents? The second one is asked for each document. Without the whole task in it, the answers are much better.
const WHOLE = "WHOLE TEXT"
const whatFor = ({ turn, now }) =>
  `The user's task, word for word:\n<task>\n${turn.plan.points[now].part ? turn.parts[turn.plan.points[now].part - 1] : turn.text}\n</task>\n\nThe to-do list for it:\n${todo(turn.plan, now).replace(/^(\d+\.) \[.\] /gm, "$1 ")}\n\nThe work is now at point ${now + 1}. A document will be opened for it. What is needed from the document?\nIf point ${now + 1} changes, translates, continues or checks the document itself, answer only: ${WHOLE}\nIf not, answer only with the names of the facts to look up for this list, separated by commas.`
const question = (text, what, { turn, now }) =>
  `${text}\n\n---\nThe work is: ${turn.plan.points[now].text}\nFind in the text above: ${what}\nIf something is not in the text, write: not known. Answer in a few short lines.`
const unknown = (turns) => turns.flatMap((t) => t.notes).filter((n) => !/^Point \d/.test(n) && /not known/i.test(n)).map((n) => `${n.split(": ")[0]}: ${n.slice(n.indexOf(": ") + 2).split("; ").filter((x) => /not known/i.test(x)).join("; ")}`)

// What really happened in this point. A small AI believes its own words, but with these facts it notices what is missing.
async function facts({ did }, point) {
  const names = (list) => list.slice(0, 20).join(", ") + (list.length > 20 ? ", ..." : "")
  const said = []
  const opened = [...did.opened]
  // Files that were not opened only matter when the point is about several files.
  const many = /\b(all|every|each|both|\d+)\b/i.test(point.text)
  for (const folder of new Set(opened.map((f) => path.dirname(f)))) {
    const here = opened.filter((f) => path.dirname(f) === folder)
    const kinds = new Set(here.map((f) => path.extname(f)))
    const all = many ? (await readdir(folder).catch(() => [])).filter((f) => kinds.has(path.extname(f))).sort() : []
    const open = all.filter((f) => !did.ever.has(path.join(folder, f)))
    const where = path.basename(folder)
    if (all.length > 1) said.push(`In ${where} you opened ${all.length - open.length} of ${all.length} files${open.length ? `, not opened: ${names(open)}` : ""}.`)
    else said.push(`Files opened: ${names(here.map((f) => path.basename(f)))}.`)
  }
  if (!opened.length) said.push("No file was opened.")
  const changed = []
  for (const file of did.changed) {
    const lines = (await readFile(file, "utf8").catch(() => "")).split("\n").filter((l) => l.trim()).length
    changed.push(`${path.basename(file)} (${lines} lines)`)
  }
  said.push(changed.length ? `Files changed: ${names(changed)}.` : "No file was changed.")
  if (did.other.size) said.push(`Other steps: ${names([...did.other])}.`)
  return `What really happened in this point: ${said.join(" ")}`
}

export default {
  id: "session-notes",
  async setup(ctx) {
    await ctx.session.hook("prompt", async (event) => {
      try {
        const text = event.prompt?.text?.trim()
        const chat = await load(event.sessionID)
        // A new message after an undo makes the undo final.
        const undone = (await ctx.session.get({ sessionID: event.sessionID }).catch(() => undefined))?.revert?.messageID
        drop(chat, undone)
        const id = event.messageID || event.id || `${Date.now()}`
        if (text && !chat.turns.some((t) => t.id === id)) {
          chat.turns.push(newTurn(id, text))
          ;(chat.found ??= new Map()).set(id, earlier(chat, text)) // it stays with its message, so the beginning of the chat never changes
        }
        Object.assign(chat, { asked: 0, idle: 0 })
        chat.opened.clear() // the user may want it read again
        const plan = chat.turns.findLast((t) => t.text.length > BIG)?.plan
        if (plan && STOP.test(text)) plan.stopped = true
        if (plan && GO.test(text)) plan.stopped = false
        await save(event.sessionID, chat)
      } catch {}
    })

    await ctx.session.hook("context", async (event) => {
      try {
        const chat = await load(event.sessionID)
        chat.stepped = true
        chat.step++
        chat.model = event.model
        const at = stage(chat)
        const split = at.turn?.parts.length
        // The tools stay the same during the work as well. The list can only be changed as long as nothing is done and the user did not just say "go".
        const open = at.is === "work" && !split && at.turn !== chat.turns.at(-1) && !at.turn.plan.points.some((p) => p.done) && !GO.test(chat.turns.at(-1).text)
        const shown = { note: true, plan: open, part: at.is === "work" && split, recall: chat.shortened || (!at.is && chat.turns.some((t) => t.plan)) }
        if (at.is === "plan") {
          for (const name of Object.keys(event.tools)) delete event.tools[name]
          event.tools[split ? "mark" : "plan"] = split ? mark : plan
        } else {
          // While it shows the list and for the last report the AI gets no tools. Asked to check its work, a small AI "repairs" what was right.
          const talk = at.is === "show" || at.is === "report"
          for (const name of talk ? Object.keys(event.tools) : OWN) if (talk || !shown[name]) delete event.tools[name]
        }
        let messages = withoutFinished(event.messages, chat)
        if (at.is === "show") {
          // With its usual instructions the AI starts to work or to comment. With only this one it shows the list exactly.
          event.system.splice(0, event.system.length, { type: "text", text: "Repeat the user's message word for word. Add nothing." })
          messages = [say(before(at))]
        } else if (at.is === "plan") {
          const first = messages.findIndex((m) => m.id === at.turn.id)
          messages = [...(split && first >= 0 ? messages.slice(0, first + 1) : messages), say(before(at))]
        } else if (at.is) messages = working(messages, chat, at)
        messages = messages.map((m) => {
          const turn = m.role === "user" && chat.turns.find((t) => t.id === m.id && t.parts.length)
          if (turn) return { ...m, content: [{ type: "text", text: overview(turn) }] }
          const more = m.role === "user" && chat.found?.get(m.id)
          return more ? { ...m, content: [...(Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content) }]), { type: "text", text: more }] } : m
        })
        event.messages.splice(0, event.messages.length, ...messages)
      } catch {}
    })

    await ctx.session.hook("compaction", async (event) => {
      try {
        const chat = await load(event.sessionID)
        keep(chat, event.messages)
        collect(chat, event.messages)
        chat.lost = forgotten(chat)
        const { worked, asked, idle, said, did } = chat // the point itself goes on
        Object.assign(chat, fresh(), { worked, asked, idle, said, did, shortened: true })
        if (chat.turns.length) event.result = { summary: shortened(chat, event.messages) }
      } catch {}
    })

    // One question outside the chat. If it does not work, the document is simply shown as before.
    const ask = async (model, prompt) => {
      const answer = await ctx.experimental.generate.text({ model, prompt }).catch(() => undefined)
      return (answer?.data ?? answer)?.text?.trim().slice(0, RESULT)
    }
    // What is needed from the documents for this point, or nothing if the AI needs the text itself.
    const needed = async (chat, at) => {
      const point = `${at.turn.id} ${at.now}`
      if (chat.needed?.point !== point) chat.needed = { point, answer: ask(chat.model, whatFor(at)) } // several files at once wait for the same answer
      const what = line(await chat.needed.answer, 400)
      return what.length < 300 && !what.toUpperCase().includes(WHOLE) ? what : ""
    }
    const full = (file) => path.resolve(ctx.location?.directory ?? ".", file)
    const tool = (name, description, properties, run) => ({
      name,
      description,
      input: { type: "object", properties, required: Object.keys(properties) },
      options: { codemode: false },
      execute: async (input, context) => {
        const chat = await load(context.sessionID)
        const content = await run(input, chat, stage(chat))
        await save(context.sessionID, chat)
        return { content }
      },
    })
    const text = (description) => ({ type: "string", description })
    const many = (description) => ({ type: "array", items: { type: "string" }, description })
    const saved = (plan) => (plan.points.length > CHECK ? "Saved. Now show the list to the user." : "Saved. Start with point 1 now.")

    const plan = tool("plan", "Write the to-do list for the user's task: one short point for each thing that has to be done, in the right order.", { points: many("The points. General rules are not points.") }, (input, chat, { turn }) => {
      const points = lines(input.points).slice(0, 40)
      if (!points.length) throw new Error("The list is empty. Write at least one point.")
      turn.plan = { ready: true, rules: [], points: points.map((p) => ({ text: p, part: 0, done: false })) }
      return saved(turn.plan)
    })
    const mark = tool("mark", "Sort one part of the user's long message.", { points: many("Things to do in this part: one short line for each whole task, not for each step of it. Empty if there are none."), rules: many("Rules in this part that count for all the work, one short line each. Empty if there are none.") }, (input, chat, { turn }) => {
      turn.plan ??= { ready: false, rules: [], points: [] }
      turn.marked++
      turn.plan.points.push(...lines(input.points).map((p) => ({ text: p, part: turn.marked, done: false })))
      for (const rule of lines(input.rules)) if (!turn.plan.rules.includes(rule)) turn.plan.rules.push(rule)
      turn.plan.ready = turn.marked >= turn.parts.length
      return turn.plan.ready ? saved(turn.plan) : "Saved. The next part follows."
    })
    const part = tool("part", "Read another part of the user's long message again.", { number: { type: "number", description: "The number of the part" } }, (input, chat, { turn }) => {
      const found = turn.parts[Number(input.number) - 1]
      return found ?? `There are only parts 1 to ${turn.parts.length}:\n${turn.parts.map((p, i) => `${i + 1}. ${title(p)}`).join("\n")}`
    })
    const note = tool("note", "Save one short fact you will need later in this chat: something you found, decided or finished. Long chats get shortened, but notes stay.", { text: text("The fact, in one line") }, (input, chat) => {
      const forced = chat.unsaved >= UNSAVED
      Object.assign(chat, { unsaved: 0, refused: 0 })
      chat.opened.clear()
      addNote(chat, line(input.text, 1000))
      const open = forced && chat.read.length ? ` There is no note yet about: ${names(chat.read)}.` : ""
      return `Saved.${open}${chat.waiting.size ? ` Not opened yet: ${[...chat.waiting].join(", ")}.` : ""}`
    })
    const recall = tool("recall", "Search the older part of this chat: what the user said, what you answered, and your notes.", { words: text("One or two words to look for") }, (input, chat) => {
      const wanted = line(input.words, 100).toLowerCase().split(" ").filter(Boolean)
      const now = chat.turns.at(-1) // it would find itself
      const all = chat.turns.flatMap((t) => [...(t !== now && useful(t) ? [pair(t, 300, 900)] : []), ...(t.text.length > 300 ? t.text.split("\n").map((l) => `user: ${l.trim()}`) : []), ...t.notes.map((n) => `note: ${n}`), ...(t.plan?.points ?? []).filter((p) => p.done).map((p) => `done: ${p.text}`)])
      const hits = all.map((l) => [l, wanted.filter((w) => l.toLowerCase().includes(w)).length]).filter(([, n]) => n)
      const best = hits.filter(([, n]) => n === Math.max(...hits.map(([, m]) => m))).map(([l]) => l.slice(0, 1300))
      return newest([...new Set(best)], ROOM.recall).text || "Nothing found."
    })
    await ctx.tool.transform((editor) => [note, plan, mark, part, recall].forEach((t) => editor.add(t)))

    await ctx.tool.hook("execute.after", async (event) => {
      try {
        if (event.status !== "completed" || OWN.includes(event.tool)) return
        const chat = await load(event.sessionID)
        const file = event.input?.path
        const turn = chat.turns.at(-1)
        const content = event.result?.content
        const answer = (text, before) => (event.result = { ...event.result, content: typeof content === "string" ? (before ?? "") + text : [...(before ?? []), { type: "text", text }] })
        if (["edit", "write"].includes(event.tool) && file) {
          chat.worked++
          chat.did.changed.add(full(file))
          chat.opened.clear()
          if (turn && !turn.files.includes(file)) turn.files.push(file)
          return await save(event.sessionID, chat)
        }
        if (event.tool === "read" && file) {
          const inside = path.relative(ctx.location?.directory ?? ".", full(file))
          const short = inside.startsWith("..") || path.isAbsolute(inside) ? file : inside.replaceAll("\\", "/")
          // Only during a big task with a to-do list, where one document after the other is read. For a normal question a closed
          // file does more harm than good: a small AI then says that it could not see the text. The next page of a file is always open.
          const closed = stage(chat).is === "work" && !chat.read.some((r) => r.file === file)
          if (closed && chat.unsaved >= UNSAVED) {
            const messages = await ctx.session.context({ sessionID: event.sessionID }).catch(() => [])
            collect(chat, messages.data ?? messages)
          }
          if (closed && chat.unsaved >= UNSAVED) {
            // The AI often opens several files in one step, so all of them wait, and the note tells it which ones.
            if (chat.refusedAt !== chat.step) chat.refused++
            chat.refusedAt = chat.step
            if (chat.refused <= REFUSALS) {
              chat.waiting.add(short)
              steps.get(event.sessionID)?.undo() // it was refused, so opening it again is right
              return answer(`Not opened yet. First use the \`note\` tool: save what you still need from ${names(chat.read)}. Then open this file again.`)
            }
            Object.assign(chat, { unsaved: 0, refused: 0 })
          }
          chat.waiting.delete(short)
          if (path.extname(file)) for (const set of [chat.did.opened, chat.did.ever]) set.add(full(file))
          const { offset = 1, limit = 2000 } = event.input
          const changed = (await stat(full(file)).catch(() => undefined))?.mtimeMs // a changed file may be read again
          const key = `${file}|${offset}|${limit}|${changed}`
          chat.opened.set(key, (chat.opened.get(key) ?? 0) + 1)
          if (chat.opened.get(key) > 2) return answer("You already opened this twice. Use what you know, or go on with the next step.")
          if (/\.(md|txt)$/i.test(file) && !chat.shown.has(file)) {
            const all = await readFile(path.resolve(ctx.location?.directory ?? ".", file), "utf8").catch(() => "")
            const wanted = all.split("\n").slice(offset - 1, offset - 1 + limit).join("\n")
            const parts = wanted.length > DOCUMENT && contents(all)
            if (parts) {
              chat.shown.add(file)
              return answer(`This document is long (${count(all.length)} letters), so here is its table of contents. Open the sections you need with \`read\`, one at a time, with this offset and limit:\n${list(parts)}`)
            }
          }
          // The first time a document is read separately. Opened again, it is shown as it is, for example to change it.
          const at = stage(chat)
          if (at.is === "work" && /\.(md|txt)$/i.test(file) && !chat.separate.has(key)) {
            chat.separate.add(key)
            const all = (await readFile(full(file), "utf8").catch(() => "")).split("\n").slice(offset - 1, offset - 1 + limit).join("\n")
            const what = all.length > SHORT && all.length <= DOCUMENT && (await needed(chat, at))
            const found = what && (await ask(chat.model, question(all, what, at)))
            if (found) {
              const label = offset > 1 ? `${short} (offset ${offset}, limit ${limit})` : short
              chat.lost = chat.lost.filter((l) => l !== label)
              chat.turns.at(-1).notes.push(`${label}: ${found.split("\n").map((l) => line(l, 300).replace(/^[-*] /, "")).filter(Boolean).join("; ").slice(0, 1000)}`)
              chat.worked++
              await save(event.sessionID, chat)
              return answer(`This is what ${label} says about your to-do list. It is saved as a note already:\n${found}\n\n(If you need the exact text, open the file again.)`)
            }
          }
          if (path.extname(file)) {
            const label = offset > 1 ? `${short} (offset ${offset}, limit ${limit})` : short
            chat.lost = chat.lost.filter((l) => l !== label)
            if (!chat.read.some((r) => r.label === label)) chat.read.push({ file, label })
          }
        }
        chat.worked++
        if (event.tool !== "read") chat.did.other.add(event.tool)
        // A command may have changed files, so the same search can find something else now.
        if (event.tool === "shell") for (const key of [...chat.opened.keys()]) if (/^(grep|glob)\[/.test(key)) chat.opened.delete(key)
        if (["grep", "glob"].includes(event.tool)) {
          const key = event.tool + JSON.stringify(Object.entries(event.input ?? {}).sort())
          chat.opened.set(key, (chat.opened.get(key) ?? 0) + 1)
          if (chat.opened.get(key) > 2) return answer("You already searched for exactly this twice, the result is the same. Use what you know, or go on with the next step.")
        }
        if (!["read", "grep", "shell", "webfetch"].includes(event.tool)) return
        chat.unsaved += texts(content).join("").length
        if (chat.unsaved >= UNSAVED) answer(`\n\n[This text will be gone later. Now use the \`note\` tool: save what you still need from ${names(chat.read)}.]`, content)
      } catch {}
    })

    // The AI stopped. A small AI often stops after a part of the work, so it is asked first if the point is completely done.
    // Then the point is ticked off and the next one handed over.
    const next = async (sessionID) => {
      const chat = await load(sessionID)
      const { is, turn, now } = stage(chat)
      if (!chat.stepped || (is !== "work" && is !== "report")) return // a shortening alone is no step of the AI
      chat.stepped = false
      const tell = (text) => ctx.session.synthetic({ sessionID, text: `${NEXT} ${text}` })
      if (is === "work") {
        const answer = await ctx.session.context({ sessionID })
        const messages = answer.data ?? answer
        collect(chat, messages)
        const said = texts(messages.findLast((m) => (m.role ?? m.type) === "assistant")?.content).join("\n").trim()
        const point = turn.plan.points[now]
        const words = said.replace(/\W*\bDONE\W*$/, "").trim()
        if (words) chat.said = words.slice(0, RESULT)
        const done = chat.asked > 0 && !chat.waiting.size && /\bDONE\W*$/.test(said)
        if (!done) {
          // It asks something, or it only answered the user: then it is the user's turn.
          const last = chat.turns.at(-1)
          if (/\?\W*$/.test(said) || (!chat.worked && !chat.asked && turn !== last && !GO.test(last.text))) return
          if (chat.worked) chat.idle = 0
          chat.worked = 0
          if (chat.asked++ >= ASKS) return
          if (chat.idle++ < IDLE) return await tell(`${await facts(chat, point)}\nIs point ${now + 1} completely done: ${point.text}? If something is missing, go on with it now. If all of it is done, answer only: DONE`)
        }
        Object.assign(point, { done: true, turn: chat.turns.at(-1).id })
        chat.turns.at(-1).notes.push(line(`Point ${now + 1}, ${point.text}: ${chat.said}`, RESULT))
        turn.plan.report = turn.plan.points.every((p) => p.done)
      } else turn.plan.report = false
      const { ever } = chat.did
      Object.assign(chat, { lost: forgotten(chat) }, fresh())
      if (is === "work") chat.did.ever = ever
      await save(sessionID, chat)
      if (is === "work") await tell(turn.plan.report ? "All points are done." : `Point ${now + 1} is ticked off. Go on with point ${now + 2}.`)
    }
    const answered = async (sessionID) => {
      const chat = await load(sessionID)
      const messages = await ctx.session.context({ sessionID })
      keep(chat, messages.data ?? messages)
      await save(sessionID, chat)
    }
    const stop = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: stop.signal })) {
          const done = event.type === "session.execution.succeeded"
          const back = event.type === "session.revert.committed" // also esc before the AI wrote anything: OpenCode takes the message back at once
          const id = (done || back || event.type === "session.execution.interrupted") && event.data?.sessionID
          if (!id || !known(id)) continue
          if (back) {
            const chat = await load(id)
            drop(chat, event.data.to)
            await save(id, chat)
            continue
          }
          await answered(id).catch(() => {})
          if (done) await next(id).catch(() => {})
        }
      } catch {}
    })()
    return () => stop.abort()
  },
}
