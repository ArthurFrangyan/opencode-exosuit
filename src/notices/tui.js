// Asks every second whether there is something to say in a chat.
import { config } from "../config.js"
import { nameOf } from "../models/title.js"
import { tell } from "../ui/message.js"
import { cards } from "./card.tsx"
import { full } from "./full.js"
import { progress } from "./progress.js"
import { room } from "./room.js"
import { act, look, take, there } from "./source.js"

const AGAIN = 1000 // milliseconds

export default {
  id: "notices",
  setup(context) {
    if (!there()) return
    const show = cards(context)
    let looks = false
    async function again() {
      if (looks) return
      looks = true
      try {
        const now = await look(config().grow ?? {})
        const does = (q) => (what) => act(q, what, context.client).then(again, (error) => tell(context, error.message, "warning"))
        const cards = (list, card) => list.map((q) => ({ ...card(q, nameOf(q.model), does(q)), take: () => take(q) }))
        const runs = (now.flows ?? []).find((f) => f.state === "works")
        const waits = (q, name, act) => room(q, name, act, runs && { name: runs.name, stop: () => does(runs)("stop") })
        const flows = (now.flows ?? []).map((f) => progress(f, does(f)))
        // Tab belongs to the first one: what waits, then a workflow that does not go on or that esc was pressed for
        show([...cards(now.room, waits), ...flows.filter((f) => f.asks), ...cards(now.full, full), ...flows.filter((f) => !f.asks)])
      } catch {
        show([])
      } finally {
        looks = false
      }
    }
    const clock = setInterval(again, AGAIN)
    return () => clearInterval(clock)
  },
}
