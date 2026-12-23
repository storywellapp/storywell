// On Cloudflare, the app asks `cloudflare:workers` for its database and file
// storage. On an ordinary computer that name leads here, and server/run.mjs
// fills this in before the app starts.
export const env = {};
