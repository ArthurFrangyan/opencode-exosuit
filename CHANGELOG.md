# Changelog

## 0.2.0

The first version is only a few days old, but it is another program now. It began as a set of memory and permission plugins for one model in Ollama. Now it looks after everything a local AI needs on one graphics card.

**New**

- **Pictures and other jobs from the chat.** The text model and ComfyUI take turns on the card. Who comes later waits, nobody is interrupted, and the chat shows how far a job is
- **Workflows:** a folder with one text file is a job the AI can start, and each one can be switched on or off in `/exosuit`. Connected ComfyUI also opens by itself when the AI uses it directly from `shell`
- **llama.cpp** runs the models, started by the first question and ended with OpenCode. Ollama still works, also side by side
- **`/models` is one window for everything about a model:** what it can do, its memory for each context, its variants, its guards. Changes are tried first and saved with ctrl+s
- **Four modes on Shift+Tab:** Manual, Accept-Edits, Auto and Plan. Auto checks each command first
- **Four variants with the same names for every model:** direct, thoughtful, creative, exploratory, with the values their makers recommend
- **Guards** against the same step again and again, text that repeats itself, and thinking without an end
- **File check:** the model hears where its change landed, and if it broke the file
- `/exosuit` is a start page, `/history` looks into earlier chats, `/shutdown` ends everything

**Different from 0.1**

- `/permissions` is gone, the modes do its work
- Variants have new names. Yours stay as they are, and your settings are copied before
- New installations keep our files beside the chats of OpenCode, no longer in `~/.opencode-exosuit`. If you have that folder, it is still used

**Not there yet**

- llama.cpp has to be set up by hand, and no workflow comes with the package
- It was only used on one PC: Windows 11, NVIDIA with 6 GB. [Help us with others](CONTRIBUTING.md#try-it-on-your-pc)

## 0.1.0

25 December 2026, the first upload: session notes, search before answering, context size, shared settings, the switch for online services.
