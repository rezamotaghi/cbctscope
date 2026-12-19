#!/usr/bin/env node
// A stdio pass-through in front of mcp/server.mjs that records every MCP request and its
// answer. It changes nothing in either direction: bytes are forwarded as they arrive, and the
// record is written from a copy. Started by the host in place of the server (run.mjs).
//   CBCT_SERVER   absolute path of mcp/server.mjs
//   CBCT_LOG_DIR  directory for calls.jsonl and the snapshot PNGs
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SERVER = process.env.CBCT_SERVER;
const DIR = process.env.CBCT_LOG_DIR;
if (!SERVER || !DIR) {
  console.error('log-proxy: CBCT_SERVER and CBCT_LOG_DIR are required');
  process.exit(2);
}
mkdirSync(DIR, { recursive: true });
const LOG = join(DIR, 'calls.jsonl');
const write = (o) => appendFileSync(LOG, JSON.stringify(o) + '\n');

const child = spawn(process.execPath, [SERVER], { stdio: ['pipe', 'pipe', 'inherit'], env: process.env });
const pending = new Map(); // JSON-RPC id -> { method, verb, args, t0 }
let seq = 0;
let snaps = 0;

const lines = (stream, onLine) => {
  let buf = '';
  stream.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) onLine(line);
    }
  });
};

process.stdin.on('data', (c) => child.stdin.write(c));
process.stdin.on('end', () => child.stdin.end());
child.stdout.on('data', (c) => process.stdout.write(c));
child.on('exit', (code) => process.exit(code ?? 0));

lines(process.stdin, (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (m.id === undefined || !m.method) return;
  pending.set(m.id, {
    method: m.method,
    verb: m.method === 'tools/call' ? m.params?.name : undefined,
    args: m.method === 'tools/call' ? (m.params?.arguments ?? {}) : m.params,
    t0: Date.now(),
  });
});

lines(child.stdout, (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  const p = m.id !== undefined ? pending.get(m.id) : undefined;
  if (!p) return;
  pending.delete(m.id);
  const rec = { seq: ++seq, at: new Date(p.t0).toISOString(), ms: Date.now() - p.t0, method: p.method };
  if (p.method === 'tools/call') {
    const r = m.result ?? {};
    const text = (r.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join(' ');
    const images = (r.content ?? []).filter((c) => c.type === 'image');
    rec.verb = p.verb;
    rec.args = p.args;
    rec.error = m.error ? m.error.message : r.isError ? text : null;
    rec.text = rec.error ? null : text.slice(0, 600);
    rec.state = r.structuredContent?.state ?? null;
    rec.images = images.map((im) => {
      const file = `snapshot-${String(++snaps).padStart(2, '0')}.png`;
      const bytes = Buffer.from(im.data, 'base64');
      writeFileSync(join(DIR, file), bytes);
      return { file, bytes: bytes.length, mimeType: im.mimeType };
    });
  } else {
    rec.error = m.error ? m.error.message : null;
    if (p.method === 'initialize') rec.protocolVersion = m.result?.protocolVersion;
    if (p.method === 'prompts/get') rec.prompt = p.args?.name;
  }
  write(rec);
});
