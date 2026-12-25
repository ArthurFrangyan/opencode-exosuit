# 2. Tuning the model

All numbers: Qwen 3.5 4B on an RTX 2060 with 6 GB ([how sure are they?](#about-the-numbers)). **Speeds belong to the card, so yours will be different.** `/exosuit` measures them.

## What helped

| Setting | Compared with | Our choice | Result |
|---|---|---|---|
| Context | 16k | **32k** | the same speed, and it still fits on the card |
| Tokens used before the first message | about 7,800 | **about 2,800** | tools that a small model does not need are off |
| Reserve for shortening | OpenCode's default | **6,000** | chats are shortened much later |
| Temperature | 0.7 | **0.2** | 27 instead of 23 of 32 answers correct |
| Thinking | on, without a limit | **off** | 31 of 36 instead of 3 of 18 hard questions right |

### Context size and speed

| Context | Memory | Writes |
|---|---|---|
| 16k | 3.1 GB | 54 tokens a second |
| **32k** | **3.5 GB** | **54 tokens a second** |
| 48k | 4.5 GB, does not fit any more | 28 tokens a second |
| 64k | 5.0 GB, does not fit any more | 20 tokens a second |

Smaller is not faster. Bigger is only slower from the moment it no longer fits.

### Thinking

Thinking makes the model better, **if somebody stops it**. Without a limit it checks the same result again and again and never answers. "Stopped" means: it gets its own thoughts back and has to answer now.

| | 12 hard questions, short text | 10 questions, 18,000 tokens of text |
|---|---|---|
| no thinking | 31 of 36 | 6 of 20 |
| stopped after 500 tokens | 7 of 18 | 3 of 10 |
| stopped after 1,000 | 14 of 18 | 4 of 10 |
| **stopped after 2,000** | **18 of 18** | **6 of 10** |
| no limit | 3 of 18 | 3 of 10 |

The limit is not in the plugins yet, it is still being tested. Until then the `thinking` variant has no limit.

### Asking about documents

16 documents, 48 facts to find:

| | Right |
|---|---|
| everything in one long chat | 0 of 48, the task got lost |
| **one short separate question per document** | **48 of 48** |

And if a fact was **not** in the document, the model said so 16 of 16 times in a separate question, but only 2 of 16 times inside a long chat. There it made something up.

## What did not help

| Tried | What happened |
|---|---|
| More rules in the instructions | no measured gain, the model only thinks longer |
| A planner model with a worker model | wrong tool names, wrong folders |
| Summaries written by the model when a chat gets long | they contained invented results |
| Cutting long tasks into 3,000-letter parts | 22 of 30 tasks found, 30 of 30 with 12,000 letters and line numbers |
| Letting the model choose the important sentences | it kept only half of the needed ones |
| A second search with the first results | 1 new fact out of 83 |
| A higher temperature (0.6) for thinking | 2 of 10 right like with 0.2, but 4 instead of 2 questions without an answer |

## About the numbers

Small tests, often 10 to 48 questions, on one PC. One right answer more or less can be chance. They were made on 24 and 25 December 2026. If you get other results, please [tell us](../CONTRIBUTING.md).

Tip: plug the laptop in before you measure. On battery our card was 3 to 4 times slower.
