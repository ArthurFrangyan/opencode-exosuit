// Nobody answers at this address, so the program is not running. OpenCode runs on Bun, which puts the reason on the error itself, Node puts it into `cause`.
export const closed = (error) => (error.code ?? error.cause?.code) === "ECONNREFUSED"
