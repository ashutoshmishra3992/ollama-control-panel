# Ollama Control Panel

A fast, dark-first desktop control panel for managing local and remote Ollama instances, built with **Electron + React + TypeScript + Vite + Tailwind CSS**.

## Features

- **System Tray & Local Ollama Lifecycle**
  - Dynamic tray icon reflecting local server state (`running`, `loading`, `stopped`, `error`)
  - Start / Stop / Restart local `ollama serve` directly (also detects & stops existing local `ollama` / `ollama app` processes on Windows)
  - Configurable binary path and env overrides (`OLLAMA_HOST`, `OLLAMA_MODELS`, `OLLAMA_KEEP_ALIVE`)
  - One-click **Unload** for loaded models directly from the tray menu
  - Close-to-tray behavior

- **Multi-Host Management & Polling**
  - Switch between localhost, LAN, and Tailscale Ollama instances
  - Optional Bearer token, Basic auth, or custom header authentication
  - Secrets encrypted at rest via **Electron `safeStorage` (Windows DPAPI)**
  - Background polling of all hosts with faster polling on the active host

- **Runtime Monitor**
  - Loaded models from `/api/ps` with **GPU/CPU VRAM split**, context length, and live expiry countdown
  - Quick `keep_alive` actions: **Pin forever (`-1`)**, **Reset timer**, **Unload now (`0`)**
  - Local machine CPU & RAM summary plus GPU telemetry via `nvidia-smi` when available

- **Model Management**
  - Pull by `model:tag` with streaming progress bar (layer status, speed, ETA, cancel)
  - Inspect drawer (capabilities, metadata, parameters, template, Modelfile, license, raw JSON)
  - Copy & delete models with confirmation
  - **Check Updates** against `registry.ollama.ai` manifest digests (manual or optional check on startup)

- **Ephemeral Playground**
  - Multi-turn in-memory chat (resets on Reset or close) with streaming output and Stop button
  - Parameter sliders (`temperature`, `top_p`, `num_ctx`, `keep_alive`) and system prompt
  - Collapsible `<think>` / reasoning blocks for thinking models
  - Live metrics footer (`TTFT`, eval `tok/s`, prompt `tok/s`, token counts, total duration)

## Development

```bash
npm install
npm run dev
```

## Build & Run

```bash
npm run typecheck
npm run build
npm start
```
