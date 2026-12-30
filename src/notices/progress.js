// The line of a workflow that runs, above the input line: how far it is. Nothing is stopped by itself, however long it takes.
//   f           one of the list in controller/flows.js
//   act(what)   "stop": what is finished is kept
const MIN = 60 // seconds
const STILL = 2 * MIN // without progress: the line says so
const STUCK = 5 * MIN // the person can choose
const LONG = 15 * MIN // the same for one that does not say how far it is, if nobody knows how long it takes
export const LOST = "What is not finished is lost"
const minutes = (seconds) => `${Math.floor(seconds / MIN)} min`

const JOBS = { loads: "loading", draws: "drawing", saves: "saving", works: "working" }
function doing({ word, step, steps, part, parts }) {
  if (!(steps > 1)) return JOBS[word]
  return `${JOBS[word]} ${Math.round((step / steps) * 100)} %${parts > 1 ? `, part ${part} of ${parts}` : ""}` // each part begins with 0 % again
}
// Before two are finished it would be a guess: the first one also loads the model
function left({ ran, counted, done, total }) {
  if (!total || done >= total || !(done >= (total === 100 ? 10 : 2))) return
  const seconds = (counted / done) * (total - done) - (ran - counted) // only from the finished ones, otherwise it goes up while the next one is made
  if (!(seconds > 0)) return // this one takes longer than the others, so nobody knows
  return seconds < MIN ? "less than 1 min left" : `about ${Math.round(seconds / MIN)} min left`
}

// parts: in a narrow window the last ones are left out. short: stands there instead if there is room for one only
export function progress(f, act) {
  const { id, chat, name, ran = 0, done, total, files, job, quiet } = f
  const count = total === 100 ? `${done} % done` : total ? `${done ?? 0} of ${total} done` : done ? `${done} done` : undefined
  const line = (...parts) => ({ name, parts: parts.filter(Boolean) })
  const card = { id: `${id}/runs`, chat, text: [], hints: [] }
  if (f.state === "waits") return { ...card, line: line(done && count, "waits for its turn") }
  if (f.state === "stops") return { ...card, line: line(count, "stopping") }

  const running = ran < MIN ? "running" : `running for ${minutes(ran)}`
  // After esc nothing opens by itself, and nobody has to choose: then it finishes its work. No numbers here, because it goes on while the question is open
  const over = f.esc && { id: `${id}/esc`, asks: { title: name, message: "What should happen?", answers: [{ value: "wait", label: "Keep going", description: "It finishes its work" }, { value: "stop", label: "Stop it", description: LOST, run: () => void act("stop") }] } }
  if (f.told && quiet < STILL) return { ...card, ...over, line: line(count, job && doing(job), left(f), !count && !job && running) }
  const stuck = f.told ? quiet >= STUCK : ran >= Math.max(STUCK, f.usual ? 2 * f.usual : LONG)
  const nothing = `nothing new for ${minutes(quiet)}`
  const still = f.told ? { ...line(count, nothing), short: nothing } : line(job && job.word !== "works" && doing(job), (!job || job.word === "works" || ran >= MIN) && running, f.usual && `usually ${f.usual < MIN ? "less than 1 min" : minutes(f.usual)}`)
  if (!stuck) return { ...card, ...over, line: still }
  const kept = !files ? LOST : files === 1 ? "The finished one is kept" : `The ${files} finished ones are kept` // not from `done`: some save everything at the end
  return {
    ...card,
    id: `${id}/stuck/${[done, job?.part, job?.step].join("/")}`, // when it goes on, the question is over
    line: still,
    tells: `${name}: ${f.told ? nothing : `${running}, and it does not say how far it is`}. Press tab to stop it or to keep waiting.`,
    asks: {
      title: name,
      message: "What should happen?",
      answers: [
        { value: "wait", label: "Keep waiting", description: "It may take as long as it needs" },
        { value: "stop", label: "Stop it", description: kept, run: () => void act("stop") },
      ],
    },
  }
}
