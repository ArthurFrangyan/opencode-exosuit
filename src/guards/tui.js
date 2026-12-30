// Adds the command /guards with a menu for the guards.
import { nameOf } from "../models/title.js"
import { CAPS, different, NORMAL, save, settings } from "./settings.js"
import { amount, CAP } from "./words.js"
import { listOf } from "../ui/list.js"

// back: where esc leads, if it was opened from another window
export function openGuards(context, back) {
  const cap = async () => {
    const value = await listOf(context, {
      title: "When should the thinking be stopped?",
      current: settings().thinking,
      options: CAPS.map((n) => ({ title: amount(n) + (n === NORMAL.thinking ? " (recommended)" : ""), value: n, description: CAP[n] })),
    })
    if (value !== undefined) save({ thinking: value })
  }
  const open = async (current) => {
    const now = settings()
    const value = await listOf(context, {
      title: different().length ? `Guards. Other values in /models: ${different().map(nameOf).join(", ")}` : "Guards for all models",
      current,
      options: [
        { title: `Same step: ${now.steps ? "on" : "off"}`, value: "steps", description: "3rd time a hint, 5th time stop" },
        { title: `Same text: ${now.text ? "on" : "off"}`, value: "text", description: "Stops text that repeats itself" },
        { title: `File check: ${now.files ? "on" : "off"}`, value: "files", description: "Tells the AI where its change landed, and if it broke the file" },
        { title: `Thinking cap: ${amount(now.thinking)}`, value: "thinking", description: "Then the AI has to answer" },
      ],
    }, "Change")
    if (!value) return back?.()
    if (value === "thinking") await cap()
    else save({ [value]: !now[value] })
    return open(value)
  }
  return open("steps")
}

export default {
  id: "guards",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "guards.choose", title: "Guards against loops and broken files", group: "Model", palette: true, slash: { name: "guards" }, run: () => openGuards(context) }],
    }))
  },
}
