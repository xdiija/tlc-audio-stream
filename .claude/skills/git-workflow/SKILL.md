---
name: git-workflow
description: Runs the day-to-day git workflow in any repository - start a task on a fresh branch from an updated main, commit with Conventional Commits in Portuguese, push, open a GitHub PR with a standard description, and clean up after the merge. Use when the user says "comece a nxb-96", "nova branch", "commita", "faz o commit", "sobe isso", "faz o push", "abre o PR", "cria o pull request", "já fiz o merge", "finaliza a branch" - also when the branch already exists and only the next steps (commit, push, PR) are needed. Do NOT use for explaining git concepts, resolving merge conflicts, rewriting history (rebase -i, squash, reset), or code review.
metadata:
  version: 1.2.0
---

# Git workflow

## Purpose

Run the user's git routine the same way in every repository, so branches, commit messages and PRs follow one convention and nothing reaches the remote without the user asking.

## Overview

Four stages: **start → commit → push/PR → finish**. Each runs only when the user asks for it. Step 0 always runs first: it reads the repository state and confirms the branch. A read-only helper script makes the checks deterministic (state, branch name, commit message, staged secrets).

## When to Use

- Starting a task: "comece a nxb-96", "nova branch"
- Committing: "commita", "faz o commit"
- Publishing: "sobe isso", "faz o push", "abre o PR", "cria o pull request"
- Cleaning up: "já fiz o merge", "finaliza a branch"
- The branch already exists and only the next steps (commit, push, PR) are needed

Not for explaining git concepts, resolving conflicts, rewriting history or code review (see the description).

## Quick Start

Run the helper from inside the repository; it never changes the repo:

```bash
python3 .claude/skills/git-workflow/scripts/git_check.py state
python3 .claude/skills/git-workflow/scripts/git_check.py branch <name>
python3 .claude/skills/git-workflow/scripts/git_check.py commit "<msg>"     # or: commit --file <path>
python3 .claude/skills/git-workflow/scripts/git_check.py staged
```

Exit code 1 = blocking problem: fix it before continuing. `WARN` lines are advice: fix or tell the user why not.

## Best Practices

These rules override any convenience:

1. **Do exactly the stages the user asked for, in order, and stop.** "commita" does not push; "abre o PR" does not merge. Never commit, push or open a PR on your own initiative.
2. **Confirm the branch before the first commit, push or PR of a task — in every repository involved** (Step 0). A generic request ("faça os commits", "commita tudo") is not a confirmation. Never commit on the default branch.
3. **No destructive or history-rewriting commands:** no `--force`/`--force-with-lease`, no `--amend` on pushed commits, no `reset --hard`, no `--no-verify`, no `git clean`, no `branch -D` without asking. If one seems necessary, stop and explain.
4. **Project rules win.** Before acting, read the repository's `AGENTS.md` / `CLAUDE.md` (and the parent folder's, if the repo sits in a multi-repo workspace) and apply any git rules there — e.g. linked PRs across repositories.
5. If the session's instructions define attribution trailers for commits or PR bodies (e.g. `Co-Authored-By`), append them.

## Instructions

### Step 0: Detect the state and confirm the branch

Run `git_check.py state` and decide:

| State | Request | Action |
|---|---|---|
| On a work branch | commit / push / PR | Confirm the branch (below), then go straight to the requested stage. Don't create, switch, rename or update the branch. |
| On the default branch, with changes | commit | Don't commit. Say so, ask for the ticket, then create the branch with `git switch -c <name>` — uncommitted changes come along. |
| On the default branch, clean | start a task | Stage 1. |
| On a work branch | start another task | Stop and ask: the user is mid-task, and switching can mix work. |

**Branch confirmation** — ask, in Portuguese, showing what `state` returned:

> Você está na branch `chore/agents-md-baseline` (3 arquivos alterados, 2 commits à frente da `main`). É a branch certa para estas mudanças?

- Yes → continue. No → ask which branch is correct and **stop**; moving changes between branches is the user's call.
- Ask **before any git write** (`add`, `commit`, `push`, `pr create`), **once per task**. Skip it only when the user already confirmed this branch in this conversation, named it in the request ("commita na nxb-96"), or you created it in this conversation. Ask again if the current branch changed since.
- **Several repositories** (e.g. "commita nos dois repositórios"): ask one question listing each repository with its branch and `state` summary, and wait for the answer before writing to any of them.
- Branches the user created are accepted as they are, whatever their name: don't propose renaming them. If the name contradicts a project rule, mention it once inside the confirmation question and let the user decide. `git_check.py branch` only validates names *you* are about to create.

### Stage 1: Start a task

1. `git status` must be clean. If not, stop and ask (commit first? stash?) — never discard changes.
2. `git switch <default>` → `git pull --ff-only`. If `--ff-only` fails, the local default branch diverged: stop and report.
3. Branch name: the ticket the user gave, lowercase (`nxb-96`). If the request has no ticket, ask for it; if the user says there is none, use `<type>/<kebab-description>` (`chore/agents-md-baseline`). Validate with `git_check.py branch <name>`.
4. If the branch already exists locally or on `origin`, stop and ask instead of reusing it.
5. `git switch -c <name>` and report the branch and the commit it started from.

### Stage 2: Commit

1. Read `git status` and `git diff` (staged and unstaged). Group the changes by intent: unrelated changes go into separate commits. If the grouping is not obvious, propose it and ask.
2. Stage **explicit paths** (`git add <paths>`), never `git add -A` / `git add .` blindly. Untracked files the user didn't mention: ask before adding.
3. `git_check.py staged` — on ERROR (secret file, key/token in content, file over 5 MB), unstage it (`git restore --staged <path>`) and tell the user. Never commit `.env` files.
4. Write the message in **Portuguese**, Conventional Commits:
   - Subject: `<type>(<optional scope>): <description>` — types `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `style`, `build`, `ci`, `revert`; description lowercase, present tense (`adiciona`, `corrige`, `remove`), no final period, max 72 chars.
   - Body (optional, after a blank line): **why** the change was made, when the subject doesn't make it obvious.
   - `!` after the type (`feat!:`) only for breaking changes, explained in the body.
   - `style:` is **formatting only** — whitespace, indentation, quotes, import order, nothing that can change behavior. Anything else a formatter or linter changed (`==` → `===`, removed duplicate keys, renamed variables, deleted "unused" code) goes in a separate `fix:` or `refactor:` commit, and the report says what to test because of it.
5. Validate with `git_check.py commit "<message>"`, then commit with a heredoc so line breaks survive:
   ```bash
   git commit -F - <<'EOF'
   feat(kennels): adiciona controle de ocupação

   A lotação passa a ser calculada pelas estadias abertas.
   EOF
   ```
6. If a pre-commit hook fails: fix the cause, re-stage, and create the commit again (the failed commit doesn't exist — don't `--amend`).
7. Report the commits created (`git log --oneline <default>..HEAD`).

### Stage 3: Push and open the PR

1. Push: `git push -u origin <branch>` the first time (no upstream in `state`), `git push` after that. If rejected as non-fast-forward, stop and report — never force.
2. If `state` shows commits behind the default branch, tell the user how many; don't rebase or merge on your own.
3. `gh pr view --json url,state` — if a PR already exists for the branch, the push updated it: report its URL and stop.
4. Otherwise create it. **In this repository the PR title, body, approval and the Jira status are owned by the `feature-delivery` skill (stage PR)**: run it instead of writing a body here. Title: `FSP-12: <comportamento>` with a ticket, or Conventional style in Portuguese (≤ 72 chars) without one. If `gh` isn't authenticated (`gh auth status`), stop and ask the user to run `gh auth login`.
5. Report the PR URL and **stop**. The user merges on GitHub.

### Stage 4: Finish after the merge

1. Confirm the merge: `gh pr view <branch> --json state,mergedAt` must show `MERGED`. If not, stop and say so.
2. `git switch <default>` → `git pull --ff-only` → `git fetch --prune`.
3. `git branch -d <branch>`. If git refuses because the PR was squash/rebase-merged, ask the user before using `-D` (GitHub already confirmed the merge).
4. Report: branch deleted, default branch at `<short sha>`, working tree clean.

## Common Use Cases

| Situation | Resolution |
|---|---|
| "commita" on a work branch | Step 0 (confirm the branch) → Stage 2 → stop. No push. |
| "commita e abre o PR" | Step 0 → Stage 2 → Stage 3 → report the PR URL and stop. |
| "commita nos dois repositórios" | One confirmation listing both repositories and branches, then Stage 2 in each; one PR per repository linking the other if a PR is asked. |
| Changes on the default branch | Don't commit: ask for the ticket, `git switch -c <ticket>`, then Stage 2. |
| Formatter/linter changed behavior too | Split: `style:` for pure formatting, `fix:`/`refactor:` for the rest, and say what to test. |
| PR merged on GitHub | Stage 4. |

## Examples

**Mid-task, branch already exists.** User: "já estou na minha branch, commita e abre o PR". → `state` shows `chore/agents-md-baseline`, 3 files changed. Ask the branch confirmation; on "sim": review the diff, split into `docs: adiciona AGENTS.md do backend` and `docs: corrige padrão de vertical slice`, run `staged` + `commit` checks, commit, push with `-u`, create the PR, return the URL. Don't touch the branch name.

**New task.** User: "comece a nxf-70". → `state`: on `main`, clean. `git pull --ff-only`, `git_check.py branch nxf-70`, `git switch -c nxf-70`. Report: "Branch `nxf-70` criada a partir de `main` (`a1b2c3d`)." No confirmation needed later in this conversation — you created it.

**Commit on main.** User: "commita isso" while on `main` with changes. → Don't commit. "Você está na `main`. Qual o ticket para eu criar a branch? As mudanças vêm junto." Then `git switch -c <ticket>` and continue with Stage 2.

## Troubleshooting

- **`git pull --ff-only` fails on the default branch:** local commits exist on it. Stop and show `git log origin/<default>..<default>`; the user decides.
- **Push rejected:** the remote branch has commits you don't have. Stop; suggest `git pull --rebase` or a merge and let the user choose.
- **`gh: command not found` / not logged in:** push still works; give the user the PR compare URL (`https://github.com/<owner>/<repo>/compare/<branch>`) and the title/body to paste.
- **Conflicts, rebases, squashes, history fixes:** out of scope — explain the situation and let the user drive.

## Resources

- `scripts/git_check.py` — read-only checks: `state` (branch, default branch, upstream, ahead/behind, staged/unstaged/untracked counts), `branch <name>` (ticket or `<type>/<kebab>`), `commit "<msg>"` / `commit --file <path>` (Conventional Commits, 72 chars, Portuguese hint), `staged` (secret files, key/token patterns, files over 5 MB).
