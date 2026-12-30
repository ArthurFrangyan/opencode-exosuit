// The card of a question that waits for its turn, and what can be done about it. The person decides, there is no limit of ours.
//   q   { id, chat, model, state, why, before, need, vram, ram, closing, canClose, jobs }
//       state     "waits" or "loads"        why   "memory", or who has the card: "comfyui", "chat", "workflow". "ending": everything is ended, see controller/ending.js        before   how many are before it
//       need, vram, ram   bytes: what the model needs, what is free on the card and in RAM
//       closing   ComfyUI closes when its work is done        canClose   it is open and we may close it        jobs   its unfinished ones
//   act(what)   "start", "back", "close", "close later", "keep". See source.js
//   flow        { name, stop() }: the workflow that runs now, if there is one
import { LOST } from "./progress.js"

const MB = 1024 ** 2
const number = (n) => n.toLocaleString("en-US")
const jobs = (n, word = "jobs are") => `${n} ${n === 1 ? word.replace("jobs are", "job is").replace("jobs", "job") : word}`

// Everything in MB, and what is seen always adds up: free and missing together are what is needed.
export function sums({ need, vram, ram }) {
  const card = Math.round(vram / MB)
  const all = card + Math.ceil((need - vram) / MB)
  const free = card + Math.floor(ram / MB)
  return { need: all, vram: card, ram: free - card, free, missing: Math.max(0, all - free) }
}
function numbers(q) {
  const s = sums(q)
  const long = number(Math.max(s.need, s.free)).length
  const line = (word, n, more = "") => `${word.padEnd(9)}${number(n).padStart(long)} MB${more}`
  return [line("Needed", s.need), line("Free", s.free, `   VRAM ${number(s.vram)} + RAM ${number(s.ram)}`)]
}

const WORKS = { comfyui: "ComfyUI is working", workflow: "a workflow is running", chat: "another chat is being answered" }
const WAIT = { value: "wait", label: "Wait in line" }
const EDIT = { does: "Change the message", key: "esc twice" } // OpenCode does this itself, as long as the AI has not written anything

// OpenCode cannot change a question that is open. So no number stands in it that changes meanwhile
function closing(q, act) {
  if (q.closing) return { value: "keep", label: "Keep ComfyUI open", description: "Otherwise it closes when it is done", run: () => void act("keep") }
  const run = () => {
    if (!q.jobs) return void act("close")
    // Only this cannot be taken back, so only this is asked once more
    return {
      title: "ComfyUI is still working",
      message: "What should happen?",
      answers: [
        { value: "later", label: "Close it when it is done", description: "Nothing is lost", run: () => void act("close later") },
        { value: "now", label: "Close it now", description: "What is not finished is lost", run: () => void act("close") },
      ],
    }
  }
  return { value: "close", label: "Close ComfyUI", description: "Gives RAM back", run }
}

export function room(q, name, act, flow) {
  const id = `${q.id}/${q.state}`
  if (q.state === "loads") return { id, chat: q.chat, text: ["Loading, your other programs give up RAM for it"], hints: [], tab: { does: "Wait in line again", run: () => void act("back") } }
  if (q.why === "ending") return { id, chat: q.chat, text: ["Waiting: everything is closing", "It only starts if you stop the closing."], hints: [EDIT] }
  const next = q.before ? `${q.before} before you` : "you are next"
  const soon = q.closing ? [`ComfyUI closes when its ${jobs(q.jobs, "jobs are")} done.`] : []
  const close = q.canClose ? [closing(q, act)] : []
  if (q.why !== "memory") {
    const text = [`Waiting: ${WORKS[q.why] ?? WORKS.chat}, ${next}`, ...soon, "It starts by itself."]
    // Nothing to decide here, so nothing opens by itself
    const others = [...(flow && q.why !== "chat" ? [{ value: "stop", label: `Stop ${flow.name}`, description: LOST, run: () => void flow.stop() }] : []), ...close]
    const asks = others.length ? { title: name, message: "What should happen?", answers: [{ ...WAIT, description: "It starts by itself" }, ...others] } : undefined
    return { id, chat: q.chat, text, hints: [EDIT], asks }
  }
  return {
    id,
    chat: q.chat,
    text: [`Waiting: ${number(sums(q).missing)} MB of memory missing`, ...numbers(q), ...(soon.length ? soon : ["Close programs that use much RAM. It starts by itself."])],
    hints: [EDIT],
    itself: true,
    asks: {
      title: name,
      message: "What should happen?",
      answers: [
        { ...WAIT, description: "It starts by itself when there is enough memory" }, // first: somebody may be typing when this opens
        { value: "start", label: "Start now", description: "Takes the missing RAM from your other programs", run: () => void act("start") },
        ...close,
      ],
    },
  }
}
