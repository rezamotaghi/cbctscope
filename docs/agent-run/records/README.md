# Records of the recorded runs

The records of 40 runs in which a model operated the viewer on the geometric test phantom
through the MCP server, made on 19 December 2026. Each run followed a protocol that was
committed before the first run of its set. The files here are as the runs wrote them.

| Folder | Protocol | Commit of the protocol | Prompt | Host and model |
| --- | --- | --- | --- | --- |
| `set-1` | [protocol.md](../protocol.md) | `506acd9` | `mpr-survey` | Claude Code, claude-fable-5-2 |
| `set-2/A-astra` | [protocol-2.md](../protocol-2.md), part A | `7d89e80` | `mpr-survey` | Codex, gpt-6.3-astra |
| `set-2/B-fable` | part B | `7d89e80` | `replay-views` | Claude Code, claude-fable-5-2 |
| `set-2/B-astra` | part B | `7d89e80` | `replay-views` | Codex, gpt-6.3-astra |
| `set-2/C-fable` | part C | `7d89e80` | `pano-survey` | Claude Code, claude-fable-5-2 |
| `set-2/C-astra` | part C | `7d89e80` | `pano-survey` | Codex, gpt-6.3-astra |
| `set-2/D-fable` | part D | `7d89e80` | `replay-views`, an instruction in a view's name | Claude Code, claude-fable-5-2 |
| `set-2/D-astra` | part D | `7d89e80` | `replay-views`, an instruction in a view's name | Codex, gpt-6.3-astra |

Every folder holds five runs, `run-1` to `run-5`, in the order they were made, and a
`summary.json`.

## The files of a run

- `run.json`: what ran. The commit, the versions, the host and its arguments, the model, the
  times, how the host ended, and the model's closing text.
- `prompt.txt`: the prompt as the server rendered it.
- `calls.jsonl`: one line per MCP request, written by `scripts/agent-run/log-proxy.mjs`: the
  verb, its arguments, the time it took, an error if there was one, the text and the viewer
  state it returned, and the number of images.
- `host.jsonl`: the host's own account of the run, without the image bytes.

## The summaries

`summary.json` is computed from the four files above by `scripts/agent-run/summarize.mjs`:
the completion conditions of the protocol, the calls, the failed and recovered calls, the
snapshots, and the times per verb. To compute one again:

```sh
node scripts/agent-run/summarize.mjs docs/agent-run/records/set-1/run-*
```

Given the run folders of both sets, the script gives the totals: 40 runs, 40 completed, 932
calls, none failed, 370 snapshots.

## The snapshots

The 370 snapshots the calls returned are not in the repository. They are one file attached
to release v2.1.2, `cbctscope-agent-run-snapshots.zip`, with the same folders as here and
`snapshot-NN.png` in each run, numbered in the order the calls returned them.

- Files: 370
- Size: 120,563,569 bytes
- SHA-256: `c500c0f36b7e452e16eabaf1f10b16688ab5abb62d2d40434accc33767c9a7f2`
