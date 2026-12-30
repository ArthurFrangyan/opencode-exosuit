// Shift+Tab and /agents in a chat that has its own choice of modes. The switching itself is still done by OpenCode, one mode at a time:
// this only decides how many times. On the start page there is no chat yet, so nothing is changed there.
import { inChat, next, steps } from "./chat.js"
import { title } from "./list.js"
import { listOf } from "../ui/list.js"

export function chats(context) {
  const { client, data, keymap, storage, ui } = context
  const [own, update] = storage.store("modes-of-chats", { initial: {} })
  // A mode that was chosen, but nothing was sent with it yet. OpenCode keeps that to itself, so it is written down here as well.
  const chosen = new Map()
  let passing = false // OpenCode's own step is running

  const open = () => {
    const route = ui.router.current()
    return route.type === "session" ? route.sessionID : undefined
  }
  const agents = (chat) => (data.location.agent.list(data.session.get(chat)?.location) ?? []).filter((a) => a.mode !== "subagent")
  const shown = (chat) => agents(chat).filter((a) => !a.hidden).map((a) => a.id)
  const visible = (chat) => inChat(agents(chat), own[chat]).filter((m) => !m.hidden).map((m) => m.id)
  const stored = (chat) => chosen.get(chat) ?? data.session.get(chat)?.agent
  const now = (chat) => (agents(chat).some((a) => a.id === stored(chat)) ? stored(chat) : shown(chat)[0])

  function go(chat, to) {
    if (!to || to === now(chat)) return
    if (!stored(chat)) return void client.session.switchAgent({ sessionID: chat, agent: to }) // a chat without a mode yet
    passing = true
    try {
      for (let n = steps(shown(chat), now(chat), to); n > 0; n--) keymap.dispatch("agent.cycle")
    } finally {
      passing = false
    }
    chosen.set(chat, to)
  }

  const inside = (run) => () => {
    const chat = open()
    return passing || !chat ? false : void run(chat) // "false" lets OpenCode do it
  }
  async function pick(chat) {
    const to = await listOf({ ui }, {
      title: "Select agent",
      current: now(chat),
      options: visible(chat).map((id) => ({ title: title(id), value: id, description: agents(chat).find((a) => a.id === id).description })),
    })
    if (to) go(chat, to)
  }
  keymap.layer(() => ({
    mode: "global",
    priority: 50,
    commands: [
      { id: "agent.cycle", title: "Agent cycle", group: "Agent", run: inside((chat) => go(chat, next(visible(chat), now(chat), 1))) },
      { id: "agent.cycle.reverse", title: "Agent cycle reverse", group: "Agent", run: inside((chat) => go(chat, next(visible(chat), now(chat), -1))) },
      { id: "agent.list", title: "Switch agent", group: "Agent", palette: true, slash: { name: "agents" }, run: inside(pick) },
    ],
  }))
  data.on("session.agent.selected", ({ data: { sessionID, agent } }) => void (chosen.get(sessionID) === agent && chosen.delete(sessionID)))
  data.on("session.deleted", ({ data: { sessionID } }) => void (own[sessionID] && update((all) => void delete all[sessionID])))

  return {
    open,
    own: (chat) => chat && own[chat] && JSON.parse(JSON.stringify(own[chat])),
    keep: (chat, value) => update((all) => void (value ? (all[chat] = value) : delete all[chat])),
    // A mode that was just hidden is left at once, not only after the next Shift+Tab.
    leave: (chat) => !visible(chat).includes(now(chat)) && go(chat, visible(chat)[0]),
  }
}
