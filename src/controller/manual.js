// Manual escape-hatch actions for /exosuit -> Programs: unload VRAM, start/stop ComfyUI, or clear a stuck GPU turn lock.
import { config } from "../config.js"
import { comfyui } from "../engines/comfyui.js"
import { engines } from "../engines/index.js"
import { ask } from "./line.js"

const all = { ...engines, comfyui }

export async function unloadProgram(id) {
  if (!Object.hasOwn(all, id)) throw new Error("Unknown program.")
  if (config().parts.controller) {
    const done = await ask("freeOne", { id }).catch((error) => {
      if (error.name === "TimeoutError") throw error
    })
    if (done) return done
  }
  await all[id].free()
  return { ok: true }
}

export async function controlComfy(action) {
  if (config().parts.controller) {
    const done = await ask("comfyManual", { action }).catch((error) => {
      if (error.name === "TimeoutError") throw error
    })
    if (done) return done
  }
  if (action === "start") {
    await comfyui.start()
    return { open: comfyui.open(), starting: !comfyui.open() }
  }
  if (action === "stop") {
    comfyui.leave = true
    return await comfyui.close({ manual: true })
  }
  throw new Error("Unknown action.")
}

export async function clearTurn() {
  const done = await ask("resetTurn")
  if (!done) throw new Error("The controller is not running right now.")
  return done
}
