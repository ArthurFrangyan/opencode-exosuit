// Whose turn it is on the graphics card. One program has it at a time, for as many orders as it likes.
// Nobody is interrupted. Who comes later waits, and an order that waits asks again every moment.
//
// A program has these commands:
//   free()   takes its models off the card and comes back when that is done. No error if there was nothing on it
//   busy()   is it still working? Only for a program that may end without telling us
//   single   only one order at a time
//   stays    ms the card stays with it after its last order: a script orders the next picture only when one is saved
const LOST = 10000 // ms: who does not ask for this long is gone
const LOOK = 2000 // ms between two looks if a program still works
const SOON = 300 // ms an answer may take while the card changes hands

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

export function turn(programs, now = Date.now) {
  let has // the program with the card
  let moving // a promise while the card changes hands
  let last = -Infinity // when its last order ended
  let looked = 0
  let idle = 0 // how often in a row it had nothing to do
  const orders = new Map() // order -> when it was heard of
  const waiting = new Map() // order -> { name, heard }, the oldest first

  const resting = () => !orders.size && now() - last >= (programs[has]?.stays ?? 0)
  const end = (order) => {
    waiting.delete(order)
    if (orders.delete(order) && !orders.size) last = now()
  }

  function tidy() {
    for (const [order, w] of waiting) if (now() - w.heard > LOST) waiting.delete(order)
    const look = programs[has]?.busy
    if (!look) for (const [order, heard] of orders) if (now() - heard > LOST) end(order)
    if (!look || !orders.size || !waiting.size || now() - looked < LOOK) return
    looked = now()
    const who = has
    look().catch(() => false).then((busy) => {
      idle = busy ? 0 : idle + 1
      if (idle > 1 && who === has) [...orders.keys()].forEach(end) // it ended without a word
    })
  }

  function move(name) {
    moving = (async () => {
      for (const [other, program] of Object.entries(programs)) if (other !== name) await program.free().catch((error) => console.error(`opencode-exosuit: ${error.message}`)) // going on is better than waiting forever
      has = name
      last = now()
      idle = 0
    })().finally(() => (moving = undefined))
  }

  const full = (name) => programs[name].single && orders.size > 0
  const mayJoin = (name) => has === name && !moving && !full(name) && (![...waiting.values()].some((w) => w.name !== name) || (programs[name].stays && !resting()))

  // True: the order has the card. False: ask again in a moment.
  async function want(name, order) {
    if (!programs[name]) throw new Error(`unknown program ${name}`)
    tidy()
    if (orders.has(order)) return !!orders.set(order, now())
    if (!mayJoin(name)) {
      waiting.set(order, { name, heard: now() })
      if (!moving && (has === undefined || resting()) && [...waiting.values()][0].name === name && has !== name) move(name)
      if (moving) await Promise.race([moving, sleep(SOON)])
      if (!waiting.has(order) || !(mayJoin(name) || (has === name && !moving && !full(name) && [...waiting.values()][0].name === name))) return false // it was taken back, or it is not its turn yet
    }
    waiting.delete(order)
    orders.set(order, now())
    return true
  }

  // How many turns of other programs come before this order, without the one that is running
  function before(order) {
    const list = [...waiting]
    const at = list.findIndex(([o]) => o === order)
    return list.slice(0, Math.max(0, at)).filter(([, w]) => w.name !== list[at][1].name).length
  }

  function reset() {
    orders.clear()
    waiting.clear()
    has = undefined
    last = -Infinity
    idle = 0
  }

  return { want, done: end, before, reset, has: (order) => orders.has(order), state: () => ({ has, moving: !!moving, orders: orders.size, waiting: [...waiting.values()].map((w) => w.name) }) }
}
