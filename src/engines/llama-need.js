// How much memory a model will need, before it is loaded. llama.cpp decides at every start how much of the model goes on the graphics card, the rest goes into RAM.
// So we start it with the settings of this model, read what it has decided, and end it before it loads anything. That takes 1 to 4 seconds.
// Its small program llama-fit-params is no way: it leaves out the part for pictures (1.1 GB for Qwen 3.5 9B), then too much seems to fit on the card.
import { spawn } from "node:child_process"
import net from "node:net"

const MB = 1024 ** 2
export const ITSELF = 600 * MB // the RAM llama.cpp takes besides the model: 480, 572 and 582 MB measured in three cases
const LONGEST = 20000 // ms
// The settings that change the size, with all their names
const COUNT = /^(c|ctx-size|fa|flash-attn|ctk|cache-type-k|ctv|cache-type-v|np|parallel|b|batch-size|ub|ubatch-size|fitt|fit-target|ngl|gpu-layers|n-gpu-layers|ncmoe|n-cpu-moe|mm|mmproj|image-min-tokens|image-max-tokens)$/

// What llama.cpp keeps free on the card
export const reserve = (own) => Number(own["fit-target"] ?? own.fitt ?? 1024) * MB

const freePort = () =>
  new Promise((done, failed) => {
    const s = net.createServer().once("error", failed).listen(0, "127.0.0.1", () => {
      const { port } = s.address()
      s.close(() => done(port))
    })
  })

// Everything it says until it has decided. Empty if it does not start or takes too long.
async function decision({ program, env, options }) {
  const [command, ...first] = [program].flat()
  const child = spawn(command, [...first, ...options, "--host", "127.0.0.1", "--port", String(await freePort()), "--no-webui", "--offline", "--verbosity", "5"], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true })
  let said = ""
  let late
  await new Promise((done) => {
    const hear = (data) => /successfully fit params|failed to fit params/.test((said += data)) && done()
    child.stdout.on("data", hear)
    child.stderr.on("data", hear)
    child.on("error", done).on("exit", done)
    late = setTimeout(done, LONGEST)
  })
  clearTimeout(late)
  child.kill()
  return said
}

// The first table is for a model that is completely on the card. If that does not fit, more tables follow, one for each try, and at the end how much was used in the one it takes.
export function read(said, margin) {
  const tries = []
  let host
  for (const line of said.split("\n")) {
    const [, model, context, work] = /\| +- Host +\| +\d+ = +(\d+) \+ +(\d+) \+ +(\d+)/.exec(line) ?? []
    if (model) host = { model: Number(model), rest: Number(context) + Number(work) }
    const card = Number(/n_layer=.* mem= *(\d+) MiB/.exec(line)?.[1] ?? /projected to use (\d+) MiB/.exec(line)?.[1])
    if (card && host) tries.push({ card, host })
  }
  const taken = Number(/layers.*?, +(\d+) MiB used/.exec(said)?.[1])
  const free = Number(/vs\. (\d+) MiB of free device memory/.exec(said)?.[1])
  const chosen = /need to (?:reduce|use)/.test(said) ? tries.findLast((t) => t.card === taken) : tries[0]
  const target = Number(/will leave \d+ >= (\d+)|memory target of (\d+)/.exec(said)?.slice(1).find(Boolean) ?? margin)
  return chosen && { host: chosen.host, card: chosen.card + target - margin, free } // what it keeps free on the card above our margin is for the pictures
}

// own: the lines of this model in the settings file. Gives { ram, vram, all, free } in bytes, or undefined if llama.cpp says something we do not know.
//   ram, vram what goes into RAM and what goes on the card
//   all       both, always with the whole model
//   free      what was free on the card
//   mapping   the model's part is read from its file then, and Windows may take that RAM back, so it does not count
export async function need({ program, env, model, own, mapping }) {
  const options = Object.entries(own).filter(([name]) => COUNT.test(name)).flatMap(([name, value]) => [`${/-|.{5}/.test(name) ? "--" : "-"}${name}`, value])
  const said = await decision({ program, env, options: ["-m", model, ...options] }).catch(() => "")
  const { host, card, free } = read(said, reserve(own) / MB) ?? {}
  return host && { ram: ((mapping ? 0 : host.model) + host.rest) * MB + ITSELF, vram: card * MB, all: (host.model + host.rest + card) * MB + ITSELF, free: free * MB }
}
