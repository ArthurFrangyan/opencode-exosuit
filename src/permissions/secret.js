// Files with passwords and keys, by their name: .env, prod.env, .env.local, .envrc. The examples without real values are fine.
export const secret = (name) => /\.env(rc)?([^a-z0-9]|$)/i.test(name) && !/\.env\.(example|sample|template)$/i.test(name)
