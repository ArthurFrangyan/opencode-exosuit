// How fast each model is at each context size. These numbers belong to a graphics card, not to a model,
// so every card has its own file in profiles/. Your own measurement (my-card.json) always comes first.
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { config } from "./config.js"
import { HOME, PACKAGE, readJson } from "./home.js"

export const MINE = path.join(HOME, "my-card.json")

let found
export function card() {
  if (found) return found
  const run = spawnSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { encoding: "utf8", timeout: 5000, windowsHide: true })
  const [name, memory] = (run.stdout ?? "").trim().split("\n")[0].split(", ")
  return (found = name && Number(memory) ? { name, memory: Math.round(Number(memory) / 1024) } : { name: "unknown card", memory: 0 })
}

export function profiles() {
  const folder = path.join(PACKAGE, "profiles")
  const all = readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => ({ id: f.slice(0, -5), ...readJson(path.join(folder, f)) }))
  if (existsSync(MINE)) all.unshift({ id: "my-card", ...readJson(MINE) })
  return all
}

// Which numbers count for a model, and how sure they are.
export function numbers(id) {
  const all = profiles().filter((p) => p.models?.[id])
  const wanted = config().profile
  const here = card()
  const pick = (test, how) => {
    const p = all.find(test)
    return p && { sizes: p.models[id], card: p.card, how }
  }
  if (wanted !== "auto") return pick((p) => p.id === wanted, "chosen")
  return pick((p) => p.id === "my-card", "measured") ?? pick((p) => p.card === here.name && p.memory === here.memory, "same card") ?? pick((p) => here.memory && p.memory === here.memory, "same memory")
}

// The biggest size that still writes almost as fast as the fastest one.
export function recommend(sizes) {
  const fastest = Math.max(...Object.values(sizes).map((s) => s.write))
  return Math.max(...Object.entries(sizes).filter(([, s]) => s.write >= fastest * 0.85).map(([k]) => Number(k)))
}
