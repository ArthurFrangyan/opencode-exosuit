# 1. From zero to running

This is the way with Ollama. For llama.cpp see [part 4](4-programs.md#llamacpp-instead-of-ollama).

What we did on an empty Windows PC with a 6 GB card, and which problem each step solved. `install.ps1` does steps 1 to 5 for you.

| Step | What | Why |
|---|---|---|
| 1 | **Choose the drive for the models first** | Models are big: four small ones already took 13.6 GB. Our `C:` had about 44 GB left. Set `OLLAMA_MODELS` **before** the first download, otherwise everything lands on `C:` |
| 2 | **Install a new Ollama** | Our old version (0.12.2) refused newer models with error 412. Version 0.40.25 worked |
| 3 | **Tune Ollama** | `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0`: the context needs less memory, so more of it fits on the card |
| 4 | **Choose a model that fits** | Look at three things: size on the card, licence, and whether it can use tools |
| 5 | **Install OpenCode** | Version 2.6.7 here |
| 6 | **A launcher, if you want everything on one drive** | [extras/opencode-local.cmd](../extras/opencode-local.cmd) keeps OpenCode, its data and Ollama's models in one folder, starts Ollama when needed and works from every project folder |

## Models we chose

| Model | Size | Licence | On a 6 GB card |
|---|---|---|---|
| `qwen3.5:4b` | 3.3 GB | Apache-2.0 | fits completely, our main model |
| `gemma4:e4b` | 6.6 GB | Apache-2.0 | does not fit completely, but works |
| `phi4-mini` | 2.5 GB | MIT | fast, but weak with files |

## The first settings, and what went wrong

The first `opencode.json` only named the models and gave each 16k context. It ran, but:

- **About 7,800 tokens were gone before we typed anything**: OpenCode's instructions and the descriptions of all its tools.
- **Chats were shortened all the time**: OpenCode keeps a reserve free for its summary. With 16k context the reserve was as big as the whole context.

That is why part 2 exists: [Tuning the model](2-tuning.md)
