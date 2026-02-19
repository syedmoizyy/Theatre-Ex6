# Experiment #6 — World Conductor Instrument

**UCLA Design Media Arts 112B**

A browser-based instrument that lets you control a 3D fantasy environment in real time using body gestures classified by a Teachable Machine image model. Perform gestures to shift between day and night, trigger cinematic camera modes, summon particle effects, and fire impact pulses — all rendered live in Three.js.

## Quick Start

```bash
git clone <repo-url>
cd Theatre-ex5-6
npm install
npm run dev
```

Open the URL shown in the terminal (usually `http://localhost:5173`), then click **Start (Enable Webcam + Audio)**.

## Teachable Machine Setup

This project uses a [Teachable Machine](https://teachablemachine.withgoogle.com/) **Image** model (not Pose).

**Option A — `.env` file (recommended):**

```bash
cp .env.example .env
```

Edit `.env` and paste your model URL:

```
VITE_MODEL_URL="https://teachablemachine.withgoogle.com/models/YOUR_ID/"
```

The URL **must** end with `/`.

**Option B — edit source directly:**

Change the `MODEL_URL` constant at the top of `src/main.js`.

## ML Classes

The Teachable Machine model must have exactly 5 classes. The app matches by **prefix** — the full label can include descriptions after the class name.

| Class label prefix | Action | Description |
|---|---|---|
| `CLASS_A` | Day + Orbit | Warm lighting, cinematic orbit camera |
| `CLASS_B` | Night + Glide | Cool moonlit scene, lateral drift camera |
| `CLASS_C` | Impact | Camera shake + FOV punch + flash overlay |
| `CLASS_D` | Summon | Toggle spiral particle spell on/off |
| Anything else / `Nothing` | Idle (default) | No change — scene holds last committed state |

Gesture commitment requires **confidence > 0.88 for 12+ consecutive frames**. Impact and Summon have a 1.2-second cooldown to prevent spamming.

## Assets

The 3D world is a Marble (WorldLabs) export included in the repo via **Git LFS**:

- `public/Enchanted Forest River Clearing_texture_mesh.glb` (~143 MB)

To use a different world, place a `.glb` in `/public` and update `WORLD_URL` in `src/main.js`.

Audio is disabled by default (`ENABLE_AUDIO = false` in `src/main.js`). To enable, set the flag to `true` and place MP3 files in `public/sounds/`:

- `day_loop.mp3`, `night_loop.mp3`, `impact_hit.mp3`, `magic_swirl.mp3`

## Controls

### Gesture (primary)

Perform gestures in front of the webcam. Hold a pose steadily for ~0.5–1 second until it commits.

### Keyboard (fallback)

| Key | Action |
|---|---|
| 1 / 2 | Switch to Day / Night |
| Q / W / E | Camera: Orbit / Glide / Dolly |
| Space | Trigger Impact |
| F | Toggle Fireflies |
| P | Toggle Summon particles |
| R | Reset camera to framed view |
| Arrow keys | Move forward/back/strafe |
| Shift + Arrows | Look (yaw/pitch) |
| Ctrl + Up/Down | Fly up/down |
| M | Toggle mute |

## Tech Stack

- **Vite** — dev server and bundler
- **Three.js** — 3D rendering (WebGL)
- **@teachablemachine/image** — real-time image classification (TensorFlow.js)
- **Web Audio API** — background loops and one-shot effects (when enabled)

## Attribution

- 3D world generated with [Marble by WorldLabs](https://www.worldlabs.ai/)
- ML classification via [Teachable Machine](https://teachablemachine.withgoogle.com/) by Google
