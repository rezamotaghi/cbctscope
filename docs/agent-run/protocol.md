# Recorded agent runs: protocol

This file fixes how the runs are made and how they are judged. It is committed before the
first run. Every run made under it is reported as it came out; none is dropped or repeated.

## What is run

- **Task**: the shipped MCP prompt `mpr-survey` with its default arguments (five stops per
  pane, Bone window), as `mcp/server.mjs` renders it. The rendered text is the whole user
  message; nothing is added to it.
- **Volume**: the geometric test phantom of demo mode. No scan is involved.
- **Runs**: five.
- **Host**: Claude Code run from the command line (`claude -p`), version 2.1.291, in
  restricted mode, with its built-in tools switched off and no user or project settings or
  instruction files. The cbctscope MCP server is its only server.
- **Model**: `claude-fable-5-2`, with the host's default settings.
- **Verbs the host may call**: thirteen of the fifteen. `open_scan` and `pick_scan` are not
  permitted: the runs stay on the phantom, and `pick_scan` opens a dialog for a person. A
  call to either is refused by the host and counts as a failed call.
- **Viewer**: `npm run demo` at the commit that holds this file, started for each run on an
  empty app-data folder (`CBCTSCOPE_DATA`), so no saved view exists at the start.
- **Browser**: a fresh headless Chromium for each run (the version Playwright 1.64.1
  installs), no stored settings, viewport 1600 by 1000, WebGL in software (SwiftShader), the
  same setup as the end-to-end suite. Times therefore describe software rendering.
- **Start of a run**: the model is started three seconds after the axial pane shows its
  slice label.
- **Time limit**: twenty minutes per run. A run that reaches it is stopped and counts as not
  completed.

`scripts/agent-run/run.mjs` makes one run. Each of the five starts its own viewer, browser,
and host conversation.

If the viewer or the browser fails to start, so that the model is never started, that is not
a run: it is reported and the run is started again. Once the model has been started, the run
counts, however it ends.

## What is recorded

Written by code during the run, into one directory per run:

- `calls.jsonl`: one line per MCP request, written by a pass-through placed in front of the
  server (`scripts/agent-run/log-proxy.mjs`): the verb, its arguments, the time the answer
  took, the error if any, the caption, the viewer state the verb returned, and the file name
  of each snapshot.
- `snapshot-NN.png`: every snapshot, as the server returned it.
- `host.jsonl`: the host's account of the run: the model's text, each tool call, and for each
  result whether it was an error and how many images it carried to the model.
- `run.json`: the commit, the versions, the model the host reports, the host's arguments,
  start and end, how the host ended, the token counts, and the host's figure at list prices.
- `prompt.txt`: the prompt as rendered.

## How a run is judged

`scripts/agent-run/summarize.mjs` computes every figure from those files.

**A call** is one `tools/call` request. **A failed call** is one the server answered with an
error, or one the host refused. **A recovered call** is a failed call followed, later in the
same run, by a successful call of the same verb with the same arguments.

**A completed run** meets all of these:

1. the host ended normally, within the time limit;
2. a successful `set_view_mode` to `mpr`;
3. a successful `reset_view` with `full` true;
4. a successful `set_window_level` with preset `Bone`;
5. at least sixteen successful snapshots taken in MPR;
6. for each pane (axial, sagittal, coronal), those snapshots show the pane at each of its
   five evenly spaced positions from the first slice to the last. For a pane of `n` slices
   the positions are `round(k * (n - 1) / 4)` for `k` from 0 to 4, counted from 0, and a
   snapshot within two slices of a position counts for it;
7. after the stops, a successful `reset_view` followed by a successful snapshot.

Conditions 2 to 7 are also reported one by one as steps completed.

## What is reported

For the five runs: runs completed; calls per run (median and range); failed calls, with the
verb and the error, and how many recovered; time per verb; snapshots returned and how many
reached the model as an image; wall time per run; tokens; this file's commit. What a run did
not measure is reported as unmeasured.

The runs show whether a model can operate the viewer through these verbs. They do not
measure reading: no verb returns a finding, and the prompt asks for none.
