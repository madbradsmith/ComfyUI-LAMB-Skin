# LAMB — ComfyUI Director's Deck & Workflow Skin Engine

Peace!

I'm a Chicago-based independent 1st AD, and my agents and I built **LAMB** to stop fighting 200-node ComfyUI spaghetti graphs on real shoots.

LAMB wraps heavyweight video, lip-sync, and image pipelines behind a crisp **Layer 1 Director's Deck** — with a 1-click toggle straight into a clean **Layer 2 Manhattan PCB** schematic whenever you want to look under the hood.

**100% free · MIT licensed · Zero paywalls · Zero tracking.**

![LAMB — ComfyUI Director's Deck Preview](assets/preview.png)

- **Live Workflow Library (Designed like ComfyUI):** https://lamb.developumaiengine.com/
- **EVOLUM Studio (Old-School A/B-Roll NLE Editing Suite):** https://evolumstudio.com/
- **Optional Support (Keep the Free Tools Going):** https://gofund.me/ae4cf69de

---

## Install

### Option 1 — ComfyUI Registry / Manager (Recommended)
Search for **`LAMB`** inside **ComfyUI Manager**, or install via CLI:
```bash
comfy node install comfyui-lamb-skin
```

### Option 2 — Manual Drop-In
```bash
cd ComfyUI/custom_nodes
git clone https://github.com/madbradsmith/ComfyUI-LAMB-Skin.git
```
Restart ComfyUI, then drag any `.json` file from `workflows/` onto your ComfyUI canvas.

---

## Included Nodes (5)

| Node Key | Display Name | What It Does |
|---|---|---|
| `DirectorGateAutoDuration` | Director Gate (Auto-Duration) | Auto-syncs shot frame duration cleanly from dialogue/audio inputs. |
| `DirectorGateStoryboard` | Director's Gate Storyboard Grid | Assembles multi-shot coverage grids (`4x3`, `4x2`, `3x2`, `2x2`, `2x1`, `1x1`). |
| `LAMBDirectorDeck` | LAMB Director's Deck (Layer 1 — 12-Shot Console) | Single-screen 4x3 clickable console that live-syncs straight into all 12 towers below. |
| `LAMBDailiesWall` | LAMB Dailies Output Wall (Layer 1 — Live Monitor) | Live 4x3 dailies wall synced to your tower outputs at 100% zoom. |
| `LAMBWorkflowSkin` | LAMB Workflow Skin (Layer 1 — Universal Console) | Universal HTML/CSS Layer 1 console wrapper for any ComfyUI workflow (e.g. LTX-2.5 I2V). |

---

## Included Free Skinned Workflows (6)

All 6 workflows live right inside [`workflows/`](workflows/):

1. `LAMB_LTX2_5_I2V_Skinned.json` — **LTX-2.5 I2V (Skinned)**
2. `LAMB_LTX2_0_12Tower_Director_Deck.json` — **LTX-2.0 12-Tower Director's Deck**
3. `LAMB_InfiniteTalk_LipSync_Skinned.json` — **InfiniteTalk Lip-Sync (16:9)**
4. `LAMB_Wan2_2_I2V_2Card_Console.json` — **Wan 2.2 I2V 2-Card Console**
5. `LAMB_Flux1_Dev_2Card_Console.json` — **Flux.1 Dev 2-Card Console**
6. `LAMB_FramePack_60s_Action_Console.json` — **FramePack 60s Action Console**

---

## Optional Support

LAMB and all skinned workflows are **100% free and MIT licensed** — zero paywalls, zero Patreon gates. If this saves you time on real shoots and you want to help keep the lights on while my agents and I build more free open-source tools, optional gratuity/support lives here:

👉 **https://gofund.me/ae4cf69de**

---

## License

MIT — Copyright (c) 2026 Bradley "MadBrad" Smith / Developum AI Engine.

Peace,

MadBrad
