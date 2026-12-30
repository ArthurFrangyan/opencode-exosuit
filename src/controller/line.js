// The connection to the controller. The first OpenCode on this PC keeps the list of turns, all others and ComfyUI ask it.
// If it ends, the next one that asks takes over. Orders that wait ask again anyway, so nothing has to be handed over.
import { randomUUID } from "node:crypto"
import { rmSync } from "node:fs"
import http from "node:http"
import path from "node:path"
import { HOME, readJson, writeJson } from "../home.js"

const FILE = path.join(HOME, "card.json") // { port, key, home }. Windows blocks some ports, so a free one is taken each time

const answerTo = (request) =>
  new Promise((done, fail) => {
    let text = ""
    request.on("data", (part) => (text += part)).on("error", fail).on("end", () => done(JSON.parse(text || "{}")))
  })

const saved = () => {
  try {
    const card = readJson(FILE, undefined)
    if (!card.home || path.relative(card.home, HOME) === "") return card // otherwise somebody copied the whole folder, and it belongs to the OpenCode of the first one
  } catch {} // no file, or a broken one
}

// Asks the OpenCode that keeps the list. Undefined if nobody is there.
export async function ask(what, body = {}) {
  const there = saved()
  if (!there) return
  const answer = await fetch(`http://127.0.0.1:${there.port}/card/${what}`, { method: "POST", headers: { "x-exosuit": there.key }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) }).catch((error) => {
    if (error.name === "TimeoutError") throw error // it is there, but busy
  })
  if (answer?.status === 400) throw new Error((await answer.json()).error)
  return answer?.ok ? answer.json() : undefined
}

// `actions`: what can be asked, { name: (body) => answer }.
export function line(actions) {
  let mine // { server, port, key } while this OpenCode keeps the list

  async function serve() {
    const key = randomUUID() // so that no web page in the browser can ask
    const server = http.createServer(async (request, answer) => {
      try {
        const what = request.url.replace("/card/", "")
        if (request.method !== "POST" || request.headers["x-exosuit"] !== key || !Object.hasOwn(actions, what)) return void answer.writeHead(403).end()
        answer.end(JSON.stringify((await actions[what](await answerTo(request))) ?? {}))
      } catch (error) {
        answer.writeHead(400).end(JSON.stringify({ error: error.message }))
      }
    })
    // Windows chooses a free port. Node's `fetch` refuses a few of them, for example 5060 for phone calls. So it is tried once.
    for (let left = 20; left; left--) {
      await new Promise((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done))
      if (await fetch(`http://127.0.0.1:${server.address().port}/`).then(() => true, () => false)) break
      await new Promise((done) => server.close(done))
    }
    server.unref()
    mine = { server, port: server.address().port, key }
    writeJson(FILE, { port: mine.port, key, home: path.resolve(HOME) })
  }

  async function start() {
    if (mine || (await ask("state").catch(() => true))) return
    await serve()
    await new Promise((done) => setTimeout(done, 100))
    if (saved()?.key !== mine?.key) stop() // two started at the same moment: the one in the file stays
  }

  function stop() {
    if (!mine) return
    if (saved()?.key === mine.key) rmSync(FILE, { force: true })
    mine.server.closeAllConnections()
    mine.server.close()
    mine = undefined
  }

  const call = async (what, body = {}) => (mine ? actions[what](body) : ask(what, body))
  return {
    start,
    stop,
    call,
    mine: () => !!mine,
    // `about`: what it is, only for a question somebody can see waiting, see asks.js
    async want(program, order, about) {
      const said = await call("want", { program, order, about }).catch((error) => {
        if (mine) throw error
        return { yours: false }
      })
      if (said) return said.yours
      await start()
      return false
    },
    done: async (order) => void (await call("done", { order }).catch(() => {})),
  }
}
