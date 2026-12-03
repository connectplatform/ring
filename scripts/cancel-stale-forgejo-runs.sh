#!/usr/bin/env bash
# Cancel waiting/running Forgejo Actions rebuilds so a new push replaces the
# k3s-3 queue instead of lining up behind 40-minute overlay-ci / fan-out jobs.
#
# Laptop (before git push) — scope so fan-out / clone overlay-ci survive:
#   CANCEL_REPOS=ringdom-clones/ring-platform-org CANCEL_WORKFLOWS=overlay-ci.yml \
#     bash scripts/cancel-stale-forgejo-runs.sh
# CI (keep the current run):
#   KEEP_RUN_ID=$GITHUB_RUN_ID KEEP_REPO=$GITHUB_REPOSITORY \
#   CANCEL_REPOS=$GITHUB_REPOSITORY CANCEL_WORKFLOWS=overlay-ci.yml \
#     bash scripts/ci/cancel-stale-forgejo-runs.sh
#
# CANCEL_REPOS=comma repo list (default: clone-ci-registry.json, else the fleet list)
# CANCEL_WORKFLOWS=comma workflow_id list (default: all workflows in those repos)
#
# Token: RING_CI_TOKEN / RINGDOM_CI_TOKEN, or AI-SECRETS/k3s-3/forgejo-tokens.env
# Forgejo: POST /repos/{owner}/{repo}/actions/runs/{id}/cancel (2026-06 API).
set -euo pipefail

FORGE="${FORGE:-${FORGEJO_URL:-https://forge.ringdom.org}}"
FORGE="${FORGE%/}"
KEEP_RUN_ID="${KEEP_RUN_ID:-}"
KEEP_REPO="${KEEP_REPO:-}"

if [[ -z "${TOKEN:-}" ]]; then
  TOKEN="${RING_CI_TOKEN:-${RINGDOM_CI_TOKEN:-}}"
fi
if [[ -z "${TOKEN:-}" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
  d="$SCRIPT_DIR"
  while [[ "$d" != "/" ]]; do
    if [[ -d "$d/ring/web" ]]; then
      # shellcheck disable=SC1091
      [[ -f "$d/AI-SECRETS/k3s-3/forgejo-tokens.env" ]] && set -a && source "$d/AI-SECRETS/k3s-3/forgejo-tokens.env" && set +a
      TOKEN="${RING_CI_TOKEN:-${RINGDOM_CI_TOKEN:-}}"
      break
    fi
    d="$(cd "$d/.." && pwd)"
  done
fi
if [[ -z "${TOKEN:-}" ]]; then
  echo "[cancel-stale] no RING_CI_TOKEN / RINGDOM_CI_TOKEN — skip (set env or AI-SECRETS/k3s-3/forgejo-tokens.env)"
  exit 0
fi

export FORGE TOKEN KEEP_RUN_ID KEEP_REPO
export CANCEL_REPOS="${CANCEL_REPOS:-}"
export CANCEL_WORKFLOWS="${CANCEL_WORKFLOWS:-}"

python3 - <<'PY'
import json, os, urllib.error, urllib.request

FORGE = os.environ["FORGE"].rstrip("/")
TOKEN = os.environ["TOKEN"]
KEEP_RUN = str(os.environ.get("KEEP_RUN_ID") or "").strip()
KEEP_REPO = str(os.environ.get("KEEP_REPO") or "").strip()

DEFAULT_REPOS = [
    "ringdom/ring",
    "ringdom-clones/ring-platform-org",
    "ringdom-clones/ring-ringdom-org",
    "ringdom-clones/ring-greenfood-live",
    "ringdom-clones/ring-n9life-com",
    "ringdom-clones/ring-vikka-ua",
    "ringdom-clones/ring-cherkasy-app",
    "ringdom-clones/ring-legiox-pro",
    "ringdom-clones/ring-connect-software",
    "ringdom-clones/ring-ring-ck-ua",
    "ringdom-clones/ring-automart-com-ua",
    "ringdom-clones/ring-dealerdirect-app",
]


def registry_repos():
    candidates = []
    env_path = os.environ.get("RING_CLONE_CI_REGISTRY", "").strip()
    if env_path:
        candidates.append(env_path)
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else ""
    # This heredoc has no __file__. Walk upward from cwd for the registry.
    d = os.getcwd()
    while d != "/":
        candidates.append(os.path.join(d, "scripts/ci/clone-ci-registry.json"))
        candidates.append(os.path.join(d, "ringdom-clones/ring-platform-org/scripts/ci/clone-ci-registry.json"))
        parent = os.path.dirname(d)
        if parent == d:
            break
        d = parent
    for path in candidates:
        if not path or not os.path.isfile(path):
            continue
        try:
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
        except (OSError, json.JSONDecodeError):
            continue
        repos = ["ringdom/ring"]
        for clone in doc.get("clones") or []:
            slug = str(clone.get("slug") or "").strip()
            if slug:
                repos.append(f"ringdom-clones/{slug}")
        if len(repos) > 1:
            print(f"[cancel-stale] registry {path} → {len(repos)} repo(s)")
            return repos
    return []


REPOS = [r.strip() for r in os.environ.get("CANCEL_REPOS", "").split(",") if r.strip()] or registry_repos() or DEFAULT_REPOS
WORKFLOWS = [w.strip() for w in os.environ.get("CANCEL_WORKFLOWS", "").split(",") if w.strip()]
print(
    "[cancel-stale] repos="
    + ",".join(REPOS)
    + " workflows="
    + (",".join(WORKFLOWS) if WORKFLOWS else "*")
)

# Gitea/Forgejo ActionRun status: 1 waiting, 2 running, 7 blocked (+ string forms).
ACTIVE_INT = {1, 2, 7}
ACTIVE_STR = {
    "waiting",
    "queued",
    "running",
    "pending",
    "requested",
    "in_progress",
    "blocked",
}


def api(method: str, path: str) -> tuple[int, bytes]:
    req = urllib.request.Request(
        f"{FORGE}/api/v1{path}",
        method=method,
        headers={
            "Authorization": f"token {TOKEN}",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read() or b""


def extract_runs(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("workflow_runs", "runs", "data"):
            val = payload.get(key)
            if isinstance(val, list):
                return val
    return []


def status_key(run) -> object:
    raw = run.get("status", run.get("Status"))
    if isinstance(raw, dict):
        return raw.get("string") or raw.get("name") or raw.get("id")
    return raw


def is_active(run) -> bool:
    raw = status_key(run)
    if isinstance(raw, int):
        return raw in ACTIVE_INT
    text = str(raw or "").strip().lower()
    if text.isdigit():
        return int(text) in ACTIVE_INT
    return text in ACTIVE_STR


def run_id(run) -> str:
    return str(run.get("id") or run.get("ID") or "").strip()


def workflow_ok(run) -> bool:
    if not WORKFLOWS:
        return True
    wf = str(run.get("workflow_id") or run.get("path") or "")
    for w in WORKFLOWS:
        if wf == w or wf.endswith("/" + w) or wf.endswith(w):
            return True
    return False


cancelled = 0
for repo in REPOS:
    code, body = api("GET", f"/repos/{repo}/actions/runs?limit=50")
    if code != 200:
        print(f"[cancel-stale] list {repo} HTTP {code}")
        continue
    try:
        payload = json.loads(body.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        print(f"[cancel-stale] {repo} unreadable runs payload")
        continue
    for run in extract_runs(payload):
        rid = run_id(run)
        if not rid or not is_active(run):
            continue
        if not workflow_ok(run):
            continue
        if KEEP_RUN and rid == KEEP_RUN and (not KEEP_REPO or repo == KEEP_REPO):
            continue
        ccode, _ = api("POST", f"/repos/{repo}/actions/runs/{rid}/cancel")
        print(f"[cancel-stale] {repo} run {rid} cancel HTTP {ccode}")
        if ccode in (200, 204):
            cancelled += 1

print(f"[cancel-stale] cancelled {cancelled} active run(s)")
PY
