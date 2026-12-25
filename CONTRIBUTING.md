# Welcome!

It is great that you are here. This project wants to make small local models useful on ordinary PCs, and it gets better with every person who shares what they found out.

You do not have to be a programmer, and you do not need a big graphics card. A small card, an unusual model, or a clear "this did not work for me" is exactly what helps. Your English does not have to be perfect either.

## Ways to help

Pick whatever you enjoy. Everything on this list counts the same.

| You have ... | You could ... |
|---|---|
| 5 minutes | open an issue: what worked, what did not, what was hard to understand |
| 10 minutes | [measure your graphics card](#share-your-graphics-card) |
| half an hour | [try a model](#try-a-model) with the test samples |
| a sharp eye | [review](#reviews) somebody's pull request, no permission needed |
| a good idea for a question | add a [test sample](samples/README.md) |
| some JavaScript | fix a bug, write a [test](#tests), improve a plugin |
| patience with words | make the texts clearer, or translate them |

Not sure if an idea fits? Open an issue and ask. A half-finished idea is welcome.

## Your first pull request

1. Fork the repository and make a branch.
2. Change **one** thing. Small changes are easier to review and quicker to merge.
3. Run `npm test` and `npm run check`. Both take a few seconds and need neither a graphics card nor Ollama. If something fails and you do not know why, open the pull request anyway and say so. Somebody will look at it with you.
4. Write in a few words what you changed and why.

New to Git? The [issue forms](../../issues/new/choose) work without it: paste your numbers there, and somebody else can turn them into a file.

## Share your graphics card

Speeds belong to a card, so every card we know makes the recommendations better for others.

1. In OpenCode, type `/exosuit` and choose **Measure my card**. Or in a terminal: `npm run measure -- qwen3.5:4b`
2. Copy `~/.opencode-exosuit/my-card.json` into `profiles/` and name it after the card, for example `nvidia-rtx-4060-8gb.json`.
3. Under `notes`, tell us what matters: laptop or desktop, plugged in or on battery, other programs open.

Your card is there already? Add a model that is missing. Your numbers are quite different? That is interesting, please open an issue.

## Try a model

```
npm run try -- qwen3.5:4b
npm run try -- qwen3.5:4b --samples facts,tools --temperature 0.7 --times 3
```

This asks the questions in [samples/](samples) and counts the right answers. At the end you get a line that you can paste into the file of the model in `models/`. For a new model, copy one of the files there.

Three habits make results useful for everybody:

- **Change one thing at a time.** Otherwise nobody knows what helped.
- **Read the answers, not only the numbers.** The marking can be wrong.
- **Share what did not help, too.** It saves others the same evening.

With small tests, one or two right answers more can be luck. Repeating with `--times 3` shows how much the numbers jump.

## Tests

The plugin tests are in [tests/](tests). [look-first.test.mjs](tests/look-first.test.mjs) is a good example to copy: a tiny project, one question, and a check of what the model gets to see. `tests/fake.mjs` plays OpenCode and Ollama, so nothing has to be installed.

Fixing a bug? A test that fails before your fix and passes after it is the best explanation there is. More tests for things that already work are welcome as well.

## Reviews

**Everybody may review, also on the first day.** You do not have to know the whole project. These questions help a lot:

- Did you try it? On which system, and what happened?
- Is the text easy to understand for somebody new?
- Is there anything private in it, like a name or a folder?
- For numbers: is it clear what was compared, and how often?

Please review the way you would like to be reviewed: say what is good, ask instead of accusing, and explain the reason for a wish. A pull request that is not merged was not a waste, and it should get a friendly explanation.

## A few ideas behind the project

They are not laws. If you have a good reason for something else, let us talk about it.

- **The program does the work, not the prompt.** Every extra rule makes a small model slower and more confused.
- **The user decides.** We never overwrite somebody's settings, and always make a backup.
- **Nothing goes online secretly.**
- **Simple beats clever.** Others should be able to read it.

## Looking after a part

Would you like to look after something for longer, such as a graphics card, a model, a language or Linux? Say so in an issue. The more people know a part well, the less the project depends on a single person.

## Be kind

People with very different experience meet here, and everyone started somewhere. Be patient and respectful, and assume good intentions. Insults and harassment have no place here.

## Before you share

- **Privacy:** look through your files once for names, folders, addresses and texts from private projects. `npm run check` finds some of it, but not everything.
- **Licence:** everything here is published under the [MIT License](LICENSE). By contributing you agree that your work is too, so please only add what you are allowed to share.

**Thank you for your time. It really makes a difference.**
