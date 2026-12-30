// What OpenCode knows about modes and skills. Its lists come a moment after the start, so they are asked for first.
import { title } from "../modes/list.js"

export const modesOf = ({ data }) => (data.location.agent.list() ?? []).filter((a) => a.mode !== "subagent" && !a.hidden).map((a) => ({ title: title(a.id), permissions: a.permissions }))

export async function skillsOf({ data }) {
  await data.location.skill.sync().catch(() => {})
  return data.location.skill.list() ?? []
}
