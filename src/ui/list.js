// OpenCode's own list, with enter at the lower edge. OpenCode itself does not show this key.
//   does   the word for it
export const listOf = (context, list, does = "Choose") =>
  new Promise((done) => {
    const take = (value) => {
      done(value)
      context.ui.dialog.clear()
    }
    const actions = [{ bind: "return", title: does, onTrigger: take }, ...(list.actions ?? [])]
    // Copied like this, `options` may still be a getter that follows a change.
    context.ui.dialog.select(Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(list), actions: { value: actions, enumerable: true } })).then(done)
  })
