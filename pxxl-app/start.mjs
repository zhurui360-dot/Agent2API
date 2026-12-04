// Pxxl launcher for Agent2API.
// Pxxl's free plan can't build a Dockerfile, so this Node shim downloads the
// official prebuilt Linux server tarball from GitHub Releases and execs it.
// Everything else (panel, /v1 gateway, SQLite) is the stock binary.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const VERSION = process.env.A2A_VERSION || '3.6.1';
const ARCH = process.arch === 'arm64' ? 'arm64' : 'amd64';
const ROOT = process.cwd();
const CACHE = path.join(ROOT, '.agent2api');
const DATA = process.env.AGENT2API_PROXY_HOME || path.join(ROOT, 'data');
const PORT = String(process.env.PORT || process.env.AGENT2API_PROXY_PORT || '3000');
const TARBALL = path.join(CACHE, `agent2api-server-linux-${ARCH}.tar.gz`);
const URL = `https://github.com/aimod-cc/Agent2API/releases/download/v${VERSION}/agent2api-server-linux-${ARCH}.tar.gz`;

function log(...a) {
  console.log(`[launcher]`, ...a);
}

function walk(dir, name, depth = 0) {
  if (depth > 4 || !existsSync(dir)) return null;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = walk(full, name, depth + 1);
      if (hit) return hit;
    } else if (entry.name === name) {
      return full;
    }
  }
  return null;
}

async function download() {
  log(`fetching ${URL}`);
  const res = await fetch(URL, { redirect: 'follow' });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1_000_000) throw new Error(`download too small: ${buf.length} bytes`);
  writeFileSync(TARBALL, buf);
  log(`downloaded ${(buf.length / 1048576).toFixed(1)} MiB`);
}

function extract() {
  const r = spawnSync('tar', ['-xzf', TARBALL, '-C', CACHE], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`tar failed (status ${r.status}); is tar available?`);
}

async function ensureBinary() {
  mkdirSync(CACHE, { recursive: true });
  let bin = walk(CACHE, 'agent2api-server');
  if (bin) {
    log(`reusing cached binary ${bin}`);
    return bin;
  }
  await download();
  extract();
  bin = walk(CACHE, 'agent2api-server');
  if (!bin) throw new Error('binary not found in extracted archive');
  chmodSync(bin, 0o755);
  log(`binary ready: ${bin}`);
  return bin;
}

function uiDirFor(bin) {
  // tarball layout: agent2api-server-linux-<arch>/{agent2api-server,ui/}
  const candidate = path.join(path.dirname(bin), 'ui');
  if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
  const found = walk(CACHE, 'ui');
  return found ? path.dirname(found) : null;
}

async function main() {
  const bin = await ensureBinary();
  mkdirSync(DATA, { recursive: true });
  const ui = uiDirFor(bin);

  const env = {
    ...process.env,
    AGENT2API_HOST: '0.0.0.0',
    AGENT2API_PROXY_PORT: PORT,
    AGENT2API_PROXY_HOME: DATA,
    // Never let the in-container updater replace files here: Pxxl owns the
    // filesystem and a self-replace would just die without a supervisor.
    AGENT2API_SELF_UPDATE: '0',
  };
  if (ui) env.AGENT2API_UI_DIR = ui;

  log(`starting gateway on 0.0.0.0:${PORT}, data=${DATA}, ui=${ui || '(bundled)'}`);
  const child = spawn(bin, [], { stdio: 'inherit', env });

  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      log(`got ${sig}, forwarding`);
      child.kill(sig);
    });
  }
  child.on('exit', (code, signal) => {
    log(`gateway exited code=${code} signal=${signal}`);
    process.exit(code ?? 1);
  });
}

main().catch((err) => {
  console.error('[launcher] fatal:', err);
  process.exit(1);
});
