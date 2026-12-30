/** @jsxImportSource @opentui/solid */
// The built-in functions of one model: what it gets to see, what that costs, and why something is missing.
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For } from "solid-js"
import { tallest } from "../models/details.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { allowed, cleanFunctions, cost, GROUPS, inModes, KEYS, NOTHING, SMALL, state, tokens, word } from "./functions.js"
import { chosenSkills, forAI, keepSkills, openSkills, origin, skillTokens } from "./kept.js"
import { listOf } from "../ui/list.js"

const LOW = 26 // lines. In a lower window the empty lines and the sentence below the title are left out, so that the title stays on the screen
const count = (n) => n.toLocaleString("en-US")
const share = (n, k) => `About ${count(n)} tokens in every request, ${Math.max(1, Math.round((n / (k * 1024)) * 100))} % of ${k}k`

function Functions(props) {
  const theme = themeOf(props.context)
  const { modes, skills } = props
  const [at, setAt] = createSignal(props.at ?? 0)
  const [now, setNow] = createSignal(props.functions ?? {})
  const key = () => KEYS[at()]
  const free = forAI(skills, chosenSkills())
  const list = free.reduce((sum, s) => sum + skillTokens(s), 0)
  const blocked = (key) => inModes(modes, key).none
  const shown = (key) => state(now(), key, modes)
  const set = (by) => {
    const steps = Object.keys(GROUPS[key()].steps)
    if (blocked(key()) && key() !== "skills") return
    const next = steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(shown(key())) + by))]
    setNow({ ...now(), [key()]: next })
  }
  const missing = (key) => {
    const { none, not } = inModes(modes, key)
    if (key === "skills") return skills.length ? `${skills.length} found` : "none found"
    return none ? "in no mode" : not.length ? `not in ${not.join(", ")}` : ""
  }
  const notes = (key, step = shown(key)) => {
    const text = [GROUPS[key].about]
    if (key === "skills" && skills.length) {
      text.push(`If the AI chooses, it reads a list of ${free.length} skills in every request: ${count(list)} tokens.${step === "ai" ? " p picks them." : ""}`)
      if (step === "ai" && blocked("skills")) text.push("No mode allows it yet. You are asked first.")
    } else if (blocked(key)) text.push("Your modes do not allow it, and a card cannot allow more than the mode. The rules stand under \"permissions\" in opencode.json.")
    else if (key === "files" && modes.some((m) => !allowed(m.permissions, "edit"))) text.push(`${modes.filter((m) => !allowed(m.permissions, "edit")).map((m) => m.title).join(", ")} only reads, whatever stands here.`)
    return text
  }
  const sum = () => tokens(now(), modes, list)
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      { bind: "up", run: () => setAt((at() + KEYS.length - 1) % KEYS.length) },
      { bind: "down", run: () => setAt((at() + 1) % KEYS.length) },
      { bind: "left", run: () => set(-1) },
      { bind: "right", run: () => set(1) },
      { bind: "r", run: () => setNow(usual()) },
      { bind: "p", run: () => key() === "skills" && shown("skills") === "ai" && props.pick(now(), at()) },
      { bind: "return", run: () => props.back(cleanFunctions(now())) },
      { bind: "escape,backspace", run: () => props.back(props.before) },
    ],
  }))
  const Line = (p) => {
    const active = () => p.i() === at()
    const price = () => cost(p.key, shown(p.key), list)
    return (
      <text fg={active() ? theme.text.base : theme.text.muted} onMouseUp={() => setAt(p.i())}>
        {`${active() ? "›" : " "} ${GROUPS[p.key].name.padEnd(11)}${word(p.key, shown(p.key)).padEnd(16)}${(price() ? count(price()) : "-").padStart(6)}   `}
        <span style={{ fg: theme.text.muted }}>{missing(p.key)}</span>
      </text>
    )
  }
  // The last key is only there for the skills. The lines are counted with it, so the window keeps its height.
  const room = useRoom("large")
  const size = useTerminalDimensions()
  const gap = () => (size().height < LOW ? 0 : 1)
  const least = createMemo(() => tallest(KEYS.flatMap((k) => (k === "skills" ? [notes(k, "ai"), notes(k, "hand")] : [notes(k)])), room()))
  const usual = () => (props.talks ? NOTHING : { ...now(), ...SMALL })
  const same = () => KEYS.every((k) => state(usual(), k, modes) === shown(k))
  const keys = () => {
    const all = [{ does: "Line", key: "↑/↓" }, { does: "Change", key: "←/→", off: blocked(key()) && key() !== "skills" }, { does: "Recommended", key: "r", off: same() }, { does: "Done", key: "enter" }, { does: "Pick skills", key: "p" }]
    const lines = flow(key() === "skills" && shown("skills") === "ai" ? all : all.slice(0, -1), room())
    return flow(all, room()).map((_, i) => lines[i] ?? [{ text: " " }])
  }
  return (
    <Frame context={props.context} title={`Functions of ${props.label}`} about={props.talks ? `${props.talks}.` : gap() ? "What it gets to see. The mode decides how free it is." : undefined} back={() => props.back(props.before)} keys={keys()}>
      <text marginTop={gap()} fg={theme.text.muted}>{`${"".padEnd(29)}tokens`}</text>
      <For each={KEYS}>{(key, i) => <Line key={key} i={i} />}</For>
      <text marginTop={gap()} fg={theme.text.base}>{sum() ? share(sum(), props.room) : "Nothing of this is sent, so the model can only talk"}</text>
      <box marginTop={gap()} minHeight={least()}>
        <For each={notes(key())}>{(text) => <text wrapMode="word" fg={theme.text.muted}>{text}</text>}</For>
      </box>
    </Frame>
  )
}

// `talks`: why the model is better without functions, as a sentence. false: it may have them
export function openFunctions(context, { label, functions, before = functions, context: room, modes, skills, talks, back, at }) {
  const pick = async (now, at) => {
    await pickSkills(context, skills)
    openFunctions(context, { label, functions: now, before, context: room, modes, skills, talks, back, at })
  }
  context.ui.dialog.show(() => <Functions context={context} label={label} functions={functions} before={before} room={room} modes={modes} skills={skills} talks={talks} at={at} back={back} pick={pick} />)
  context.ui.dialog.set({ size: "large", centered: true }) // so a low window shows the keys too
}

// Which skills the AI may choose from. It counts for all models: a skill that does not help is of no use for any of them.
export async function pickSkills(context, skills, current) {
  const able = skills.filter((s) => s.description)
  const ids = forAI(able).map((s) => s.id)
  const from = (s) => origin(s.path) ?? "OpenCode and own ones"
  const id = await listOf(context, {
    title: "Which skills may the AI choose?",
    placeholder: "Type a name. Enter switches it on or off, for all models",
    current,
    options: able.toSorted((a, b) => from(b).localeCompare(from(a)) || a.id.localeCompare(b.id)).map((s) => ({ title: `${ids.includes(s.id) ? "✓" : "·"} ${s.id}`, value: s.id, description: s.description.replace(/\s+/g, " ").slice(0, 44), footer: `${skillTokens(s)} tokens`, category: from(s) })),
    actions: [{ bind: "ctrl+a", title: ids.length ? "none" : "all", selection: "none", onTrigger: () => (keepSkills(ids.length ? [] : able.map((s) => s.id)), void pickSkills(context, skills, current)) }],
  }, "Switch")
  if (!id) return
  keepSkills(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  return pickSkills(context, skills, id)
}

// Before the values are used: if the AI should choose skills, but no mode allows them, the person decides. "No" means: call them yourself.
export async function allowSkills(context, functions, modes) {
  if (functions?.skills !== "ai" || !inModes(modes, "skills").none) return functions
  const yes = await context.ui.dialog.confirm({ title: "Allow skills in your modes?", message: "Until now no mode lets the AI choose a skill. This adds one line to opencode.json, with a backup. Only models whose card says so get the list, all others stay as they are.", label: { confirm: "Allow" } })
  if (!yes) return { ...functions, skills: "hand" }
  openSkills()
  return functions
}
