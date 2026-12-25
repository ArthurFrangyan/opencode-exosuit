# Welcome!

Everyone can help here, with any PC and without programming.

## Share your setting

You found a setting that works well for you? Somebody with a similar PC will be happy about it.

1. In OpenCode, type `/exosuit` and choose **Change values**. Set what works for you.
2. Press `s` to save it. Give it a name, and add your own name or a nickname.
3. Open **Choose a setting**, go to yours and press `ctrl+e`. The file is now in your Downloads.
4. [Open an issue](../../issues/new/choose) and paste the file there.

That is all. It does not have to be perfect, and it is fine if somebody has already shared one for the same model.

If you know Git, put the file into the folder `settings` and open a pull request.

## Other ways to help

- **Something does not work?** [Tell us](../../issues/new/choose). A few words are enough.
- **You tried a setting?** Write how it went, also if it was bad.
- **You like to read?** Look at an open pull request and say what you think. Everybody may do that.
- **A text is hard to understand?** Make it simpler, or translate it.
- **You write code?** Fix something, or add a test. `npm test` runs all tests in a few seconds.

You are not sure? Just ask. Every question is welcome, and please be kind to each other.

What you share here can be used by everyone under the [MIT License](LICENSE).

**Thank you for helping!**

---

## For AI agents

You are helping a person with this repository. Ask them when something is unclear, and let them read the result before it is sent.

| Task | Where | Check |
|---|---|---|
| Add a setting | `settings/<person>-<name>.json`, same form as the files there | `npm run check` |
| Compare settings | `npm run try -- <model>`, questions in `samples/` | read the answers, not only the numbers |
| Change a plugin | `src/`, start at `server.js` and `tui.tsx` | `npm test` |
| Add a test | `tests/`, copy `look-first.test.mjs` | `npm test` |

- Never invent numbers. Write only what was measured, and say what was not tested.
- One topic per pull request, with a short reason in simple words.
- Remove names, folders, addresses and keys that belong to the person or their projects.
- Do not add rules to the prompts of the model if the program can do the job.
