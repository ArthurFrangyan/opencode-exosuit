// OpenCode calls a model without a chosen variant "Default", and then nobody sees which values are in use.
// Here every local model gets its variants with their names, the default first. This is only done in memory: without this package it is gone.
import { LOCAL } from "../setup/place.js"
import { models } from "../setup/settings.js"
import { named, renew } from "../setup/variants.js"

export default {
  id: "variants",
  async setup(ctx) {
    try {
      renew()
    } catch {} // the settings can not be read or written now. Then the old names stay for this time
    await ctx.model.transform((editor) => {
      for (const at of LOCAL)
        for (const id of models(at)) {
          if (!editor.get(at, id)) continue
          const { base, list } = structuredClone(named(id))
          editor.update(at, id, (m) => Object.assign(m, { settings: { ...m.settings, ...base.settings }, body: { ...m.body, ...base.body }, variants: list }))
        }
    })
  },
}
