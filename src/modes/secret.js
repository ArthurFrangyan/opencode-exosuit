// Files with passwords and keys, by their name: .env, prod.env, .env.local, .envrc, id_rsa, server.pem. The examples without real values are fine.
const KEYS = /(^|[^a-z0-9])id_(rsa|dsa|ecdsa|ed25519)(?!\.pub)([^a-z0-9]|$)|(^|[^a-z0-9])\.(npmrc|pypirc|netrc|git-credentials)([^a-z0-9]|$)|\.(pem|key|pfx|p12|ppk|kdbx)([^a-z0-9]|$)/i
export const secret = (name) => KEYS.test(name) || (/\.env(rc)?([^a-z0-9]|$)/i.test(name) && !/\.env\.(example|sample|template)$/i.test(name))
