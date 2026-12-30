# ComfyUI & Workflows Guide (opencode-exosuit)

Read this guide whenever you need to run custom ComfyUI jobs, build a new reusable workflow, or explain how ComfyUI and workflows work in OpenCode.

## 1. Three Different Things

- **Program (`ComfyUI`):** the local server that runs node graphs on the graphics card (`COMFYUI_URL`, usually `http://127.0.0.1:8188`). OpenCode starts ComfyUI automatically when a workflow or `shell` command uses its address and takes turns with the text model on the GPU. **Never start ComfyUI yourself and never use `webfetch` for its local URL.**
- **Workflow (`<workflows>/<name>/workflow.md`):** a saved, reusable job made of one folder containing `workflow.md` plus a script. Users switch workflows `on` or `off` in `/exosuit -> Workflows`.
- **Result:** the output file (picture, video, sound, mask) saved to disk and printed as a full path on its own stdout line.

## 2. Decision Ladder: When Your Knowledge Is Enough vs. When to Dig Deeper

1. **Step A — Check active workflows first:**
   - If the `workflow` tool is available and looks relevant, call `workflow` with **only `{ "name": "<name>" }`** (or `read` its `workflow.md`) to check its exact `fields` and limits.
   - If it supports every requirement the user asked for, run it.
   - If a required control is missing from its `fields` (such as a specific checkpoint, a negative prompt, ControlNet, img2img, or a custom graph), **do not force that workflow** — go to Step B.
2. **Step B — Inspect live ComfyUI (`GET /object_info`), never guess names or inputs:**
   - Your memory does **not** know which checkpoints, VAEs, LoRAs, ControlNets, samplers, schedulers, or custom nodes are installed on this PC.
   - Before writing a node graph, inspect live ComfyUI via `shell` (use `curl.exe` on Windows, `curl` on Linux/Mac):
     - Installed checkpoints: `curl -s http://127.0.0.1:8188/object_info/CheckpointLoaderSimple`
     - Exact inputs & allowed values of any node: `curl -s http://127.0.0.1:8188/object_info/KSampler` (works for any node class, e.g. `CLIPTextEncode`, `EmptyLatentImage`, `VAEDecode`, `SaveImage`, `LoadImage`, `ControlNetLoader`).
     - For standard SDXL text-to-image, the 7 nodes in Section 3 are already built-in: checking `CheckpointLoaderSimple` (and `KSampler` if unsure of sampler names) is enough. Never invent or retry unknown node class names — if you need custom nodes, list keys from `/object_info` once with Python.
3. **Step C — Look up vs. ask the user:**
   - Look up technical facts on this PC yourself (`workflow.md`, `/object_info`, existing scripts).
   - Ask the user one short question only when creative choice is genuinely ambiguous or a requested model is not installed.
   - When the user asks how workflows or ComfyUI work, explain using this guide plus their `workflows/*/workflow.md` files, and share the official links in Section 5.

## 3. ComfyUI HTTP API & Verified SDXL Script (Positive + Negative Prompts)

Exact API rules:
- `POST /prompt` expects JSON `{"prompt": {"1": {"class_type": "...", "inputs": {...}}, ...}}`.
- Node links use `["<node_id_string>", <output_slot_int>]` (e.g. `["1", 0]`). **Never add an `"outputs"` key to nodes in `/prompt`.**
- If `/prompt` returns HTTP 400 with `node_errors`, read the JSON error body and check `/object_info/<NodeClass>`.
- Poll `GET /history/<prompt_id>` until `<prompt_id>` appears, read `history[prompt_id]["outputs"][node_id]["images"][0]` (`filename`, `subfolder`, `type`), and download via **`GET /view?filename=...&subfolder=...&type=...`** (query string, never `/view/<filename>`).

Copy-adaptable Python stdlib script (works with ComfyUI's Python without extra packages):

```python
import argparse, json, os, random, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

BASE = os.environ.get("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")

def api(path, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise SystemExit(f"ComfyUI HTTP {e.code} on {path}: {e.read().decode('utf-8', 'replace')}")

p = argparse.ArgumentParser()
p.add_argument("--ckpt", required=True)
p.add_argument("--prompt", required=True)
p.add_argument("--negative", default="lowres, blurry, watermark, text")
p.add_argument("--width", type=int, default=1024)
p.add_argument("--height", type=int, default=1024)
p.add_argument("--steps", type=int, default=25)
p.add_argument("--cfg", type=float, default=5.5)
p.add_argument("--sampler", default="dpmpp_2m")
p.add_argument("--scheduler", default="karras")
p.add_argument("--seed", type=int, default=random.randint(1, 2**31 - 1))
p.add_argument("--out", required=True, help="Output .png file path (e.g. compass.png) or output folder")
a = p.parse_args()

graph = {
    "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": a.ckpt}},
    "2": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": a.prompt}},
    "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": a.negative}},
    "4": {"class_type": "EmptyLatentImage", "inputs": {"width": a.width, "height": a.height, "batch_size": 1}},
    "5": {"class_type": "KSampler", "inputs": {
        "model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0],
        "seed": a.seed, "steps": a.steps, "cfg": a.cfg, "sampler_name": a.sampler, "scheduler": a.scheduler, "denoise": 1.0,
    }},
    "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
    "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "exosuit"}},
}
job = json.loads(api("/prompt", {"prompt": graph}))["prompt_id"]
while True:
    hist = json.loads(api(f"/history/{job}")).get(job)
    if hist and hist.get("outputs"):
        img = next(v["images"][0] for v in hist["outputs"].values() if v.get("images"))
        qs = urllib.parse.urlencode({"filename": img["filename"], "subfolder": img.get("subfolder", ""), "type": img.get("type", "output")})
        out = Path(a.out).resolve()
        if out.is_dir() or out.suffix == "":
            out = out / img["filename"]
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(api(f"/view?{qs}"))
        print(out, flush=True)
        break
    time.sleep(1)
```

## 4. Developing and Saving a Reusable `workflow.md`

When asked to create a reusable SDXL workflow, you can adapt the verified script in Section 3 directly (checking `CheckpointLoaderSimple` once if you need the exact checkpoint filename):

1. Put the script inside `<workflows>/<name>/<script>.py` (reading `COMFYUI_URL` and printing each saved output path on its own line).
2. Test the script once via `shell` when ComfyUI has the model so you know it runs cleanly.
3. Write `<workflows>/<name>/workflow.md` using plain `key: value` lines at the top (no `#` headings or code fences before the keys), an empty line, and guidance below:

```text
about: makes one SDXL photo with positive and negative prompts. Not for text or stories
run: D:/ComfyUI/python.exe make.py --ckpt sd_xl_base_1.0.safetensors --prompt {prompt} --negative {negative} --out {project}/pictures/out.png
needs: comfyui
fields:
  prompt: what is shown in the image, in English
  negative: what to avoid (e.g. blurry, watermark, text)

Describe subject, setting, lighting and style in prompt. Keep negative concise.
```

4. Make sure the script file name in `run:` matches the exact script file in `<workflows>/<name>/`. New workflows appear in `workflow` on the next turn and can be switched on/off in `/exosuit -> Workflows`.

## 5. Official ComfyUI Documentation Sources

- Server routes (`/prompt`, `/history`, `/view`, `/object_info`, `/upload/image`, `/queue`, `/free`): https://docs.comfy.org/development/comfyui-server/comms_routes
- Client-server messages & execution lifecycle: https://docs.comfy.org/development/comfyui-server/comms_messages
- Built-in nodes catalog: https://docs.comfy.org/built-in-nodes/overview
- Text-to-image workflow tutorial: https://docs.comfy.org/tutorials/basic/text-to-image
- ComfyUI source (`server.py`, `nodes.py`): https://github.com/comfyanonymous/ComfyUI

If `/online` web tools are switched off, rely on local `GET /object_info` and share these official URLs directly with the user when external reference docs are helpful.
