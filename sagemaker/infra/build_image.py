#!/usr/bin/env python3
"""Build a Kiloframe SageMaker runtime image with AWS CodeBuild (in-region, no local Docker).

Every module runs from a prebuilt image with all Python dependencies baked in, so a cold start never runs
pip. Built-in flavors (ECR repo kiloframe-<flavor>, CodeBuild project kiloframe-<flavor>-build):

  image       image  (diffusers)                       image/byoc/   S3 prefix image/
  video       video  (stable-diffusion.cpp, GGUF)      video/sdcpp/  S3 prefix video/
  video-plus  video  + PyTorch extras (upscale, lipsync, speech, separate)  video/sdcpp/
  avatar      video  (InfiniteTalk digital human)      avatar/       S3 prefix video/
  music       music  (ACE-Step 1.5 songs)              music/        S3 prefix music/

Old flavor names h3-sdcpp / h3-sdcpp-plus are accepted as aliases of video / video-plus.

Extensions: every sagemaker/extensions/<ext>/flavors.py may register more flavors (FLAVORS dict, same keys as below
minus repo/project). For the video flavors, files in sagemaker/extensions/<ext>/sdcpp/ are added to the archive under
video/sdcpp/ext/ (copied into /opt/program by the Dockerfile), so extension runners ship in the same image. Without
sagemaker/extensions/ the public flavors build exactly the public sources.

Steps (idempotent; everything is reused on re-run):
  1. ECR repository for the flavor (scanOnPush).
  2. Tag = src-<sha256 of the flavor's source files + base-image build args>[:12] unless --tag. If the tag already
     exists in ECR the build is skipped (unchanged sources => no rebuild); --force rebuilds.
  3. Zip the flavor's files (archive root mirrors sagemaker/) -> s3://<bucket>/<prefix>/build/source-<hash>.zip
  4. One shared CodeBuild service role KiloframeCodeBuildRole (least privilege: logs of the studio build projects,
     push to the studio repos, read <prefix>/build/* for the studio prefixes) and one project per flavor.
  5. Start the build and poll every 15 s (phase changes are logged), stop it after --timeout-min.

  python infra/build_image.py --flavor image --region us-west-2 [--profile p] [--bucket b] [--force] [--dry-run]

Last STDOUT line: MUSE_RESULT {"image_uri","flavor","repo","tag","skipped","build_id"}  (or MUSE_ERROR, exit 1)
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import sys
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "common"))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402

BUILD_ROLE = f"{dc.ROLE_PREFIX}CodeBuildRole"
BUILD_POLICY = f"{dc.ROLE_PREFIX}CodeBuildAccess"
CODEBUILD_IMAGE = "aws/codebuild/standard:7.0"

# Base-image build args. They are part of the tag hash, so bumping one rebuilds the image.
DEFAULT_SDCPP_REF = "58bb3c1b1cd4749e94e39f537e9adfce295dcaee"  # stable-diffusion.cpp master-1050 (2026-11-04), verified with Wan2.2 A14B GGUF
DEFAULT_DIFFUSERS_REF = "86ef420b17363c28e36ebad6b58555e9aa8feda2"  # diffusers main @ 2026-11-02 (ZImage / Flux2 / ModularPipeline; needs transformers 5.x)
VIDEO_EXTRAS = "upscale,lipsync,speech,separate"
DEFAULT_ACESTEP_REF = "ca1e85fe9430179831e6bc6be790c332190a3866"  # ACE-Step-1.5 main @ 2026-08-29 (MIT)

# name -> spec. repo / project are derived from the name (kiloframe-<name>, kiloframe-<name>-build).
#   prefix   S3 prefix for the build source zip; dirs  copied recursively; files  single files (archive paths)
#   ext_dir  optional: (subdir of each extension, archive dir) — extension files merged into this flavor
_VIDEO_FILES = ["common/studio_runtime.py", "image/upscale.py", "image/seedvr2.py"]
BUILTIN_FLAVORS = {
    "image": {
        "prefix": "image",
        "buildspec": "image/byoc/buildspec.yml",
        "compute": "BUILD_GENERAL1_LARGE",
        "dirs": ["image/byoc"],
        "files": [
            "common/studio_runtime.py",
            "image/image_runner.py",
            "image/upscale.py",
            "image/seedvr2.py",
            "image/cutout.py",
        ],
        "args": {"DIFFUSERS_REF": DEFAULT_DIFFUSERS_REF},
    },
    "video": {
        "prefix": "video",
        "buildspec": "video/sdcpp/buildspec.yml",
        "compute": "BUILD_GENERAL1_2XLARGE",
        "dirs": ["video/sdcpp"],
        "files": _VIDEO_FILES,
        "ext_dir": ("sdcpp", "video/sdcpp/ext"),
        "args": {"SDCPP_REF": DEFAULT_SDCPP_REF},
    },
    # Capability profile "video: generation + upscale": same Dockerfile, plus PyTorch + spandrel + video upscale / lip-sync / speech / stems
    "video-plus": {
        "prefix": "video",
        "buildspec": "video/sdcpp/buildspec.yml",
        "compute": "BUILD_GENERAL1_2XLARGE",
        "dirs": ["video/sdcpp"],
        "files": _VIDEO_FILES,
        "ext_dir": ("sdcpp", "video/sdcpp/ext"),
        "args": {"SDCPP_REF": DEFAULT_SDCPP_REF, "MUSE_EXTRAS": VIDEO_EXTRAS},
    },
    # Digital human (InfiniteTalk, Apache-2.0): separate image, runs on ml.g7e (96 GB)
    "avatar": {
        "prefix": "video",
        "buildspec": "avatar/buildspec.yml",
        "compute": "BUILD_GENERAL1_LARGE",
        "dirs": ["avatar"],
        "files": ["common/studio_runtime.py"],
        "args": {"INFINITETALK_REF": "50aa0a94184315407a991ae804d9b58d6d311ba8"},
    },
    # Music (ACE-Step 1.5, MIT): separate image, upstream code fetched at a pinned commit; weights mounted from S3 (stage key ace-step-15)
    "music": {
        "prefix": "music",
        "buildspec": "music/buildspec.yml",
        "compute": "BUILD_GENERAL1_LARGE",
        "dirs": ["music"],
        "files": ["common/studio_runtime.py"],
        "args": {"ACESTEP_REF": DEFAULT_ACESTEP_REF},
    },
}
# old flavor names (before the neutral rename) -> current flavor
ALIASES = {"h3-sdcpp": "video", "h3-sdcpp-plus": "video-plus"}


def _with_names(name, spec):
    return {"repo": f"{dc.PREFIX}-{name}", "project": f"{dc.PREFIX}-{name}-build", **spec}


def load_flavors(extensions=None):
    """Built-in flavors + those registered by sagemaker/extensions/*/flavors.py (only when the directory exists)."""
    flavors = {name: _with_names(name, spec) for name, spec in BUILTIN_FLAVORS.items()}
    for ext in dc.load_extensions("flavors") if extensions is None else extensions:
        for name, spec in getattr(ext, "FLAVORS", {}).items():
            if name in flavors or name in ALIASES:
                raise RuntimeError(f"extension {ext.EXTENSION_NAME}: flavor {name} already exists")
            flavors[name] = _with_names(name, spec)
    return flavors


FLAVORS = load_flavors()
ALL_REPOS = sorted({f["repo"] for f in FLAVORS.values()})
ALL_PREFIXES = list(dc.ALL_PREFIXES)  # build sources: every studio prefix, new + pre-rename
ALL_PROJECTS = sorted({f["project"] for f in FLAVORS.values()})


def canonical(flavor):
    return ALIASES.get(flavor, flavor)


def _skip(rel_parts):
    return any((x.startswith(".") and x != ".keep") or x == "__pycache__" for x in rel_parts)


def extension_files(subdir, extensions_dir=None):
    """Top-level files of sagemaker/extensions/<ext>/<subdir>/ for every extension (sorted)."""
    root = Path(extensions_dir) if extensions_dir else ROOT / "extensions"
    out = []
    if root.is_dir():
        for ext in sorted(d for d in root.iterdir() if d.is_dir()):
            src = ext / subdir
            if src.is_dir():
                out += [f for f in sorted(src.iterdir()) if f.is_file() and not _skip([f.name]) and f.suffix != ".pyc"]
    return out


def source_files(flavor="video"):
    """(archive path, file) pairs; the archive root mirrors sagemaker/ so Dockerfile COPY paths match."""
    spec = FLAVORS[canonical(flavor)]
    files = [(arc, ROOT / arc) for arc in spec["files"]]
    for d in spec["dirs"]:
        # recursive so that subdirectories such as constraints/ (dependency locks) travel with the build
        for f in sorted((ROOT / d).rglob("*")):
            rel = f.relative_to(ROOT / d)
            if f.is_file() and not _skip(rel.parts) and f.suffix != ".pyc":
                files.append((f"{d}/{rel.as_posix()}", f))
    if spec.get("ext_dir"):
        subdir, arc_dir = spec["ext_dir"]
        taken = {arc for arc, _ in files}
        for f in extension_files(subdir):
            arc = f"{arc_dir}/{f.name}"
            if arc in taken:
                raise RuntimeError(f"extension file {f} collides with {arc}")
            files.append((arc, f))
            taken.add(arc)
    return files


def source_hash(flavor, build_args=None):
    """Content hash of the build: flavor + base build args + every source file. Same inputs => same tag."""
    flavor = canonical(flavor)
    args = {**FLAVORS[flavor]["args"], **(build_args or {})}
    h = hashlib.sha256(json.dumps({"flavor": flavor, "args": args}, sort_keys=True).encode())
    for arc, f in source_files(flavor):
        h.update(arc.encode())
        h.update(f.read_bytes())
    return h.hexdigest()[:12]


def build_zip(flavor="video"):
    flavor = canonical(flavor)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for arc, f in source_files(flavor):
            info = zipfile.ZipInfo(arc, date_time=(2020, 1, 1, 0, 0, 0))  # fixed mtime => reproducible zip
            info.external_attr = (0o755 if f.suffix == ".sh" else 0o644) << 16
            z.writestr(info, f.read_bytes())
    return buf.getvalue()


def codebuild_trust(account=None):
    return dc.service_trust("codebuild.amazonaws.com", account)


def codebuild_policy(*, part, region, account, bucket, repo=None, project=None):
    """One policy for the shared role, covering every studio flavor so concurrent builds never lose access.

    "EcrPushStudioRepos" covers every registered flavor's repository; "EcrPush" is added only for a custom --repo.
    """
    repo_arn = lambda r: f"arn:{part}:ecr:{region}:{account}:repository/{r}"  # noqa: E731
    logs = []
    for p in ALL_PROJECTS:
        logs += [
            f"arn:{part}:logs:{region}:{account}:log-group:/aws/codebuild/{p}",
            f"arn:{part}:logs:{region}:{account}:log-group:/aws/codebuild/{p}:*",
        ]
    push = [
        "ecr:DescribeRepositories",
        "ecr:BatchCheckLayerAvailability",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload",
        "ecr:PutImage",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer",
    ]
    stmts = [
        {
            "Sid": "Logs",
            "Effect": "Allow",
            "Action": ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
            "Resource": logs,
        },
        {"Sid": "EcrAuth", "Effect": "Allow", "Action": "ecr:GetAuthorizationToken", "Resource": "*"},
    ]
    if (
        repo and repo not in ALL_REPOS
    ):  # only custom repos are listed; built-in repos are covered by the statement below so the policy is identical across flavors
        stmts.append({"Sid": "EcrPush", "Effect": "Allow", "Resource": repo_arn(repo), "Action": push})
    stmts += [
        {"Sid": "EcrPushStudioRepos", "Effect": "Allow", "Resource": [repo_arn(r) for r in ALL_REPOS], "Action": push},
        {
            "Sid": "Source",
            "Effect": "Allow",
            "Action": ["s3:GetObject", "s3:GetObjectVersion"],
            "Resource": [f"arn:{part}:s3:::{bucket}/{p}/build/*" for p in ALL_PREFIXES],
        },
        {
            "Sid": "SourceBucket",
            "Effect": "Allow",
            "Action": ["s3:GetBucketLocation", "s3:GetBucketAcl"],
            "Resource": f"arn:{part}:s3:::{bucket}",
        },
    ]
    return {"Version": "2012-10-17", "Statement": stmts}


def find_repo(ecr, repo):
    try:
        return ecr.describe_repositories(repositoryNames=[repo])["repositories"][0]
    except Exception as e:
        if cli.error_code(e) == "RepositoryNotFoundException":
            return None
        raise


def image_exists(ecr, repo, tag):
    try:
        return bool(ecr.describe_images(repositoryName=repo, imageIds=[{"imageTag": tag}]).get("imageDetails"))
    except Exception as e:
        if cli.error_code(e) in ("ImageNotFoundException", "RepositoryNotFoundException"):
            return False
        raise


def _current_build_policy(iam):
    try:
        doc = iam.get_role_policy(RoleName=BUILD_ROLE, PolicyName=BUILD_POLICY)["PolicyDocument"]
        return json.loads(doc) if isinstance(doc, str) else doc
    except Exception:  # noqa: BLE001 - NoSuchEntity etc.: treat as no policy
        return None


def ensure_build_role(iam, policy, propagation_seconds=30, account=None):
    """Create/reuse the CodeBuild role; write the policy only when it changed, then wait for IAM propagation (otherwise the build fails in QUEUED without log permissions)."""
    try:
        role = iam.get_role(RoleName=BUILD_ROLE)["Role"]
        fresh = False
        dc.ensure_trust(iam, {"RoleName": BUILD_ROLE, **role}, codebuild_trust(account))
    except Exception as e:
        if cli.error_code(e) != "NoSuchEntity":
            raise
        role = iam.create_role(
            **dc.role_boundary_kwargs(),
            RoleName=BUILD_ROLE,
            AssumeRolePolicyDocument=json.dumps(codebuild_trust(account)),
            Description="Kiloframe: build SageMaker runtime images",
            Tags=[{"Key": dc.TAG, "Value": "codebuild-role"}],
        )["Role"]
        fresh = True
        cli.log(f"created IAM role {BUILD_ROLE}")
    changed = fresh or _current_build_policy(iam) != policy
    if changed:
        iam.put_role_policy(RoleName=BUILD_ROLE, PolicyName=BUILD_POLICY, PolicyDocument=json.dumps(policy))
        cli.log(
            f"CodeBuild role policy {'created' if fresh else 'updated'}; waiting {propagation_seconds}s for IAM propagation"
        )
        cli.SLEEP(propagation_seconds)
    else:
        cli.log(f"reused IAM role {BUILD_ROLE} (policy unchanged)")
    return role["Arn"], changed


def ensure_project(cb, *, flavor, role_arn, compute_type, timeout_min, bucket, key):
    spec_f = FLAVORS[flavor]
    project = spec_f["project"]
    spec = dict(
        name=project,
        description=f"Kiloframe: {flavor} SageMaker runtime image",
        source={"type": "S3", "location": f"{bucket}/{key}", "buildspec": spec_f["buildspec"]},
        artifacts={"type": "NO_ARTIFACTS"},
        environment={
            "type": "LINUX_CONTAINER",
            "image": CODEBUILD_IMAGE,
            "computeType": compute_type,
            "privilegedMode": True,
        },
        serviceRole=role_arn,
        timeoutInMinutes=timeout_min,
    )
    existing = cb.batch_get_projects(names=[project]).get("projects", [])
    for attempt in range(6):  # a fresh service role may not be assumable for a few seconds
        try:
            if existing:
                cb.update_project(**spec)
                cli.log(f"updated CodeBuild project {project}")
            else:
                cb.create_project(**spec, tags=[{"key": dc.TAG, "value": f"{flavor}-image-build"}])
                cli.log(f"created CodeBuild project {project}")
            return project
        except Exception as e:
            if cli.error_code(e) == "InvalidInputException" and "not authorized" in str(e) and attempt < 5:
                cli.log("service role not assumable yet, retrying in 10s")
                cli.SLEEP(10)
                continue
            raise
    return project


def is_iam_propagation_failure(msg):
    return "does not allow AWS CodeBuild" in msg or ("not authorized to perform: logs:" in msg)


TRANSIENT_MARKERS = (
    "429 Too Many Requests",
    "toomanyrequests",
    "TLS handshake timeout",
    "i/o timeout",
    "connection reset by peer",
    "502 Bad Gateway",
    "503 Service Unavailable",
)


def is_transient_failure(msg):
    """Registry throttling / network glitches (e.g. Docker Hub anonymous pull 429): a later rebuild fixes it; not a code problem."""
    return any(m.lower() in msg.lower() for m in TRANSIENT_MARKERS)


def build_root_cause(logs, build, limit=200):
    """Find the real error lines (docker / pip ERROR lines) in the tail of the CloudWatch build log, for the error message and retry decision."""
    info = build.get("logs") or {}
    group, stream = info.get("groupName"), info.get("streamName")
    if not (logs and group and stream):
        return ""
    try:
        events = logs.get_log_events(logGroupName=group, logStreamName=stream, startFromHead=False, limit=limit)[
            "events"
        ]
    except Exception:  # noqa: BLE001 - best effort
        return ""
    lines = [ln.strip() for e in events for ln in e.get("message", "").splitlines()]
    errs = [ln for ln in lines if "ERROR" in ln and "[Container]" not in ln and "liberror" not in ln]
    picked = []
    for ln in errs:
        ln = ln.split("ERROR:", 1)[-1].strip() if "ERROR:" in ln else ln
        if ln and ln not in picked:
            picked.append(ln)
    # on pip conflicts, include the lines after "The conflict is caused by"
    for i, ln in enumerate(lines):
        if "The conflict is caused by" in ln:
            picked += [x.split(" ", 1)[-1] for x in lines[i + 1 : i + 5] if x]
            break
    return " | ".join(picked[-4:])[:900]


def wait_build(cb, build_id, timeout_min, poll=15, logs=None):
    started = time.monotonic()
    last = None
    while True:
        # local network loss does not affect the cloud build: resume polling when back online instead of failing
        b = dc.call_retrying_offline(
            lambda: cb.batch_get_builds(ids=[build_id])["builds"][0],
            what=f"build {build_id}",
            sleep=cli.SLEEP,
            log=cli.log,
        )
        status, phase = b.get("buildStatus"), b.get("currentPhase")
        if (status, phase) != last:
            cli.log(f"build {build_id}: {status} / {phase} ({(time.monotonic() - started) / 60:.0f} min)")
            last = (status, phase)
        if status == "SUCCEEDED":
            return b
        if status in ("FAILED", "FAULT", "STOPPED", "TIMED_OUT"):
            reasons = [
                c.get("message")
                for ph in b.get("phases", [])
                if ph.get("phaseStatus") == "FAILED"
                for c in ph.get("contexts", [])
                if c.get("message")
            ]
            link = (b.get("logs") or {}).get("deepLink", "")
            root = build_root_cause(logs, b)
            if root:
                cli.log(f"build error: {root}")
            detail = root or "; ".join(reasons) or "see build logs"
            raise RuntimeError(f"CodeBuild {status}: {detail} {link}".strip())
        if time.monotonic() - started > timeout_min * 60:
            cb.stop_build(id=build_id)
            raise TimeoutError(f"CodeBuild build {build_id} exceeded {timeout_min} min and was stopped")
        cli.SLEEP(poll)


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument(
        "--flavor",
        default="video",
        help=f"{' | '.join(FLAVORS)} (aliases: {', '.join(f'{a}={c}' for a, c in ALIASES.items())})",
    )
    p.add_argument("--region", default=None)
    p.add_argument("--profile", default=None)
    p.add_argument("--bucket", default=None, help="default: sagemaker-<region>-<account> (infra/prepare.py)")
    p.add_argument("--repo", default=None, help="default: kiloframe-<flavor> (e.g. kiloframe-video-plus)")
    p.add_argument("--tag", default=None, help="default: src-<content hash>")
    p.add_argument(
        "--sglang-image", default=None, help="SGLANG_IMAGE build arg for flavors that use it (pin a supported tag)"
    )
    p.add_argument(
        "--sdcpp-ref",
        default=None,
        help=f"video / video-plus: stable-diffusion.cpp git ref (default {DEFAULT_SDCPP_REF})",
    )
    p.add_argument("--diffusers-ref", default=None, help="image: diffusers git commit/ref (default: pinned commit)")
    p.add_argument(
        "--compute-type",
        default=None,
        choices=["BUILD_GENERAL1_LARGE", "BUILD_GENERAL1_XLARGE", "BUILD_GENERAL1_2XLARGE"],
        help="default: per flavor (LARGE for image / avatar / music, 2XLARGE for video)",
    )
    p.add_argument("--timeout-min", type=int, default=90)
    p.add_argument("--force", action="store_true", help="rebuild even if the tag exists")
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)
    flavor = canonical(args.flavor)
    if flavor not in FLAVORS:
        raise cli.UsageError(
            f"unknown flavor {args.flavor!r}: available {', '.join(FLAVORS)}; extension flavors are registered "
            f"only when their directory exists under sagemaker/extensions/"
        )
    args.flavor = flavor
    return args


def build_args_for(args):
    """The flavor's build args, with the CLI overrides that apply to it."""
    overrides = {"DIFFUSERS_REF": args.diffusers_ref, "SDCPP_REF": args.sdcpp_ref, "SGLANG_IMAGE": args.sglang_image}
    return {k: (overrides.get(k) or v) for k, v in FLAVORS[canonical(args.flavor)]["args"].items()}


def main(argv=None):
    args = parse_args(argv)
    spec = FLAVORS[args.flavor]
    repo_name = args.repo or spec["repo"]
    compute = args.compute_type or spec["compute"]
    bargs = build_args_for(args)

    session = cli.session(args.profile, args.region)
    region = session.region_name
    part = cli.partition(region)
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    tag = args.tag or f"src-{source_hash(args.flavor, bargs)}"
    suffix = "amazonaws.com.cn" if part == "aws-cn" else "amazonaws.com"
    image_uri = f"{account}.dkr.ecr.{region}.{suffix}/{repo_name}:{tag}"
    base = {"image_uri": image_uri, "flavor": args.flavor, "repo": repo_name, "tag": tag}
    ecr = session.client("ecr")
    cli.log(f"target image {image_uri}")

    repo = find_repo(ecr, repo_name)
    if repo and image_exists(ecr, repo_name, tag) and not args.force:
        cli.log("image tag already exists in ECR — sources unchanged, skipping build (use --force to rebuild)")
        return {**base, "skipped": True, "build_id": None}
    zip_bytes = build_zip(args.flavor)
    key = f"{spec['prefix']}/build/source-{hashlib.sha256(zip_bytes).hexdigest()[:12]}.zip"
    if args.dry_run:
        plan = ([] if repo else [f"create ECR repository {repo_name}"]) + [
            f"upload build source to s3://{bucket}/{key}",
            f"create/update IAM role {BUILD_ROLE}",
            f"create/update CodeBuild project {spec['project']} ({compute})",
            f"build and push {image_uri}",
        ]
        for line in plan:
            cli.log(f"[dry-run] {line}")
        return {**base, "skipped": False, "build_id": None, "dry_run": True, "plan": plan}

    if not repo:
        ecr.create_repository(
            repositoryName=repo_name,
            imageScanningConfiguration={"scanOnPush": True},
            imageTagMutability="MUTABLE",
            tags=[{"Key": dc.TAG, "Value": f"{args.flavor}-image"}],
        )
        cli.log(f"created ECR repository {repo_name}")
    session.client("s3").put_object(Bucket=bucket, Key=key, Body=zip_bytes)
    cli.log(f"uploaded build source s3://{bucket}/{key}")
    role_arn, _ = ensure_build_role(
        session.client("iam"),
        codebuild_policy(
            part=part, region=region, account=account, bucket=bucket, repo=repo_name, project=spec["project"]
        ),
        account=account,
    )
    cb = session.client("codebuild")
    try:
        logs = session.client("logs")
    except Exception:  # noqa: BLE001
        logs = None
    project = ensure_project(
        cb,
        flavor=args.flavor,
        role_arn=role_arn,
        compute_type=compute,
        timeout_min=args.timeout_min,
        bucket=bucket,
        key=key,
    )
    env = [
        {"name": "IMAGE_REPO", "value": repo_name, "type": "PLAINTEXT"},
        {"name": "IMAGE_TAG", "value": tag, "type": "PLAINTEXT"},
        *[{"name": k, "value": v, "type": "PLAINTEXT"} for k, v in bargs.items()],
    ]
    for attempt in range(3):
        build = cb.start_build(
            projectName=project,
            sourceTypeOverride="S3",
            sourceLocationOverride=f"{bucket}/{key}",
            environmentVariablesOverride=env,
        )["build"]
        cli.log(f"started CodeBuild build {build['id']} (typically 15-40 min; first build of a flavor is the slowest)")
        try:
            wait_build(cb, build["id"], args.timeout_min, logs=logs)
            break
        except RuntimeError as e:
            # IAM propagation delay: the role has no log permissions yet, so the build fails while queued (no build time used); retry shortly
            if attempt < 2 and is_iam_propagation_failure(str(e)):
                cli.log("CodeBuild role permissions not yet propagated; retrying the build in 45s")
                cli.SLEEP(45)
                continue
            # registry throttling / network glitch: wait and rebuild automatically
            if attempt < 2 and is_transient_failure(str(e)):
                cli.log(f"transient registry/network error; retrying the build in {90 * (attempt + 1)}s")
                cli.SLEEP(90 * (attempt + 1))
                continue
            raise
    return {**base, "skipped": False, "build_id": build["id"]}


if __name__ == "__main__":
    sys.exit(cli.run(main))
