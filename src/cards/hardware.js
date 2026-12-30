// The graphics cards that are not from NVIDIA, and where Ollama runs. Everything is only read, nothing is asked on the internet.
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const GIB = 1024 ** 3
const LEAST = 2 // GB. Graphics inside a processor report less, and no model runs on that

// Windows keeps the real size in its registry. The list also has cards that were taken out long ago, so the person can still correct it.
const CARDS = String.raw`HKLM\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}`
const entries = (text, name) => Object.fromEntries([...text.matchAll(new RegExp(String.raw`\\(\d{4})\r?\n\s+${name}\s+REG_\w+\s+(.+?)\r?\n`, "g"))].map(([, id, value]) => [id, value.trim()]))
export function fromRegistry(sizes, names) {
  const called = entries(names, "DriverDesc")
  const all = Object.entries(entries(sizes, String.raw`HardwareInformation\.qwMemorySize`)).map(([id, size]) => ({ name: called[id] ?? "unknown card", memory: Math.round(Number(size) / GIB) }))
  return all.filter((c) => c.memory >= LEAST).sort((a, b) => b.memory - a.memory)[0]
}
function windows() {
  const ask = (name) => spawnSync("reg", ["query", CARDS, "/s", "/v", name], { encoding: "utf8", timeout: 3000, windowsHide: true }).stdout ?? ""
  return fromRegistry(ask("HardwareInformation.qwMemorySize"), ask("DriverDesc"))
}

// Linux says it for AMD cards.
export function fromFolders(folder = "/sys/class/drm") {
  if (!existsSync(folder)) return
  const all = readdirSync(folder).filter((name) => /^card\d+$/.test(name)).flatMap((name) => {
    try {
      return [{ name: "AMD graphics card", memory: Math.round(Number(readFileSync(path.join(folder, name, "device", "mem_info_vram_total"), "utf8")) / GIB) }]
    } catch {
      return []
    }
  })
  return all.filter((c) => c.memory >= LEAST).sort((a, b) => b.memory - a.memory)[0]
}

// A Mac with an own processor of Apple has one memory for everything, and lets the graphics part use two thirds of it, or three quarters of a big one.
export const fromApple = (chip, total) => ({ name: `${chip}, ${Math.round(total / GIB)} GB for everything`, memory: Math.floor((total / GIB) * (total > 36 * GIB ? 3 / 4 : 2 / 3)), shared: true })

export function otherCard() {
  try {
    if (process.platform === "win32") return windows()
    if (process.platform === "linux") return fromFolders()
    if (process.platform === "darwin" && process.arch === "arm64") return fromApple(os.cpus()[0]?.model ?? "Mac", os.totalmem())
  } catch {} // then the person can say it
}

// Ollama may run on another PC. Then the card in this one says nothing.
export function elsewhere(address) {
  try {
    return !["127.0.0.1", "localhost", "[::1]", "0.0.0.0", os.hostname().toLowerCase()].includes(new URL(address).hostname.toLowerCase())
  } catch {
    return false
  }
}
