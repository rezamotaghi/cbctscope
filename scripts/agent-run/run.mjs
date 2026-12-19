#!/usr/bin/env node
// One recorded run of a model operating the viewer on the phantom, through the MCP server.
//   node scripts/agent-run/run.mjs --prompt mpr-survey --model <model id> --out <directory>
// It starts the demo viewer on an empty app-data folder, opens it in a fresh headless
// Chromium, renders the shipped prompt with its default arguments, hands it to Claude Code
// run from the command line with only the cbctscope tools, and writes into <directory>:
//   run.json        what ran: commit, versions, model, times, how the host ended
//   prompt.txt      the prompt text as the server rendered it
//   calls.jsonl     one line per MCP request (log-proxy.mjs)
//   snapshot-NN.png every snapshot a call returned
//   host.jsonl      the host's own account of the run, without the image bytes
// The protocol the runs follow is docs/agent-run/protocol.md.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..', '..');
const SERVER = path.join(REPO, 'mcp', 'server.mjs');
const VIEWER = 'http://localhost:3810';
const TIME_LIMIT_MS = 20 * 60_000;
/** the verbs the host may call: all but open_scan (reads a path) and pick_scan (opens a dialog for a person) */
const VERBS = [
  'list_volumes', 'select_volume', 'viewer_state', 'set_view_mode', 'set_window_level', 'set_3d_style',
  'navigate_slice', 'navigate_arch', 'reset_view', 'save_view', 'list_views', 'goto_view', 'snapshot',
];

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const promptName = arg('prompt');
const model = arg('model');
const out = arg('out') && path.resolve(arg('out'));
if (!promptName || !model || !out) {
  console.error('usage: run.mjs --prompt <name> --model <model id> --out <directory>');
  process.exit(2);
}
if (existsSync(out)) {
  console.error(`refusing to write into an existing directory: ${out}`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reachable = async () => {
  try {
    return (await fetch(VIEWER, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
};
if (await reachable()) {
  console.error(`something already answers at ${VIEWER}; stop it first`);
  process.exit(2);
}

mkdirSync(out, { recursive: true });
const dataDir = mkdtempSync(path.join(tmpdir(), 'cbctscope-run-data-'));
const hostCwd = mkdtempSync(path.join(tmpdir(), 'cbctscope-run-host-'));
const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
const run = {
  prompt: promptName,
  model_requested: model,
  commit: git('rev-parse', 'HEAD'),
  worktree_clean: git('status', '--porcelain') === '',
  cbctscope_version: JSON.parse(readFileSync(path.join(REPO, 'package.json'), 'utf8')).version,
  node: process.version,
  platform: `${process.platform} ${process.arch}`,
  host: execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(),
  verbs_permitted: VERBS,
  time_limit_s: TIME_LIMIT_MS / 1000,
};

let viewer;
let browser;
const stopAll = async () => {
  await browser?.close().catch(() => {});
  if (viewer && viewer.exitCode === null) {
    try {
      process.kill(-viewer.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(hostCwd, { recursive: true, force: true });
};

try {
  // ---- the viewer: `npm run demo` on an empty app-data folder
  viewer = spawn(process.execPath, [path.join(REPO, 'scripts', 'demo.mjs')], {
    cwd: REPO,
    env: { ...process.env, CBCTSCOPE_DATA: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  viewer.stdout.pipe(createWriteStream(path.join(out, 'viewer.log')));
  viewer.stderr.pipe(createWriteStream(path.join(out, 'viewer.err.log')));
  for (let i = 0; !(await reachable()); i++) {
    if (i > 90 || viewer.exitCode !== null) throw new Error('the viewer did not start');
    await sleep(2000);
  }

  // ---- a fresh browser: no stored settings, software WebGL as in the end-to-end suite
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  run.browser = `headless Chromium ${browser.version()}, software WebGL (SwiftShader), viewport 1600x1000`;
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  await page.goto(VIEWER, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await page.getByText(/AXIAL \d+\/\d+/).first().waitFor({ timeout: 180_000 });
  await sleep(3000);
  await page.screenshot({ path: path.join(out, 'viewer-at-start.png') });

  // ---- the prompt, rendered by the server with its default arguments
  const client = new Client({ name: 'cbctscope-agent-run', version: '0' }, { versionNegotiation: { mode: 'legacy' } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env }, stderr: 'pipe' }));
  const promptText = (await client.getPrompt({ name: promptName })).messages[0].content.text;
  writeFileSync(path.join(out, 'prompt.txt'), promptText + '\n');
  await client.close();

  // ---- the host: Claude Code from the command line, the cbctscope tools only
  const mcpConfig = path.join(hostCwd, 'mcp.json');
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        cbctscope: {
          command: process.execPath,
          args: [path.join(HERE, 'log-proxy.mjs')],
          env: { CBCT_SERVER: SERVER, CBCT_LOG_DIR: out },
        },
      },
    }),
  );
  const hostArgs = [
    '-p', promptText,
    '--model', model,
    '--restricted',
    '--strict-mcp-config',
    '--mcp-config', mcpConfig,
    '--tools', '',
    '--allowedTools', ...VERBS.map((v) => `mcp__cbctscope__${v}`),
    '--disable-slash-commands',
    '--no-session-persistence',
    '--output-format', 'stream-json',
    '--verbose',
  ];
  run.host_arguments = hostArgs.map((a) => (a === promptText ? '<prompt.txt>' : a === mcpConfig ? '<mcp config>' : a));
  run.started = new Date().toISOString();
  const t0 = Date.now();
  const host = spawn('claude', hostArgs, {
    cwd: hostCwd,
    env: { ...process.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const hostLog = createWriteStream(path.join(out, 'host.jsonl'));
  const rawLog = process.env.CBCT_RAW_STREAM ? createWriteStream(process.env.CBCT_RAW_STREAM) : null;
  host.stderr.pipe(createWriteStream(path.join(out, 'host.err.log')));
  const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).join(' ') : '');
  createInterface({ input: host.stdout }).on('line', (line) => {
    rawLog?.write(line + '\n');
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    const at = Date.now() - t0;
    if (m.type === 'system' && m.subtype === 'init') {
      run.model = m.model;
      run.host_tools = m.tools;
      run.host_permission_mode = m.permissionMode;
      run.host_mcp_servers = m.mcp_servers;
    } else if (m.type === 'assistant') {
      for (const c of m.message?.content ?? []) {
        if (c.type === 'text') hostLog.write(JSON.stringify({ at_ms: at, kind: 'model_text', text: c.text }) + '\n');
        if (c.type === 'tool_use') hostLog.write(JSON.stringify({ at_ms: at, kind: 'tool_use', id: c.id, name: c.name, input: c.input }) + '\n');
      }
    } else if (m.type === 'user') {
      for (const c of m.message?.content ?? []) {
        if (c.type !== 'tool_result') continue;
        const parts = Array.isArray(c.content) ? c.content : [];
        hostLog.write(
          JSON.stringify({
            at_ms: at,
            kind: 'tool_result',
            id: c.tool_use_id,
            is_error: !!c.is_error,
            images: parts.filter((x) => x.type === 'image').length,
            text: text(c.content).slice(0, 300),
          }) + '\n',
        );
      }
    } else if (m.type === 'result') {
      run.result = {
        subtype: m.subtype,
        is_error: m.is_error,
        duration_ms: m.duration_ms,
        duration_api_ms: m.duration_api_ms,
        num_turns: m.num_turns,
        usage: m.usage,
        model_usage: m.modelUsage,
        list_price_usd: m.total_cost_usd,
        permission_denials: m.permission_denials,
        final_text: m.result,
      };
    }
  });
  const timer = setTimeout(() => {
    run.timed_out = true;
    host.kill('SIGTERM');
  }, TIME_LIMIT_MS);
  run.host_exit = await new Promise((r) => host.on('close', (code, signal) => r(signal ?? code)));
  clearTimeout(timer);
  run.wall_ms = Date.now() - t0;
  run.ended = new Date().toISOString();
  hostLog.end();
  rawLog?.end();
} catch (e) {
  run.harness_error = e instanceof Error ? e.message : String(e);
} finally {
  await stopAll();
  writeFileSync(path.join(out, 'run.json'), JSON.stringify(run, null, 2) + '\n');
}
console.log(`${out}: host exit ${run.host_exit}, ${run.wall_ms} ms${run.harness_error ? `, harness error: ${run.harness_error}` : ''}`);
process.exit(run.harness_error ? 1 : 0);
