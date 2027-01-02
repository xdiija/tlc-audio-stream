#!/usr/bin/env python3
"""Deterministic checks for the git-workflow skill. Read-only: never changes the repo.

Usage (from inside a git repository):
    git_check.py state                 # branch, default branch, ahead/behind, changes
    git_check.py branch <name>         # validate a branch name the skill is about to create
    git_check.py commit "<message>"    # validate a commit message (or: commit --file PATH)
    git_check.py staged                # block secrets / large files among staged changes

Exit code: 0 = ok (warnings allowed), 1 = blocking error, 2 = usage / not a repo.
"""
import re
import subprocess
import sys

TYPES = ("feat", "fix", "refactor", "docs", "test", "chore", "perf", "style", "build", "ci", "revert")
SUBJECT_RE = re.compile(rf"^({'|'.join(TYPES)})(\([a-z0-9._/-]+\))?!?: \S.*$")
TICKET_RE = re.compile(r"^[a-z]{2,6}-\d+$")
TYPED_BRANCH_RE = re.compile(rf"^({'|'.join(TYPES)})/[a-z0-9]+(-[a-z0-9]+)*$")
ENGLISH_VERBS = {
    "add", "adds", "added", "fix", "fixes", "fixed", "update", "updates", "updated", "remove", "removes",
    "removed", "create", "creates", "created", "change", "changes", "changed", "refactor", "move", "moves",
    "implement", "implements", "rename", "delete", "improve", "bump", "merge",
}
SECRET_NAME_RE = re.compile(
    r"(^|/)(\.env(\.[\w-]+)?|id_rsa[\w.]*|id_ed25519[\w.]*|id_ecdsa[\w.]*|credentials[\w.-]*\.json"
    r"|[\w.-]*\.(pem|key|p12|pfx|keystore|jks)|\.npmrc|\.pypirc|\.netrc)$"
)
SECRET_NAME_ALLOW_RE = re.compile(r"\.env\.(example|sample|dist|template)$")
SECRET_CONTENT = [
    ("private key", re.compile(r"-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY")),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{30,}")),
    ("OpenAI/Anthropic-style key", re.compile(r"\bsk-(ant-)?[A-Za-z0-9_-]{20,}")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("JWT/app secret assignment", re.compile(r"^\+\s*(JWT_SECRET|APP_KEY|DB_PASSWORD|AWS_SECRET_ACCESS_KEY)\s*=\s*\S+", re.M)),
]
MAX_BYTES = 5 * 1024 * 1024


def git(*args: str, check: bool = True, strip: bool = True) -> str:
    result = subprocess.run(["git", *args], capture_output=True, text=True)
    if check and result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or f"git {' '.join(args)} failed")
    if result.returncode != 0:
        return ""
    # Porcelain status lines start with a meaningful space (" M file" = unstaged):
    # callers that parse columns pass strip=False.
    return result.stdout.strip() if strip else result.stdout


def default_branch() -> str:
    ref = git("symbolic-ref", "--quiet", "refs/remotes/origin/HEAD", check=False)
    if ref:
        return ref.rsplit("/", 1)[-1]
    for name in ("main", "master"):
        if git("rev-parse", "--verify", "--quiet", name, check=False):
            return name
    return "main"


def cmd_state() -> int:
    branch = git("branch", "--show-current") or "(detached HEAD)"
    base = default_branch()
    upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}", check=False)
    base_ref = f"origin/{base}" if git("rev-parse", "--verify", "--quiet", f"origin/{base}", check=False) else base
    counts = git("rev-list", "--left-right", "--count", f"{base_ref}...HEAD", check=False).split()
    behind, ahead = (counts + ["?", "?"])[:2]
    status = [l for l in git("status", "--porcelain", strip=False).splitlines() if l]
    staged = sum(1 for l in status if l[0] not in " ?")
    unstaged = sum(1 for l in status if l[1] != " " and not l.startswith("??"))
    untracked = sum(1 for l in status if l.startswith("??"))
    print(f"branch: {branch}")
    print(f"default_branch: {base}")
    print(f"on_default_branch: {'yes' if branch == base else 'no'}")
    print(f"upstream: {upstream or 'none'}")
    print(f"commits_ahead_of_{base}: {ahead}")
    print(f"commits_behind_{base}: {behind}")
    print(f"changes: {staged} staged, {unstaged} unstaged, {untracked} untracked")
    if branch == base and status:
        print(f"WARN uncommitted changes on {base}: create a work branch before committing")
    return 0


def cmd_branch(name: str) -> int:
    if name in ("main", "master", "develop"):
        print(f"ERROR '{name}' is a shared branch, not a work branch")
        return 1
    if TICKET_RE.match(name):
        print(f"OK ticket branch '{name}'")
        return 0
    if TYPED_BRANCH_RE.match(name):
        print(f"OK typed branch '{name}' (use only when the task has no ticket)")
        return 0
    print(f"ERROR '{name}': use the ticket in lowercase (nxb-96) or, without a ticket, <type>/<kebab-description> (chore/agents-md-baseline)")
    return 1


def cmd_commit(message: str) -> int:
    lines = message.strip("\n").splitlines()
    if not lines:
        print("ERROR empty commit message")
        return 1
    subject, errors, warnings = lines[0], [], []
    if not SUBJECT_RE.match(subject):
        errors.append(f"subject must be '<type>(<scope>)?: <description>' with type in {', '.join(TYPES)}")
    if len(subject) > 72:
        errors.append(f"subject has {len(subject)} chars (max 72)")
    if subject.endswith("."):
        errors.append("subject must not end with a period")
    if len(lines) > 1 and lines[1].strip():
        errors.append("leave a blank line between the subject and the body")
    description = subject.split(": ", 1)[1] if ": " in subject else ""
    first_word = description.split(" ", 1)[0].lower() if description else ""
    if first_word in ENGLISH_VERBS:
        warnings.append(f"'{first_word}' looks English: write in Portuguese, present tense (adiciona, corrige, atualiza, remove)")
    if description[:1].isupper():
        warnings.append("start the description in lowercase (feat: adiciona ...)")
    for e in errors:
        print(f"ERROR {e}")
    for w in warnings:
        print(f"WARN  {w}")
    if not errors:
        print(f"OK '{subject}'")
    return 1 if errors else 0


def cmd_staged() -> int:
    files = [f for f in git("diff", "--cached", "--name-only", "--diff-filter=ACMR").splitlines() if f]
    if not files:
        print("ERROR nothing staged")
        return 1
    errors = []
    for path in files:
        if SECRET_NAME_RE.search(path) and not SECRET_NAME_ALLOW_RE.search(path):
            errors.append(f"{path}: looks like a secrets/credentials file")
        size = git("cat-file", "-s", f":{path}", check=False)
        if size.isdigit() and int(size) > MAX_BYTES:
            errors.append(f"{path}: {int(size) // 1024 // 1024} MB (over 5 MB) - large files don't belong in git")
    diff = git("diff", "--cached", "-U0", "--no-color")
    added = "\n".join(l for l in diff.splitlines() if l.startswith("+") and not l.startswith("+++"))
    for label, pattern in SECRET_CONTENT:
        if pattern.search(added):
            errors.append(f"staged content contains what looks like a {label}")
    for e in errors:
        print(f"ERROR {e}")
    print(f"{len(files)} staged files checked, {len(errors)} problems")
    return 1 if errors else 0


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 0 if argv else 2
    if not git("rev-parse", "--is-inside-work-tree", check=False):
        print("ERROR not inside a git repository")
        return 2
    cmd, args = argv[0], argv[1:]
    try:
        if cmd == "state":
            return cmd_state()
        if cmd == "branch" and len(args) == 1:
            return cmd_branch(args[0])
        if cmd == "commit" and len(args) == 2 and args[0] == "--file":
            with open(args[1], encoding="utf-8") as fh:
                return cmd_commit(fh.read())
        if cmd == "commit" and len(args) == 1:
            return cmd_commit(args[0])
        if cmd == "staged" and not args:
            return cmd_staged()
    except RuntimeError as exc:
        print(f"ERROR {exc}")
        return 2
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
