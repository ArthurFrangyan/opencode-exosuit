/** @jsxImportSource @opentui/solid */
// A card before it is used: what would change, if it fits here, and what others found out with it.
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For } from "solid-js"
import { split, tallest } from "../models/details.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { tell } from "../ui/message.js"
import { config } from "../config.js"
import { installed } from "../ollama.js"
import { measuredOn, numbers } from "../settings.js"
import { start, use, whole } from "../setup/settings.js"
import { contextSteps } from "../values/scale.js"
import { adapt, announce, madeBy, rows, same, valuesOf } from "./card.js"
import { openCard } from "./card.tsx"
import { facts, hands, pc } from "./facts.js"
import { fit, fitText, roomFor, SEEN } from "./fit.js"
import { summary } from "./functions.js"
import { allowSkills } from "./functions.tsx"
import { modesOf } from "./opencode.js"

const FRAME = 8 // lines without a text: the edges, the title, and an empty one above each part
const TRIED = { "a lot": "tested a lot", "a little": "tested a little", "only speed": "only its speed was tested" }

function Look(props) {
  const theme = themeOf(props.context)
  const room = useRoom("large")
  const size = useTerminalDimensions()
  const [page, setPage] = createSignal(0)
  const more = { bind: "r", title: "More results", run: () => setPage(page() + 1) }
  const hints = (keys) => flow(keys.map((k) => ({ does: k.title, key: k.name ?? k.bind })), room())
  // The results get the lines that are left, so the window is never higher than the screen, and always of the same height.
  const results = createMemo(() => {
    const used = FRAME + props.rows.length + hints([...props.keys, more]).length + [props.about, props.facts, props.found].reduce((sum, text) => sum + (text?.length ? tallest([text], room()) : 0), 0)
    return split(props.results, room(), Math.max(3, size().height - used))
  })
  const keys = () => [...props.keys, ...(results().length > 1 ? [more] : [])]
  props.context.keymap.layer(() => ({ mode: "global", priority: 100, commands: [...keys().map(({ bind, run }) => ({ bind, run })), { bind: "escape,backspace", run: () => props.back() }] }))
  const Part = (p) => (
    <box marginTop={1} minHeight={p.least}>
      <For each={p.lines}>{(line) => <text wrapMode="word" fg={p.quiet ? theme.text.muted : theme.text.base}>{line}</text>}</For>
    </box>
  )
  return (
    <Frame context={props.context} title={props.title} about={props.about} back={() => props.back()} keys={hints(keys())}>
      <box marginTop={1}>
        <For each={props.rows}>
          {([name, value, now]) => (
            <text fg={theme.text.base}>
              {`${name.padEnd(13)}${value.padEnd(now ? 24 : 0)}`}
              <span style={{ fg: theme.text.muted }}>{now}</span>
            </text>
          )}
        </For>
      </box>
      {props.facts.length ? <Part lines={props.facts} /> : null}
      {props.found.length ? <Part lines={props.found} quiet /> : null}
      {props.results.length ? <Part lines={results()[page() % results().length]} least={tallest(results(), room())} quiet /> : null}
    </Frame>
  )
}

// `add`: the card comes from somebody else and is not in the list yet. Then enter only puts it there.
export async function look(context, setting, { back = () => context.ui.dialog.clear(), add } = {}) {
  const { model } = setting
  const [known, list] = await Promise.all([facts(model), installed().catch(() => undefined)])
  const missing = list && !list.includes(model)
  const here = pc()
  const { setting: possible, notes } = adapt(setting, known)
  const fits = whole(possible, known.tools === undefined ? undefined : known.levels)
  const now = start(model)
  const one = missing ? {} : fit(model, known, fits.context, here)
  const can = missing ? {} : hands(model, known)
  const modes = modesOf(context)
  const smaller = one.is && one.is !== "all" && here.memory ? roomFor(model, known, contextSteps(known.most), here) : undefined

  const again = (wrong) => {
    if (wrong) tell(context, wrong, "warning", 10000)
    return look(context, setting, { back, add })
  }
  const take = (context_ = fits.context) => async () => {
    try {
      const functions = await allowSkills(context, fits.functions, modes)
      const news = await use({ ...fits, context: context_, functions })
      context.ui.dialog.clear()
      tell(context, `${model} now uses "${setting.name}" with ${context_}k context.${announce(news)}`, "success", 10000)
    } catch (error) {
      return again(error.message)
    }
  }
  const used = now.known && { ...valuesOf({ context: now.context, opencode: now.opencode }), functions: now.functions }
  const values = rows(fits, used, known)
  const gets = valuesOf(fits).functions
  if (gets) values.push(["Functions", summary(gets, modes), ""])
  const speed = numbers(model)
  const write = !missing && speed?.how !== "chosen" && speed?.sizes[fits.context]?.write
  const who = madeBy(setting, config().name)
  const from = (text, source) => text && (source ? `${text} (${source})` : text)
  context.ui.dialog.show(() => (
    <Look
      context={context}
      title={add ? `Add "${setting.name}"?` : setting.name}
      about={[model, who && `by ${who}`, used && same(used, valuesOf(fits)) && "in use now", TRIED[setting.tested], setting.memory === undefined ? undefined : `made on ${setting.card ? `${setting.card}, ` : ""}${setting.memory ? `${setting.memory} GB` : "a PC without graphics card"}`].filter(Boolean).join(", ")}
      rows={values}
      facts={[
        ...(missing ? ["This model is not on your PC yet. ctrl+a in /models adds it, or run this in a terminal:", `  ollama pull ${model}`] : []),
        ...(list ? [] : ["Ollama does not answer, so it cannot be used right now."]),
        from(fitText(one, here), one.from),
        from(write && `Writes ${write} tokens a second`, [SEEN[speed?.how], write && measuredOn(speed, fits.context)].filter(Boolean).join(", ")),
        from(can.text, can.from),
        ...notes,
      ].filter(Boolean)}
      results={(setting.results ?? []).map((r) => `· ${r.tried}: ${r.result}`)}
      found={[setting.notes, fits.opencode?.variants?.length && `Variants: ${fits.opencode.variants.map((v) => v.id).join(", ")}`].filter(Boolean)}
      keys={
        add
          ? [{ bind: "return", name: "enter", title: "Add it to my list", run: () => void add() }]
          : missing || !list
            ? [{ bind: "return", name: "enter", title: "Look again", run: () => void again() }]
            : [
                { bind: "return", name: "enter", title: "Use it", run: () => void take()() },
                ...(smaller && smaller < fits.context ? [{ bind: "f", title: `Use it with ${smaller}k, which fits`, run: () => void take(smaller)() }] : []),
                { bind: "c", title: "Change it first", run: () => void openCard(context, model, { card: fits, back: () => void again() }) },
              ]
      }
      back={back}
    />
  ))
  context.ui.dialog.set({ size: "large", centered: true }) // so a low window shows the keys too
}
