"""Adopt a Kiloframe async endpoint that already exists (or is being created) in the cloud and finish the steps a local interruption left undone.

Used when a Studio restart / local network loss made the deploy script exit midway:
  1. wait for the endpoint to become InService (keeps retrying while offline instead of failing)
  2. configure scale-to-zero when idle if requested (skipped if already configured)
  3. print MUSE_RESULT, which Studio writes into its settings

Only calls Describe/List, plus Application Auto Scaling / CloudWatch (only with --autoscale-to-zero).

  python infra/adopt_endpoint.py --region us-west-2 --endpoint-name kiloframe-video-20261102-162536 --autoscale-to-zero

The module is detected from the S3OutputPath prefix (image / video / music, plus legacy prefixes), falling back to the endpoint name.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "common"))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402

PREFIX_TO_MODULE = dc.PREFIX_TO_MODULE  # new + legacy prefixes


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--region")
    p.add_argument("--profile")
    p.add_argument("--endpoint-name", required=True)
    p.add_argument("--autoscale-to-zero", action="store_true")
    p.add_argument("--max-capacity", type=int, default=2)
    p.add_argument("--timeout-min", type=int, default=180)
    dc.add_keep_warm_args(p)
    args = p.parse_args(argv)
    args.autoscale_to_zero = dc.resolve_autoscale(args, "adopt")

    if True:
        session = cli.session(args.profile, args.region)
        sm = session.client("sagemaker")
        name = args.endpoint_name
        d = sm.describe_endpoint(EndpointName=name)
        cfg = sm.describe_endpoint_config(EndpointConfigName=d["EndpointConfigName"])
        out = (cfg.get("AsyncInferenceConfig") or {}).get("OutputConfig") or {}
        m = re.match(r"^s3://([^/]+)/(.+?)/async/output/?$", out.get("S3OutputPath", ""))
        if not m:
            raise RuntimeError(f"{name} is not a Kiloframe async endpoint (unexpected S3OutputPath)")
        bucket, prefix = m.group(1), m.group(2)
        module = PREFIX_TO_MODULE.get(prefix.split("/")[-1]) or dc.module_of_endpoint(name)
        variant = (cfg.get("ProductionVariants") or [{}])[0]
        pools = [
            x["InstanceType"] for x in sorted(variant.get("InstancePools") or [], key=lambda x: x.get("Priority", 0))
        ]
        if pools and not variant.get("InstanceType"):
            variant = {**variant, "InstanceType": pools[0]}  # instance pools: the primary (priority 1) type
        cli.log(f"adopting {name} ({module}, {variant.get('InstanceType')}), current status {d['EndpointStatus']}")
        status = dc.wait_in_service(sm, name, tag="adopt", timeout_min=args.timeout_min)
        autoscaled = False
        if args.autoscale_to_zero:
            aas = session.client("application-autoscaling")
            rid = f"endpoint/{name}/variant/AllTraffic"
            existing = aas.describe_scalable_targets(ServiceNamespace="sagemaker", ResourceIds=[rid]).get(
                "ScalableTargets", []
            )
            if existing and existing[0].get("MinCapacity") == 0:
                cli.log("autoscale-to-zero already configured")
            else:
                dc.setup_autoscale_to_zero(session, name, args.max_capacity, "adopt")
            dc.apply_keep_warm(session, name, dc.keep_warm_opts(args), args.max_capacity, "adopt")
            autoscaled = True
        return {
            "endpoint_name": name,
            "status": status,
            "module": module,
            "bucket": bucket,
            "s3_prefix": prefix,
            "instance_type": variant.get("InstanceType"),
            "instance_pools": pools or None,
            "autoscale_to_zero": autoscaled,
            "keep_warm": args.keep_warm if autoscaled else "none",
            "region": session.region_name,
        }


if __name__ == "__main__":
    sys.exit(cli.run(main))
