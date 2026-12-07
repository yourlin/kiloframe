"""Stage model weights from Hugging Face into same-region S3 (cold-start optimization 2).

Endpoints then read them through SageMaker ModelDataSource (uncompressed S3 prefix copied to /opt/ml/model
before the container starts) instead of downloading from Hugging Face on every cold start.

The copy runs **inside AWS** (CodeBuild project `kiloframe-stage-weights`), never through this laptop:
file by file — hf_hub_download one file → multipart upload to S3 → delete → next — so the build disk
never holds the whole model. The Hugging Face token (env HF_TOKEN or ~/.cache/huggingface/token) is
stored as an SSM SecureString `/kiloframe/hf-token` and handed to CodeBuild as a PARAMETER_STORE
variable; it never appears in plaintext environment variables, arguments or logs.

Destination: s3://<bucket>/<prefix>/weights/<key>/   (prefix image | video | music)
Completion marker: <destination>_MUSE_COMPLETE.json {key, repos[{repo,revision,subdir}], files, bytes, created}
Re-running with unchanged revisions is a no-op (skipped=true) unless --force. A complete copy with the same revisions
under a module's pre-rename prefix (deploy_common.LEGACY_MODULE_PREFIXES) is reused the same way: its URI is returned
with skipped=true and "legacy_prefix", so weights staged before the rename are not copied again. --list / --delete
also see the pre-rename prefixes.

  python infra/stage_weights.py --region us-west-2 --key zimage
  python infra/stage_weights.py --region us-west-2 --key custom-my-sdxl --repo org/model --module image \
      [--allow-patterns "*.json,*.safetensors"] [--ignore-patterns "assets/*"]
  python infra/stage_weights.py --region us-west-2 --list                 # read-only inventory
  python infra/stage_weights.py --region us-west-2 --delete --key K [--yes]  # plan without --yes
Last STDOUT line: MUSE_RESULT {"weights_s3_uri","key","bytes","files","skipped","build_id",...}
  --list   → {"items":[{"key","module","s3_uri","complete","bytes","created","repos"}]}
  --delete → {"deleted_objects","bytes"} or {"plan":{...}}
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "common"))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402

PROJECT = f"{dc.PREFIX}-stage-weights"
ROLE_NAME = f"{dc.ROLE_PREFIX}WeightsStagingRole"
POLICY_NAME = f"{dc.ROLE_PREFIX}WeightsStaging"
TOKEN_PARAM = f"{dc.SSM_PREFIX}/hf-token"
MARKER = "_MUSE_COMPLETE.json"
BUILD_IMAGE = "aws/codebuild/standard:7.0"
ACE_STEP_MAIN = {
    "repo": "ACE-Step/Ace-Step1.5",
    "revision": "19671f406d603126926c1b7e2adc169acbcade22",
    "subdir": "",
    "ignore": ["*.md"],
}
# key -> S3 prefix + Hugging Face sources, each pinned to a commit. Patterns use fnmatch against repo paths. Only permissively licensed
# models are built in; anything else comes from the user's model config (config/models.local.yaml → --spec-file).
KEYS = {
    "zimage": {
        "prefix": "image",
        "sources": [
            {
                "repo": "Tongyi-MAI/Z-Image-Turbo",
                "revision": "f332072aa78be7aecdf3ee76d5c247082da564a6",
                "subdir": "",
                "ignore": ["assets/*", "*.md"],
            }
        ],
    },
    "flux2-klein": {
        "prefix": "image",
        "sources": [
            {
                "repo": "black-forest-labs/FLUX.2-klein-4B",
                "revision": "e7b7dc27f91deacad38e78976d1f2b499d76a294",
                "subdir": "",
                "ignore": ["assets/*"],
            }
        ],
    },
    # Wan2.2 A14B (Apache-2.0): T2V + I2V high/low-noise experts (GGUF Q8_0, ~15.4 GB each) + umT5 Q8 + Wan2.1 VAE
    # Digital human InfiniteTalk (Apache-2.0): Wan2.1-I2V-14B-480P base + InfiniteTalk weights + chinese-wav2vec2-base (MIT), ~93 GB
    "infinitetalk": {
        "prefix": "video",
        "sources": [
            {
                "repo": "Wan-AI/Wan2.1-I2V-14B-480P",
                "revision": "6b73f84e66371cdfe870c72acd6826e1d61cf279",
                "subdir": "Wan2.1-I2V-14B-480P/",
                "ignore": ["assets/*", "examples/*", "*.md"],
            },
            {
                "repo": "TencentGameMate/chinese-wav2vec2-base",
                "revision": "3991242c806928916fff4a8c0e4f76acf661b743",
                "subdir": "chinese-wav2vec2-base/",
                "ignore": ["*fairseq-ckpt.pt", "*.md"],
            },
            {
                "repo": "MeiGen-AI/InfiniteTalk",
                "revision": "d59847ebdacf19245bfca3fb23311c0cada8378a",
                "subdir": "InfiniteTalk/",
                "allow": ["single/infinitetalk.safetensors"],
            },
        ],
    },
    # Music ACE-Step 1.5 (code + weights MIT): main repo = 2B turbo DiT + VAE + Qwen3-Embedding-0.6B + 5Hz LM 1.7B, ~10.1 GB.
    # Upstream requires all four at startup, so the XL key adds the XL-sft DiT (~20 GB) + 4B LM (~8.4 GB) on top, ~38.5 GB total.
    "ace-step-15": {"prefix": "music", "sources": [ACE_STEP_MAIN]},
    "ace-step-15-xl": {
        "prefix": "music",
        "sources": [
            ACE_STEP_MAIN,
            {
                "repo": "ACE-Step/acestep-v15-xl-sft",
                "revision": "d06de46b4622f781cf07f4a013a67d591ca52819",
                "subdir": "acestep-v15-xl-sft/",
                "ignore": ["*.md"],
            },
            {
                "repo": "ACE-Step/acestep-5Hz-lm-4B",
                "revision": "0a3ec94b557aea7d508da38b31cfe7341f6ff737",
                "subdir": "acestep-5Hz-lm-4B/",
                "ignore": ["*.md"],
            },
        ],
    },
    "wan22-a14b-q8": {
        "prefix": "video",
        "sources": [
            {
                "repo": "QuantStack/Wan2.2-T2V-A14B-GGUF",
                "revision": "73eafba53a1a8f29254e4c77f92e74ea27d7cd6f",
                "subdir": "",
                "files": ["Wan2.2-T2V-A14B-HighNoise-Q8_0.gguf", "Wan2.2-T2V-A14B-LowNoise-Q8_0.gguf"],
            },
            {
                "repo": "QuantStack/Wan2.2-I2V-A14B-GGUF",
                "revision": "6c6717459277b9cd1f72579d78a0fd62a79e57dc",
                "subdir": "",
                "files": ["Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf", "Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf"],
            },
            {
                "repo": "city96/umt5-xxl-encoder-gguf",
                "revision": "b535255bee98c2b0a59ea7c0ae2dcd0c6657b3b7",
                "subdir": "",
                "files": ["umt5-xxl-encoder-Q8_0.gguf"],
            },
            # Repo was renamed to Comfy-Org/Wan-2.1 (Hugging Face redirects); the old name is kept so weights staged under it are reused
            {
                "repo": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
                "revision": "123acf1cc74bccbb9bfff8ac1ee72edc08c2341d",
                "subdir": "",
                "files": ["wan_2.1_vae.safetensors"],
            },
        ],
    },
}


MODULE_PREFIX = {m: m for m in dc.MODULES}  # module -> S3 prefix for new copies
PREFIX_MODULE = dict(dc.PREFIX_TO_MODULE)  # every readable prefix (new + pre-rename) -> module
CUSTOM_RE = re.compile(r"^custom-[a-z0-9][a-z0-9-]{0,40}$")


def _split_patterns(text):
    return [x.strip() for x in (text or "").split(",") if x.strip()]


SPEC_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}$")


def load_spec_file(path, key):
    """Weights list for a model from the user's model config (config/models.local.yaml → JSON written by the server):
    {"prefix": "image|video|music", "sources": [{"repo", "revision"?, "subdir"?, "files"? | "allow"?, "ignore"?}]}
    A pre-rename prefix is accepted and mapped to its module's new prefix (an existing legacy copy is still reused)."""
    if key in KEYS:
        raise cli.UsageError(f"--key {key} is a built-in key; use a different weightsKey for a custom model")
    if not SPEC_KEY_RE.match(key or ""):
        raise cli.UsageError("--key must be lowercase letters, digits and '-' (max 61 chars)")
    with open(path, encoding="utf-8") as f:
        spec = json.load(f)
    if spec.get("prefix") not in PREFIX_MODULE:
        raise cli.UsageError(f"spec prefix must be one of {', '.join(sorted(MODULE_PREFIX.values()))}")
    sources = spec.get("sources")
    if not isinstance(sources, list) or not sources:
        raise cli.UsageError("spec needs at least one source")
    out = []
    for src in sources:
        if not isinstance(src, dict) or not src.get("repo"):
            raise cli.UsageError("every source needs a Hugging Face repo id")
        item = {"repo": str(src["repo"]), "subdir": str(src.get("subdir") or "")}
        if item["subdir"] and not item["subdir"].endswith("/"):
            item["subdir"] += "/"
        if ".." in item["subdir"].split("/"):
            raise cli.UsageError("subdir must not contain '..'")
        for k in ("files", "allow", "ignore"):
            if src.get(k):
                item[k] = [str(x) for x in src[k]]
        if src.get("revision"):
            item["revision"] = str(src["revision"])
        out.append(item)
    res = {"prefix": MODULE_PREFIX[PREFIX_MODULE[spec["prefix"]]], "sources": out}
    if spec.get("gatedHint"):
        res["gated_hint"] = str(spec["gatedHint"])[:300]
    return res


def key_spec(args):
    """Predefined key from KEYS, a --spec-file from the user's model config, or a custom-<slug> key built from
    --repo/--module/--allow/--ignore patterns."""
    if getattr(args, "spec_file", None):
        return load_spec_file(args.spec_file, args.key)
    if args.key in KEYS:
        return KEYS[args.key]
    if not CUSTOM_RE.match(args.key or ""):
        raise cli.UsageError(
            f"--key must be one of {', '.join(sorted(KEYS))} or custom-<slug> (lowercase, digits, '-')"
        )
    if not args.repo or not args.module:
        raise cli.UsageError("custom keys need --repo <hf_repo_id> and --module {image,music,video}")
    src = {"repo": args.repo, "subdir": ""}
    if args.allow_patterns:
        src["allow"] = _split_patterns(args.allow_patterns)
    src["ignore"] = _split_patterns(args.ignore_patterns) or ["assets/*", "*.md"]
    return {"prefix": MODULE_PREFIX[args.module], "sources": [src]}


class StageError(RuntimeError):
    def __init__(self, msg, hint=None):
        super().__init__(msg)
        self.hint = hint


# --------------------------------------------------------------------------------------------
# Hugging Face metadata (read-only, small) — tests replace HF_GET
# --------------------------------------------------------------------------------------------
def _hf_get(url, token):
    if not url.startswith("https://huggingface.co/api/"):  # metadata comes only from the Hugging Face API over HTTPS
        raise StageError(f"refusing to fetch {url.split('?')[0]}: not a Hugging Face API URL")
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"} if token else {})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:  # nosec B310 - URL checked above to start with https://huggingface.co/api/  # nosemgrep: dynamic-urllib-use-detected
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise StageError(f"Hugging Face API {e.code} for {url.split('/api/models/')[-1]}") from e


HF_GET = _hf_get


def repo_info(repo, revision, token, gated_hint=None):
    """{sha, files:[{path,size}]} for repo@revision. 401/403 on gated repos → hint."""
    url = f"https://huggingface.co/api/models/{repo}/revision/{urllib.parse.quote(revision, safe='')}?blobs=true"
    try:
        d = HF_GET(url, token)
    except StageError as e:
        if any(code in str(e) for code in (" 401 ", " 403 ")):
            raise StageError(
                f"cannot access {repo} (gated repo or token lacks permission)",
                gated_hint
                or "Check that the Hugging Face token is valid and that you accepted the licence on the model page.",
            ) from e
        raise
    files = [
        {"path": s["rfilename"], "size": s.get("size") or (s.get("lfs") or {}).get("size") or 0}
        for s in d.get("siblings", [])
    ]
    return {"sha": d.get("sha") or revision, "files": files}


def select_files(source, files):
    """Apply allow / ignore / explicit basenames to the repo listing."""
    if source.get("files"):
        picked = []
        for name in source["files"]:
            hits = sorted((f for f in files if f["path"].rsplit("/", 1)[-1] == name), key=lambda f: len(f["path"]))
            if not hits:
                raise StageError(f"{name} not found in {source['repo']}")
            picked.append(hits[0])
        return picked
    out = files
    if source.get("allow"):
        out = [f for f in out if any(fnmatch.fnmatch(f["path"], pat) for pat in source["allow"])]
    if source.get("ignore"):
        out = [f for f in out if not any(fnmatch.fnmatch(f["path"], pat) for pat in source["ignore"])]
    out = [f for f in out if f["path"] not in (".gitattributes",)]
    if not out:
        raise StageError(f"no files selected from {source['repo']}")
    return out


def build_plan(key, revision, token, spec=None):
    spec = spec or KEYS[key]
    repos, items = [], []
    for src in spec["sources"]:
        info = repo_info(src["repo"], src.get("revision") or revision, token, spec.get("gated_hint"))
        chosen = select_files(src, info["files"])
        repos.append({"repo": src["repo"], "revision": info["sha"], "subdir": src["subdir"]})
        for f in chosen:
            # explicit-file sources land flat at the destination root; repo mirrors keep their relative paths
            rel = f["path"].rsplit("/", 1)[-1] if src.get("files") else f["path"]
            items.append(
                {
                    "repo": src["repo"],
                    "revision": info["sha"],
                    "path": f["path"],
                    "dest": src["subdir"] + rel,
                    "size": f["size"],
                }
            )
    return {"key": key, "repos": repos, "files": items, "bytes": sum(i["size"] for i in items)}


# --------------------------------------------------------------------------------------------
# AWS side
# --------------------------------------------------------------------------------------------
WORKER = r"""
import json, os, sys, time, boto3, shutil
from huggingface_hub import hf_hub_download
plan = json.loads(open("/tmp/plan.json").read())
bucket, base = plan["bucket"], plan["dest_prefix"]
token = os.environ.get("HF_TOKEN") or None
s3 = boto3.client("s3")
done = 0
for i, f in enumerate(plan["files"], 1):
    work = "/tmp/w"
    shutil.rmtree(work, ignore_errors=True)
    local = hf_hub_download(f["repo"], f["path"], revision=f["revision"], token=token, local_dir=work)
    s3.upload_file(local, bucket, base + f["dest"])
    done += os.path.getsize(local)
    shutil.rmtree(work, ignore_errors=True)
    print(f"[{i}/{len(plan['files'])}] {f['dest']} ({done / 1e9:.1f} GB)", flush=True)
marker = {k: plan[k] for k in ("key", "repos", "bytes")}
marker.update({"files": len(plan["files"]), "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
s3.put_object(Bucket=bucket, Key=base + "_MUSE_COMPLETE.json", Body=json.dumps(marker).encode())
print("staging complete", flush=True)
"""

BUILDSPEC = """version: 0.2
phases:
  install:
    commands:
      - pip install --quiet --upgrade "huggingface_hub>=0.36" hf_transfer boto3
  build:
    commands:
      - aws s3 cp "$PLAN_URI" /tmp/plan.json
      - aws s3 cp "$WORKER_URI" /tmp/stage.py
      - HF_HUB_ENABLE_HF_TRANSFER=1 python3 /tmp/stage.py
"""


def staging_policy(part, region, account, bucket, prefix):
    weights = f"arn:{part}:s3:::{bucket}/{prefix}/weights/*"
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "Logs",
                "Effect": "Allow",
                "Action": ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
                "Resource": f"arn:{part}:logs:{region}:{account}:log-group:/aws/codebuild/{PROJECT}*",
            },
            {
                "Sid": "WeightsWrite",
                "Effect": "Allow",
                "Action": ["s3:PutObject", "s3:GetObject", "s3:AbortMultipartUpload"],
                "Resource": weights,
            },
            {
                "Sid": "WeightsList",
                "Effect": "Allow",
                "Action": "s3:ListBucket",
                "Resource": f"arn:{part}:s3:::{bucket}",
                "Condition": {"StringLike": {"s3:prefix": [f"{prefix}/weights/*"]}},
            },
            {
                "Sid": "HfToken",
                "Effect": "Allow",
                "Action": ["ssm:GetParameter", "ssm:GetParameters"],
                "Resource": f"arn:{part}:ssm:{region}:{account}:parameter{TOKEN_PARAM}",
            },
            {
                "Sid": "HfTokenDecrypt",
                "Effect": "Allow",
                "Action": "kms:Decrypt",
                "Resource": "*",
                "Condition": {"StringEquals": {"kms:ViaService": f"ssm.{region}.amazonaws.com"}},
            },
        ],
    }


def ensure_staging_role(iam, policy, prefix, account=None):
    trust = dc.service_trust("codebuild.amazonaws.com", account)
    try:
        role = iam.get_role(RoleName=ROLE_NAME)["Role"]
        fresh = False
        dc.ensure_trust(iam, {"RoleName": ROLE_NAME, **role}, trust)
    except Exception as e:  # noqa: BLE001
        if cli.error_code(e) != "NoSuchEntity":
            raise
        role = iam.create_role(
            **dc.role_boundary_kwargs(),
            RoleName=ROLE_NAME,
            AssumeRolePolicyDocument=json.dumps(trust),
            Description="Kiloframe: copy model weights from Hugging Face to S3",
            Tags=[{"Key": dc.TAG, "Value": "weights-staging"}],
        )["Role"]
        fresh = True
        cli.log(f"created IAM role {ROLE_NAME}")
    name = f"{POLICY_NAME}-{prefix}"
    try:
        current = iam.get_role_policy(RoleName=ROLE_NAME, PolicyName=name)["PolicyDocument"]
        current = json.loads(current) if isinstance(current, str) else current
    except Exception:  # noqa: BLE001
        current = None
    if fresh or current != policy:
        iam.put_role_policy(RoleName=ROLE_NAME, PolicyName=name, PolicyDocument=json.dumps(policy))
        cli.log(f"staging role policy {name} updated; waiting 30s for IAM propagation")
        cli.SLEEP(30)
    return role["Arn"]


def ensure_project(cb, role_arn, timeout_min):
    spec = dict(
        name=PROJECT,
        description="Kiloframe: stage Hugging Face weights into S3 (file by file)",
        source={"type": "NO_SOURCE", "buildspec": BUILDSPEC},
        artifacts={"type": "NO_ARTIFACTS"},
        environment={"type": "LINUX_CONTAINER", "image": BUILD_IMAGE, "computeType": "BUILD_GENERAL1_LARGE"},
        serviceRole=role_arn,
        timeoutInMinutes=max(5, min(timeout_min, 480)),
    )
    if cb.batch_get_projects(names=[PROJECT]).get("projects"):
        cb.update_project(**spec)
    else:
        cb.create_project(**spec, tags=[{"key": dc.TAG, "value": "weights-staging"}])
        cli.log(f"created CodeBuild project {PROJECT}")


def read_marker(s3, bucket, key):
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read())
    except Exception as e:  # noqa: BLE001
        if cli.error_code(e) in ("NoSuchKey", "404", "NotFound"):
            return None
        raise


def same_revisions(marker, plan):
    norm = lambda rs: sorted((r["repo"], r["revision"], r.get("subdir", "")) for r in rs)  # noqa: E731
    return bool(marker) and norm(marker.get("repos", [])) == norm(plan["repos"])


def log_tail(logs, build, n=30):
    info = build.get("logs") or {}
    if not info.get("groupName") or not info.get("streamName"):
        return ""
    try:
        ev = logs.get_log_events(
            logGroupName=info["groupName"], logStreamName=info["streamName"], limit=n, startFromHead=False
        )
        return "\n".join(e["message"].rstrip() for e in ev.get("events", []))
    except Exception:  # noqa: BLE001
        return ""


def wait_build(cb, logs, build_id, timeout_min):
    started, last_phase = time.monotonic(), None
    while True:
        b = dc.call_retrying_offline(
            lambda: cb.batch_get_builds(ids=[build_id])["builds"][0],
            what=f"weights copy {build_id}",
            sleep=cli.SLEEP,
            log=cli.log,
        )
        phase, status = b.get("currentPhase"), b.get("buildStatus")
        if phase != last_phase:
            cli.log(f"CodeBuild {build_id.split(':')[-1]}: {phase}")
            last_phase = phase
        if status == "SUCCEEDED":
            return b
        if status in ("FAILED", "FAULT", "STOPPED", "TIMED_OUT"):
            tail = log_tail(logs, b)
            raise StageError(
                f"weight staging build {status}" + (f":\n{tail}" if tail else ""),
                "See the build logs of the CodeBuild project kiloframe-stage-weights; gated models need their licence accepted on Hugging Face first.",
            )
        if (time.monotonic() - started) / 60 > timeout_min:
            cb.stop_build(id=build_id)
            raise StageError(f"weight staging exceeded {timeout_min} min (build stopped)")
        cli.SLEEP(15)


def _iter_objects(s3, bucket, prefix):
    token = None
    while True:
        kw = {"Bucket": bucket, "Prefix": prefix}
        if token:
            kw["ContinuationToken"] = token
        r = s3.list_objects_v2(**kw)
        yield from r.get("Contents", [])
        if not r.get("IsTruncated"):
            return
        token = r.get("NextContinuationToken")


def list_weights(s3, bucket):
    items = []
    for prefix, module in PREFIX_MODULE.items():
        groups = {}
        for o in _iter_objects(s3, bucket, f"{prefix}/weights/"):
            rest = o["Key"][len(f"{prefix}/weights/") :]
            key = rest.split("/", 1)[0]
            if not key or key == "_staging":
                continue
            g = groups.setdefault(key, {"bytes": 0, "marker": False})
            g["bytes"] += o.get("Size", 0)
            g["marker"] = g["marker"] or rest == f"{key}/{MARKER}"
        for key, g in sorted(groups.items()):
            marker = read_marker(s3, bucket, f"{prefix}/weights/{key}/{MARKER}") if g["marker"] else None
            items.append(
                {
                    "key": key,
                    "module": module,
                    "s3_uri": f"s3://{bucket}/{prefix}/weights/{key}/",
                    "complete": bool(marker),
                    "status": "complete" if marker else "partial",
                    "bytes": g["bytes"],
                    "created": (marker or {}).get("created"),
                    "repos": (marker or {}).get("repos", []),
                }
            )
    return items


def candidate_prefixes(prefix):
    """New prefix first, then the module's pre-rename prefixes."""
    return [prefix, *dc.legacy_prefixes(PREFIX_MODULE[prefix])]


def find_prefix(s3, bucket, key, module=None):
    """Prefix holding the staged copy of key. Built-in keys / --module check the new prefix, then the legacy ones."""
    if key in KEYS or module:
        wanted = KEYS[key]["prefix"] if key in KEYS else MODULE_PREFIX[module]
        candidates = candidate_prefixes(wanted)
    else:
        candidates, wanted = list(PREFIX_MODULE), None
    for prefix in candidates:
        if s3.list_objects_v2(Bucket=bucket, Prefix=f"{prefix}/weights/{key}/", MaxKeys=1).get("KeyCount", 0):
            return prefix
    if wanted:
        return wanted
    raise StageError(f"no staged weights found for {key}")


def find_legacy_copy(s3, bucket, key, prefix, plan=None):
    """(legacy prefix, marker) of a complete copy of key under a pre-rename prefix — with the same revisions as plan
    when given — or (None, None)."""
    for legacy in candidate_prefixes(prefix)[1:]:
        marker = read_marker(s3, bucket, f"{legacy}/weights/{key}/{MARKER}")
        if marker and (plan is None or same_revisions(marker, plan)):
            return legacy, marker
    return None, None


def delete_weights(s3, bucket, key, prefix, yes):
    targets = [f"{prefix}/weights/{key}/", f"{prefix}/weights/_staging/{key}/"]
    objs = [o for t in targets for o in _iter_objects(s3, bucket, t)]
    total = sum(o.get("Size", 0) for o in objs)
    if not yes:
        cli.log(f"[plan] delete {len(objs)} objects ({total / 1e9:.2f} GB) under s3://{bucket}/{targets[0]}")
        return {"plan": {"key": key, "s3_uri": f"s3://{bucket}/{targets[0]}", "objects": len(objs), "bytes": total}}
    for i in range(0, len(objs), 1000):
        s3.delete_objects(
            Bucket=bucket, Delete={"Objects": [{"Key": o["Key"]} for o in objs[i : i + 1000]], "Quiet": True}
        )
    cli.log(f"deleted {len(objs)} objects ({total / 1e9:.2f} GB) under s3://{bucket}/{targets[0]}")
    return {"key": key, "deleted_objects": len(objs), "bytes": total}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--key", help=f"{', '.join(sorted(KEYS))} or custom-<slug>")
    p.add_argument("--spec-file", help="weights list for a model from the user's model config (JSON)")
    p.add_argument("--repo", help="custom keys: Hugging Face repo id")
    p.add_argument("--module", choices=sorted(MODULE_PREFIX), help="custom keys: image | music | video")
    p.add_argument("--allow-patterns", help="custom keys: comma-separated glob patterns to include")
    p.add_argument("--ignore-patterns", help="custom keys: comma-separated glob patterns to exclude")
    p.add_argument("--list", action="store_true", help="read-only inventory of staged weights")
    p.add_argument("--delete", action="store_true", help="delete a staged weights prefix (needs --yes)")
    p.add_argument("--yes", action="store_true")
    p.add_argument("--region")
    p.add_argument("--profile")
    p.add_argument("--bucket")
    p.add_argument("--revision", default="main")
    p.add_argument("--force", action="store_true")
    p.add_argument("--timeout-min", type=int, default=120)
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)

    session = cli.session(args.profile, args.region)
    region = session.region_name
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    s3 = session.client("s3")
    if args.list:
        items = list_weights(s3, bucket)
        cli.log(f"{len(items)} staged weight sets in s3://{bucket}")
        return {"bucket": bucket, "items": items}
    if not args.key:
        raise cli.UsageError("--key is required (or use --list)")
    if args.delete:
        return delete_weights(s3, bucket, args.key, find_prefix(s3, bucket, args.key, args.module), args.yes)
    spec = key_spec(args)
    prefix = spec["prefix"]
    dest_prefix = f"{prefix}/weights/{args.key}/"
    uri = f"s3://{bucket}/{dest_prefix}"
    token, source = dc.resolve_hf_token()
    cli.log(f"key={args.key} → {uri} (hf_token={'****** from ' + source if token else 'not set'})")

    try:
        plan = build_plan(args.key, args.revision, token, spec)
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        if isinstance(e, urllib.error.HTTPError):
            raise
        # Hugging Face unreachable from this machine: an already complete staged copy is still usable
        # (the endpoint loads from S3, not from Hugging Face). Without one there is nothing to fall back on.
        marker, offline_uri, legacy = read_marker(s3, bucket, dest_prefix + MARKER), uri, None
        if not marker and not args.force:
            legacy, marker = find_legacy_copy(s3, bucket, args.key, prefix)
            offline_uri = f"s3://{bucket}/{legacy}/weights/{args.key}/" if legacy else uri
        if not marker or args.force:
            raise
        cli.log(
            f"WARNING Hugging Face unreachable ({getattr(e, 'reason', e)}); reusing the complete staged copy "
            f"{offline_uri} (revisions {marker.get('repos') or marker.get('revisions')}) without re-checking"
        )
        return {
            "weights_s3_uri": offline_uri,
            "key": args.key,
            "module": PREFIX_MODULE[prefix],
            "bytes": marker.get("bytes"),
            "files": len(marker.get("files") or []) if isinstance(marker.get("files"), list) else marker.get("files"),
            "revisions": {r["repo"]: r["revision"] for r in marker.get("repos", []) if isinstance(r, dict)},
            "build_id": None,
            "skipped": True,
            "offline": True,
            **({"legacy_prefix": legacy} if legacy else {}),
        }
    cli.log(
        f"{len(plan['files'])} files, {plan['bytes'] / 1e9:.1f} GB from {', '.join(r['repo'] + '@' + r['revision'][:10] for r in plan['repos'])}"
    )
    marker = read_marker(s3, bucket, dest_prefix + MARKER)
    base = {
        "weights_s3_uri": uri,
        "key": args.key,
        "module": PREFIX_MODULE[prefix],
        "bytes": plan["bytes"],
        "files": len(plan["files"]),
        "revisions": {r["repo"]: r["revision"] for r in plan["repos"]},
        "build_id": None,
    }
    if same_revisions(marker, plan) and not args.force:
        cli.log("already staged with the same revisions — skipping")
        return {**base, "skipped": True}
    if not args.force:
        legacy, _ = find_legacy_copy(s3, bucket, args.key, prefix, plan)
        if legacy:
            legacy_uri = f"s3://{bucket}/{legacy}/weights/{args.key}/"
            cli.log(
                f"already staged with the same revisions under the pre-rename prefix {legacy}/ — reusing {legacy_uri}"
            )
            return {**base, "weights_s3_uri": legacy_uri, "skipped": True, "legacy_prefix": legacy}
    if args.dry_run:
        for f in plan["files"][:50]:
            cli.log(f"[dry-run] {f['repo']}/{f['path']} → {uri}{f['dest']}")
        return {**base, "skipped": False, "dry_run": True}

    part = cli.partition(region)
    role_arn = ensure_staging_role(
        session.client("iam"), staging_policy(part, region, account, bucket, prefix), prefix, account=account
    )
    env = []
    if token:
        session.client("ssm").put_parameter(
            Name=TOKEN_PARAM,
            Value=token,
            Type="SecureString",
            Overwrite=True,
            Description="Kiloframe: Hugging Face token for weight staging",
        )
        cli.log(f"stored Hugging Face token as SSM SecureString {TOKEN_PARAM}")
        env.append({"name": "HF_TOKEN", "value": TOKEN_PARAM, "type": "PARAMETER_STORE"})
    staging = f"{prefix}/weights/_staging/{args.key}/"
    plan_doc = {**plan, "bucket": bucket, "dest_prefix": dest_prefix}
    s3.put_object(Bucket=bucket, Key=staging + "plan.json", Body=json.dumps(plan_doc).encode())
    s3.put_object(Bucket=bucket, Key=staging + "stage.py", Body=WORKER.encode())
    env += [
        {"name": "PLAN_URI", "value": f"s3://{bucket}/{staging}plan.json", "type": "PLAINTEXT"},
        {"name": "WORKER_URI", "value": f"s3://{bucket}/{staging}stage.py", "type": "PLAINTEXT"},
    ]
    cb = session.client("codebuild")
    ensure_project(cb, role_arn, args.timeout_min)
    build = cb.start_build(projectName=PROJECT, environmentVariablesOverride=env)["build"]
    cli.log(f"started CodeBuild {build['id']} (copy runs inside AWS, not through this machine)")
    wait_build(cb, session.client("logs"), build["id"], args.timeout_min)
    if not read_marker(s3, bucket, dest_prefix + MARKER):
        raise StageError("build succeeded but the completion marker is missing")
    return {**base, "skipped": False, "build_id": build["id"]}


if __name__ == "__main__":
    sys.exit(cli.run(main))
