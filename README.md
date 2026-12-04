# Agent2API on Pxxl (free plan)

Pxxl's free plan cannot build a `Dockerfile`, so this folder is a thin Node.js
shim instead of a container build.

On boot `start.mjs`:

1. downloads `agent2api-server-linux-<arch>.tar.gz` from the official
   [GitHub Releases](https://github.com/aimod-cc/Agent2API/releases) (`A2A_VERSION`, default `3.6.1`),
2. extracts it into `.agent2api/`,
3. execs `agent2api-server` with `AGENT2API_PROXY_PORT=$PORT`, data in `data/`,
   UI served from the extracted `ui/` directory,
4. forwards `SIGTERM`/`SIGINT` and exits with the child's status so Pxxl can restart it.

## Required environment variables (set in the Pxxl dashboard)

| Variable | Value |
| --- | --- |
| `AGENT2API_ADMIN_USER` | panel admin username |
| `AGENT2API_ADMIN_PASSWORD` | panel admin password (plain text, hashed at boot) |
| `AGENT2API_CAPTCHA_ENABLED` | `0` (the captcha widget needs a browser origin allow-list) |
| `AGENT2API_IMAGE_CACHE_MB` | `32` (free plan gives 0.5 GB RAM) |
| `AGENT2API_IMAGE_COMPRESS_CACHE_MB` | `32` |

`AGENT2API_SELF_UPDATE` is forced to `0` by the launcher: Pxxl owns the
filesystem, so in-place self-update has no supervisor to bring the process back.

## Endpoints

- Panel: `/`
- OpenAI-compatible gateway: `/v1` (create a key under *Gateway Keys*)
- Health: `/health`

## Caveats

- The free plan has no persistent volume, so `data/` (SQLite: accounts, keys,
  request history) is lost on every redeploy/restart.
- 0.5 CPU / 0.5 GB RAM: fine for a few accounts, not for heavy concurrency.
