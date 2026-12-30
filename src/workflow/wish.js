// Asked for a story, a small model sometimes calls a workflow for pictures instead, and more rules in the tool's text did not stop it.
// So the first time it calls a workflow for a message, it gets one short question of its own: only the user's words and what the workflow does, no chat and no tools.
// Qwen 3.5 4B never said no to a real wish there (84 of 84), but to other wishes only every second time. So it is asked up to three times, and the first no counts:
// 1 of 25 stories came through, but "now write a story about it" 4 of 5 times. A question with examples stopped every story, but also every second wish. With yes or no as the answers it said yes to everything.
// What it lets through is still seen by the user, who is asked before a workflow starts. In Auto only if the workflow is new or was changed.
const BEFORE = 2 // earlier messages, for "the same again, but at night"
const LONG = 600 // letters. In a longer message this can be one wish of many, then nothing is asked
const SHOWN = 200 // letters of an earlier message
const TIMES = 3

const line = (text) => text.replace(/\s+/g, " ").trim()

export const question = (about, said) => `${said.slice(-1 - BEFORE, -1).map((text) => `Before, the user wrote: "${line(text).slice(0, SHOWN)}"\n`).join("")}The user wrote: "${line(said.at(-1))}"

What does the user want to get?
A: what this job makes: ${about}
B: a text, code, an answer or something else
Answer only A or B.`

// `said`: the user's messages, the newest one last. Only a clear B is a no: a wish that is not granted would be worse.
export async function wanted(about, said, ask) {
  if (!about || !said.at(-1)?.trim() || said.at(-1).length > LONG) return true
  for (let i = 0; i < TIMES; i++) if (/^\W*B\b/.test(await ask(question(about, said)).catch(() => ""))) return false
  return true
}

// These words count: after "Not started: ... Do that now yourself" it called the same job again up to seven times and wrote no story. After these it wrote one, 10 of 10 times
export const refusal = (said) => `Wrong tool: the user does not want this job. The user wrote: "${line(said.at(-1))}"\n\nAnswer that now in your own words. Never call \`workflow\` for it.`
