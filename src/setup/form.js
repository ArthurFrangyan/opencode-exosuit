// Questions with a check of the answer.

// Asks until the answer is good. `check` gives the answer back, or { again: why, value: a better suggestion }.
// A question with `empty` may be skipped with Enter, then that is the answer.
export async function ask(context, question, check) {
  let next = question
  while (true) {
    const text = (await context.ui.dialog.prompt(next))?.trim()
    if (text === "" && question.empty !== undefined) return question.empty
    if (!text) return
    const answer = check(text)
    if (answer?.again === undefined) return answer
    next = { ...question, title: answer.again, value: answer.value ?? text }
  }
}

// The form of a name inside a file name or a variant: small letters and "-". Nobody has to know this rule.
export const short = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")

export const newName = (exists) => (text) => {
  if (!short(text)) return { again: "Please use letters or numbers" }
  if (!exists(text)) return text
  let n = 2
  while (exists(`${text} ${n}`)) n++
  return { again: `"${text}" already exists. Another name?`, value: `${text} ${n}` }
}

export const numberFrom = (least, most) => (text) => {
  const n = Number(text.replace(",", "."))
  return n >= least && n <= most ? n : { again: `Please a number from ${least} to ${most}` }
}
