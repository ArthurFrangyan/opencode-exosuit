// OpenCode has a setting that answers every question of the AI with "yes" (/settings, Permissions, auto accept). Nobody checks anything then,
// and it stays on for ever. How free the AI is should only depend on the mode (Shift+Tab), so this puts the setting back to "prompt" at once.
import { readFileSync, watch, writeFileSync } from "node:fs"
import path from "node:path"
import { FOLDER } from "../home.js"
import { forAll, inChat, onlyHere } from "./chat.js"
import { modes, save, tidy, title } from "./list.js"
import { showOwnColor } from "./own-color.tsx"
import { show } from "./screen.tsx"
import { chats } from "./switch.js"
import { tell } from "../ui/message.js"
import { listOf } from "../ui/list.js"

const FILE = path.join(FOLDER, "cli.json")
const AUTO = /("permissions"\s*:\s*)"autoaccept"/

let here // the modes of single chats, see switch.js

// OpenCode needs a moment until its list has the change.
async function hiddenNow({ data }, where, ids) {
  for (let i = 0; i < 50; i++) {
    const list = data.location.agent.list(where) ?? []
    if (ids.every((id) => list.find((a) => a.id === id)?.hidden)) return
    await new Promise((done) => setTimeout(done, 100))
  }
}

// Opens the window. `back` is where esc leads: to the menu it was opened from, or nowhere.
export function openModes(context, back = () => context.ui.dialog.clear()) {
  const toast = (message, variant) => tell(context, message, variant)
  const chat = here.open()
  const session = chat && context.data.session.get(chat)
  const base = modes()
  if (!base.length) {
    context.ui.dialog.clear()
    return toast('First choose "Set up" in /exosuit. It brings the modes.', "info")
  }
  const before = inChat(base, here.own(chat))
  const open = (list, at) => show(context, { list, at, only: onlyHere(before, base), back, save: (list, at) => void store(list, at), own })
  // Asks where it should count. Colors always count in all chats: OpenCode has only one color for each mode, and it should be recognized everywhere.
  const where = (list) => {
    const same = (list) => JSON.stringify(list.map((m) => [m.id, m.hidden]))
    if (!chat || same(list) === same(before)) return "all"
    const again = list.filter((m) => !m.hidden && base.find((b) => b.id === m.id).hidden).map((m) => title(m.id))
    return listOf(context, {
      title: "Where should this count?",
      options: [
        ...(again.length ? [] : [{ title: "Only in this chat", value: "chat", description: (session?.title ?? "").slice(0, 32) }]),
        { title: "In all chats", value: "all", description: again.length ? `${again.join(", ")} was hidden in all chats` : "Own choices of a chat stay" },
      ],
    })
  }
  const store = async (list, at) => {
    if (JSON.stringify(list) === JSON.stringify(before)) return context.ui.dialog.clear()
    const answer = await where(list)
    if (!answer) return open(list, at)
    context.ui.dialog.clear()
    try {
      save(forAll(list, before, base, answer === "chat"))
      const all = modes()
      if (chat) await here.keep(chat, onlyHere(list, all))
      const gone = all.filter((m) => m.hidden && !base.find((b) => b.id === m.id).hidden).map((m) => m.id)
      if (gone.length) await hiddenNow(context, session?.location, gone)
      if (chat) here.leave(chat)
      else if (gone.length) {
        // On the start page nobody knows which mode is selected. One step back and one forward leaves a visible one as it is, and a hidden one becomes the first.
        context.keymap.dispatch("agent.cycle.reverse")
        context.keymap.dispatch("agent.cycle")
      }
      const colors = answer === "chat" && list.some((m) => m.color !== before.find((b) => b.id === m.id).color)
      toast(answer === "all" ? "Saved for all chats." : colors ? "Saved for this chat, the colors for all chats." : "Saved, only for this chat.", "success")
    } catch (error) {
      toast(`The modes could not be saved. ${error.message}`, "warning")
    }
  }
  const own = (list, at, code = list[at].color || "#808080") =>
    showOwnColor(context, {
      name: title(list[at].id),
      code,
      back: () => open(list, at),
      take: (color) => open(list.map((m, i) => (i === at ? { ...m, color } : m)), at),
      type: (now) => void type(list, at, now),
    })
  // OpenCode's own input box: pasting and capital letters work there.
  const type = async (list, at, now, value = "", wrong) => {
    const text = await context.ui.dialog.prompt({ title: wrong ?? `Code of the color for ${title(list[at].id)}`, description: "# and 6 signs (0-9, A-F), for example #5F90EA", placeholder: now, value })
    if (!text || tidy(text.trim())) return own(list, at, text ? tidy(text.trim()) : now)
    return type(list, at, now, text, "That is no color. It needs 6 signs")
  }
  open(before, 0)
}

export default {
  id: "modes",
  setup(context) {
    const check = () => {
      try {
        const text = readFileSync(FILE, "utf8")
        if (!AUTO.test(text)) return
        writeFileSync(FILE, text.replace(AUTO, '$1"prompt"'))
        tell(context, "This setting is switched off here. Choose the mode with Shift+Tab.", "info")
      } catch {} // no settings yet
    }
    check()
    watch(FOLDER, (_, name) => name === "cli.json" && check())

    here = chats(context)
    context.keymap.layer(() => ({
      mode: "global",
      // Found with ctrl+p, next to OpenCode's own settings of the same group. In /exosuit it is under "Appearance".
      commands: [{ id: "modes.open", title: "Modes", description: "Color, order, hide", group: "Appearance", palette: true, run: () => openModes(context) }],
    }))
  },
}
