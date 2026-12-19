#!/usr/bin/env node
// Reads the record of one or more runs (run.mjs) and prints, per run, what the protocol asks
// for: completed or not, calls, failed and recovered calls, snapshots, times. Every figure is
// computed here from calls.jsonl, host.jsonl and run.json; nothing is entered by hand.
//   node scripts/agent-run/summarize.mjs <run directory>...          (JSON on stdout)
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const STOPS = 5;
const TOLERANCE = 2; // slices
const PANES = ['axial', 'sagittal', 'coronal'];

const jsonl = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** mpr-survey with its default arguments: the conditions of a completed run, each checked on the log */
function mprSurvey(calls) {
  const ok = calls.filter((c) => !c.error);
  const at = (pred) => ok.findIndex(pred);
  const iMode = at((c) => c.verb === 'set_view_mode' && c.args.mode === 'mpr');
  const iReset = at((c) => c.verb === 'reset_view' && c.args.full === true);
  const iWindow = at((c) => c.verb === 'set_window_level' && c.args.preset === 'Bone');
  const snaps = ok.filter((c) => c.verb === 'snapshot' && c.images.length === 1 && c.state?.viewMode === 'mpr');
  const panes = {};
  for (const p of PANES) {
    const count = snaps.find((s) => s.state.slices?.[p])?.state.slices[p].count;
    const seen = snaps.map((s) => s.state.slices?.[p]?.index).filter((i) => typeof i === 'number');
    const targets = count ? Array.from({ length: STOPS }, (_, k) => Math.round((k * (count - 1)) / (STOPS - 1))) : [];
    panes[p] = {
      count: count ?? null,
      targets,
      reached: targets.map((t) => seen.some((i) => Math.abs(i - t) <= TOLERANCE)),
    };
  }
  const lastSnap = ok.findLastIndex((c) => c.verb === 'snapshot' && c.images.length === 1);
  const lastReset = ok.findLastIndex((c) => c.verb === 'reset_view');
  const conditions = {
    mode_mpr_set: iMode >= 0,
    full_reset_done: iReset >= 0,
    bone_window_set: iWindow >= 0,
    sixteen_snapshots: snaps.length >= PANES.length * STOPS + 1,
    every_pane_at_five_stops: PANES.every((p) => panes[p].reached.length === STOPS && panes[p].reached.every(Boolean)),
    final_snapshot_after_reset: lastSnap >= 0 && lastReset >= 0 && lastReset < lastSnap && lastReset > Math.max(iMode, iReset, iWindow),
  };
  return { conditions, panes, steps_completed: Object.values(conditions).filter(Boolean).length, steps: Object.keys(conditions).length };
}

function summarize(dir) {
  const run = JSON.parse(readFileSync(path.join(dir, 'run.json'), 'utf8'));
  const calls = jsonl(path.join(dir, 'calls.jsonl')).filter((c) => c.method === 'tools/call');
  const host = jsonl(path.join(dir, 'host.jsonl'));
  // a call the host refused never reaches the server: it is counted from the host's account
  const refused = (run.result?.permission_denials ?? []).map((d) => ({ verb: String(d.tool_name ?? '').replace('mcp__cbctscope__', ''), args: d.tool_input ?? {} }));
  const failed = calls.filter((c) => c.error);
  const recovered = failed.filter((f) => calls.some((c) => c.seq > f.seq && !c.error && c.verb === f.verb && same(c.args, f.args)));
  const perVerb = {};
  for (const c of calls) (perVerb[c.verb] ??= []).push(c.ms);
  const check = run.prompt === 'mpr-survey' ? mprSurvey(calls) : null;
  const hostEndedWell = run.host_exit === 0 && run.result?.subtype === 'success' && !run.result?.is_error && !run.timed_out && !run.harness_error;
  const snapshotCalls = calls.filter((c) => !c.error && c.verb === 'snapshot');
  return {
    run: path.basename(dir),
    prompt: run.prompt,
    model: run.model ?? null,
    commit: run.commit,
    worktree_clean: run.worktree_clean,
    cbctscope_version: run.cbctscope_version,
    completed: !!check && hostEndedWell && Object.values(check.conditions).every(Boolean),
    host_ended_well: hostEndedWell,
    steps_completed: check?.steps_completed ?? null,
    steps: check?.steps ?? null,
    conditions: check?.conditions ?? null,
    detail: check,
    calls: calls.length + refused.length,
    failed_calls: failed.length + refused.length,
    failed: [...failed.map((f) => ({ seq: f.seq, verb: f.verb, args: f.args, error: f.error })), ...refused.map((r) => ({ ...r, error: 'refused by the host' }))],
    recovered_calls: recovered.length,
    snapshots_returned: snapshotCalls.reduce((n, c) => n + c.images.length, 0),
    snapshots_delivered_to_model_as_image: host.filter((h) => h.kind === 'tool_result').reduce((n, h) => n + h.images, 0),
    ms_per_verb: Object.fromEntries(Object.entries(perVerb).map(([v, xs]) => [v, { calls: xs.length, median_ms: median(xs), min_ms: Math.min(...xs), max_ms: Math.max(...xs) }])),
    wall_s: run.wall_ms != null ? Math.round(run.wall_ms / 100) / 10 : null,
    host_turns: run.result?.num_turns ?? null,
    usage: run.result?.usage
      ? {
          input_tokens: run.result.usage.input_tokens,
          cache_creation_input_tokens: run.result.usage.cache_creation_input_tokens,
          cache_read_input_tokens: run.result.usage.cache_read_input_tokens,
          output_tokens: run.result.usage.output_tokens,
        }
      : null,
    list_price_usd: run.result?.list_price_usd ?? null,
  };
}

const dirs = process.argv.slice(2);
if (!dirs.length) {
  console.error('usage: summarize.mjs <run directory>...');
  process.exit(2);
}
const runs = dirs.map(summarize);
const calls = runs.map((r) => r.calls);
console.log(
  JSON.stringify(
    {
      runs_completed: runs.filter((r) => r.completed).length,
      runs: runs.length,
      calls_per_run: { median: median(calls), min: Math.min(...calls), max: Math.max(...calls) },
      failed_calls: runs.reduce((n, r) => n + r.failed_calls, 0),
      recovered_calls: runs.reduce((n, r) => n + r.recovered_calls, 0),
      wall_s: { median: median(runs.map((r) => r.wall_s)), min: Math.min(...runs.map((r) => r.wall_s)), max: Math.max(...runs.map((r) => r.wall_s)) },
      per_run: runs,
    },
    null,
    2,
  ),
);
