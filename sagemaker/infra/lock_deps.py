"""Lock Python dependencies of a runtime image to the versions of its last successful CodeBuild build.

  python infra/lock_deps.py --flavor video-plus [--region us-west-2] [--build-id project:uuid] [--profile p]

Reads the CodeBuild log, finds every `pip install` step's "Successfully installed …" line and the virtualenv that step
installed into, and writes <image dir>/constraints/<venv>.txt (pkg==version, sorted). The Dockerfile drops a pip.conf
into each venv (`[install] constraint = /opt/constraints/<venv>.txt`), so later builds install exactly these versions
and an explicit pin that drifts from the lock fails the build loudly instead of silently pulling something new.

Re-run after intentionally changing a pin in a Dockerfile, then rebuild.
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "infra"))

STEP_RE = re.compile(r"^#(\d+) ")
RUN_RE = re.compile(r"^#(\d+) \[[^\]]+\] RUN (.*)")
INSTALLED_RE = re.compile(r"^#(\d+) [\d.]+ Successfully installed (.+)$")
PIP_TARGET_RE = re.compile(r"/opt/(venv[\w-]*)/bin/pip install")
# "torch-2.10.0+cu128" / "x_transformers-2.11.24" / "nvidia-cudnn-cu12-9.10.2.21" → (name, version)
PKG_RE = re.compile(r"^(.+?)-(\d[\w.+!-]*)$")


def parse_log(lines: list[str]) -> tuple[dict[str, dict[str, str]], list[str]]:
    """Return {venv: {pkg: version}} and warnings. A step is attributed to the venv(s) whose /opt/<venv>/bin/pip it calls;
    a bare `pip3 install` goes to `system` (the image's own interpreter)."""
    run_text: dict[str, str] = defaultdict(str)
    installed: dict[str, list[str]] = defaultdict(list)
    for line in lines:
        line = line.rstrip("\n")
        m = RUN_RE.match(line)
        if m:
            run_text[m.group(1)] += m.group(2)
            continue
        m = INSTALLED_RE.match(line)
        if m:
            installed[m.group(1)] += m.group(2).split()
    out: dict[str, dict[str, str]] = defaultdict(dict)
    churn: dict[str, set[str]] = defaultdict(set)  # venv -> packages re-installed at another version by a later step
    warnings: list[str] = []
    for step, pkgs in installed.items():
        text = run_text.get(step, "")
        targets = set(PIP_TARGET_RE.findall(text))
        if len(targets) > 1:
            warnings.append(f"step #{step} installs into several venvs {sorted(targets)} — attributed to all of them")
        if targets:
            venvs = sorted(targets)
        elif re.search(r"\bpip3? install|python3? -m pip install", text):
            venvs = ["system"]  # the image's system interpreter (no virtualenv)
        else:
            warnings.append(f"step #{step}: RUN line not found in the log — skipped ({len(pkgs)} packages)")
            continue
        for p in pkgs:
            m = PKG_RE.match(p)
            if not m:
                warnings.append(f"step #{step}: cannot parse {p!r}")
                continue
            name, ver = m.group(1).lower().replace("_", "-"), m.group(2)
            for v in venvs:
                prev = out[v].get(name)
                if prev and prev != ver:
                    churn[v].add(name)
                out[v][name] = ver
    # A package that a later step re-installs at another version is pinned explicitly in one of those steps; locking it
    # to a single version would contradict that pin, so it stays governed by the Dockerfile pins only.
    for v, names in churn.items():
        for n in sorted(names):
            out[v].pop(n, None)
            warnings.append(f"{v}: {n} changes version between steps — left to the Dockerfile's explicit pins")
    return dict(out), warnings


def unpinned(names: list[str], dockerfile: str) -> list[str]:
    """Packages from `names` that the Dockerfile never pins with == (case/underscore-insensitive)."""
    norm = dockerfile.lower().replace("_", "-")
    return [n for n in names if not re.search(rf"(?<![\w-]){re.escape(n)}==", norm)]


def write_constraints(dest: Path, locked: dict[str, dict[str, str]], source: str) -> list[Path]:
    dest.mkdir(parents=True, exist_ok=True)
    written = []
    for venv, pkgs in sorted(locked.items()):
        p = dest / f"{venv}.txt"
        body = "\n".join(f"{k}=={v}" for k, v in sorted(pkgs.items()))
        p.write_text(f"# Locked by infra/lock_deps.py from {source} — do not edit by hand\n{body}\n")
        written.append(p)
    return written


def fetch_log(session, region: str, project: str, build_id: str | None) -> tuple[str, list[str]]:
    cb = session.client("codebuild", region_name=region)
    if not build_id:
        ids = cb.list_builds_for_project(projectName=project, sortOrder="DESCENDING")["ids"]
        builds = cb.batch_get_builds(ids=ids[:20])["builds"] if ids else []
        ok = [b for b in builds if b["buildStatus"] == "SUCCEEDED"]
        if not ok:
            raise SystemExit(f"no successful build of {project} in {region}")
        build = max(ok, key=lambda b: b["endTime"])
    else:
        build = cb.batch_get_builds(ids=[build_id])["builds"][0]
    logs = session.client("logs", region_name=region)
    group, stream = build["logs"]["groupName"], build["logs"]["streamName"]
    lines, token = [], None
    while True:
        kw = {"logGroupName": group, "logStreamName": stream, "startFromHead": True}
        if token:
            kw["nextToken"] = token
        r = logs.get_log_events(**kw)
        lines += [e["message"] for e in r["events"]]
        if r["nextForwardToken"] == token:
            break
        token = r["nextForwardToken"]
    return build["id"], lines


def main() -> None:
    import boto3  # noqa: PLC0415
    import build_image  # noqa: PLC0415

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--flavor", required=True, choices=sorted(build_image.FLAVORS))
    ap.add_argument("--region", default="us-west-2")
    ap.add_argument("--profile")
    ap.add_argument("--build-id")
    a = ap.parse_args()
    spec = build_image.FLAVORS[a.flavor]
    session = boto3.Session(profile_name=a.profile) if a.profile else boto3.Session()
    build_id, lines = fetch_log(session, a.region, spec["project"], a.build_id)
    locked, warnings = parse_log(lines)
    if not locked:
        raise SystemExit(
            f"{build_id}: no 'Successfully installed' lines found (cached build? rebuild with --force first)"
        )
    dest = ROOT / Path(spec["buildspec"]).parent / "constraints"
    for p in write_constraints(dest, locked, build_id):
        print(f"[kiloframe] wrote {p.relative_to(ROOT)} ({len(p.read_text().splitlines()) - 1} packages)")
    for w in warnings:
        print(f"[kiloframe] note: {w}")
    dockerfile = (ROOT / Path(spec["buildspec"]).parent / "Dockerfile").read_text()
    churned = sorted({w.split(": ", 1)[1].split(" ", 1)[0] for w in warnings if "changes version" in w})
    loose = unpinned(churned, dockerfile)
    if loose:
        raise SystemExit(
            f"[kiloframe] these packages change version between steps and are NOT pinned in the Dockerfile: {loose}"
        )


if __name__ == "__main__":
    main()
