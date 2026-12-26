# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Speaks the lines of lines.json with Kokoro-82M (Apache-2.0), from a pinned revision held to its SHA-256."""
import hashlib, json, pathlib, urllib.request
import numpy as np, soundfile as sf
from kokoro import KModel, KPipeline

REVISION = "f3ff3571791e39611d31c381e3a41a3af07b4987"
MODEL = "496dba118d1a58f5f3db2efc88dbdc216e0483fc89fe6e47ee1f2c53f18ad1e4"
told = json.loads(pathlib.Path("lines.json").read_text(encoding="utf-8"))


def fetch(name, wanted=None):
    data = urllib.request.urlopen(f"https://huggingface.co/hexgrad/Kokoro-82M/resolve/{REVISION}/{name}", timeout=300).read()
    if wanted and hashlib.sha256(data).hexdigest() != wanted:
        raise SystemExit(f"{name} is not the file known here")
    to = pathlib.Path("model", name); to.parent.mkdir(parents=True, exist_ok=True); to.write_bytes(data)
    return str(to)


model = KModel(repo_id="hexgrad/Kokoro-82M", config=fetch("config.json"), model=fetch("kokoro-v1_0.pth", MODEL)).eval()
pipes = {c: KPipeline(lang_code=c, repo_id="hexgrad/Kokoro-82M", model=model) for c in "ab"}
out = pathlib.Path("out"); out.mkdir()
voices = {v: fetch(f"voices/{v}.pt", told["sha256"][v]) for v in set(told["voices"].values())}
for key, text in told["lines"].items():
    voice = told["voices"][key[0]]
    sound = np.concatenate([r.audio.numpy() for r in pipes[voice[0]](text, voice=voices[voice], speed=0.95)])
    sf.write(out / f"{key}.wav", sound, 24000)
    pitch = []
    for i in range(0, len(sound) - 1440, 1440):
        x = sound[i:i + 1440] - sound[i:i + 1440].mean()
        if np.abs(x).max() > 0.08:
            c = np.correlate(x, x, "full")[1439:]; k = 60 + int(c[60:340].argmax())
            if c[k] > 0.5 * c[0]:
                pitch.append(24000 / k)
    print(key, voice, f"{len(sound) / 24000:.2f} s, pitch {np.median(pitch):.0f} Hz")
