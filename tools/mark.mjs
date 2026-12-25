// Decides if an answer is right. Only the last "Answer:" counts. Without one, the last line has to do.
export function short(text) {
  const plain = text.replace(/[*`$]/g, "").trim()
  return plain.match(/^.*\banswer:\s*\S.*$/gim)?.at(-1).replace(/^.*\banswer:\s*/i, "") ?? plain.split("\n").at(-1)
}

export function right(q, message) {
  const used = message.tool_calls?.[0]?.function.name
  if (q.tool) return q.tool.length ? q.tool.includes(used) : !used
  const said = short(message.content ?? "")
  return new RegExp(q.right, "i").test(said) && !(q.wrong && new RegExp(q.wrong, "i").test(said))
}
