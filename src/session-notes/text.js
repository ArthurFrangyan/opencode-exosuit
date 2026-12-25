// Cuts long texts into parts, always word for word: the parts joined together are exactly the original text.

function headings(text) {
  const found = []
  let at = 0
  let code = false
  text.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) code = !code
    else if (!code && /^#{1,6} +\S/.test(line)) found.push({ at, line: i + 1, level: line.match(/^#+/)[0].length, title: line.trim() })
    at += line.length + 1
  })
  return found
}

// Cuts at headings. A part that is still too long is cut at an empty line, small neighbours stay together.
export function split(text, size) {
  const edges = [...new Set([0, ...headings(text).map((h) => h.at), text.length])]
  const pieces = []
  for (let i = 0; i < edges.length - 1; i++) {
    let rest = text.slice(edges[i], edges[i + 1])
    while (rest.length > size * 2) {
      const cut = [rest.lastIndexOf("\n\n", size), rest.lastIndexOf("\n\r\n", size), rest.lastIndexOf("\n", size)].find((n) => n > 0) ?? size
      pieces.push(rest.slice(0, cut + 1))
      rest = rest.slice(cut + 1)
    }
    pieces.push(rest)
  }
  const parts = []
  for (const piece of pieces) {
    if (parts.length && parts.at(-1).length + piece.length <= size) parts[parts.length - 1] += piece
    else parts.push(piece)
  }
  return parts
}

export const title = (part) => (part.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 80)

// The table of contents of a document, with the numbers the `read` tool needs. Undefined when there are too few headings.
export function contents(text) {
  let found = headings(text).filter((h) => h.level <= 3)
  if (found.length > 40) found = found.filter((h) => h.level <= 2)
  if (found.length < 3) return
  if (found[0].line > 1) found.unshift({ line: 1, title: "(beginning)" })
  const end = text.split("\n").length + 1
  return found.map((h, i) => `offset ${h.line}, limit ${(found[i + 1]?.line ?? end) - h.line}: ${h.title}`)
}
