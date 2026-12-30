// The lines that only a model in llama.cpp has, for the right side of /models. All others are in pages.js, and there also stands how a line works.
// Some models can only go on from a checkpoint, a copy in RAM of what they have read up to one place. A level says how much RAM that may be. Its numbers stand below it, and a number of your own turns the level into "Own".
import { say } from "../engines/llama-sizes.js"
import { contextSteps, readContext } from "../values/scale.js"
import { OLLAMA } from "../setup/place.js"
import { OWN } from "./llama.js"
import { between, ofMost } from "./pages.js"

const LEVELS = { least: "Least RAM", less: "Save RAM", balanced: "Balanced", more: "More RAM", [OWN]: "Own" } // which ones there are, src/engines knows for each model
const NUMBERS = [2, 4, 6, 8, 10, 12, 16, 24, 32]
const STEPS = [1024, 2048, 4096, 8192, 16384]
const GB = 1024 ** 3
const count = (n) => n.toLocaleString("en-US")
// Each step with tools makes about 2 checkpoints, and the oldest ones go first. With more steps in one answer the place where the next question begins is gone. Measured with Qwen 3.5, see src/engines/llama-models.js
const steps = (checkpoints) => Math.ceil(checkpoints / 2)

//   f                 what llama.js knows about the model. Gives back { context, memory(values), grow(values), lines(values) }
//   room()            { model, free, total, at(context, numbers) } in bytes, undefined if nobody knows. See memory() in src/engines/llama-models.js
//                     at: { memory, chat, missing, never }. missing: RAM that is not free right now, undefined before the model was used once
const OF = ["level", "checkpoints", "step"] // what belongs to the level
export function llamaLines(f, room = () => undefined) {
  const tokens = (v) => v.context * 1024
  const levels = (v) => f.plan?.levels(tokens(v)) ?? []
  // What counts now: the numbers of the level, or your own
  const now = (v) => (v.level === OWN ? { checkpoints: v.checkpoints, step: v.step, ...f.plan.at(tokens(v), v.checkpoints) } : levels(v).find((l) => l.key === v.level))
  const saved = (v) => `Chats up to ${say(now(v).save)} get a copy on the disk.`
  const most = f.most && Math.floor(f.most / 1024)

  // Only information: a size can be chosen although RAM is missing for it. A level that is not saved yet counts too
  const takes = (v, k = v.context) => (v.runs !== OLLAMA && room()?.at(k * 1024, v.level === OWN ? { checkpoints: now(v).checkpoints, step: now(v).step } : v.level && { level: v.level })) || {} // of Ollama nobody knows it
  const fits = (v) => {
    const largest = contextSteps(most).filter((k) => takes(v, k).missing === 0).at(-1)
    return largest === undefined ? "No size fits right now." : largest === most ? "All sizes fit right now." : `Up to ${largest}k fits right now.`
  }
  const context = {
    key: "context", name: "Context", scope: "model", steps: contextSteps(most), show: (k) => `${Math.round(k)}k`, after: ofMost(most), read: (text) => readContext(text, most),
    notes: (k, v) => {
      const { memory, missing, never } = takes(v, k)
      if (never) return ["Too much for this PC, also with everything closed.", fits(v)]
      if (missing > 0) return [fits(v), "Closing other programs makes room for more."]
      // The first sentence is always seen, the second one only with enough room
      const mind = "How much it can keep in mind."
      if (missing === 0) return [fits(v), mind]
      return memory ? ["The memory is an estimate until the first use.", mind] : [mind, v.runs === OLLAMA ? "" : "llama.cpp has to load the model again after a change."]
    },
  }
  // What the whole model takes with this context, on the graphics card and in RAM together. Nobody changes it here, it follows the context
  const memory = (v) => {
    const { memory: all, chat, missing } = takes(v)
    if (!all) return { name: "  Memory", fixed: "not known" }
    const { model, free } = room()
    const amount = `${missing === undefined ? "about " : ""}${say(all)}`
    const beside = missing > 0 ? ["right now", ""].map((when) => `${say(missing)} of RAM missing ${when}`.trim()) : !free ? [] : free >= all ? [`of ${say(free)} free`] : missing === undefined ? [`only ${say(free)} free`] : []
    const [sum, file, context] = [all, model, chat].map((bytes) => Math.round((bytes / GB) * 10))
    const gb = (tenths) => `${(tenths / 10).toFixed(1)} GB` // together they have to be the number in the line
    return {
      key: "memory", name: "  Memory", get: () => all, show: say, texts: () => [...beside.map((text) => `${amount}  ${text}`), amount],
      notes: () => [`Model ${gb(file)}, context ${gb(context)}, the rest ${gb(sum - file - context)}.`, "The graphics card is filled first, then RAM."],
    }
  }
  // 0: it does not grow. A size that is not larger than the context means the same
  const grow = (v) => ({
    key: "grow", name: "When full", scope: "model", steps: [0, ...contextSteps(most).filter((k) => k > v.context)], usual: 0,
    get: (v) => (v.grow > v.context ? v.grow : 0), show: (k) => (k ? `grow to ${Math.round(k)}k` : "shorten"),
    notes: (k) => [k ? `Nothing is shortened before ${Math.round(k)}k tokens. The AI gets slower then, and needs more memory.` : "A full chat is shortened. The AI stays as fast as it is now.", most && (v.context < most ? `It can grow up to ${most}k.` : "It is as large as this model can do.")],
  })
  const level = (v, all = levels(v).map((l) => l.key)) => ({
    key: "level", name: "Checkpoints", of: OF, usual: "balanced",
    steps: all.length > 1 || v.checkpoints !== undefined ? [...all, ...(v.checkpoints === undefined ? [] : [OWN])] : undefined, // with a single level there is nothing to change
    show: (key) => LEVELS[key] ?? key,
    notes: (_, all) => [f.measured ? `Reads the whole chat again after an answer with ${steps(now(all).checkpoints)} or more tool steps.` : "With more checkpoints an answer can have more tool steps before the whole chat is read again.", saved(all)],
  })
  // A number of your own begins with the other one as it is
  const own = (key, line) => ({ key, scope: "model", get: (v) => now(v)[key], set: (v, value) => ({ ...v, checkpoints: now(v).checkpoints, step: now(v).step, level: OWN, [key]: value }), ...line })
  // The part of the model that is not on the card lies in RAM. Measured with half of Qwen 3.5 4B there: reading 9 to 18 % slower with it, writing the same
  const mapping = {
    key: "mapping", name: "Memory mapping", scope: "model", steps: [false, true], show: (on) => (on ? "on" : "off"), usual: false,
    notes: (on) => [on ? "Reads a little slower. Windows can take the RAM back when other programs need it." : "Fast. The model keeps its part of the RAM."],
  }
  const lines = (v) => [...checkpoints(v), mapping]
  const checkpoints = (v) => {
    if (!f.plan || !levels(v).length) return [{ name: "Checkpoints", fixed: f.plan ? "not needed" : "not known" }, ...["RAM", "Number", "Step"].map((name) => ({ name: `  ${name}`, fixed: "–" }))]
    return [
      level(v),
      { name: "  RAM", fixed: `up to ${say(now(v).ram)}` }, // what follows from the numbers
      own("checkpoints", { name: "  Number", steps: NUMBERS, show: String, read: between(1, 64), notes: () => ["A checkpoint is a copy in RAM of what it has read up to one place. From there it can go on."] }),
      own("step", { name: "  Step", steps: STEPS, show: count, read: between(256, 262144), notes: (n) => [`About ${count(n)} tokens between the older checkpoints. It does not change the RAM.`] }),
    ]
  }
  return { context, memory, grow, lines, of: [...OF, "mapping"], note: "The rare things: checkpoints, memory mapping, longest answer, functions, numbers." }
}
