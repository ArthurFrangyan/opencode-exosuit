// Tells the controller that a window is open. OpenCode itself goes on without a window, so it cannot know that.
// The answer says if this window has to close, because everything is ended in another one, see src/shutdown.
import { randomUUID } from "node:crypto"
import { ask } from "./line.js"

const AGAIN = 2000 // ms
export const window = randomUUID()

let beat
export default {
  setup(context) {
    const tell = async () => {
      if (!(await ask("window", { id: window }).catch(() => undefined))?.close) return
      await ask("window", { id: window, left: true }).catch(() => {})
      context.keymap.dispatch("app.exit") // a window that asks something only closes that at first. Then the next word closes the rest
    }
    clearInterval(beat)
    beat = setInterval(tell, AGAIN)
    void tell()
  },
}
