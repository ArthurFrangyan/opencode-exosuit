// The lines on the right side of /models that can be changed. Up and down choose a line, left and right go through its steps, one after the other.
// The lines that matter come first, the rare ones behind "More ...".
//   { head }, { say }, { gap }      only text        { name, fixed }   a line that nobody can change
//   { key, name, steps, show(value), after, notes(value, all), read(text), usual, scope }
//       get(all), set(all, value, before)   normally the value has the same name as the line. before: the values that are saved
//       long(value)                 the value in the line, if it needs more words there
//       texts(value)                the same in several lengths, the longest first: the first one that fits is shown
//       writes, hint                a line for text: its field is there after enter. And what stands there while it is empty
//       scope                       "variant" or "model": for what it counts
//       opens                       the name of another page, `of` the values that belong to it
//       does                        enter does something else than taking the model: its word. The window has a function with the name of the line
import { isDeepStrictEqual } from "node:util"
import { cost, GROUPS, inModes, KEYS, least, SMALL, state, tokens, word } from "../cards/functions.js"
import { fit, fitText } from "../cards/fit.js"
import { chosenSkills, forAI, skillTokens } from "../cards/kept.js"
import { CAP } from "../guards/words.js"
import { CAPS, SWITCHES } from "../guards/settings.js"
import { levelName } from "../ollama.js"
import { OLLAMA } from "../setup/place.js"
import { NONE } from "../setup/four.js"
import { adviceFor, heat } from "../setup/variants.js"
import { contextSteps, readContext, readTemperature, temperatureSteps, withDot } from "../values/scale.js"
import { LONGEST } from "../values/lines.js"
import { WORKS } from "./abilities.js"
import { tableOf } from "./details.js"
import { speedNotes, speedTexts } from "./speed.js"
import { MORE } from "./values.js"

const count = (n) => n.toLocaleString("en-US")
const OUTPUTS = [1024, 2048, 4096, 6144, 8192, 12288, 16384, 32000] // OpenCode never asks for more than 32,000
const STAYS = { "5m": "5 min", "15m": "15 min", "30m": "30 min", "1h": "1 hour", "3h": "3 hours", "-1": "always" }
// Behind the context: the largest one this model can do
export const ofMost = (k) => (k ? `of ${k}k` : "")
export const between = (least, most) => (text) => {
  const n = Number(text)
  return text && n >= least && n <= most ? { value: n } : { wrong: `A number from ${least} to ${most}` }
}
const NUMBERS = {
  top_p: ["Top P", [0.5, 0.7, 0.8, 0.9, 0.95, 1], [0, 1], "Leaves out unlikely words. Lower is safer, higher has more variety."],
  top_k: ["Top K", [10, 20, 40, 64, 100], [1, 1000], "Chooses only from this many words. Lower is safer."],
  min_p: ["Min P", [0, 0.02, 0.05, 0.1, 0.2], [0, 1], "Leaves out words that are much less likely than the best one."],
  presence_penalty: ["Presence penalty", [0, 0.5, 1, 1.5, 2], [0, 2], "Avoids words that were used already. Too much of it harms code."],
  frequency_penalty: ["Frequency penalty", [0, 0.5, 1, 1.5, 2], [0, 2], "Avoids a word more, the more often it was used."],
  repeat_penalty: ["Repeat penalty", [1, 1.05, 1.1, 1.2, 1.3], [0, 2], "Avoids repeating the last words. 1 switches it off."],
}
// A line without words of its own for this just is the value with its name
export const ready = (lines) => lines.map((l) => (l.key ? { get: (v) => v[l.key], set: (v, value) => ({ ...v, [l.key]: value }), ...l } : l))
const onOff = (on) => (on ? "on" : "off")

// Every model has this line, also the ones of an online service.
export const NOTE = { key: "note", name: "Note", writes: "note", does: "Write", hint: "write a note", of: ["note"], get: (v) => v.note, set: (v, note) => ({ ...v, note }), show: String, notes: (note) => [note ? "" : "Your own words about this model. Only you see them."] }

// The first group belongs to the variant, what stands below the empty line to the whole model.
export const GAP = { gap: true }
export const ALWAYS = [GAP, NOTE]

// What the first page needs before Ollama has told more about the model. So the right side is there at once.
//   thinks   can it think? `now` its value of today
export const sketch = ({ thinks, now }) => ({ levels: thinks ? [{ title: "off", value: NONE }, { title: "on", value: now && now !== NONE ? now : "low" }] : [], asking: true })

//   row      the model as list.js gives it          id          the variant. `fresh`: a new one, `mark`: the default
//   known    from cards/facts.js, or a sketch       best        from cards/suggest.js, {} as long as nobody knows
//   all      the guards that count for all models   parts       what is switched on in /exosuit
//   others   values the variant sets by itself, although they stand under the model here
//   speed    { known(), run() }, see speed.js. They change while the window is open. Without it there is no such line
//   shared   if there are settings of other people for it: they name the models of Ollama
//   runs     the line that says which program runs it, see runs.js. Undefined if there is no llama.cpp
//   mine     lines that only the program of this model has, see checkpoints.js: { context, memory(values), grow(values), lines(values), of, note }. Without it: Ollama
export function pages({ row, id, fresh, mark, known, best = {}, here, modes = [], skills = [], all, parts, others = {}, speed, runs, mine, shared }) {
  const { name, value } = row
  const model = value.modelID
  const start = id === mark ? best : {} // what is usual for a model is not usual for its "creative" variant
  const levels = known.levels
  const list = forAI(skills, chosenSkills()).reduce((sum, s) => sum + skillTokens(s), 0)

  // Off, or thinking up to a limit: for most models that is one question. Only a model with several levels has its limit behind "More ...".
  const thoughts = levels.filter((l) => l.value !== NONE)
  const limited = parts.guards && thoughts.length === 1
  const own = (text) => (value) => (value === undefined ? "own" : text(value))
  const thinking = !levels.length
    ? { name: "Thinking", fixed: "not possible", scope: "variant" }
    : limited
      ? {
          key: "thinking", name: "Thinking", of: ["thinking", "cap"], scope: "variant", steps: [...(levels.length > 1 ? [NONE] : []), ...CAPS],
          get: (v) => (v.thinking === undefined || v.thinking === NONE ? v.thinking : v.cap),
          // off: the limit means nothing then. It takes the original one if that was off too, so it is the original again, otherwise the saved one, so it is no change
          set: (v, step, before = v, first = before) => (step === undefined || step === NONE ? { ...v, thinking: step, cap: (first.thinking === step ? first : before).cap } : { ...v, thinking: thoughts[0].value, cap: step }),
          show: own((n) => (n === NONE ? "off" : n ? count(n) : "no limit")), long: own((n) => (n === NONE ? "off" : n ? `up to ${count(n)}` : "no limit")),
          usual: start.thinking?.value === undefined || start.thinking.value === NONE ? start.thinking?.value : all.thinking,
          notes: (n) => [n === undefined ? "The model decides." : n === NONE ? "Answers right away." : n ? `Thinks first, and has to answer after ${count(n)} tokens. ${CAP[n]}.` : "Thinks as long as it wants, and sometimes ends without an answer."],
        }
      : {
          key: "thinking", name: "Thinking", scope: "variant", steps: levels.map((l) => l.value), show: own((v) => levelName(levels, v)), usual: start.thinking?.value,
          notes: (v) => [v === undefined ? "The model decides." : v === NONE ? "Answers right away." : "Thinks first: better with hard questions, but slower."],
        }
  const limit = parts.guards && thoughts.length > 1 && {
    key: "cap", name: "Thinking limit", scope: "variant", steps: CAPS, show: (n) => (n ? count(n) : "no limit"), usual: all.thinking,
    notes: (n) => [n ? `Has to answer after ${count(n)} tokens. ${CAP[n]}.` : "Thinks as long as it wants, and sometimes ends without an answer."],
  }
  const asked = known.asking ? undefined : levels
  const warm = start.temperature?.value ?? (fresh ? undefined : adviceFor(model, id, asked))
  const temperature = {
    key: "temperature", name: "Temperature", scope: "variant", steps: temperatureSteps(), show: own(String), usual: warm, read: readTemperature, tidy: withDot,
    notes: (t) => [t === undefined ? `The model decides${known.temperature === undefined ? "" : `: ${known.temperature}`}.` : heat(model, fresh ? undefined : id, t, asked, warm)],
  }
  const context = mine?.context ?? {
    key: "context", name: "Context", scope: "model", steps: contextSteps(known.most), show: (k) => `${k}k`, after: ofMost(known.most), usual: best.context?.value, read: (text) => readContext(text, known.most),
    notes: (k) => [k === known.most ? LONGEST : known.most || known.asking ? "How much it can keep in mind." : "How much it was made for is not known.", ...(best.context ? [`${fitText(fit(model, known, k, here), here) || ""}.`.replace(/^\.$/, "")] : [])],
  }
  // Follows the context, also one that is not saved yet: so it is seen at once what a bigger one costs
  const pace = speed && {
    key: "speed", name: "Speed", does: "Measure", get: (v) => v.context, show: String,
    texts: (k) => speedTexts(speed.known(), speed.run(), k), notes: (k) => speedNotes(speed.known(), speed.run(), k),
  }
  const on = (v) => SWITCHES.filter((key) => v[key]).length
  const every = (is) => (v) => ({ ...v, ...Object.fromEntries(SWITCHES.map((key) => [key, is])) })
  const guards = parts.guards && {
    key: "guards", name: "Guards", scope: "model", of: SWITCHES, steps: [SWITCHES.length, 0], get: on, set: (v, n) => (n === on(v) ? v : every(n > 0)(v)), show: (n) => (n === SWITCHES.length ? "on" : n ? `${n} of ${SWITCHES.length} on` : "off"), usual: on(all),
    notes: () => ["They stop it when it goes round in circles, and check the files it changed."],
  }
  const page = (key, name, of, note, more) => ({ key, name, opens: key, of, get: () => undefined, show: () => "", notes: () => [note], ...more })
  const more = page("more", "More ...", ["output", "functions", "keep", ...(mine?.of ?? []), ...MORE, "tried"], mine?.note ?? "The rare things: longest answer, functions, numbers, what works.")

  const output = {
    key: "output", name: "Longest answer", scope: "model", steps: OUTPUTS, show: count, usual: 4096, limit: (v) => Math.max(4096, (v.context * 1024) / 4), read: between(256, 32000),
    notes: (n, v) => [`About ${count(Math.round((n * 0.75) / 100) * 100)} words, thinking counts too.`, n > Math.max(4096, (v.context * 1024) / 4) ? "More than a quarter of the context: little room is left for the chat." : ""],
  }
  const keep = {
    key: "keep", name: "Stays loaded", scope: "model", steps: [undefined, ...Object.keys(STAYS).filter((k) => k !== "-1"), -1], show: (v) => (v === undefined ? "usual" : (STAYS[v] ?? `${v}`)),
    notes: (v) => [v === undefined ? "Ollama decides, normally 5 minutes after the last answer." : v === -1 ? "Never leaves the graphics card by itself. Nothing else can use that memory." : "This long after the last answer. After that the next one has to wait for the loading."],
  }
  const functions = parts.functions && page("functions", "Functions", ["functions"], "What it gets to see: files, web, skills and so on. Each one costs room in every request.", {
    get: (v) => v.functions, show: (f) => `${KEYS.filter((key) => state(f, key, modes) !== least(key)).length} of ${KEYS.length}`,
  })
  const number = (key) => {
    const [name, steps, range, about] = NUMBERS[key]
    return { key, name, scope: "model", steps: [undefined, ...steps], show: own(String), read: between(...range), tidy: range[1] <= 2 ? withDot : undefined, notes: () => [about, others[key] === undefined ? "" : `"${id}" has its own: ${others[key]}.`] }
  }
  const group = (key) => {
    const { name, about, steps } = GROUPS[key]
    const { none, not } = inModes(modes, key)
    return {
      key, name, scope: "model", get: (v) => state(v.functions, key, modes), set: (v, step) => (none && key !== "skills" ? v : { ...v, functions: { ...v.functions, [key]: step } }),
      steps: Object.keys(steps), show: (step) => word(key, step), usual: SMALL[key],
      notes: (step) => [`${about}.`, cost(key, step, list) ? `Costs ${count(cost(key, step, list))} tokens in every request.` : "", key === "skills" ? "" : none ? "Your modes do not allow it, so it stays off." : not.length ? `Not in ${not.join(", ")}.` : ""],
    }
  }
  const switched = (key, name, about) => ({ key, name, scope: "model", steps: [true, false], show: onOff, usual: all[key], notes: () => [about] })
  // What was tried. The first step takes a correction away again, then the shared file about the model counts.
  const works = (v, width) =>
    tableOf(row, v.tried, width).map((l) => {
      if (!l.key) return l
      const shared = row.card?.others?.[l.key]?.works
      const mine = row.card?.tried?.[l.key]?.works
      return { ...l, steps: [null, ...Object.keys(WORKS)], get: (all) => (l.key in all.tried ? all.tried[l.key] : mine === shared ? null : (mine ?? null)), set: (all, is) => ({ ...all, tried: { ...all.tried, [l.key]: is } }),
        show: (is) => (is === null ? `usual: ${shared ? WORKS[shared] : "not tried"}` : WORKS[is]), notes: () => ["Did you try it? Only what really works counts as good."] }
    })

  const lines = (...all) => all.filter(Boolean)
  const PAGES = {
    main: (v) => lines(thinking, temperature, GAP, runs, context, pace ?? mine?.memory?.(v), runs && v.runs === OLLAMA ? { name: "When full", fixed: "shorten" } : mine?.grow?.(v), guards, NOTE, more),
    more: (v) => lines({ head: `More of ${name}` }, { say: [row.card?.maker && `by ${row.card.maker}`, row.id].filter(Boolean).join(" · ") }, { gap: true }, output, functions, parts.guards && page("guards", "Single guards", SWITCHES, "Each guard for itself.", { get: on, show: (n) => `${n} of ${SWITCHES.length} on` }), ...(mine ? mine.lines(v) : [keep]),
      page("numbers", "Numbers ...", MORE, "How it chooses its words. Most people never need them."), page("works", "What works ...", ["tried"], "Pictures, tools and the rest: what was tried with this model, and what came out."),
      shared && { key: "shared", name: "Shared settings ...", does: "Open", get: () => undefined, show: () => "", notes: () => ["Ready values from other people for a model and a graphics card. You can also share your own."] },
      ...(fresh && !limit ? [] : [{ gap: true }, { head: fresh ? "The new variant" : `Variant "${id}"` }, id === mark && !fresh && { say: "The default. It can not be deleted." }, limit, ...(fresh || id === mark ? [] : [
        { key: "remove", name: "Delete it ...", does: "Open", get: () => undefined, show: () => "", notes: () => ["You are asked once more before it is gone."] }])])),
    guards: () => [{ head: `Guards of ${name}` }, { gap: true }, switched("steps", "Same step", "The same step again: a hint at the 3rd time, the end at the 5th."), switched("text", "Same text", "Ends an answer that repeats the same text."), switched("files", "File check", "Tells the AI where its change landed, and if it broke the file.")],
    functions: (v) => [{ head: `Functions of ${name}` }, { gap: true }, ...KEYS.map(group), { gap: true }, { say: `${count(tokens(v.functions, modes, list))} tokens in every request, ${Math.max(1, Math.round((tokens(v.functions, modes, list) / (v.context * 1024)) * 100))} % of ${v.context}k` }],
    numbers: () => [{ head: `Numbers of ${name}` }, { gap: true }, ...MORE.map(number)],
    works,
  }
  return (page, values, width = 44) => ready(PAGES[page](values, width))
}

export const differs = (line, before, now) => (line.of ? line.of.some((key) => !isDeepStrictEqual(before[key], now[key])) : Boolean(line.steps) && !isDeepStrictEqual(line.get(before), line.get(now)))

// All steps of a line, also a value between two of them that was typed.
export function stepsOf(line, all) {
  const value = line.get(all)
  const most = line.limit?.(all) ?? Infinity
  const steps = (line.steps ?? []).filter((s) => typeof s !== "number" || s <= most || s === value)
  if (steps.includes(value)) return steps
  if (typeof value !== "number") return [value, ...steps]
  const at = steps.findIndex((s) => typeof s === "number" && s > value)
  return at < 0 ? [...steps, value] : steps.toSpliced(at, 0, value)
}

export function moved(line, all, by) {
  const steps = stepsOf(line, all)
  return steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(line.get(all)) + by))]
}
