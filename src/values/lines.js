// The lines of the slider screen for one model.
import { best, facts, why } from "../context-size/sizes.js"
import { levelName } from "../ollama.js"
import { contextSteps, feel, LEAST, readContext, readTemperature, temperatureSteps, withDot } from "./scale.js"

export const LONGEST = "The most this model was made for."

// `suggested`: { value, why } from cards/suggest.js. Without it only what was measured counts.
export function contextLine(model, { most }, suggested) {
  const steps = contextSteps(most)
  const advice = suggested?.value ?? Math.min(best(model), steps.at(-1))
  return {
    key: "context",
    name: "Context",
    steps,
    ends: [`${steps[0]}k`, most ? `${steps.at(-1)}k` : "?"],
    best: advice,
    show: (k) => `${k}k${k === advice ? " ✓" : ""}`,
    read: (text) => readContext(text, most),
    notes: (k) => (steps.at(-1) < LEAST ? [`This model can only keep ${steps.at(-1)}k in mind. OpenCode needs almost 10k for itself, so please take another model.`] : [...facts(model, k), ...(k === most ? [LONGEST] : most ? [] : ["How much this model was made for is not known, Ollama does not tell."]), `✓ ${advice}k: ${suggested?.why ?? why(model)}`]),
  }
}

export const temperatureLine = (own, advice) => ({
  key: "temperature",
  name: "Temperature",
  steps: temperatureSteps(),
  ends: ["0", "2"],
  best: advice,
  show: (t) => (t === undefined ? `own${own === undefined ? "" : ` (${own})`}` : `${t}${t === advice ? " ✓" : ""}`),
  read: readTemperature,
  tidy: withDot,
  notes: (t) => [feel(t, advice), "Only a starting point. Every model reacts a little differently, so try it."],
})

// Only the levels the model has. Without any the line is not there.
export const thinkingLine = (levels) => {
  const names = levels.map((l) => l.value)
  return {
    key: "thinking",
    name: "Thinking",
    steps: names,
    ends: [levels[0].title, levels.at(-1).title],
    show: (value) => levelName(levels, value),
    notes: (value) => [value === "none" ? "Answers right away" : "Thinks first: better with hard questions, but slower. Sometimes it does not find an end"],
  }
}
