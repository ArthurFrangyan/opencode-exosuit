# Welcome!

Everyone can help here, with any PC, and most of it without programming.

## Try it on your PC

**This helps most right now.** So far it was only used on one PC: Windows 11, an NVIDIA card with 6 GB, 16 GB RAM. We need to know how it goes on others:

| Most wanted | What we want to know |
|---|---|
| AMD, Intel or Apple graphics | is the size of the card recognized, and is "fits on your card" right |
| Linux or Mac | does everything start, and does `/shutdown` end everything |
| 8, 12, 16 GB or more | which model and context work well, and how fast |
| ComfyUI as a desktop app | is it found, and does a job run through |

Install it, use it for a while, then [fill in the short form](../../issues/new/choose) "It runs on my PC, or not". "Everything worked" is a good answer too.

## Share a setting

You found values that work well for you? Somebody with a similar PC will be happy about them. So far this works for models in Ollama:

1. Type `/models`, go to **More ...**, then **Shared settings ...**
2. Choose **+ New setting**. Everything is filled in, change what you like and save it.
3. Go to it in the same list and press `ctrl+e`. You are asked for a name or nickname and how well you tried it. The file is now in your Downloads.
4. [Open the form](../../issues/new/choose) "Share my setting" and paste the text of the file.

It does not have to be perfect, and it is fine if somebody has already shared one for the same model. `ctrl+o` in the same list adds a setting from somebody else.

## Share a workflow

A workflow is a job the AI can start: one folder with a text file and perhaps a script, see [how they work](docs/4-programs.md#workflows-jobs-the-ai-can-start). None comes with the package yet, so a good first one is very welcome. Please say which programs and models it needs, how big they are, and which licence they have. Only ones that others may use for everything, also for their work.

## Other ways to help

- **Something does not work, or is hard to understand?** [Tell us](../../issues/new/choose). A few words are enough.
- **You have an idea?** Say which problem it solves for you. We talk about it first, so nobody builds something for nothing.
- **You like to read?** Look at an open pull request and say what you think. Everybody may do that.
- **A text is complicated?** Make it simpler.
- **You write code?** [The to-do list](TODO.md) has what we need most. For something larger, please ask first.

You are not sure? Just ask. Every question is welcome, and please be kind to each other.

## Changing the code

You need [Node.js](https://nodejs.org) 24 or newer, nothing else. There is nothing to build and nothing to install.

```
git clone https://github.com/ArthurFrangyan/opencode-exosuit
cd opencode-exosuit
npm test          all tests, no model and no graphics card needed
npm run check     the shared files, and if something private is in them
```

To try your copy in OpenCode, put its folder into `opencode.json`. The folder has to keep its name `opencode-exosuit`. Remove the published package first, so it is not there twice:

```json
"plugins": ["D:/code/opencode-exosuit"]
```

| Where | What |
|---|---|
| `src/server.js`, `src/tui.tsx` | where it starts: the part in the background, and the part you see |
| `src/<part>/` | one folder for each part, for example `guards`, `models`, `workflow` |
| `src/engines/` | llama.cpp, Ollama and ComfyUI: starting, ending, who has the card |
| `models/`, `settings/`, `samples/` | facts about models, shared settings, test questions |
| `tests/` | one file for each thing that can go wrong |

What we look at in a pull request:

- **One topic**, and one or two sentences why.
- **A test of the real situation.** For a mistake: a test that fails without your change. Think of what happens to a person: the model is slow, the memory is full, a program ends in the middle.
- **It breaks nothing that was there.** People add and remove this package at any time. Their chats, modes and settings stay as they are, and a file of theirs is copied before it is changed.
- **Nothing is saved, sent or closed that nobody asked for.**
- **Short, simple English** in every text a person sees.

The tests run by themselves on Windows, Linux and Mac. Then a person reads the change. If a check fails and you do not know why, just say so.

What you share here can be used by everyone under the [MIT License](LICENSE). Did you take something from another project? Say from where, and which licence it has. Without a licence we can not use it.

**Thank you for helping!**

---

## For AI agents

You are helping a person with this repository. Ask them when something is unclear, and let them read the result before it is sent. The person sends it, not you.

| Task | Where | Check |
|---|---|---|
| Add a setting | `settings/<person>-<name>.json`, same form as the files there | `npm run check` |
| Say what a model can do | `models/<model>.json`, see [models/README.md](models/README.md) | `npm run check` |
| Compare settings | `npm run try -- <model>`, questions in `samples/` | read the answers, not only the numbers |
| Change a part | `src/`, start at `server.js` and `tui.tsx` | `npm test` |
| Add a test | `tests/`, `saving.test.mjs` is a good example | `npm test` |

- Never invent numbers. Write only what was measured, and say what was not tested.
- Remove names, folders, addresses and keys that belong to the person or their projects.
- Do not add rules to the prompts of the model if the program can do the job.
