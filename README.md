<div align="center">

# AXON // DISCRETE · 轴测·离散

**Parametric Discrete Architecture Generator & Swiss-Grid Competition Board System**

**参数化离散建筑生成系统 · 模块工坊 · 空间组合求解器 · 2K 竞赛展板出图引擎**

[![License: MIT](https://img.shields.io/badge/License-MIT-0D0D0D.svg?style=flat-square)](./LICENSE)
[![Zero CDN](https://img.shields.io/badge/Runtime-100%25%20Offline%20%7C%20Zero%20CDN-0D0D0D.svg?style=flat-square)](#quick-start)
[![Three.js](https://img.shields.io/badge/3D-Three.js%20r128-0D0D0D.svg?style=flat-square)](#architecture)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0D0D0D.svg?style=flat-square)](https://xinsenwang.github.io/axon-discrete/)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Live Demo](https://xinsenwang.github.io/axon-discrete/) · [Watch Promo Video](https://xinsenwang.github.io/axon-discrete/docs/showcase.html)

</div>

---

## Promo Video & Poster (`B08 · Bauhaus Edition`)

> **Watch the full promo video online:** [Open Interactive Video Showcase](https://xinsenwang.github.io/axon-discrete/docs/showcase.html) · [Direct MP4 (`axon_discrete_bauhaus_promo.mp4`)](https://github.com/XinsenWang/axon-discrete/releases/download/v1.0.0/axon_discrete_bauhaus_promo.mp4)

<div align="center">
  <a href="https://xinsenwang.github.io/axon-discrete/docs/showcase.html">
    <img src="./docs/images/promo-poster-b08.jpg" alt="AXON // DISCRETE Bauhaus Promotional Poster B08 — Click to watch promo video" width="760" />
  </a>
</div>

---

![2K Swiss Grid Competition Board](./docs/images/competition-board-2k.jpg)

## Overview

**AXON // DISCRETE (轴测·离散)** is a zero-dependency, browser-based parametric architectural design & diagramming studio built with Three.js. It combines a **custom modular component forge**, a **discrete spatial aggregation solver**, a **real-time connectivity & circulation topology verifier**, and a **2K (2560 × 1440) Swiss-grid competition board publisher**—all running 100% offline with zero external CDN requests.

### Showcase

| 2K Pure Axonometric Drawing (`2560 × 1440`) | 2K Swiss Grid Competition Board (`2560 × 1440`) |
| :---: | :---: |
| ![2K Axonometric Main View](./docs/images/axonometric-2k.jpg) | ![2K Competition Board](./docs/images/competition-board-2k.jpg) |
| **Massing & Discrete Solver Workspace** | **Module Forge Workspace** |
| ![Massing and Solver Workspace](./docs/images/workspace-massing.jpg) | ![Module Forge Workspace](./docs/images/workspace-forge.jpg) |

---

## Core Features

### 1. Module Forge (`① MODULE FORGE`)
- **13 Parametric Primitive Templates**: Box/Frame, Cylinder/Column, Curved Wall/Corridor, Louver Screen, Space Truss, Ramp/Stair, Folded Roof, L-Corner Wall, Portal Frame, Arch/Arcade, Cone/Pyramid, Ring Skybridge, and Helical Stair/Core.
- **Interactive 3D Transform Gizmo**: Move (`G`), Rotate (`R`), Scale (`S`), ground alignment, mirror, and linear/radial parametric arrays.
- **Snap-Port Grammar (`P`)**: Stamp directional connection ports (`LINK_END`, `PAVILION_SIDE`, `TRUSS_TOP`, `TRUSS_BASE`, `GROUND_ANCHOR`, `CANTILEVER`) directly onto geometry faces and live-test port snapping.
- **Module Library & JSON Transfer**: Save custom modules into the library, switch across 4 spatial hierarchy layers (`L1`–`L4`), and export/import module JSON.

### 2. Massing & Discrete Solver (`② MASSING & SOLVER`)
- **6 Built-in Competition Presets**: Century Square Discrete Settlement (`C15`), Leaning Twin Towers, Terraced Courtyard, Cantilevered Boxes, Vertical Hillside Village, and Dual-Core Elevated Megastructure.
- **Massing Sculpting & Deformation**: Unlimited parametric dimensions, twist angle, top taper/cantilever factor, X/Z shear drift, and courtyard void ratio.
- **Multi-Volume Linking & Topology Diagnostics**: Bridge volumes with elevated corridors, inspect full-graph connectivity and circulation continuity, highlight isolated/dead-end modules, and auto-stitch gaps in one click.
- **Architectural Palettes & Urban Context**: Switch curated architectural colorways (Bauhaus Tricolor, Swiss Monochrome, Concrete & Vermilion, etc.), edit surrounding city blocks (`B`), and toggle entourage trees and scale figures.

### 3. Exhibition & 2K Publishing Engine (`★ EXHIBITION`)
- **Swiss Architectural Drawing Board**: Synchronized main isometric viewport (`30°/60°`), 3 live human-eye perspective cameras (`24mm` / `35mm` / `50mm`), vertical 5-layer exploded diagram slider, system telemetry, topology graph, and site plan (`THE WHOLE FIELD IN PLAN`).
- **Component Catalog Sheet**: Dedicated orthographic catalog view of all active modules.
- **2K High-Res Export (`2560 × 1440`)**: Export either a clean publication-grade axonometric sheet or the full Swiss competition board.
- **Real-Time Bilingual UI**: Instant `中文 / EN` interface toggle.

---

## Quick Start

No build step or package installation required—just open `index.html` or serve the directory locally:

```bash
git clone https://github.com/XinsenWang/axon-discrete.git
cd axon-discrete

# Option 1: Open directly in your browser
# Open index.html

# Option 2: Serve locally via Python
python -m http.server 8080
# Visit http://localhost:8080
```

### Build Offline Mini-Tool Package (`.zip`)

The repository is 100% offline-compliant (zero external CDNs, ES2017 / Chrome 61 compatible JS & CSS, budgeted WebGL rendering with automatic degradation and context-loss recovery):

```bash
python scripts/build_minitool_zip.py
# Output: axon-discrete-minitool.zip (~226 KB, index.html at zip root)
```

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `G` / `R` / `S` | Switch 3D Gizmo to Translate / Rotate / Scale |
| `V` / `Esc` | Return to Select mode / Cancel active tool |
| `P` | Toggle Port Stamping mode (in Module Forge) |
| `B` | Toggle City Context Block Editing (in Massing & Solver) |
| `Delete` / `Backspace` | Delete selected primitive/port (in Module Forge) |
| `Ctrl/Cmd + Z` / `Y` | Undo / Redo |
| `Right Drag` / `Shift + Right Drag` | Orbit / Pan 3D viewport |

---

## Architecture

```text
axon-discrete/
├── index.html                  # Standalone entry (zero CDN, GitHub Pages ready)
├── assets/
│   ├── styles.css              # Chrome 61-compatible Swiss architectural UI styles
│   ├── app.js                  # 3D Forge, Discrete Solver, Topology Engine & 2K Publisher
│   └── three.min.js            # Bundled Three.js r128
├── docs/images/                # Showcase screenshots & 2K exports
├── scripts/
│   └── build_minitool_zip.py   # Offline .zip builder
├── LICENSE                     # MIT License
├── README.md                   # English documentation
└── README.zh-CN.md             # Chinese documentation
```

---

## License

Released under the [MIT License](./LICENSE) © 2026 Xinsen Wang.
