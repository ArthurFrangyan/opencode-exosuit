// Measures one model on this PC: node tools/measure.mjs qwen3.5:4b
import { measure } from "../src/measure.js"
import { MINE } from "../src/settings.js"

const id = process.argv[2]
if (!id) throw new Error("Which model? For example: node tools/measure.mjs qwen3.5:4b")
const base = process.env.OLLAMA_URL || "http://127.0.0.1:11434"
console.table(await measure(base, id, { tell: console.log }))
console.log(`Saved in ${MINE}\nTo share it: /exosuit, then "Change values" and s`)
