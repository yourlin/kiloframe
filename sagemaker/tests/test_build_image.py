"""infra/build_image.py (generic CodeBuild image builder) against fake boto3 clients; extension flavor discovery."""

import contextlib
import importlib.util
import io
import json
import re
import shutil
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "common"))
import cli_contract as cli  # noqa: E402


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bi = load("infra_build_image_under_test", ROOT / "infra" / "build_image.py")

ACCOUNT, REGION = "123456789012", "us-west-2"
FLAVORS = ["image", "video", "video-plus", "avatar", "music"]  # public flavors (extensions may register more)


class ClientError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.response = {"Error": {"Code": code, "Message": code}}


class World:
    def __init__(self):
        self.repos, self.images, self.objects, self.calls, self.policy = set(), set(), {}, [], None


class Client:
    def __init__(self, w, svc):
        self.w, self.svc = w, svc

    def __getattr__(self, method):
        impl = getattr(type(self), f"_{method}", None)
        if impl is None:
            raise AttributeError(f"{self.svc}.{method} not faked")

        def call(**kw):
            self.w.calls.append((f"{self.svc}.{method}", kw))
            return impl(self, **kw)

        return call

    def _get_caller_identity(self):
        return {"Account": ACCOUNT}

    def _describe_repositories(self, repositoryNames):
        if repositoryNames[0] not in self.w.repos:
            raise ClientError("RepositoryNotFoundException")
        return {"repositories": [{"repositoryName": repositoryNames[0]}]}

    def _describe_images(self, repositoryName, imageIds):
        if (repositoryName, imageIds[0]["imageTag"]) not in self.w.images:
            raise ClientError("ImageNotFoundException")
        return {"imageDetails": [{}]}

    def _create_repository(self, repositoryName, **kw):
        self.w.repos.add(repositoryName)

    def _put_object(self, Bucket, Key, Body):
        self.w.objects[Key] = Body

    def _get_role(self, RoleName):
        # existing role created before the aws:SourceAccount condition: its trust is tightened once
        trust = getattr(
            self.w,
            "trust",
            {
                "Version": "2012-10-17",
                "Statement": [
                    {"Effect": "Allow", "Principal": {"Service": "codebuild.amazonaws.com"}, "Action": "sts:AssumeRole"}
                ],
            },
        )
        return {
            "Role": {
                "Arn": f"arn:aws:iam::{ACCOUNT}:role/{RoleName}",
                "RoleName": RoleName,
                "AssumeRolePolicyDocument": trust,
            }
        }

    def _update_assume_role_policy(self, RoleName, PolicyDocument):
        self.w.trust = json.loads(PolicyDocument)

    def _put_role_policy(self, RoleName, PolicyName, PolicyDocument):
        self.w.policy = json.loads(PolicyDocument)

    def _batch_get_projects(self, names):
        return {"projects": []}

    def _create_project(self, **kw):
        return {}

    def _start_build(self, projectName, **kw):
        return {"build": {"id": f"{projectName}:1"}}

    def _batch_get_builds(self, ids):
        return {"builds": [{"buildStatus": "SUCCEEDED", "currentPhase": "COMPLETED"}]}


class Session:
    region_name = REGION

    def __init__(self, w):
        self.w = w

    def client(self, name):
        return Client(self.w, name)


def run(main, argv, w):
    cli.SESSION_FACTORY = lambda profile=None, region=None: Session(w)
    cli.SLEEP = lambda s: None
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = cli.run(main, argv)
    lines = [ln for ln in out.getvalue().splitlines() if ln.strip()]
    assert len(lines) == 1, lines
    kind, _, body = lines[0].partition(" ")
    return code, kind, json.loads(body), err.getvalue()


class TagTests(unittest.TestCase):
    def test_same_inputs_same_tag(self):
        for f in FLAVORS:
            self.assertEqual(bi.source_hash(f), bi.source_hash(f))
            self.assertRegex(bi.source_hash(f), r"^[0-9a-f]{12}$")

    def test_build_args_change_tag(self):
        self.assertNotEqual(
            bi.source_hash("image", {"DIFFUSERS_REF": "abc123"}), bi.source_hash("image", {"DIFFUSERS_REF": "def456"})
        )
        self.assertNotEqual(bi.source_hash("video", {"SDCPP_REF": "a"}), bi.source_hash("video", {"SDCPP_REF": "b"}))

    def test_flavors_have_distinct_tags(self):
        self.assertEqual(len({bi.source_hash(f) for f in FLAVORS}), len(FLAVORS))

    def test_changed_source_file_changes_tag(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            for arc, f in bi.source_files("image"):
                (tmp / arc).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(f, tmp / arc)
            old_root = bi.ROOT
            bi.ROOT = tmp
            try:
                before = bi.source_hash("image")
                self.assertEqual(before, bi.source_hash("image"))
                f = tmp / "image" / "byoc" / "serve.py"
                f.write_text(f.read_text() + "\n# changed\n")
                self.assertNotEqual(before, bi.source_hash("image"))
            finally:
                bi.ROOT = old_root
        finally:
            shutil.rmtree(tmp)

    def test_aliases_hash_like_their_flavor(self):
        self.assertEqual(bi.source_hash("h3-sdcpp"), bi.source_hash("video"))
        self.assertEqual(bi.source_hash("h3-sdcpp-plus"), bi.source_hash("video-plus"))


class ZipTests(unittest.TestCase):
    def test_zip_contains_every_dockerfile_copy_source(self):
        dockerfiles = {
            "image": "image/byoc/Dockerfile",
            "video": "video/sdcpp/Dockerfile",
            "video-plus": "video/sdcpp/Dockerfile",
            "avatar": "avatar/Dockerfile",
            "music": "music/Dockerfile",
        }
        for flavor, df in dockerfiles.items():
            names = set(zipfile.ZipFile(io.BytesIO(bi.build_zip(flavor))).namelist())
            self.assertIn(df, names)
            self.assertIn(bi.FLAVORS[flavor]["buildspec"], names)
            copies = [
                ln for ln in (ROOT / df).read_text().splitlines() if ln.startswith("COPY ") and "--from=" not in ln
            ]
            for src in [re.match(r"^COPY\s+(?:--\S+\s+)*(\S+)\s+\S+", ln).group(1) for ln in copies]:
                if src.endswith("/"):
                    self.assertTrue(any(n.startswith(src) for n in names), f"{flavor}: {src}")
                else:
                    self.assertIn(src, names, f"{flavor}: COPY {src} missing from build zip")

    def test_zip_is_reproducible(self):
        self.assertEqual(bi.build_zip("image"), bi.build_zip("image"))

    def test_video_zip_has_ext_dir_but_no_extension_paths(self):
        names = zipfile.ZipFile(io.BytesIO(bi.build_zip("video"))).namelist()
        self.assertIn("video/sdcpp/ext/.keep", names)
        self.assertFalse(any(n.startswith("extensions/") for n in names))
        self.assertTrue(all(n.startswith(("common/", "image/", "video/")) for n in names), names)


class ExtensionDiscoveryTests(unittest.TestCase):
    """Extensions are optional: a fake extensions/ tree is enough to register flavors and ship runner files."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)

    def make_ext(self, name, flavors=None, sdcpp=None):
        d = self.tmp / name
        d.mkdir()
        if flavors is not None:
            (d / "flavors.py").write_text(f"FLAVORS = {flavors!r}\n")
        for fname, body in (sdcpp or {}).items():
            (d / "sdcpp").mkdir(exist_ok=True)
            (d / "sdcpp" / fname).write_text(body)
        return d

    def test_no_extensions_dir_means_public_flavors_only(self):
        flavors = bi.load_flavors(bi.dc.load_extensions("flavors", root=self.tmp / "missing"))
        self.assertEqual(sorted(flavors), sorted(FLAVORS))
        self.assertEqual(bi.extension_files("sdcpp", self.tmp / "missing"), [])

    def test_extension_flavor_and_runner_files(self):
        spec = {
            "prefix": "video",
            "buildspec": "x/buildspec.yml",
            "compute": "BUILD_GENERAL1_LARGE",
            "dirs": [],
            "files": [],
            "args": {},
        }
        self.make_ext(
            "demo", flavors={"demo-flavor": spec}, sdcpp={"ext_demo_runner.py": "CAPABILITY = 'demo'\n", ".hidden": "x"}
        )
        exts = bi.dc.load_extensions("flavors", root=self.tmp)
        self.assertEqual([e.EXTENSION_NAME for e in exts], ["demo"])
        flavors = bi.load_flavors(exts)
        self.assertEqual(
            (flavors["demo-flavor"]["repo"], flavors["demo-flavor"]["project"]),
            ("kiloframe-demo-flavor", "kiloframe-demo-flavor-build"),
        )
        self.assertEqual([f.name for f in bi.extension_files("sdcpp", self.tmp)], ["ext_demo_runner.py"])
        with self.assertRaises(RuntimeError):  # extensions cannot shadow public flavors or aliases
            bi.load_flavors([type("E", (), {"FLAVORS": {"video": spec}, "EXTENSION_NAME": "bad"})])

    def test_video_archive_merges_extension_sdcpp_files(self):
        self.make_ext("demo", sdcpp={"ext_demo_runner.py": "x = 1\n"})
        orig = bi.extension_files
        bi.extension_files = lambda subdir, extensions_dir=None: orig(subdir, self.tmp)
        try:
            arcs = dict(bi.source_files("video"))
            with_demo = bi.source_hash("video")
        finally:
            bi.extension_files = orig
        self.assertIn("video/sdcpp/ext/ext_demo_runner.py", arcs)
        self.assertNotEqual(with_demo, bi.source_hash("video"))  # extension files are part of the image tag
        self.assertNotIn("video/sdcpp/ext/ext_demo_runner.py", dict(bi.source_files("video")))
        self.assertNotIn("video/sdcpp/ext/ext_demo_runner.py", dict(bi.source_files("image")))


class BuildTests(unittest.TestCase):
    def test_repo_project_prefix_per_flavor(self):
        expect = {
            "image": ("kiloframe-image", "kiloframe-image-build", "image/build/", "BUILD_GENERAL1_LARGE"),
            "video": ("kiloframe-video", "kiloframe-video-build", "video/build/", "BUILD_GENERAL1_2XLARGE"),
            "video-plus": (
                "kiloframe-video-plus",
                "kiloframe-video-plus-build",
                "video/build/",
                "BUILD_GENERAL1_2XLARGE",
            ),
            "avatar": ("kiloframe-avatar", "kiloframe-avatar-build", "video/build/", "BUILD_GENERAL1_LARGE"),
        }
        for flavor, (repo, project, prefix, compute) in expect.items():
            w = World()
            code, kind, r, err = run(bi.main, ["--flavor", flavor, "--region", REGION], w)
            self.assertEqual((code, kind), (0, "MUSE_RESULT"), err)
            self.assertEqual(set(r), {"image_uri", "flavor", "repo", "tag", "skipped", "build_id"})
            self.assertEqual(
                (r["flavor"], r["repo"], r["skipped"], r["build_id"]), (flavor, repo, False, f"{project}:1")
            )
            self.assertEqual(r["image_uri"], f"{ACCOUNT}.dkr.ecr.{REGION}.amazonaws.com/{repo}:{r['tag']}")
            self.assertIn(repo, w.repos)
            self.assertTrue(all(k.startswith(prefix) for k in w.objects))
            create = next(kw for c, kw in w.calls if c == "codebuild.create_project")
            self.assertTrue(create["environment"]["privilegedMode"])
            self.assertEqual(create["environment"]["computeType"], compute)
            self.assertEqual(create["source"]["buildspec"], bi.FLAVORS[flavor]["buildspec"])

    def test_old_flavor_names_are_aliases(self):
        for old, new in (("h3-sdcpp", "video"), ("h3-sdcpp-plus", "video-plus")):
            w = World()
            code, _, r, err = run(bi.main, ["--flavor", old, "--region", REGION], w)
            self.assertEqual(code, 0, err)
            self.assertEqual((r["flavor"], r["repo"]), (new, f"kiloframe-{new}"))

    def test_video_plus_build_args(self):
        w = World()
        run(bi.main, ["--flavor", "video-plus", "--region", REGION, "--sdcpp-ref", "abc"], w)
        env = {
            e["name"]: e["value"]
            for e in next(kw for c, kw in w.calls if c == "codebuild.start_build")["environmentVariablesOverride"]
        }
        self.assertEqual((env["SDCPP_REF"], env["MUSE_EXTRAS"]), ("abc", "upscale,lipsync,speech,separate"))
        self.assertNotIn("SGLANG_IMAGE", env)

    def test_image_build_passes_diffusers_ref(self):
        w = World()
        run(bi.main, ["--flavor", "image", "--region", REGION, "--diffusers-ref", "abc123"], w)
        env = {
            e["name"]: e["value"]
            for e in next(kw for c, kw in w.calls if c == "codebuild.start_build")["environmentVariablesOverride"]
        }
        self.assertEqual(env["DIFFUSERS_REF"], "abc123")
        self.assertEqual(env["IMAGE_REPO"], "kiloframe-image")

    def test_skip_when_tag_exists(self):
        w = World()
        tag = f"src-{bi.source_hash('image')}"
        w.repos.add("kiloframe-image")
        w.images.add(("kiloframe-image", tag))
        code, _, r, _ = run(bi.main, ["--flavor", "image", "--region", REGION], w)
        self.assertEqual(code, 0)
        self.assertTrue(r["skipped"])
        self.assertIsNone(r["build_id"])
        self.assertFalse(any(c.startswith(("codebuild.", "s3.", "iam.")) for c, _ in w.calls))

    def test_force_rebuilds(self):
        w = World()
        w.repos.add("kiloframe-image")
        w.images.add(("kiloframe-image", f"src-{bi.source_hash('image')}"))
        _, _, r, _ = run(bi.main, ["--flavor", "image", "--region", REGION, "--force"], w)
        self.assertFalse(r["skipped"])

    def test_dry_run_mutates_nothing(self):
        w = World()
        code, _, r, _ = run(bi.main, ["--flavor", "image", "--region", REGION, "--dry-run"], w)
        self.assertEqual(code, 0)
        self.assertTrue(r["dry_run"])
        self.assertFalse(any(c.split(".")[1].startswith(("create", "put", "start", "update")) for c, _ in w.calls))

    def test_build_role_trust_has_source_account(self):
        w = World()
        code, _, _, err = run(bi.main, ["--flavor", "video", "--region", REGION], w)
        self.assertEqual(code, 0, err)
        self.assertEqual(w.trust["Statement"][0]["Condition"], {"StringEquals": {"aws:SourceAccount": ACCOUNT}})

    def test_policy_scoped_to_studio_repos_and_prefixes(self):
        w = World()
        run(bi.main, ["--flavor", "image", "--region", REGION], w)
        st = {s["Sid"]: s for s in w.policy["Statement"]}
        repos = sorted(r.rsplit("/", 1)[1] for r in st["EcrPushStudioRepos"]["Resource"])
        self.assertTrue(
            {"kiloframe-avatar", "kiloframe-image", "kiloframe-video", "kiloframe-video-plus"} <= set(repos), repos
        )
        self.assertEqual(repos, sorted(bi.ALL_REPOS))  # every registered flavor (public + extensions present)
        self.assertNotIn(
            "EcrPush", st
        )  # built-in repos are covered by EcrPushStudioRepos, so the policy is the same across flavors
        bucket = f"sagemaker-{REGION}-{ACCOUNT}"
        self.assertEqual(
            sorted(st["Source"]["Resource"]),
            sorted(f"arn:aws:s3:::{bucket}/{p}/build/*" for p in ("image", "video", "music", "h3", "yue2")),
        )
        wildcard = [s["Sid"] for s in w.policy["Statement"] if s["Resource"] == "*"]
        self.assertEqual(wildcard, ["EcrAuth"])  # ecr:GetAuthorizationToken cannot be scoped

    def test_unknown_flavor_is_usage_error(self):
        code, kind, r, _ = run(bi.main, ["--flavor", "nope", "--region", REGION], World())
        self.assertEqual((code, kind), (1, "MUSE_ERROR"))
        self.assertIn("sagemaker/extensions/", r["error"])


if __name__ == "__main__":
    unittest.main(verbosity=1)
