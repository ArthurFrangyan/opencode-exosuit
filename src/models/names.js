// The names of the models. A model keeps the name its maker gave it, with the packing. Nothing is made up and nothing is thrown away.
// Only "-GGUF" is left out, because every downloaded model has it.
const GGUF = /-GGUF$/i
const HF = /^(hf\.co|huggingface\.co)\//i

// { name, packing, by }: for the three columns of the list.
//   from      the address it was downloaded from, if it has another name in Ollama now
//   packing   what Ollama says about it. The one in the address is more exact: "UD-Q4_K_XL" is only "Q4_0" for Ollama
//   by        for a plain name, which says nothing about it: such a model can also be made here, or be a copy. Without a proof it stays empty
export function written(id, { from = id, packing = "", by = "" } = {}) {
  const path = from.split("/")
  if (path.length === 1) return { name: from, packing, by }
  const [repo, tag] = path.at(-1).split(":")
  if (!HF.test(from)) return { name: path.at(-1), packing, by: path.at(-2) } // at ollama.com the tag is a size, not a packing
  return { name: repo.replace(GGUF, ""), packing: tag && tag !== "latest" ? tag : packing, by: path.at(-2) }
}
// Who stands behind an address: "ollama.com/library/qwen3.5:4b" is from ollama.com itself, "hf.co/somebody/Model-GGUF" from somebody.
export const whose = (address = "") => (/^ollama\.com\/library\//.test(address) ? "ollama.com" : (address.split("/").at(-2) ?? ""))
// The same in one piece, for all places without columns. `own`: the person gave it this name, so nothing is added.
export const joined = ({ name, packing, own }) => [name, !own && packing].filter(Boolean).join(" ")
// Two people can pack the same model. Then the owner stands before the name, as on its page.
export const apart = (list) => list.map((one) => (list.some((o) => o !== one && o.by !== one.by && joined(o) === joined(one)) ? { ...one, name: `${one.by}/${one.name}` } : one))

// A long name takes more lines. It is only parted behind a "-", a "/" or a space, and never cut.
export function parted(name, width) {
  const lines = []
  for (let rest = name; ; ) {
    const room = Math.max(1, width - (lines.length ? 2 : 0))
    const at = rest.length <= room ? 0 : Math.max(...["-", "/", " "].map((sign) => rest.lastIndexOf(sign, room - 1))) + 1 || room
    lines.push(`${lines.length ? "  " : ""}${at ? rest.slice(0, at) : rest}`)
    if (!at) return lines
    rest = rest.slice(at)
  }
}

// The words of a name, without the packing: "hf.co/somebody/gemma-4-E4B-it-qat-GGUF:UD-Q4_K_XL" is gemma, 4, e4b and qat. Nobody sees them,
// but they find a model that is called "Gemma 4" in the search, and they tell which versions belong to the same model.
const PACKING = /(\b(ud|i1)-)?\b(i?q|tq)\d\w*|\b(b?f|fp|mxfp)\d+\b|\b\d+bit\b/gi
const NOISE = ["gguf", "i1", "latest", "it", "instruct", "chat", "cloud"]
export function words(id) {
  const all = id.slice(id.lastIndexOf("/") + 1).toLowerCase().replace(PACKING, "").split(/[-_:\s]+/).filter((w) => w && !NOISE.includes(w))
  const [first, ...rest] = all.length ? all : [id.toLowerCase()]
  return [...new Set([...first.replace(/^([a-z]{2,})(\d[\d.]*)$/, "$1 $2").split(" "), ...rest])] // "gemma4" is "gemma 4"
}
// Was a name in opencode.json written by this package? Earlier it wrote short ones, "Gemma 4 E4B QAT", sometimes without the size. The setup takes them
// away, so the full name can be seen. Any other name was chosen by the person and stays.
export function ours(id, name) {
  const [all, some] = [words(id), words(name)]
  return some.every((w) => all.includes(w)) && all.every((w) => some.includes(w) || /^[\d.]+[bm]$/.test(w))
}
