"""Stand-ins for xformers / flash-attn / xfuser so InfiniteTalk runs on Blackwell (sm_120) with PyTorch SDPA only.

InfiniteTalk imports `xformers.ops`, `flash_attn` (asserted when FA3 is missing) and `xfuser.core.distributed` at module
level. Prebuilt wheels for those don't cover sm_120 + torch 2.10, and single-GPU inference doesn't need them:
  * flash_attn.flash_attn_varlen_func  → per-sequence torch.nn.functional.scaled_dot_product_attention
  * xformers.ops.memory_efficient_attention(q, k, v, attn_bias=None) → SDPA on [B, M, H, K] tensors
  * xfuser sequence-parallel helpers   → world size 1 (sequence parallelism is never enabled here)
install() must run before `import wan`.
"""

from __future__ import annotations

import importlib.machinery
import sys
import types

import torch
import torch.nn.functional as F


def flash_attn_varlen_func(
    q,
    k,
    v,
    cu_seqlens_q,
    cu_seqlens_k,
    max_seqlen_q=None,
    max_seqlen_k=None,
    dropout_p=0.0,
    softmax_scale=None,
    causal=False,
    window_size=(-1, -1),
    deterministic=False,
    **_,
):
    """q: [total_q, H, D], k/v: [total_k, H, D] → [total_q, H, D]. window_size is ignored (Wan uses full attention)."""
    out = torch.empty_like(q)
    cq, ck = cu_seqlens_q.tolist(), cu_seqlens_k.tolist()
    for i in range(len(cq) - 1):
        qs, ks = slice(cq[i], cq[i + 1]), slice(ck[i], ck[i + 1])
        qi, ki, vi = (t.transpose(0, 1).unsqueeze(0) for t in (q[qs], k[ks], v[ks]))  # [1, H, L, D]
        oi = F.scaled_dot_product_attention(qi, ki, vi, dropout_p=dropout_p, is_causal=causal, scale=softmax_scale)
        out[qs] = oi[0].transpose(0, 1)
    return out


def memory_efficient_attention(q, k, v, attn_bias=None, op=None, p=0.0, scale=None):
    """xformers layout [B, M, H, K]."""
    if attn_bias is not None:
        raise NotImplementedError("block-diagonal attention bias needs sequence parallelism, which is disabled")
    o = F.scaled_dot_product_attention(
        q.transpose(1, 2), k.transpose(1, 2), v.transpose(1, 2), dropout_p=p, scale=scale
    )
    return o.transpose(1, 2)


def _module(name: str) -> types.ModuleType:
    """A placeholder module with a real __spec__ (diffusers probes packages with importlib.util.find_spec)."""
    m = types.ModuleType(name)
    m.__spec__ = importlib.machinery.ModuleSpec(name, loader=None, is_package="." not in name or name.count(".") < 2)
    return m


def install():
    fa = _module("flash_attn")
    fa.flash_attn_varlen_func = flash_attn_varlen_func
    fa.__version__ = "2.7.4-sdpa-shim"
    sys.modules.setdefault("flash_attn", fa)

    xf = _module("xformers")
    ops = _module("xformers.ops")
    ops.memory_efficient_attention = memory_efficient_attention
    fmha = _module("xformers.ops.fmha")
    fmha.attn_bias = types.SimpleNamespace(BlockDiagonalMask=None)
    ops.fmha = fmha
    xf.ops = ops
    for name, mod in (("xformers", xf), ("xformers.ops", ops), ("xformers.ops.fmha", fmha)):
        sys.modules.setdefault(name, mod)

    xfu = _module("xfuser")
    core = _module("xfuser.core")
    dist = _module("xfuser.core.distributed")
    dist.get_sequence_parallel_rank = lambda: 0
    dist.get_sequence_parallel_world_size = lambda: 1
    dist.get_sp_group = lambda: None
    dist.get_world_group = lambda: None
    dist.init_distributed_environment = lambda *a, **k: None
    dist.initialize_model_parallel = lambda *a, **k: None
    for name, mod in (("xfuser", xfu), ("xfuser.core", core), ("xfuser.core.distributed", dist)):
        sys.modules.setdefault(name, mod)

    # generate_infinitetalk.py imports kokoro for its own TTS mode (pulls GPL espeak-ng); we never use it
    ko = _module("kokoro")
    ko.KPipeline = None
    sys.modules.setdefault("kokoro", ko)

    eager_wav2vec2()


def eager_wav2vec2():
    """InfiniteTalk's audio encoder (src/audio_analysis/wav2vec2.py) sets config.output_attentions = True in forward().
    transformers ≥ 4.48 refuses that under the default SDPA attention ("output_attentions is not supported when using
    attn_implementation sdpa"), so load every Wav2Vec2Model (incl. InfiniteTalk's subclass) with eager attention.
    The encoder is ~95M params run once per clip — eager costs nothing noticeable. Lazy: transformers isn't imported."""
    try:
        from transformers.models.wav2vec2 import modeling_wav2vec2 as m  # noqa: PLC0415
    except Exception:  # noqa: BLE001 — transformers missing (unit tests without deps)
        return False
    cls = m.Wav2Vec2Model
    if getattr(cls.from_pretrained, "_muse_eager", False):
        return True
    original = cls.from_pretrained.__func__

    def from_pretrained(klass, *args, **kwargs):
        kwargs.setdefault("attn_implementation", "eager")
        return original(klass, *args, **kwargs)

    from_pretrained._muse_eager = True
    cls.from_pretrained = classmethod(from_pretrained)
    return True
