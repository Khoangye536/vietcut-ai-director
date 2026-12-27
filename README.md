# VietCut AI Director

> **A 100% local, offline, sovereign AI video studio and adaptive editing director for Windows.**
> Zero cloud uploads, zero API keys, zero subscription lock-in — powered by Node.js and local FFmpeg/FFprobe (with optional Intel Quick Sync hardware acceleration).

---

## Overview

**VietCut AI Director** brings adaptive editing intelligence directly to consumer laptops without sending private footage to remote cloud servers:

- **Adaptive Director Cut Scanner (`director-scan.js`, `director-core.js`):**
  - Samples visual scene/motion changes at 8 FPS and audio energy/silence/beat envelopes every 50 ms.
  - Proposes frame-accurate cut points (30 fps quantized) with instant **±1.25s pre/post playback preview**, cancellation support, and one-click timeline splitting (`Ctrl+Z` / `Ctrl+Y` full undo/redo).
- **On-Device Style Memory (`data/director-style.json`):**
  - Learns from each creator's accept/reject decisions to re-weight signal preferences automatically on subsequent cuts.
  - Extracts median clip rhythm (1–12s), color grading parameters (brightness, contrast, saturation, warmth, tint), and up to 4 stacked effects from any timeline clip to reapply across future projects — storing **only lightweight numeric weights and settings** (zero video frames, zero personal data).
- **Unified Studio + Coach Editor:**
  - Multi-track video/photo/audio timeline, custom transitions & effects, ASS animated titles, 3D LUT support, silence removal, beat detection, plus an integrated **Coach** mode for portrait background removal, stabilization, and motion tracking.
- **Standalone Local CapCut JSON Exporter:**
  - Reads local CapCut project drafts (`draft_content.json`) and exports standalone MP4s up to **4K (`3840×2160`)** via Intel Quick Sync or CPU FFmpeg without modifying source files or unlocking paid third-party effects.

---

## Quick Start (Windows)

### Prerequisites
- **Node.js 20+** (verified on Node.js `v26.13.0`)
- **FFmpeg** and **FFprobe** available in `PATH`

### Run Locally
1. Clone this repository:
   ```bash
   git clone https://github.com/Khoangye536/vietcut-ai-director.git
   cd vietcut-ai-director
   ```
2. Launch the local Studio + Coach server:
   - Double-click **`Mo-VietCut.cmd`** (or run `node boot.js`), or
   - Double-click **`Mo-Xuat-CapCut.cmd`** to open directly in the CapCut draft exporter.
3. Open **Dựng tự động → Phân tích điểm cắt** (Auto Edit → Analyze Cut Points) on any V1 video clip to preview, vote, split, and train your on-device Style Memory.

Detailed Vietnamese guides are included in [`DIRECTOR.md`](./DIRECTOR.md), [`BAT-DAU.txt`](./BAT-DAU.txt), and [`KIEM-THU-DIRECTOR.md`](./KIEM-THU-DIRECTOR.md).

---

## Automated Verification & Test Results

Run the specialized Director tests or full 12-suite Studio + Coach regression tests locally:

```bash
# Specialized Director engine tests (6/6 passing)
node tests/director.js

# Full 12-suite regression tests (Studio, Coach, API, Audio, Media, Layers, FX, CapCut draft, 1080p/4K Quick Sync & CPU exports)
node tests/run.js
```

### Verified Benchmark Summary (Node.js 26.13.0 + FFmpeg on Windows)
| Test Suite | Result | Highlights |
| --- | --- | --- |
| `node tests/director.js` | **6 / 6 PASS** (`0` fail) | Scene vs. motion classification, style profile sanitization, vote-based re-ranking, 2× trimmed split preservation, flat/silent guard + cancellation, real FFmpeg scan & MP4 export |
| `node tests/run.js` | **12 / 12 suites PASS** (`50.6 s`) | `director`, `manager`, `unified`, `editor`, `audio`, `media`, `layers`, `api`, `draft`, `motion`, `fx`, `check` (120 BPM beat sync, silence removal, real `1920×1080` & `3840×2160` 4K Intel Quick Sync & CPU renders) |
| Core Code Coverage | **99.27% lines / 92.55% branches** | Measured on `director-scan.js` and `director-core.js` |
| Live 1080p Chrome Validation | **PASS** (62s gameplay clip) | 20 balanced cut suggestions (13 scene, 6 audio, 1 motion), 19-point split, undo/redo, profile save/reload/reset |

---

## Responsible AI & Privacy by Design
- **100% Local Execution:** Raw media never leaves the user's machine; zero telemetry, zero external API calls.
- **Human-in-the-Loop Control:** Director only proposes cuts; every cut can be previewed, deselected, or undone in one click, and preference learning can be paused or reset anytime.
- **Transparent Limitations:** Signal heuristics do not claim semantic comprehension of speech, humor, or narrative beats; flashes or rapid camera pans can produce false candidates, which is why human review is built directly into the workflow.

---

## License

Released under the [MIT License](./LICENSE).
