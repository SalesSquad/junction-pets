#!/usr/bin/env python3
"""Lens L0 server inference: real SAM3 + DINOv3 weights via transformers.

Proven route (2026-12-13 receipt, lens-resume-kitchen-inference): local
safetensors weights loaded offline with Sam3Model/Sam3Processor and
DINOv3ViTModel on CPU. Weights stay on the host; nothing is downloaded
(HF_HUB_OFFLINE=1, local_files_only=True). Synthetic images only in the
Lens L0 qualification; child data never enters this pipeline.

Reads the weights in place from --sam-dir / --dino-dir, verifies the
checkpoint SHA-256 against the pinned values below before loading, and
writes result.json + mask/crop PNG artifacts into --out.
"""
import argparse, hashlib, json, os, sys, time
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

SAM3 = {"id": "facebook/sam3",
        "weightsRevision": "3c879f39826c281e95690f02c7821c4de09afae7",
        "checkpointSha256": "6d06f0a5f84e435071fe6603e61d0b4cc7b40e0d39d487cfd4d67d8cc11cc14a"}
DINOV3 = {"id": "facebook/dinov3-vitl16-pretrain-sat493m",
          "weightsRevision": "f692fa42da72c6797b67cd73494a168d1120d3ee",
          "checkpointSha256": "4e6356d992c1301b5e7c275f465e47296c5c4ad17052e262b29fc21e82ccc698"}
MAX_PROMPTS = 4
MAX_PIXELS = 2048 * 2048


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fail(code):
    print(json.dumps({"status": "rejected", "code": code}))
    sys.exit(2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sam-dir", required=True)
    ap.add_argument("--dino-dir", required=True)
    ap.add_argument("--image", required=True)
    ap.add_argument("--prompts", required=True, help="comma-separated text prompts")
    ap.add_argument("--reference", default=None, help="optional second image for DINO similarity")
    ap.add_argument("--out", required=True)
    ap.add_argument("--device", default=os.environ.get("META_SPATIAL_DEVICE", "cpu"),
                    help="compute device: cpu (default) or mps; env META_SPATIAL_DEVICE")
    args = ap.parse_args()

    prompts = [p.strip() for p in args.prompts.split(",") if p.strip()]
    if not prompts or len(prompts) > MAX_PROMPTS or any(len(p) > 80 for p in prompts):
        fail("invalid-prompts")
    os.makedirs(args.out, exist_ok=True)

    # Fail closed on any checkpoint drift before a model is loaded.
    for pin, d in ((SAM3, args.sam_dir), (DINOV3, args.dino_dir)):
        ckpt = os.path.join(d, "model.safetensors")
        if sha256_file(ckpt) != pin["checkpointSha256"]:
            fail("checkpoint-sha-mismatch:" + pin["id"])

    import torch
    from PIL import Image
    if args.device not in ("cpu", "mps"):
        fail("device-unsupported")
    if args.device == "mps" and not torch.backends.mps.is_available():
        fail("device-unavailable")
    device = torch.device(args.device)
    if args.device == "cpu":
        torch.set_num_threads(max(1, os.cpu_count() or 1))

    image = Image.open(args.image).convert("RGB")
    if image.width * image.height > MAX_PIXELS:
        fail("image-too-large")
    W, H = image.size
    timings = {}
    tracks = []

    t0 = time.perf_counter()
    from transformers import Sam3Model, Sam3Processor
    sam = Sam3Model.from_pretrained(args.sam_dir, local_files_only=True).eval().to(device)
    proc = Sam3Processor.from_pretrained(args.sam_dir, local_files_only=True)
    timings["samLoadMs"] = round((time.perf_counter() - t0) * 1000)

    per_prompt = []
    with torch.no_grad():
        for pi, prompt in enumerate(prompts):
            t1 = time.perf_counter()
            inputs = proc(images=image, text=prompt, return_tensors="pt")
            inputs = {k: (v.to(device) if hasattr(v, "to") else v)
                      for k, v in inputs.items()}
            outputs = sam(**inputs)
            if args.device != "cpu":
                torch.mps.synchronize()
            results = proc.post_process_instance_segmentation(
                outputs.to("cpu") if hasattr(outputs, "to") else outputs,
                threshold=0.5, mask_threshold=0.5,
                target_sizes=[(H, W)])[0]
            per_prompt.append(round((time.perf_counter() - t1) * 1000))
            for ii in range(len(results["scores"])):
                mask = results["masks"][ii].cpu().numpy()
                box = [float(v) for v in results["boxes"][ii].tolist()]  # xyxy px
                slug = "".join(c if c.isalnum() else "-" for c in prompt.lower()).strip("-")
                tid = f"sam3-{slug}-{ii}"
                mask_img = Image.fromarray((mask > 0).astype("uint8") * 255)
                mask_path = os.path.join(args.out, f"mask-{tid}.png")
                mask_img.save(mask_path)
                x0, y0, x1, y1 = [int(round(v)) for v in box]
                crop = image.crop((max(0, x0), max(0, y0), min(W, x1), min(H, y1)))
                crop_path = os.path.join(args.out, f"crop-{tid}.png")
                crop.save(crop_path)
                tracks.append({
                    "trackId": tid, "label": prompt,
                    "score": round(float(results["scores"][ii]), 4),
                    "bbox": [round(box[0] / W, 4), round(box[1] / H, 4),
                             round(box[2] / W, 4), round(box[3] / H, 4)],
                    "maskAreaPx": int((mask > 0).sum()),
                    "maskSha256": sha256_file(mask_path),
                    "crop": {"sha256": sha256_file(crop_path),
                             "width": crop.width, "height": crop.height,
                             "mimeType": "image/png"},
                })
    timings["samPerPromptMs"] = per_prompt

    dino = {"similarity": None, "embeddingDim": None}
    t2 = time.perf_counter()
    from transformers import AutoImageProcessor, DINOv3ViTModel
    dproc = AutoImageProcessor.from_pretrained(args.dino_dir, local_files_only=True)
    dmodel = DINOv3ViTModel.from_pretrained(args.dino_dir, local_files_only=True).eval().to(device)

    def embed(img):
        ins = dproc(images=img, return_tensors="pt")
        ins = {k: (v.to(device) if hasattr(v, "to") else v)
               for k, v in ins.items()}
        with torch.no_grad():
            out = dmodel(**ins)
        v = out.pooler_output[0].float()
        return v / v.norm()

    emb = embed(image)
    dino["embeddingDim"] = int(emb.shape[0])
    if args.reference:
        ref = Image.open(args.reference).convert("RGB")
        dino["similarity"] = round(float(emb @ embed(ref)), 4)
    timings["dinoMs"] = round((time.perf_counter() - t2) * 1000)
    if args.device != "cpu":
        torch.mps.synchronize()
    timings["totalMs"] = round((time.perf_counter() - t0) * 1000)
    timings["device"] = args.device

    result = {
        "schemaVersion": 1, "inference": "server-inference",
        "models": {"sam": SAM3, "dino": DINOV3},
        "image": {"width": W, "height": H,
                  "sha256": sha256_file(args.image)},
        "tracks": tracks, "dino": dino, "timingsMs": timings,
        "physicalIdentityVerified": False, "actionAuthorized": False,
    }
    with open(os.path.join(args.out, "result.json"), "w") as f:
        json.dump(result, f, indent=2)
    print(json.dumps({"status": "ok", "tracks": len(tracks),
                      "totalMs": timings["totalMs"]}))


if __name__ == "__main__":
    main()
