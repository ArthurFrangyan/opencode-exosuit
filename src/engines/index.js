// The programs that run text models on this PC. For the controller each is a program of its own, so two of them never share the graphics card.
// Each has these commands:
//   mine(url)   does this address belong to it?
//   loaded()    its models on the graphics card
//   free()      takes them off the card and comes back when that is done. An answer in progress is finished first
//   ready()     if it has to be started: starts it and comes back when it takes questions. Its error is what the user gets to read
//   learn()     if it keeps how fast it was: an answer has just ended
//   setup(ctx, { provider, working })   if it has something to do in OpenCode itself, after the controller. Gives back { event(event), end() }
import { llama } from "./llama.js"
import { ollama } from "./ollama.js"

export const engines = { ollama, llama }
export const engineAt = (url) => Object.keys(engines).find((name) => engines[name].mine(url))
