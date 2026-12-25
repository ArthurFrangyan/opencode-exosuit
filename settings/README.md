# Settings

One file is one setting, and its name starts with the person who made it, for example `exosuit-careful-worker.json`.

In OpenCode, `/exosuit` shows them all under **Choose a setting**. Type a model, a card, `6gb` or a name to find one quickly.

Your own is missing? **Change values** in the same menu, then `s`, writes the file for you. [How to share it](../CONTRIBUTING.md)

| In the file | Meaning |
|---|---|
| `name`, `by` | the name of the setting, and who made it |
| `model`, `context` | the model in Ollama, and its context in thousands of tokens |
| `card`, `memory` | the graphics card and its GB |
| `tested` | `a lot`, `a little` or `only speed` |
| `notes` | what it is good for |
| `opencode` | the values for OpenCode, for example the temperature |
| `speed` | optional: measured tokens a second for each context size |
| `results` | optional: what was tried, and what came out |
