// The normal memory of the PC (RAM). An open ComfyUI keeps its models there, also when it has nothing to do.
// It may stay open while there is enough. If memory gets short, it is emptied first, and closed if that was not enough.
import os from "node:os"

const GB = 1024 ** 3
const ALONE = 60000 // ms without an open window and without a working chat, then OpenCode counts as closed

// `settings()` gives { after, keep }. after: "automatic", "open" (never close it) or minutes after the last job. keep: GB that stay free.
export function memory(comfyui, settings, free = os.freemem, now = Date.now) {
  let low = 0 // how often in a row there was too little
  let sign = now()
  return {
    sign: () => void (sign = now()),
    // Called every few seconds. `soon`: the text model is loaded in a moment, then one look is enough. `short`: a question waits because memory is missing for its model.
    async look(soon, short) {
      comfyui.leave = false
      if (!comfyui.open() || comfyui.needed() || (await comfyui.busy().catch(() => true))) return void (low = 0)
      const { after, keep } = settings()
      const ours = comfyui.started && after !== "open"
      if (ours && (now() - sign > ALONE || (typeof after === "number" && now() - comfyui.ended >= after * 60000))) return void (comfyui.leave = true)
      if (free() >= keep * GB && !short) return void (low = 0)
      if (++low < 2 && !soon && !short) return // it may be short for a second only
      if (comfyui.full) await comfyui.free()
      else comfyui.leave = ours
    },
  }
}
