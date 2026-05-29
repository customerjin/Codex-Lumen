# HappyCodex v1

HappyCodex is a Codex-host adaptation of HappyClaw for a personal Mac mini or
cloud host. The host owns Codex auth, sessions, skills, memory, workspaces, and
history. Phones, work laptops, Web/PWA, and IM channels are only remote entry
points.

## Runtime

- Agent provider defaults to `codex`.
- Host execution uses the official Codex CLI with unattended flags:
  `--dangerously-bypass-approvals-and-sandbox`.
  When `HAPPYCODEX_UNATTENDED=false`, HappyCodex falls back to ordinary
  `--ask-for-approval` and `--sandbox` options from the environment.
- Codex auth is stored under the dedicated `CODEX_HOME`, defaulting to
  `data/codex-home/owner`.
- Workspaces default to `data/groups` in source/dev installs. The macOS
  installer sets `HAPPYCODEX_WORKSPACE_ROOT=$HOME/HappyCodex/workspaces`.
- `AGENTS.md` is created in each workspace if missing, describing the isolated
  unattended host policy.

## Skills

Web skills management writes to `CODEX_HOME/skills`. System skills under
`CODEX_HOME/skills/.system` and plugin-contributed skills are read-only. This
keeps Codex native skills as the source of truth while allowing all remote
clients to share the same host skill set.

## Memory

HappyCodex does not write Codex private native memory files. Durable memory is
stored in SQLite table `memory_items` and mirrored to Markdown under
`data/memory/happycodex` for backup and inspection. Codex can access the same
store through the HappyCodex memory MCP server.

Register the memory MCP after building:

```bash
CODEX_HOME="$PWD/data/codex-home/owner" codex mcp add happycodex-memory -- \
  node "$PWD/dist/happycodex-mcp-server.js"
```

The Web settings page also exposes a button for this registration.

## macOS install

```bash
./scripts/install-macos.sh
```

Then complete Codex login for the dedicated host profile:

```bash
CODEX_HOME="$PWD/data/codex-home/owner" codex login --device-auth
```

Run diagnostics:

```bash
npm run doctor:happycodex
```

Build a tarball:

```bash
npm run package:macos
```
