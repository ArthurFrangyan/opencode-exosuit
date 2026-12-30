/** @jsxImportSource @opentui/solid */
// The window of one card. It opens filled in, nothing has to be typed, and behind every value stands where it comes from.
//   Change values   the values in use. Enter uses them, "s" also keeps them as an own setting
//   New setting     the same window. Enter saves it, the name is already there
// `card`: one from the list that is changed before it is used
// `back`: the window it came from, esc leads there. `done`: what happens when everything is done, normally the window closes
import { createSignal } from "solid-js"
import { config, saveConfig } from "../config.js"
import { address, levelName } from "../ollama.js"
import { ask, newName, numberFrom } from "../setup/form.js"
import { nameOf } from "../models/title.js"
import { origin, save, start, taken, work } from "../setup/settings.js"
import { contextLine, temperatureLine, thinkingLine } from "../values/lines.js"
import { Frame } from "../ui/frame.tsx"
import { tell } from "../ui/message.js"
import { Values } from "../values/screen.tsx"
import { announce, madeBy, madeName, same, valuesOf } from "./card.js"
import { busy, check } from "./check.js"
import { facts, hands, pc } from "./facts.js"
import { fit, fitText } from "./fit.js"
import { NOTHING, summary, tokens } from "./functions.js"
import { allowSkills, openFunctions } from "./functions.tsx"
import { chosenSkills, forAI, skillTokens } from "./kept.js"
import { modesOf, skillsOf } from "./opencode.js"
import { source, suggest } from "./suggest.js"
import { listOf } from "../ui/list.js"

const count = (n) => n.toLocaleString("en-US")

function Checking(props) {
  return <Frame context={props.context} title={`Checking ${props.label} ...`} about={props.step()} back={() => props.context.ui.dialog.clear()} keys={[]} />
}

export async function openCard(context, model, { fresh = false, card, values, name, at = 0, wrong, back, done = () => context.ui.dialog.clear() } = {}) {
  const toast = (message, variant = "success", duration = 12000) => tell(context, message, variant, duration)
  const [known, skills] = await Promise.all([facts(model), skillsOf(context)])
  const [here, now, modes] = [pc(), start(model), modesOf(context)]
  const best = suggest(model, known, here)
  const can = hands(model, known)
  const label = nameOf(model)

  // What the maker wrote into the model is used anyway, so it is not written down a second time.
  const good = (key) => (best[key]?.from === "from the maker" ? undefined : best[key]?.value)
  const used = now.known ? valuesIn(now) : {}
  const filled = { context: used.context ?? good("context"), temperature: used.temperature ?? good("temperature"), thinking: used.thinking ?? good("thinking"), functions: now.functions ?? (can.is === false ? NOTHING : undefined) }
  const first = values ?? (card ? valuesOf(card) : fresh || !now.known ? filled : used)
  const again = (change) => openCard(context, model, { fresh, card, values: first, name, at, back, done, ...change })
  const called = name ?? madeName({ model, label, memory: here.memory }, taken)

  // The lines of the window
  const word = (key) => (value) => source(key, value, best, known, used, card && valuesOf(card))
  const why = (key, show) => (best[key]?.why && best[key].value !== undefined ? [`✓ ${show(best[key].value)}: ${best[key].why}`] : [])
  const size = contextLine(model, known, best.context)
  const temperature = temperatureLine(known.temperature, best.temperature.value)
  const thinking = known.levels.length ? thinkingLine(known.levels) : undefined
  const list = forAI(skills, chosenSkills()).reduce((sum, s) => sum + skillTokens(s), 0)
  const lines = [
    // The memory is seen below all the time, so it is not needed a second time here.
    { ...size, notes: (k) => size.notes(k).filter((text) => !text.startsWith("Memory:")), source: word("context") },
    { ...temperature, unset: known.temperature, show: (t) => (t === undefined ? `${known.temperature ?? "own"}` : temperature.show(t)), notes: (t) => [temperature.notes(t ?? known.temperature)[0], ...why("temperature", String)], source: word("temperature") },
    ...(thinking ? [{ ...thinking, best: best.thinking.value, unset: known.thinking, show: (v) => `${levelName(known.levels, v ?? known.thinking)}${v !== undefined && v === best.thinking.value ? " ✓" : ""}`, notes: (v) => [...thinking.notes(v ?? known.thinking), ...why("thinking", (v) => levelName(known.levels, v))], source: word("thinking") }] : []),
    ...(config().parts.functions ? [{ key: "functions", name: "Functions", show: (f) => summary(f, modes), notes: (f) => [`What this model gets to see: files, web, skills and so on. It takes ${count(tokens(f, modes, list))} tokens in every request.`], source: (f) => `${count(tokens(f, modes, list))} tokens`, open: functions }] : []),
  ]
  function functions(v) {
    openFunctions(context, { label, functions: v.functions, context: v.context, modes, skills, talks: can.is === false && can.text, back: (functions) => again({ values: { ...v, functions }, at: 0 }) })
  }
  const seen = (v) => {
    const one = fit(model, known, v.context, here)
    return [[fitText(one, here), one.from], [can.text, can.from]].map(([text, from]) => text && (from ? `${text} (${from})` : text))
  }

  // Other windows may come in between. So if something fails, this one comes back with everything that was set.
  const safely = (run) => async (v, ...more) => {
    try {
      return await run(v, ...more)
    } catch (error) {
      return again({ values: v, wrong: error.message })
    }
  }
  const use = safely(async (v) => {
    const news = await work(model, { ...v, functions: await allowSkills(context, v.functions, modes) })
    done()
    toast(`In use from your next message on, also after a restart.${announce(news)}`)
  })
  // First the values are used, then they are saved. So nothing is saved that does not work.
  const store = safely(async (v, name, old) => {
    const functions = await allowSkills(context, v.functions, modes)
    await work(model, { ...v, functions })
    const { setting } = save({ ...start(model), functions, name, by: old ? old.by : config().name, memory: old ? old.memory : here.memory, old })
    saveConfig({ setting: setting.id })
    done()
    toast(old ? `"${name}" has the new values, and they are in use.` : `"${name}" is saved and in use. To share it: /models, "More ...", "Shared settings ...", ctrl+e`, "success", 20000)
  })
  const rename = () => ask(context, { title: "A name for it, if you want one", placeholder: `Enter takes: ${called}`, empty: called }, newName(taken))
  const keep = async (v) => {
    const from = origin(model, v)?.setting
    if (from && madeBy(from, config().name) === "you") {
      const where = await listOf(context, { title: "Save where?", options: [{ title: `Update "${from.name}"`, value: "old" }, { title: "Save as a new one", value: "new" }] })
      if (!where) return again({ values: v })
      if (where === "old") return store(v, from.name, from)
    }
    const wanted = await rename()
    return wanted ? store(v, wanted) : again({ values: v })
  }

  const test = safely(async (v) => {
    const others = await busy(address(), model)
    const text = `Loads the model with ${v.context}k and gives it five small tasks. This takes about half a minute, on a slow PC longer. Please do not use the AI meanwhile.`
    if (!(await context.ui.dialog.confirm({ title: `Check ${label}?`, message: others.length ? `${text}\n\n${others.join(", ")} is loaded now and may have to leave the graphics card for this.` : text, label: { confirm: "Check" } }))) return again({ values: v })
    let open = true
    const [step, setStep] = createSignal("")
    context.ui.dialog.show(() => <Checking context={context} label={label} step={step} />, () => (open = false))
    const { speed, functions } = await check(address(), model, { context: v.context, thinks: known.levels.length ? (v.thinking ?? known.thinking) !== "none" : undefined }, setStep)
    toast(`${label} writes ${speed.write} tokens a second, and used a function in the right way ${functions.right} of ${functions.of} times.`, "success", 20000)
    if (open) return again({ values: v }) // somebody who closed the window does something else now
  })
  const memory = async (v) => {
    const gb = await ask(context, { title: "How many GB has your graphics card? 0 if you have none", placeholder: "for example: 8" }, numberFrom(0, 1024))
    if (gb === undefined) return again({ values: v })
    saveConfig({ memory: gb })
    return again({ values: same(v, first) ? undefined : v }) // nothing changed yet: then the suggestions are made again
  }

  const about = (v) => {
    if (fresh) return `"${called}". Everything is filled in, change what you like.`
    if (card) return `From "${card.name}"${same(valuesOf(card), v) ? "" : " (changed)"}`
    const from = origin(model, v)?.setting
    return from ? `Setting: ${from.name}${same(valuesOf(from), v) ? "" : " (changed)"}` : "Setting: not saved yet"
  }
  const more = [
    ...(fresh ? [{ bind: "n", title: "Other name", run: async (v) => again({ values: v, name: (await rename()) ?? name }) }] : []),
    { bind: "t", title: "Check this model", run: test },
    ...(here.sure ? [] : [{ bind: "g", title: "GB of your card", run: memory }]),
  ]
  context.ui.dialog.show(() => <Values context={context} back={back} title={fresh ? `New setting for ${label}` : `Values of ${label}`} about={about} lines={lines} at={at} wrong={wrong} facts={seen} values={first} use={fresh ? (v) => store(v, called) : use} save={fresh ? undefined : keep} more={more} verb={fresh ? "Save it" : undefined} wide />)
}
const valuesIn = ({ context, temperature, thinking, functions }) => ({ context, temperature, thinking, functions })
