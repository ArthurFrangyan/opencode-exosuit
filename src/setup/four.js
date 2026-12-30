// The four names of variants, in the order of importance. Direct is the default, the others are for other situations.
// A name means the same for every model: does it think first, and is it freer than the default?
//
//                       answers at once    thinks first
//   like the default    direct             thoughtful
//   freer               creative           exploratory
//
// A model only has the ones with values of their own, see models/.
export const NONE = "none" // Ollama's word for a model that does not think
export const FOUR = ["direct", "thoughtful", "creative", "exploratory"]

export const thinks = (name) => name === "thoughtful" || name === "exploratory"
const free = (name) => name === "creative" || name === "exploratory"
// A name for these values. `usual`: the temperature of the default. There is no border of ours, 0.7 is normal for one model and free for another.
export const fitting = ({ temperature, thinking = NONE }, usual) => FOUR.find((name) => free(name) === temperature > usual && thinks(name) === (thinking !== NONE))
