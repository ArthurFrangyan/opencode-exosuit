# Test samples

The same questions for everyone, so results can be compared. All texts are made up, so no model can know them already.

| File | What it shows |
|---|---|
| `facts.json` | finds facts in a text, and admits when something is not there |
| `facts-long.json` | the same with a long text around it |
| `tools.json` | chooses the right tool, or none |
| `puzzles.json` | thinks correctly |

```
node tools/try-model.mjs qwen3.5:4b
node tools/try-model.mjs qwen3.5:4b --samples facts,tools --temperature 0.7 --times 3
```

**Please read the answers too.** The marking looks for words and can be wrong. All answers are saved, and the program tells you where.

## Add your own

Copy a file and change the questions. `ask` is the question, `right` is a pattern that every correct answer contains, `wrong` (optional) is a pattern that must not be in it, and `answer` is for people who read along. Good samples are made up, short, and have only one correct answer. Please never use texts from private projects.
