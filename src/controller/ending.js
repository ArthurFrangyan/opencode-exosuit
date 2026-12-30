// "End everything", see src/shutdown. The OpenCode with the list of turns knows from here who is there, and that everything ends.
// Every OpenCode tells every 2 seconds in which chats its AI works, every window that it is open. What they get as an answer tells them what to do.
//   "wait"    new questions are not taken, the chats that work go on to their end
//   "stop"    nobody gets the graphics card any more, the chats and the workflows stop
//   "close"   every window closes, except the one that ends everything
const GONE = 7000 // ms without a word: it was closed
const HOLDS = 10000 // ms. The window that ends everything says so again and again. If it is gone, everything goes on as before

export function ending(now = Date.now) {
  const servers = new Map() // pid -> { kind, chats, heard }
  const windows = new Map() // id -> when it was heard of
  let mark // { window, how, chats, at }

  function tidy() {
    for (const [pid, s] of servers) if (now() - s.heard > GONE) servers.delete(pid)
    for (const [id, heard] of windows) if (now() - heard > GONE) windows.delete(id)
    if (mark && now() - mark.at > HOLDS) mark = undefined
  }
  const chats = () => [...new Set([...servers.values()].flatMap((s) => s.chats))]

  return {
    // kind: "service", the part in the background that a window started. "serve": the person started it. "window": it is part of a window
    server(pid, { kind, chats }) {
      servers.set(pid, { kind, chats, heard: now() })
      tidy()
      return mark?.how
    },
    // Gives back whether this window has to close
    window(id) {
      windows.set(id, now())
      tidy()
      return mark?.how === "close" && mark.window !== id
    },
    left: (id) => void windows.delete(id),
    // how: see above. Undefined: everything goes on as before
    set(window, how) {
      tidy()
      mark = how && { window, how, chats: mark?.chats ?? new Set(chats()), at: now() } // who worked when it began may finish
    },
    how: () => (tidy(), mark?.how),
    // Does this question of a chat have to wait? Without a chat: an order of a workflow or of ComfyUI. The next picture belongs to the work that may finish
    refuses(chat) {
      tidy()
      return Boolean(mark) && !(mark.how === "wait" && (!chat || mark.chats.has(chat)))
    },
    state: () => (tidy(), { windows: windows.size, chats: chats().length, servers: [...servers].map(([pid, { kind }]) => ({ pid, kind })) }),
  }
}
