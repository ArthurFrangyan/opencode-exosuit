// A small form made of OpenCode's own menus: every line is filled in already if possible, enter changes a line.
//   fields   [{ key, title, show(values), ask(values), hidden(values) }]. show gives undefined if a needed value is missing
export async function form(context, title, values, fields) {
  let current
  while (true) {
    const lines = fields.filter((f) => !f.hidden?.(values))
    const options = lines.map((f) => ({ title: `${f.title}: ${f.show(values) ?? "(needed)"}`, value: f.key }))
    const picked = await context.ui.dialog.select({ title, placeholder: "Enter changes a line", current, options: [...options, { title: "Save", value: "save" }] })
    if (!picked) return
    // "Save" with something missing asks for it right away, instead of complaining
    const field = lines.find((f) => (picked === "save" ? f.show(values) === undefined : f.key === picked))
    if (!field) return values
    const answer = await field.ask(values)
    if (answer !== undefined) values[field.key] = answer
    current = picked === "save" || answer === undefined ? picked : (lines[lines.indexOf(field) + 1]?.key ?? "save")
  }
}

// Asks until the answer is good. `check` gives the answer back, or { again: why, value: a better suggestion }.
export async function ask(context, question, check) {
  let next = question
  while (true) {
    const text = (await context.ui.dialog.prompt(next))?.trim()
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
