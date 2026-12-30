# To do

What is missing, the most important first. What is done stands in the [changelog](CHANGELOG.md).

**You want to take one?** Say so in an [issue](../../issues), then nobody does it twice.

## Where help is most welcome

| | What | You need |
|---|---|---|
| 1 | **Try it on another PC**: AMD, Intel, Apple, Linux, Mac, more than 6 GB. [What we want to know](CONTRIBUTING.md#try-it-on-your-pc) | such a PC |
| 2 | **A workflow for pictures** that everybody may use, with a small model and a free licence | ComfyUI |
| 3 | **ComfyUI's desktop apps**: they are found, but nobody has run a job with one | the app |
| 4 | **Pictures as input**: ask each model about a few pictures, and write into [models/](models) what came out | a model that can see |
| 5 | **File check for more languages**, for example Python. JSON, JavaScript and TypeScript are there | JavaScript |
| 6 | **Test questions that are harder**: things that stand in several places of a long text, see [samples/](samples) | patience |
| 7 | **Facts about more models**, each with its source, see [models/](models/README.md) | a browser |

## What we work on

- llama.cpp for new people: installing it and the first model from `/exosuit`, without writing a file by hand
- **+ Add a model** and shared settings for llama.cpp too. So far both are only for Ollama
- Measuring the numbers in [Tuning](docs/2-tuning.md) again, all under the same conditions
- "Remove" in `/exosuit`, which brings your old settings back

## Later

- Helpers: a second, short question to the same model, without more memory on the card
- Search by meaning for long texts. Now it finds words
- MCP servers on or off for a single model, as it is for skills
- Online models for single chats: each chat says where it may be sent, with the terms of the service beside it
- A line for exosuit in OpenCode's own `/settings`. Packages can not do that yet (OpenCode issue 19919)
