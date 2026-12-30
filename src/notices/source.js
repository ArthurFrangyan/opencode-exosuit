// What the cards are about: a full chat comes from llama.cpp, see engines/llama-full.js. The questions that wait come from the controller, see controller/asks.js.
// For trying the cards out, a small program can answer instead: EXOSUIT_MADE_UP is its address. Then nothing is measured and no model runs.
import { randomUUID } from "node:crypto"
import { config } from "../config.js"
import { ask as controller } from "../controller/line.js"
import { choose, look as full } from "../engines/llama-full.js"

const WAIT = 5000 // milliseconds
const window = randomUUID() // two windows can show the same chat
const address = () => process.env.EXOSUIT_MADE_UP

async function ask(what, body) {
  const answer = await fetch(`${address()}/notices/${what}`, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT) })
  if (!answer.ok) throw new Error("This did not work. Try it once more.")
  return answer.json()
}

export const there = () => Boolean(address() || config().llama?.settings || config().parts.controller)
// { room, full, flows }: three lists, see room.js, full.js and controller/flows.js. `grow`: the setting "When full" of each model, { [model]: tokens }
export const look = async (grow) => (address() ? ask("look", { grow }) : { room: (await controller("waits", { window }).catch(() => undefined)) ?? [], full: full(), flows: (await controller("flows").catch(() => undefined)) ?? [] })
// q: one of the list. client: of the window, because OpenCode itself shortens a chat
export async function act(q, what, client) {
  if (address()) return void (await ask("act", { id: q.id, what }))
  if (q.why) return void (await controller("choose", { id: q.id, what })) // a question that waits
  if (q.name) return void (what === "stop" && (await controller("flowStop", { id: q.id }))) // a workflow
  if (what === "now") await client.session.compact({ sessionID: q.chat })
  choose(q.id, what)
}
// May this window open the options of q by itself? Only one of all that show the same chat.
export const take = async (q) => Boolean(address() || !q.why || (await controller("take", { id: q.id, window }).catch(() => undefined))?.yours)
