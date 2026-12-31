import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const PLACEHOLDER_IMAGES = new Set(["", "example.png", "none", "null"]);
const SKIP_WIDGET_NAMES = new Set([
  "upload",
  "image",
  "audio",
  "audioUI",
  "choose file to upload",
  "control_after_generate",
]);

const latestOutputsByNode = new Map();
let activeSkinState = {
  rootGraph: null,
  skinNode: null,
  hostNode: null,
  targetGraph: null,
};

function buildViewUrl(filename, type = "input", subfolder = "") {
  if (!filename) return "";
  let name = String(filename);
  let sub = subfolder || "";
  if (!sub && name.includes("/")) {
    const parts = name.split("/");
    name = parts.pop();
    sub = parts.join("/");
  }
  const params = new URLSearchParams({ filename: name, type });
  if (sub) params.set("subfolder", sub);
  return `/view?${params.toString()}`;
}

async function uploadMediaToComfy(file) {
  const form = new FormData();
  form.append("image", file, file.name);
  form.append("overwrite", "true");
  form.append("type", "input");
  const resp = await fetch("/upload/image", { method: "POST", body: form });
  if (!resp.ok) throw new Error(`Upload failed (HTTP ${resp.status})`);
  const data = await resp.json();
  return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

function getWidget(node, names) {
  if (!node?.widgets) return null;
  for (const name of names) {
    const w = node.widgets.find((item) => item.name === name);
    if (w) return w;
  }
  return null;
}

function setWidgetValue(node, widget, val) {
  if (!widget) return;
  if (widget.options?.values && Array.isArray(widget.options.values)) {
    if (!widget.options.values.includes(val)) {
      widget.options.values.push(val);
    }
  }
  widget.value = val;
  if (widget.inputEl) {
    widget.inputEl.value = val;
    widget.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    widget.inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (typeof widget.callback === "function") {
    try {
      widget.callback(val, app.canvas, node, [0, 0], null);
    } catch (_) {
      try {
        widget.callback(val);
      } catch (_) {}
    }
  }
  node?.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
}

function centerCanvasOnRect(x, y, w, h, pad = 42) {
  const canvas = app.canvas;
  if (!canvas?.canvas || !canvas?.ds) return;
  const cw = canvas.canvas.width || window.innerWidth;
  const ch = canvas.canvas.height || window.innerHeight;
  const scaleX = cw / (w + pad * 2);
  const scaleY = ch / (h + pad * 2);
  const scale = Math.max(0.25, Math.min(1.15, Math.min(scaleX, scaleY)));
  canvas.ds.scale = scale;
  canvas.ds.offset[0] = cw / (2 * scale) - (x + w / 2);
  canvas.ds.offset[1] = ch / (2 * scale) - (y + h / 2);
  canvas.setDirty(true, true);
}

function discoverWorkflowNodes(graph) {
  const nodes = graph?._nodes || [];
  let imageNode = null;
  let audioNode = null;
  let resNode = null;
  let hostNode = null;
  let targetGraph = null;
  let promptNode = null;
  let outputNode = null;

  for (const n of nodes) {
    const cls = n.type || n.comfyClass || "";
    if (cls === "LAMBWorkflowSkin") continue;
    if (!imageNode && cls === "LoadImage") imageNode = n;
    if (!audioNode && cls === "LoadAudio") audioNode = n;
    if (!resNode && /ResolutionSelector|Empty.*Latent/i.test(cls)) resNode = n;
    if (!outputNode && /SaveVideo|SaveImage|VHS_VideoCombine|PreviewImage/i.test(cls)) {
      outputNode = n;
    }
    if (!promptNode && cls === "CLIPTextEncode" && /positive|prompt/i.test(String(n.title || ""))) {
      promptNode = n;
    }
    if (!hostNode && n.subgraph && typeof n.subgraph === "object") {
      hostNode = n;
      targetGraph = n.subgraph;
    }
  }

  if (!hostNode && graph?.subgraphs && typeof graph.subgraphs.values === "function") {
    for (const sg of graph.subgraphs.values()) {
      const match = nodes.find((n) => n.type === sg.id || n.subgraph === sg);
      if (match) {
        hostNode = match;
        targetGraph = sg;
        break;
      }
    }
  }

  if (!promptNode) {
    promptNode = nodes.find((n) => (n.type || n.comfyClass) === "CLIPTextEncode") || null;
  }

  return { imageNode, audioNode, resNode, hostNode, targetGraph, promptNode, outputNode };
}

const LABEL_MAP = {
  value_1: "Auto-Enhance Prompt",
  value_2: "Duration (s)",
  value_3: "Width",
  value_4: "Height",
  value_5: "FPS",
  noise_seed: "Seed",
  seed: "Seed",
  aspect_ratio: "Aspect Ratio",
  megapixels: "Megapixels",
  filename_prefix: "Save Prefix",
};

function humanizeLabel(raw) {
  const k = String(raw || "").trim();
  if (LABEL_MAP[k]) return LABEL_MAP[k];
  return k.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

function getPromptBinding(discovered) {
  const candidates = [discovered.hostNode, discovered.promptNode].filter(Boolean);
  for (const n of candidates) {
    if (!n.widgets) continue;
    const w = n.widgets.find((item) => {
      const nm = String(item.name || "").toLowerCase();
      const isText = typeof item.value === "string";
      return isText && (item.type === "customtext" || /prompt|positive|text/i.test(nm) || item.value.length > 35);
    });
    if (w) return { node: n, widget: w };
  }
  return { node: null, widget: null };
}

function getQuickControls(discovered, promptBinding) {
  const controls = [];
  const sources = [
    { node: discovered.hostNode, labelPrefix: "" },
    { node: discovered.resNode, labelPrefix: "" },
  ];
  for (const src of sources) {
    if (!src.node?.widgets) continue;
    for (const w of src.node.widgets) {
      if (controls.length >= 6) break;
      if (promptBinding.widget && w === promptBinding.widget) continue;
      const nm = String(w.name || "");
      const low = nm.toLowerCase();
      if (SKIP_WIDGET_NAMES.has(low)) continue;
      if (typeof w.value === "string" && w.value.length > 60) continue;
      if (typeof w.value === "number" || typeof w.value === "boolean" || Array.isArray(w.options?.values)) {
        controls.push({ node: src.node, widget: w, label: src.labelPrefix + humanizeLabel(nm) });
      }
    }
  }
  return controls;
}

function ensureLayer2Pill() {
  let pill = document.getElementById("lamb-skin-layer2-pill");
  if (pill) return pill;
  pill = document.createElement("div");
  pill.id = "lamb-skin-layer2-pill";
  pill.style.cssText =
    "position:fixed;bottom:18px;left:18px;z-index:9999;display:none;align-items:center;gap:10px;" +
    "background:rgba(9,16,14,0.95);border:1.5px solid #10b981;border-radius:999px;padding:7px 10px 7px 8px;" +
    "box-shadow:0 12px 32px rgba(0,0,0,0.6);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.textContent = "← BACK TO LAYER 1 (LAMB SKIN)";
  backBtn.style.cssText =
    "cursor:pointer;border:none;border-radius:999px;background:#eab308;color:#080d0c;" +
    "font-size:11px;font-weight:900;letter-spacing:0.04em;padding:7px 13px;";
  backBtn.addEventListener("click", () => {
    try {
      if (typeof app.canvas?.closeSubgraph === "function") {
        app.canvas.closeSubgraph();
      } else if (activeSkinState.rootGraph && app.canvas?.setGraph) {
        app.canvas.setGraph(activeSkinState.rootGraph);
      }
    } catch (_) {}
    setTimeout(() => {
      const sn = activeSkinState.skinNode;
      if (sn) centerCanvasOnRect(sn.pos[0], sn.pos[1], sn.size[0], sn.size[1], 36);
    }, 140);
  });

  const label = document.createElement("span");
  label.textContent = "LAYER 2 • NODE SCHEMATIC";
  label.style.cssText =
    "font-size:11px;font-weight:800;color:#10b981;letter-spacing:0.05em;padding:0 6px;";

  const badge = document.createElement("span");
  badge.textContent = "Skinned by LAMB";
  badge.style.cssText =
    "font-size:10px;font-weight:800;color:#cbd5e1;background:#132420;border:1px solid #26483e;" +
    "border-radius:999px;padding:4px 9px;";

  pill.append(backBtn, label, badge);
  document.body.appendChild(pill);
  return pill;
}

function updateLayer2PillVisibility() {
  const pill = ensureLayer2Pill();
  const rootHasSkin = !!(
    activeSkinState.skinNode &&
    activeSkinState.rootGraph &&
    (app.graph === activeSkinState.rootGraph || app.canvas?.graph === activeSkinState.targetGraph)
  );
  const insideSubgraph = !!(
    rootHasSkin &&
    app.canvas?.graph &&
    activeSkinState.rootGraph &&
    app.canvas.graph !== activeSkinState.rootGraph
  );
  pill.style.display = insideSubgraph ? "flex" : "none";
}

function openLayer2() {
  try {
    app.ui?.settings?.setSettingValue?.("Comfy.LinkRenderMode", 0);
    if (app.canvas) app.canvas.links_render_mode = 0;
  } catch (_) {}
  const { hostNode, targetGraph } = activeSkinState;
  if (hostNode && targetGraph && typeof app.canvas?.openSubgraph === "function") {
    app.canvas.openSubgraph(targetGraph, hostNode);
    setTimeout(() => {
      if (app.canvas) app.canvas.links_render_mode = 0;
      updateLayer2PillVisibility();
    }, 120);
  } else {
    alert("No Layer 2 subgraph found inside this workflow yet.");
  }
}

function extractOutputMedia(detail) {
  const out = detail?.output || {};
  const list = out.images || out.videos || out.gifs || [];
  for (const item of list) {
    if (!item?.filename) continue;
    const fname = String(item.filename);
    const isVid = /\.(mp4|webm|mov|mkv)$/i.test(fname);
    return {
      url: buildViewUrl(fname, item.type || "output", item.subfolder || ""),
      filename: fname,
      isVideo: isVid,
    };
  }
  return null;
}

app.registerExtension({
  name: "LAMB.WorkflowSkin",

  async setup() {
    ensureLayer2Pill();
    setInterval(updateLayer2PillVisibility, 450);

    api.addEventListener("progress", (ev) => {
      const val = ev?.detail?.value || 0;
      const max = ev?.detail?.max || 1;
      const pct = Math.max(0, Math.min(100, Math.round((val / max) * 100)));
      window.dispatchEvent(new CustomEvent("lamb-skin-progress", { detail: { pct } }));
    });

    api.addEventListener("executed", (ev) => {
      const media = extractOutputMedia(ev?.detail);
      if (media) {
        const nid = String(ev?.detail?.node ?? "latest");
        latestOutputsByNode.set(nid, media);
        latestOutputsByNode.set("latest", media);
        window.dispatchEvent(new CustomEvent("lamb-skin-output", { detail: { media } }));
      }
    });
  },

  async nodeCreated(node) {
    if (node.comfyClass !== "LAMBWorkflowSkin" && node.type !== "LAMBWorkflowSkin") return;

    // Hide raw config widgets visually — managed cleanly by DOM UI
    if (node.widgets) {
      for (const w of node.widgets) {
        w.computeSize = () => [0, -4];
        if (w.inputEl) w.inputEl.style.display = "none";
      }
    }

    const root = document.createElement("div");
    root.style.cssText =
      "width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;" +
      "background:#080e0c;border:1.5px solid #10b981;border-radius:14px;padding:14px;" +
      "color:#edf4f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;" +
      "overflow:hidden;user-select:text;";

    // Keep mouse wheel / drag cleanly usable inside inputs
    ["pointerdown", "mousedown", "wheel"].forEach((evName) => {
      root.addEventListener(evName, (e) => {
        if (e.target.closest("input, textarea, select, button, a, video")) {
          e.stopPropagation();
        }
      });
    });

    let notesOpen = false;
    let progressPct = 0;

    function getSkinMeta() {
      const titleW = getWidget(node, ["workflow_title"]);
      const subW = getWidget(node, ["workflow_subtitle"]);
      const notesW = getWidget(node, ["model_notes"]);
      return {
        title: (titleW?.value || "Skinned Workflow").trim(),
        subtitle: (subW?.value || "Layer 1 Console · Layer 2 Manhattan PCB").trim(),
        notes: (notesW?.value || "").trim(),
      };
    }

    function render() {
      const meta = getSkinMeta();
      const graph = app.graph;
      const discovered = discoverWorkflowNodes(graph);
      const promptBinding = getPromptBinding(discovered);
      const controls = getQuickControls(discovered, promptBinding);

      activeSkinState = {
        rootGraph: graph,
        skinNode: node,
        hostNode: discovered.hostNode,
        targetGraph: discovered.targetGraph,
      };
      updateLayer2PillVisibility();

      root.innerHTML = "";

      // Top Console Header Bar
      const header = document.createElement("div");
      header.style.cssText =
        "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;" +
        "padding:10px 14px;background:#0e1815;border:1px solid #223b33;border-radius:10px;";

      const titleBox = document.createElement("div");
      titleBox.style.cssText = "display:flex;align-items:center;gap:10px;flex-wrap:wrap;";
      const hTitle = document.createElement("div");
      hTitle.textContent = meta.title;
      hTitle.style.cssText = "font-size:17px;font-weight:900;color:#eab308;letter-spacing:0.02em;";
      const pill = document.createElement("span");
      pill.textContent = "Skinned by LAMB";
      pill.style.cssText =
        "font-size:10px;font-weight:800;color:#10b981;background:rgba(16,185,129,0.12);" +
        "border:1px solid rgba(16,185,129,0.45);border-radius:999px;padding:3px 9px;letter-spacing:0.04em;";
      const sub = document.createElement("div");
      sub.textContent = meta.subtitle;
      sub.style.cssText = "font-size:11px;color:#8fa6a0;width:100%;margin-top:-2px;";
      titleBox.append(hTitle, pill, sub);

      const btnBar = document.createElement("div");
      btnBar.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";

      function makeBtn(label, bg, color, border, onClick) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.style.cssText =
          `cursor:pointer;border:1px solid ${border};border-radius:8px;background:${bg};color:${color};` +
          "font-size:12px;font-weight:800;padding:8px 13px;white-space:nowrap;";
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          onClick();
        });
        return b;
      }

      if (meta.notes) {
        btnBar.appendChild(
          makeBtn(notesOpen ? "Hide Model Links" : "Model Links", "#13211e", "#cbd5e1", "#2b453e", () => {
            notesOpen = !notesOpen;
            render();
          })
        );
      }

      btnBar.appendChild(
        makeBtn("Center Deck", "#13211e", "#cbd5e1", "#2b453e", () => {
          centerCanvasOnRect(node.pos[0], node.pos[1], node.size[0], node.size[1], 36);
        })
      );

      if (discovered.targetGraph) {
        btnBar.appendChild(
          makeBtn("⚡ OPEN LAYER 2: NODE SCHEMATIC", "#2c2208", "#eab308", "#eab308", () => {
            openLayer2();
          })
        );
      }

      btnBar.appendChild(
        makeBtn("▶ RUN WORKFLOW", "#10b981", "#041d15", "#10b981", () => {
          if (typeof app.queuePrompt === "function") app.queuePrompt(0, 1);
        })
      );

      header.append(titleBox, btnBar);
      root.appendChild(header);

      if (notesOpen && meta.notes) {
        const notesDrawer = document.createElement("div");
        notesDrawer.style.cssText =
          "background:#0c1412;border:1px solid #2b453e;border-radius:8px;padding:10px 14px;" +
          "font-size:12px;color:#cde0da;white-space:pre-wrap;max-height:110px;overflow-y:auto;";
        notesDrawer.textContent = meta.notes;
        root.appendChild(notesDrawer);
      }

      // 2-Card Body (Left: Inputs & Gate | Right: Output Monitor)
      const body = document.createElement("div");
      body.style.cssText = "flex:1;min-height:0;display:grid;grid-template-columns:1.05fr 1fr;gap:14px;";

      // CARD 1 — INPUTS & GATE
      const card1 = document.createElement("div");
      card1.style.cssText =
        "display:flex;flex-direction:column;gap:10px;background:#0d1714;border:1.5px solid #1f4f3f;" +
        "border-radius:12px;padding:14px;overflow-y:auto;";
      const c1Head = document.createElement("div");
      c1Head.textContent = "1. DIRECTOR'S GATE — INPUTS & PROMPT";
      c1Head.style.cssText = "font-size:11px;font-weight:900;letter-spacing:0.08em;color:#10b981;";
      card1.appendChild(c1Head);

      // Image drop/preview stage
      if (discovered.imageNode) {
        const imgW = getWidget(discovered.imageNode, ["image"]) || discovered.imageNode.widgets?.[0];
        const imgName = String(imgW?.value || "").trim();
        const hasImg = imgName && !PLACEHOLDER_IMAGES.has(imgName.toLowerCase());

        const stage = document.createElement("div");
        stage.style.cssText =
          `position:relative;height:210px;border-radius:10px;border:1.5px dashed ${hasImg ? "#10b981" : "#355a4e"};` +
          "background:#060b0a;display:flex;align-items:center;justify-content:center;cursor:pointer;overflow:hidden;";

        if (hasImg) {
          const im = document.createElement("img");
          im.src = buildViewUrl(imgName, "input");
          im.alt = imgName;
          im.style.cssText = "width:100%;height:100%;object-fit:contain;";
          const cap = document.createElement("div");
          cap.textContent = `🖼 ${imgName.split("/").pop()} (click or drop to replace)`;
          cap.style.cssText =
            "position:absolute;bottom:6px;left:6px;right:6px;background:rgba(8,14,12,0.82);" +
            "border-radius:6px;padding:3px 8px;font-size:11px;color:#d1fae5;text-align:center;";
          im.onerror = () => {
            stage.innerHTML = "";
            stage.style.borderColor = "#355a4e";
            const fb = document.createElement("div");
            fb.style.cssText = "text-align:center;color:#8fa6a0;padding:12px;";
            fb.innerHTML = "<div style='font-size:13px;font-weight:800;color:#d1fae5;'>Click or Drop Start Frame Here</div><div style='font-size:11px;margin-top:4px;'>Default image not in local input/ folder yet</div>";
            stage.appendChild(fb);
          };
          stage.append(im, cap);
        } else {
          const ph = document.createElement("div");
          ph.textContent = "Click or Drop Start Frame Here";
          ph.style.cssText = "font-size:13px;font-weight:700;color:#8fa6a0;";
          stage.appendChild(ph);
        }

        async function doImgUpload(file) {
          try {
            const uploaded = await uploadMediaToComfy(file);
            setWidgetValue(discovered.imageNode, imgW, uploaded);
            render();
          } catch (err) {
            alert(`Image upload failed: ${err.message}`);
          }
        }

        stage.addEventListener("click", (e) => {
          e.stopPropagation();
          const inp = document.createElement("input");
          inp.type = "file";
          inp.accept = "image/*";
          inp.onchange = () => {
            if (inp.files?.[0]) doImgUpload(inp.files[0]);
          };
          inp.click();
        });
        stage.addEventListener("dragover", (e) => {
          e.preventDefault();
          e.stopPropagation();
          stage.style.borderColor = "#eab308";
        });
        stage.addEventListener("dragleave", () => {
          stage.style.borderColor = hasImg ? "#10b981" : "#355a4e";
        });
        stage.addEventListener("drop", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer?.files?.[0]) doImgUpload(e.dataTransfer.files[0]);
        });
        card1.appendChild(stage);
      }

      // Audio uploader if present
      if (discovered.audioNode) {
        const audW = getWidget(discovered.audioNode, ["audio"]) || discovered.audioNode.widgets?.[0];
        const audBtn = document.createElement("button");
        audBtn.type = "button";
        const an = String(audW?.value || "").trim();
        audBtn.textContent = an ? `🎵 Audio: ${an.split("/").pop()} (click to replace)` : "🎵 Click to Upload Audio";
        audBtn.style.cssText =
          "cursor:pointer;text-align:left;background:#0a151b;color:#93c5fd;border:1px solid #1e3a5f;" +
          "border-radius:8px;padding:8px 11px;font-size:12px;font-weight:700;";
        audBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const inp = document.createElement("input");
          inp.type = "file";
          inp.accept = "audio/*,.wav,.mp3,.m4a,.ogg,.flac";
          inp.onchange = async () => {
            if (!inp.files?.[0]) return;
            try {
              const uploaded = await uploadMediaToComfy(inp.files[0]);
              setWidgetValue(discovered.audioNode, audW, uploaded);
              render();
            } catch (err) {
              alert(`Audio upload failed: ${err.message}`);
            }
          };
          inp.click();
        });
        card1.appendChild(audBtn);
      }

      // Prompt textarea
      if (promptBinding.widget) {
        const pLabel = document.createElement("div");
        pLabel.textContent = "PROMPT";
        pLabel.style.cssText = "font-size:10px;font-weight:800;letter-spacing:0.07em;color:#9bb0aa;margin-top:2px;";
        const ta = document.createElement("textarea");
        ta.value = promptBinding.widget.value || "";
        ta.rows = 5;
        ta.placeholder = "Describe your shot motion and action...";
        ta.style.cssText =
          "width:100%;box-sizing:border-box;background:#060b0a;color:#edf4f2;border:1px solid #2c4a40;" +
          "border-radius:8px;padding:10px;font-size:13px;line-height:1.45;resize:vertical;font-family:inherit;";
        ta.addEventListener("input", () => {
          setWidgetValue(promptBinding.node, promptBinding.widget, ta.value);
        });
        card1.append(pLabel, ta);
      }

      // Quick Controls Grid (aspect, megapixels, duration, seed, etc.)
      if (controls.length) {
        const cGrid = document.createElement("div");
        cGrid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;";
        for (const ctrl of controls) {
          const wrap = document.createElement("label");
          wrap.style.cssText = "display:flex;flex-direction:column;gap:3px;font-size:10px;color:#9bb0aa;font-weight:700;";
          wrap.textContent = ctrl.label;
          let inp;
          if (Array.isArray(ctrl.widget.options?.values)) {
            inp = document.createElement("select");
            for (const opt of ctrl.widget.options.values) {
              const o = document.createElement("option");
              o.value = opt;
              o.textContent = opt;
              if (String(opt) === String(ctrl.widget.value)) o.selected = true;
              inp.appendChild(o);
            }
            inp.addEventListener("change", () => setWidgetValue(ctrl.node, ctrl.widget, inp.value));
          } else if (typeof ctrl.widget.value === "boolean") {
            inp = document.createElement("select");
            for (const opt of ["true", "false"]) {
              const o = document.createElement("option");
              o.value = opt;
              o.textContent = opt;
              if (String(ctrl.widget.value) === opt) o.selected = true;
              inp.appendChild(o);
            }
            inp.addEventListener("change", () => setWidgetValue(ctrl.node, ctrl.widget, inp.value === "true"));
          } else {
            inp = document.createElement("input");
            inp.type = "number";
            inp.step = Number.isInteger(ctrl.widget.value) ? "1" : "0.1";
            inp.value = ctrl.widget.value;
            inp.addEventListener("change", () => {
              const v = Number(inp.value);
              if (!Number.isNaN(v)) setWidgetValue(ctrl.node, ctrl.widget, v);
            });
          }
          inp.style.cssText =
            "background:#060b0a;color:#edf4f2;border:1px solid #2c4a40;border-radius:6px;padding:6px 8px;font-size:12px;";
          wrap.appendChild(inp);
          cGrid.appendChild(wrap);
        }
        card1.appendChild(cGrid);
      }

      // CARD 2 — OUTPUT MONITOR
      const card2 = document.createElement("div");
      card2.style.cssText =
        "display:flex;flex-direction:column;gap:10px;background:#131008;border:1.5px solid #8a6914;" +
        "border-radius:12px;padding:14px;overflow:hidden;";
      const c2Head = document.createElement("div");
      c2Head.style.cssText = "display:flex;justify-content:space-between;align-items:center;";
      const c2Title = document.createElement("span");
      c2Title.textContent = "2. OUTPUT — LIVE DAILIES MONITOR";
      c2Title.style.cssText = "font-size:11px;font-weight:900;letter-spacing:0.08em;color:#eab308;";
      const c2Pct = document.createElement("span");
      c2Pct.id = "lamb-skin-pct-badge";
      c2Pct.textContent = progressPct > 0 && progressPct < 100 ? `Rendering ${progressPct}%` : "Standby";
      c2Pct.style.cssText = "font-size:11px;font-weight:800;color:#9bb0aa;";
      c2Head.append(c2Title, c2Pct);

      const progWrap = document.createElement("div");
      progWrap.style.cssText = "width:100%;height:6px;background:#080c0b;border-radius:999px;overflow:hidden;";
      const progBar = document.createElement("div");
      progBar.id = "lamb-skin-prog-bar";
      progBar.style.cssText = `height:100%;width:${progressPct}%;background:#eab308;transition:width 0.15s ease;`;
      progWrap.appendChild(progBar);

      const outStage = document.createElement("div");
      outStage.style.cssText =
        "flex:1;min-height:280px;background:#050807;border:1px solid #2b352c;border-radius:10px;" +
        "display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;";

      const latest =
        (discovered.outputNode && latestOutputsByNode.get(String(discovered.outputNode.id))) ||
        latestOutputsByNode.get("latest") ||
        null;

      if (latest) {
        if (latest.isVideo) {
          const vid = document.createElement("video");
          vid.src = latest.url;
          vid.controls = true;
          vid.autoplay = true;
          vid.loop = true;
          vid.muted = true;
          vid.style.cssText = "width:100%;height:100%;object-fit:contain;";
          outStage.appendChild(vid);
        } else {
          const im = document.createElement("img");
          im.src = latest.url;
          im.alt = latest.filename;
          im.style.cssText = "width:100%;height:100%;object-fit:contain;";
          outStage.appendChild(im);
        }
      } else {
        const empty = document.createElement("div");
        empty.style.cssText = "text-align:center;color:#7d918b;font-size:13px;padding:24px;";
        empty.innerHTML =
          "<div style='font-size:26px;margin-bottom:8px;'>🎬</div>" +
          "<div><strong>Awaiting Take</strong></div>" +
          "<div style='font-size:12px;margin-top:4px;'>Load your frame &amp; prompt on the left, then hit <strong>RUN WORKFLOW</strong>.</div>";
        outStage.appendChild(empty);
      }

      const outFoot = document.createElement("div");
      outFoot.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;";
      if (discovered.outputNode) {
        const prefixW = getWidget(discovered.outputNode, ["filename_prefix"]);
        if (prefixW) {
          const pw = document.createElement("label");
          pw.style.cssText = "display:flex;align-items:center;gap:6px;font-size:11px;color:#9bb0aa;font-weight:700;";
          pw.textContent = "Save Prefix:";
          const pi = document.createElement("input");
          pi.type = "text";
          pi.value = prefixW.value || "";
          pi.style.cssText =
            "background:#060b0a;color:#edf4f2;border:1px solid #3d351c;border-radius:6px;padding:5px 8px;font-size:11px;width:180px;";
          pi.addEventListener("change", () => setWidgetValue(discovered.outputNode, prefixW, pi.value));
          pw.appendChild(pi);
          outFoot.appendChild(pw);
        }
      }
      if (latest) {
        const dl = document.createElement("a");
        dl.href = latest.url;
        dl.download = latest.filename;
        dl.textContent = "⬇ Download Latest Output";
        dl.style.cssText =
          "background:#eab308;color:#080d0c;border-radius:7px;padding:6px 12px;font-size:11px;font-weight:900;text-decoration:none;";
        outFoot.appendChild(dl);
      } else {
        const hint = document.createElement("span");
        hint.textContent = "Engine nodes parked cleanly below Layer 1";
        hint.style.cssText = "font-size:11px;color:#6c7d77;";
        outFoot.appendChild(hint);
      }

      card2.append(c2Head, progWrap, outStage, outFoot);
      body.append(card1, card2);
      root.appendChild(body);
    }

    node.addDOMWidget("lamb_workflow_skin_ui", "div", root, {
      serialize: false,
      hideOnZoom: false,
    });

    node.setSize([1420, 820]);

    const onProgress = (e) => {
      progressPct = e.detail?.pct || 0;
      const bar = root.querySelector("#lamb-skin-prog-bar");
      const badge = root.querySelector("#lamb-skin-pct-badge");
      if (bar) bar.style.width = `${progressPct}%`;
      if (badge) badge.textContent = progressPct > 0 && progressPct < 100 ? `Rendering ${progressPct}%` : "Done ✓";
    };
    const onOutput = () => {
      progressPct = 100;
      render();
    };
    window.addEventListener("lamb-skin-progress", onProgress);
    window.addEventListener("lamb-skin-output", onOutput);

    setTimeout(render, 180);
  },

  async afterConfigureGraph() {
    const skinNode = (app.graph?._nodes || []).find(
      (n) => n.comfyClass === "LAMBWorkflowSkin" || n.type === "LAMBWorkflowSkin"
    );
    if (skinNode) {
      setTimeout(() => {
        centerCanvasOnRect(skinNode.pos[0], skinNode.pos[1], skinNode.size[0], skinNode.size[1], 36);
      }, 220);
    }
  },
});
