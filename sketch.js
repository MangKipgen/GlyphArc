const MAX_LINES = 5;
const MAX_CHARS = 12; // per line
const LINE_HEIGHT = 1; // multiple of fontSize

// Built-in fonts: Fontsource mirrors of Google Fonts on jsDelivr (TTF, CORS-enabled).
// textToPoints needs the actual font file, not just a CSS @font-face.
const fontsourceUrl = (id, weight) =>
  `https://cdn.jsdelivr.net/fontsource/fonts/${id}@latest/latin-${weight}-normal.ttf`;

// label -> font file URL. Featured fonts are listed here; uploads are added at runtime.
// The rest of Google Fonts is listed lazily (see loadGoogleList) and resolved by family name.
const fontSources = new Map([
  ["Work Sans", fontsourceUrl("work-sans", 900)],
  ["Rubik Mono One", fontsourceUrl("rubik-mono-one", 400)],
  ["Bodoni Moda", fontsourceUrl("bodoni-moda", 900)], // fat face
  ["Holtwood One SC", fontsourceUrl("holtwood-one-sc", 400)], // wood type
  ["Pirata One", fontsourceUrl("pirata-one", 400)], // blackletter
  ["Pinyon Script", fontsourceUrl("pinyon-script", 400)], // calligraphy
  ["Zilla Slab", fontsourceUrl("zilla-slab", 700)], // slab serif
  ["Vollkorn", fontsourceUrl("vollkorn", 800)], // humanist serif
]);

const DEFAULTS = {
  text: "a/",
  fontSize: 350,
  sampleFactor: 0.25,
  strokeColor: "#000000",
  shapeColor: "#FFFFFF",
  bgColor: "#4830DA",
  strokeWeight: 1,
  strokeCap: "round",
  fontFamily: "Work Sans",
  Scale: 0.0,
  Strength: 0,
  strokeType: "solid",
  cornerRounding: 1,
  cap: "open",
  loopDuration: 1800,
  // Lab (experimental)
  shape: "rect",
  gradientMode: "none",
  shapeColor2: "#FFD400",
  wave: 0,
  autoPilot: false,
  motionSpeed: 3,
  seed: 1,
};
const params = { ...DEFAULTS };

let aArray = []; // glyph points, relative to canvas center
let pointBounds = { minX: 0, maxX: 1, minY: 0, maxY: 1, maxR: 1 };
let cnv;
let pane;
let fontSelect;
const googleFonts = new Map(); // family -> { id, weights }, filled the first time "Add Google Font" is used
const addedGoogle = new Set(); // Google families the user has added to the dropdown
let googleListPromise = null;
const ADD_GOOGLE = "__add_google__";
let googleRow;
let googleInput;
let googleDatalist;
let currentFont;
let fontRequest = 0; // id of the latest font request; older loads are ignored
const fontCache = new Map(); // label -> p5.Font
let held = null; // { mx, my } while the rectangle size is held (motion keeps looping)
let pointer = { x: 0, y: 0 }; // last mouse position over the canvas
let capturing = false;
let animBtn = null; // Save Animation button, disabled while nothing is animating
let hintEl;
let statusMsg = "";
let statusTimer;
let setTextAreaValue = () => {};
let dotPattern = null;
let dotPatternKey = "";

function setup() {
  cnv = createCanvas(windowWidth, windowHeight);
  pointer = { x: width * 0.7, y: height * 0.65 };

  loadFromHash();
  noiseSeed(params.seed);

  hintEl = document.createElement("div");
  hintEl.id = "hint";
  document.body.appendChild(hintEl);
  updateHint();

  pane = new Tweakpane.Pane();

  // --- Text ---
  const textFolder = pane.addFolder({ title: "Text" });
  textFolder
    .addBinding(params, "fontSize", { label: "Size", min: 100, max: 1000, step: 10 })
    .on("change", generatePoints);
  textFolder
    .addBinding(params, "sampleFactor", { label: "Sample", min: 0.1, max: 1, step: 0.01 })
    .on("change", generatePoints);
  buildFontRow(textFolder); // both rows are prepended, so they sit above the sliders
  buildTextArea(textFolder);

  // --- Colors ---
  const colorFolder = pane.addFolder({ title: "Colors" });
  colorFolder.addBinding(params, "strokeColor", { label: "Stroke" });
  colorFolder.addBinding(params, "shapeColor", { label: "Shape" });
  colorFolder.addBinding(params, "bgColor", { label: "BG" });

  // --- Stroke ---
  const strokeFolder = pane.addFolder({ title: "Stroke" });
  strokeFolder.addBinding(params, "strokeWeight", {
    label: "Weight",
    min: 0.1,
    max: 3,
    step: 0.1,
  });
  strokeFolder.addBinding(params, "strokeType", {
    label: "Type",
    options: { Solid: "solid", Dotted: "dotted", Dashed: "dashed" },
  });
  strokeFolder.addBinding(params, "cornerRounding", {
    label: "Corner",
    min: 1,
    max: 10,
    step: 1,
  });
  strokeFolder.addBinding(params, "cap", {
    label: "Cap",
    options: { Open: "open", Closed: "closed" },
  });

  // --- Displacement ---
  const displacementFolder = pane.addFolder({ title: "Displacement" });
  displacementFolder.addBinding(params, "Scale", {
    label: "Scale",
    min: 0.001,
    max: 0.1,
    step: 0.001,
  });
  displacementFolder.addBinding(params, "Strength", {
    label: "Strength",
    min: 0,
    max: 100,
    step: 1,
  });
  displacementFolder.addBinding(params, "loopDuration", {
    label: "Loop",
    min: 300,
    max: 3600,
    step: 100,
  });

  // --- Lab: experiments to try out, keep or cut ---
  const labFolder = pane.addFolder({ title: "Lab (experimental)", expanded: false });
  labFolder.addBinding(params, "shape", {
    label: "Shape",
    options: { Rectangle: "rect", Ellipse: "ellipse", Triangle: "triangle" },
  });
  labFolder.addBinding(params, "gradientMode", {
    label: "Gradient",
    options: { Off: "none", Horizontal: "horizontal", Vertical: "vertical", Radial: "radial" },
  });
  labFolder.addBinding(params, "shapeColor2", { label: "Color 2" });
  labFolder.addBinding(params, "wave", { label: "Wave", min: 0, max: 1, step: 0.01 });
  labFolder.addBinding(params, "autoPilot", { label: "Autopilot" });
  labFolder.addBinding(params, "motionSpeed", { label: "Speed", min: 1, max: 8, step: 1 });
  labFolder
    .addBinding(params, "seed", { label: "Seed", min: 1, max: 999, step: 1 })
    .on("change", () => noiseSeed(params.seed));
  addButtonRow(labFolder.element.querySelector(".tp-fldv_c"), [
    ["Randomize", randomize],
    ["Copy Link", copyLink],
  ]);

  const rootEl = pane.element.querySelector(".tp-rotv_c") || pane.element;
  addButtonRow(rootEl, [
    ["Reset to Default", resetToDefault],
    ["Save", () => (saveRow.style.display = saveRow.style.display === "none" ? "" : "none")],
  ]);
  // Save opens an image / animation choice
  const saveRow = addButtonRow(rootEl, [
    ["Save Image", () => saveArtwork("image")],
    ["Save Animation", () => saveArtwork("animation")],
  ]);
  saveRow.style.display = "none";
  animBtn = saveRow.lastChild;

  // Rectangle size follows the last mouse position over the canvas, so moving the
  // mouse to the panel doesn't distort the look (or a Save).
  window.addEventListener("pointermove", (e) => {
    if (e.target === cnv.elt) pointer = { x: e.clientX, y: e.clientY };
  });
  // Hold: double click the canvas to freeze the current look, Esc to release.
  window.addEventListener("dblclick", (e) => {
    if (e.target !== cnv.elt) return;
    held = { mx: pointer.x, my: pointer.y };
    updateHint();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") releaseHold();
  });

  setFont(params.fontFamily);
}

// ---------- UI builders ----------

function buildTextArea(folder) {
  const row = document.createElement("div");
  row.className = "ga-text-row";

  const ta = document.createElement("textarea");
  ta.rows = 1;
  ta.spellcheck = false;
  ta.value = params.text;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "ga-expand";
  toggle.title = "Expand / collapse text box";
  toggle.textContent = "⤢";

  let expanded = false;
  const syncRows = () => {
    const lines = ta.value.split("\n").length;
    ta.rows = expanded ? MAX_LINES : Math.min(Math.max(lines, 1), MAX_LINES);
  };

  ta.addEventListener("input", () => {
    const clean = sanitizeText(ta.value);
    if (clean !== ta.value) {
      const pos = Math.min(ta.selectionStart, clean.length);
      ta.value = clean;
      ta.setSelectionRange(pos, pos);
    }
    params.text = clean;
    syncRows();
    generatePoints(); // live: no blur / Enter needed
  });

  toggle.addEventListener("click", () => {
    expanded = !expanded;
    toggle.textContent = expanded ? "⤡" : "⤢";
    syncRows();
  });

  setTextAreaValue = (value) => {
    ta.value = value;
    syncRows();
  };
  syncRows();

  row.append(ta, toggle);
  folder.element.querySelector(".tp-fldv_c").prepend(row);
}

function buildFontRow(folder) {
  const wrap = document.createElement("div");

  // Row 1: font dropdown + upload icon
  const row = document.createElement("div");
  row.className = "ga-font-row";

  fontSelect = document.createElement("select");
  fontSelect.title = "Font";
  fontSelect.addEventListener("change", () => {
    if (fontSelect.value === ADD_GOOGLE) {
      syncFontSelect(); // keep showing the current font
      openGoogleRow();
      return;
    }
    params.fontFamily = fontSelect.value;
    setFont(params.fontFamily);
  });

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".ttf,.otf,.woff";
  fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) loadUploadedFont(fileInput.files[0]);
    fileInput.value = "";
  });
  const upload = document.createElement("button");
  upload.type = "button";
  upload.className = "ga-icon-btn";
  upload.title = "Upload your own font (.ttf .otf .woff)";
  upload.textContent = "↑";
  upload.addEventListener("click", () => fileInput.click());
  row.append(fontSelect, upload);

  // Row 2 (hidden until "Add Google Font…" is chosen): type-to-search box
  googleRow = document.createElement("div");
  googleRow.className = "ga-font-row";
  googleRow.hidden = true;
  googleDatalist = document.createElement("datalist");
  googleDatalist.id = "ga-google-fonts";
  googleInput = document.createElement("input");
  googleInput.type = "text";
  googleInput.setAttribute("list", googleDatalist.id);
  googleInput.autocomplete = "off";
  googleInput.spellcheck = false;
  // Picking a suggestion commits right away; plain typing waits for Enter / blur
  // (so "Roboto" doesn't fire while you're still typing "Roboto Mono").
  googleInput.addEventListener("input", (e) => {
    if (!(e instanceof InputEvent) || e.inputType === "insertReplacementText") {
      pickGoogleFont(googleInput.value);
    }
  });
  googleInput.addEventListener("change", () => pickGoogleFont(googleInput.value));
  googleInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      googleRow.hidden = true;
    }
  });
  googleInput.addEventListener("blur", () => setTimeout(() => (googleRow.hidden = true), 200));
  googleRow.append(googleInput, googleDatalist);

  wrap.append(row, googleRow);
  folder.element.querySelector(".tp-fldv_c").prepend(wrap);
  rebuildFontSelect();
}

// Uploaded, Featured, any Google fonts the user added, then the "add" entry.
function rebuildFontSelect() {
  const group = (label, families) => {
    if (!families.length) return;
    const g = document.createElement("optgroup");
    g.label = label;
    for (const f of families) g.append(new Option(f, f));
    fontSelect.append(g);
  };
  fontSelect.replaceChildren();
  const local = [...fontSources.keys()];
  group("Uploaded", local.filter((f) => f.includes("(upload)")));
  group("Featured", local.filter((f) => !f.includes("(upload)")));
  group("Google Fonts", [...addedGoogle]);
  fontSelect.append(new Option("+ Add Google Font…", ADD_GOOGLE));
  syncFontSelect();
}

function syncFontSelect() {
  if (![...fontSelect.options].some((o) => o.value === params.fontFamily)) {
    fontSelect.prepend(new Option(params.fontFamily, params.fontFamily)); // e.g. a shared link, until it resolves
  }
  fontSelect.value = params.fontFamily;
}

async function openGoogleRow() {
  googleRow.hidden = false;
  googleInput.value = "";
  if (!googleFonts.size) {
    googleInput.disabled = true;
    googleInput.placeholder = "Loading Google Fonts…";
    await ensureGoogleList();
    if (!googleFonts.size) {
      googleRow.hidden = true;
      setStatus("COULDN'T LOAD GOOGLE FONTS", 4000);
      return;
    }
  }
  googleInput.disabled = false;
  googleInput.placeholder = "Search Google Fonts…";
  googleInput.focus();
}

function pickGoogleFont(name) {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return;
  const family = [...googleFonts.keys()].find((f) => f.toLowerCase() === wanted);
  googleInput.value = ""; // avoids a second commit from the blur/change that follows
  if (!family) {
    setStatus(`"${name.trim().toUpperCase()}" NOT FOUND ON GOOGLE FONTS`, 3000);
    return;
  }
  googleRow.hidden = true;
  addedGoogle.add(family);
  params.fontFamily = family;
  rebuildFontSelect();
  setFont(family);
}

function addButtonRow(container, buttons) {
  const row = document.createElement("div");
  row.className = "ga-btn-row";
  for (const [title, fn] of buttons) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tp-btnv_b";
    b.textContent = title;
    b.addEventListener("click", fn);
    row.appendChild(b);
  }
  container.appendChild(row);
  return row;
}

function updateHint() {
  hintEl.textContent = [
    statusMsg,
    held ? "HELD" : "DOUBLE CLICK TO HOLD",
    "ESC TO STOP",
  ]
    .filter(Boolean)
    .join("\n");
}

function setStatus(msg, clearAfterMs) {
  statusMsg = msg;
  clearTimeout(statusTimer);
  if (msg && clearAfterMs) {
    statusTimer = setTimeout(() => setStatus(""), clearAfterMs);
  }
  updateHint();
}

function releaseHold() {
  held = null;
  updateHint();
}

// ---------- Fonts ----------

const loadFontAsync = (url) =>
  new Promise((resolve, reject) => loadFont(url, resolve, reject));

// The Google Fonts list (~35 KB gzipped) is only fetched when the user first asks for it
// (or opens a shared link that names a Google font). Font files are downloaded when picked.
const ensureGoogleList = () => (googleListPromise ||= loadGoogleList());

async function loadGoogleList() {
  try {
    const res = await fetch("https://api.fontsource.org/v1/fonts?type=google");
    if (!res.ok) throw new Error(res.status);
    for (const f of await res.json()) {
      if (f.subsets.includes("latin") && f.category !== "icons") {
        googleFonts.set(f.family, { id: f.id, weights: f.weights });
        googleDatalist.append(new Option(f.family));
      }
    }
  } catch (err) {
    console.warn("Couldn't load the Google Fonts list.", err);
    googleListPromise = null; // allow a retry
  }
}

// Heavier weights read better as outlines, so aim for 700.
function googleFontUrl(label) {
  const meta = googleFonts.get(label);
  if (!meta) return null;
  const weight = meta.weights.reduce((best, w) => (Math.abs(w - 700) < Math.abs(best - 700) ? w : best));
  return fontsourceUrl(meta.id, weight);
}

async function setFont(label) {
  const req = ++fontRequest;
  try {
    let font = fontCache.get(label);
    if (!font) {
      setStatus(`LOADING ${label.toUpperCase()}…`);
      if (!fontSources.has(label)) {
        await ensureGoogleList(); // e.g. a shared link naming a Google font
        if (googleFonts.has(label) && !addedGoogle.has(label)) {
          addedGoogle.add(label);
          rebuildFontSelect();
        }
      }
      font = await loadFontAsync(fontSources.get(label) || googleFontUrl(label));
      fontCache.set(label, font);
    }
    if (req !== fontRequest) return; // a newer selection superseded this one
    currentFont = font;
    setStatus("");
    generatePoints();
  } catch (err) {
    if (req === fontRequest) setStatus(`COULDN'T LOAD ${label.toUpperCase()}`, 4000);
  }
}

function loadUploadedFont(file) {
  const label = `${file.name.replace(/\.[^.]+$/, "")} (upload)`;
  if (fontCache.has(label)) URL.revokeObjectURL(fontSources.get(label));
  fontCache.delete(label);
  fontSources.set(label, URL.createObjectURL(file));
  params.fontFamily = label;
  rebuildFontSelect();
  setFont(label);
}

// ---------- Geometry ----------

function generatePoints() {
  if (!currentFont) return;
  const fs = params.fontSize;
  const lineH = fs * LINE_HEIGHT;
  const pts = [];
  let top = Infinity;
  let bottom = -Infinity;

  params.text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const b = currentFont.textBounds(line, 0, 0, fs);
    const dx = -(b.x + b.w / 2); // center each line horizontally
    const dy = i * lineH;
    // textToPoints flattens every contour into one list. Mark each contour's last point
    // (used by Cap: Closed) so the cap lands exactly at the end of a contour.
    const linePts = currentFont.textToPoints(line, 0, 0, fs, {
      sampleFactor: params.sampleFactor,
    });
    const isLast = contourEnds(line, linePts);
    linePts.forEach((p, k) => pts.push({ x: p.x + dx, y: p.y + dy, last: isLast[k] }));
    top = Math.min(top, b.y + dy);
    bottom = Math.max(bottom, b.y + b.h + dy);
  });

  // Center the whole block vertically around (0, 0)
  const midY = (top + bottom) / 2;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxR = 0;
  for (const p of pts) {
    p.y -= midY;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    maxR = Math.max(maxR, Math.hypot(p.x, p.y));
  }
  pointBounds = { minX, maxX, minY, maxY, maxR };
  aArray = pts;
}

// Which of textToPoints' points end a contour. p5 samples every contour starting exactly
// at its path's first point, so those start positions (read from the font's own glyph
// paths) tell us where one contour stops and the next begins. If anything doesn't line up,
// fall back to treating only big jumps between points as contour breaks.
function contourEnds(line, linePts) {
  const ends = new Array(linePts.length).fill(false);
  if (!linePts.length) return ends;
  const spacing = 1 / params.sampleFactor;
  const jumpEnds = () => {
    for (let k = 0; k < linePts.length; k++) {
      ends[k] =
        k === linePts.length - 1 ||
        Math.hypot(linePts[k + 1].x - linePts[k].x, linePts[k + 1].y - linePts[k].y) > 1.1 * spacing;
    }
    return ends;
  };
  try {
    const text = line.replace(/\t/g, "  "); // same preprocessing as p5
    const glyphs = currentFont._getGlyphs(text);
    const scale = params.fontSize / currentFont.font.unitsPerEm;
    const starts = [];
    let x = 0;
    glyphs.forEach((g, i) => {
      const blank = (g.name && g.name === "space") || (text.length === glyphs.length && text[i] === " ");
      if (!blank) {
        for (const c of g.getPath(x, 0, params.fontSize).commands) {
          if (c.type === "M") starts.push([c.x, c.y]);
        }
      }
      x += g.advanceWidth * scale;
    });
    const startIdx = [];
    let k = 0;
    for (const [sx, sy] of starts) {
      while (k < linePts.length && Math.hypot(linePts[k].x - sx, linePts[k].y - sy) > 0.5) k++;
      if (k >= linePts.length) return jumpEnds();
      startIdx.push(k++);
    }
    if (!startIdx.length || startIdx[0] !== 0) return jumpEnds();
    startIdx.forEach((st, n) => {
      const next = n + 1 < startIdx.length ? startIdx[n + 1] : linePts.length;
      ends[next - 1] = true;
    });
    return ends;
  } catch (err) {
    return jumpEnds();
  }
}

// ---------- Drawing ----------

// Dotted mode used to draw one ellipse per dot per point. Now a 20x20 dot tile is
// rendered once and each rectangle is a single pattern fill.
function getDotPattern() {
  const dpr = pixelDensity();
  const key = [params.shapeColor, params.strokeColor, params.strokeWeight, dpr].join("|");
  if (key !== dotPatternKey) {
    const size = 20;
    const tile = document.createElement("canvas");
    tile.width = tile.height = size * dpr;
    const g = tile.getContext("2d");
    g.scale(dpr, dpr);
    g.fillStyle = params.shapeColor;
    g.strokeStyle = params.strokeColor;
    g.lineWidth = params.strokeWeight;
    for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size]]) {
      g.beginPath();
      g.arc(x, y, 2.5, 0, TWO_PI);
      g.fill();
      g.stroke();
    }
    dotPattern = drawingContext.createPattern(tile, "repeat");
    dotPattern.setTransform(new DOMMatrix().scale(1 / dpr));
    dotPatternKey = key;
  }
  return dotPattern;
}

function drawStrokePattern(x, y, w, h, cornerRadius) {
  // Normalize rectangle to have positive dimensions
  const normX = w >= 0 ? x : x + w;
  const normY = h >= 0 ? y : y + h;

  // Adjust for stroke so it doesn't extend beyond bounds
  const sw = params.strokeWeight;
  const adjustedX = normX + sw / 2;
  const adjustedY = normY + sw / 2;
  const adjustedW = abs(w) - sw;
  const adjustedH = abs(h) - sw;

  switch (params.strokeType) {
    case "solid":
      rect(adjustedX, adjustedY, adjustedW, adjustedH, cornerRadius);
      break;

    case "dotted": {
      if (adjustedW <= 0 || adjustedH <= 0) break;
      const spacing = 20;
      const margin = 2.5 + sw / 2; // dot radius + half its stroke
      const lastX = (Math.ceil(adjustedW / spacing) - 1) * spacing;
      const lastY = (Math.ceil(adjustedH / spacing) - 1) * spacing;
      const ctx = drawingContext;
      ctx.save();
      ctx.translate(adjustedX, adjustedY);
      ctx.fillStyle = getDotPattern();
      ctx.fillRect(-margin, -margin, lastX + 2 * margin, lastY + 2 * margin);
      ctx.restore();
      break;
    }

    case "dashed": {
      const dashLength = 10;
      const dashSpacing = 5;
      const endX = adjustedX + adjustedW;
      for (let dashX = adjustedX; dashX < endX; dashX += dashLength + dashSpacing) {
        rect(dashX, adjustedY, Math.min(dashLength, endX - dashX), adjustedH, cornerRadius);
      }
      break;
    }
  }
}

// Triangle with rounded corners, matching the rectangle's Corner setting.
function roundedTriangle(x1, y1, x2, y2, x3, y3, r) {
  if (r <= 0) return triangle(x1, y1, x2, y2, x3, y3);
  const v = [[x1, y1], [x2, y2], [x3, y3]];
  const corner = (i) => {
    const [px, py] = v[(i + 2) % 3];
    const [cx, cy] = v[i];
    const [nx, ny] = v[(i + 1) % 3];
    const l1 = Math.hypot(px - cx, py - cy);
    const l2 = Math.hypot(nx - cx, ny - cy);
    if (!l1 || !l2) return null;
    const dot = ((px - cx) * (nx - cx) + (py - cy) * (ny - cy)) / (l1 * l2);
    const tn = Math.tan(Math.acos(Math.max(-1, Math.min(1, dot))) / 2);
    if (tn < 1e-6) return null;
    // Largest radius whose tangent points stay within half of each adjacent edge
    return { cx, cy, rr: Math.min(r, (Math.min(l1, l2) / 2) * tn) };
  };
  const cs = [corner(0), corner(1), corner(2)];
  if (cs.some((c) => !c)) return triangle(x1, y1, x2, y2, x3, y3);
  // Start at the midpoint of edge 0-1; tangent points never pass an edge's midpoint
  const ctx = drawingContext;
  ctx.beginPath();
  ctx.moveTo((x1 + x2) / 2, (y1 + y2) / 2);
  for (let i = 1; i <= 3; i++) {
    const c = cs[i % 3];
    const nxt = v[(i + 1) % 3];
    ctx.arcTo(c.cx, c.cy, nxt[0], nxt[1], c.rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function draw() {
  if (capturing) return; // the loop exporter is driving the canvas
  if (animBtn && animBtn.disabled === isAnimated()) animBtn.disabled = !isAnimated();
  renderFrame(
    frameCount,
    held ? held.mx : pointer.x,
    held ? held.my : pointer.y
  );
}

function renderFrame(frame, mx, my) {
  background(params.bgColor);

  const cx = width / 2;
  const cy = height / 2;
  const cornerRadius = map(params.cornerRounding, 1, 10, 0, 50);
  const t = (frame % params.loopDuration) / params.loopDuration; // 0..1 across one loop
  const theta = t * TWO_PI * params.motionSpeed; // wave / autopilot angle (loops cleanly)

  // Rectangle size: mouse offset from center, or a Lissajous path in autopilot
  let rectWidth = mx - cx;
  let rectHeight = my - cy;
  if (params.autoPilot) {
    rectWidth = width * 0.3 * cos(theta);
    rectHeight = height * 0.3 * sin(theta * (1 + 1 / params.motionSpeed));
  }

  stroke(params.strokeColor);
  strokeWeight(params.strokeWeight);
  strokeCap(params.strokeCap);
  fill(params.shapeColor);

  // Displacement noise: z oscillates over loopDuration frames. Skipped when Strength is 0.
  const displace = params.Strength > 0;
  const noiseTime = cos(t * TWO_PI) * 2;

  // Per-point fill gradient (solid / dashed / shapes; dotted keeps its own tile colors)
  const gradient = params.gradientMode !== "none";
  let c1, c2;
  if (gradient) {
    c1 = color(params.shapeColor).levels;
    c2 = color(params.shapeColor2).levels;
  }
  const bb = pointBounds;

  // Draws the shape at point i. inset shrinks it by that many px on every side.
  const drawAt = (i, inset) => {
    const lx = aArray[i].x;
    const ly = aArray[i].y;
    const px = lx + cx;
    const py = ly + cy;

    let dx = 0;
    let dy = 0;
    if (displace) {
      const angle = noise(px * params.Scale, py * params.Scale, noiseTime) * TWO_PI;
      dx = cos(angle) * params.Strength;
      dy = sin(angle) * params.Strength;
    }

    // Wave: a size ripple traveling across the letters
    const m = params.wave > 0 ? 1 + params.wave * 0.6 * sin(theta + (px / width) * TWO_PI * 2) : 1;
    let w = rectWidth * m;
    let h = rectHeight * m;
    if (inset > 0) {
      const iw = abs(w) - 2 * inset;
      const ih = abs(h) - 2 * inset;
      if (iw <= 0 || ih <= 0) return false;
      w = Math.sign(w) * iw;
      h = Math.sign(h) * ih;
    }

    if (gradient) {
      let k;
      if (params.gradientMode === "horizontal") k = (lx - bb.minX) / (bb.maxX - bb.minX || 1);
      else if (params.gradientMode === "vertical") k = (ly - bb.minY) / (bb.maxY - bb.minY || 1);
      else k = Math.hypot(lx, ly) / (bb.maxR || 1);
      fill(
        c1[0] + (c2[0] - c1[0]) * k,
        c1[1] + (c2[1] - c1[1]) * k,
        c1[2] + (c2[2] - c1[2]) * k
      );
    }

    const x = px + dx; // center of the shape
    const y = py + dy;
    if (params.shape === "ellipse") {
      ellipse(x, y, abs(w), abs(h));
    } else if (params.shape === "triangle") {
      roundedTriangle(x, y - h / 2, x - w / 2, y + h / 2, x + w / 2, y + h / 2, cornerRadius);
    } else {
      drawStrokePattern(x - w / 2, y - h / 2, w, h, cornerRadius);
    }
  };

  // Cap: Closed fills each contour's final shape with nested copies of itself, spaced like
  // the ribbon's own lines, so the end face has the same texture instead of staying blank.
  // Cap spacing matches the ribbon lines, widened only when a huge shape would need
  // more than ~300 nested copies per end.
  const step = Math.max(1 / params.sampleFactor, Math.max(abs(rectWidth), abs(rectHeight)) / 600);
  for (let i = 0; i < aArray.length; i++) {
    drawAt(i, 0);
    if (params.cap === "closed" && aArray[i].last) {
      // Nest inward until the shape (with this point's wave scaling) has no room left
      for (let inset = step; drawAt(i, inset) !== false; inset += step);
    }
  }
}

// ---------- Save ----------

const isAnimated = () => params.Strength > 0 || params.autoPilot || params.wave > 0;

function saveArtwork(format) {
  // Image is the current frame as a JPG; animation is one seamless loop as a video (a hold only freezes the rectangle size).
  document.querySelectorAll(".ga-btn-row").forEach((row) => {
    if (row.textContent.startsWith("Save Image")) row.style.display = "none";
  });
  if (format === "animation" && isAnimated()) saveLoopVideo();
  else saveCanvas("GlyphArc", "jpg");
}

// Full-resolution loop as MP4 (WebM where MP4 isn't supported). Plays the loop once in real time.
async function saveLoopVideo() {
  if (capturing) return;
  const mime = [
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm",
  ].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) return setStatus("VIDEO NOT SUPPORTED IN THIS BROWSER", 4000);
  capturing = true;
  try {
    const mx = held ? held.mx : pointer.x;
    const my = held ? held.my : pointer.y;
    const chunks = [];
    const rec = new MediaRecorder(cnv.elt.captureStream(60), {
      mimeType: mime,
      videoBitsPerSecond: 20e6,
    });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((res) => (rec.onstop = res));
    rec.start();

    const start = performance.now();
    let frame = 0;
    while (frame < params.loopDuration) {
      renderFrame(frame, mx, my);
      setStatus(`RECORDING LOOP ${Math.round((frame / params.loopDuration) * 100)}%`);
      await new Promise((r) => requestAnimationFrame(r));
      frame = Math.floor(((performance.now() - start) / 1000) * 60); // 60 fps timeline
    }
    rec.stop();
    await stopped;

    const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(chunks, { type: mime }));
    a.download = `GlyphArc.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    setStatus("");
  } catch (err) {
    console.error(err);
    setStatus("VIDEO SAVE FAILED", 4000);
  } finally {
    capturing = false;
  }
}

// ---------- Lab: randomize + shareable links ----------

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function hslHex(h, s, l) {
  s /= 100;
  l /= 100;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function randomize() {
  const h = rand(0, 360);
  const prevSample = params.sampleFactor;
  Object.assign(params, {
    bgColor: hslHex(h, rand(55, 90), rand(20, 50)),
    shapeColor: hslHex((h + rand(150, 210)) % 360, rand(40, 90), rand(65, 90)),
    shapeColor2: hslHex((h + rand(30, 330)) % 360, rand(60, 95), rand(50, 75)),
    strokeColor: pick(["#000000", "#ffffff", hslHex(h, 80, 10)]),
    strokeWeight: Math.round(rand(0.5, 2.5) * 10) / 10,
    strokeType: pick(["solid", "solid", "dashed", "dotted"]),
    cornerRounding: Math.round(rand(1, 10)),
    shape: pick(["rect", "rect", "ellipse", "triangle"]),
    gradientMode: pick(["none", "horizontal", "vertical", "radial"]),
    sampleFactor: Math.round(rand(0.1, 0.5) * 100) / 100,
    Scale: Math.round(rand(0.005, 0.05) * 1000) / 1000,
    Strength: pick([0, Math.round(rand(10, 80))]),
    wave: pick([0, Math.round(rand(0.2, 0.8) * 100) / 100]),
    seed: Math.round(rand(1, 999)),
  });
  noiseSeed(params.seed);
  pane.refresh();
  if (params.sampleFactor !== prevSample) generatePoints(); // the font itself is left alone
}

function loadFromHash() {
  try {
    const saved = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    for (const key of Object.keys(DEFAULTS)) {
      if (typeof saved[key] === typeof DEFAULTS[key]) {
        params[key] = key === "text" ? sanitizeText(saved[key]) : saved[key];
      }
    }
  } catch (err) {
    // no (or unreadable) shared settings
  }
  // Uploaded fonts can't travel in a link. Anything else is resolved by name once the list loads.
  if (params.fontFamily.includes("(upload)")) params.fontFamily = DEFAULTS.fontFamily;
}

function sanitizeText(s) {
  return s
    .replace(/\r/g, "")
    .split("\n")
    .slice(0, MAX_LINES)
    .map((l) => l.slice(0, MAX_CHARS))
    .join("\n");
}

function copyLink() {
  const hash = "#" + encodeURIComponent(JSON.stringify(params));
  history.replaceState(null, "", hash);
  navigator.clipboard
    .writeText(location.href)
    .then(() => setStatus("LINK COPIED", 2500))
    .catch(() => setStatus("COPY FAILED — URL UPDATED, COPY IT FROM THE ADDRESS BAR", 4000));
}

function resetToDefault() {
  Object.assign(params, DEFAULTS);
  noiseSeed(params.seed);
  setTextAreaValue(params.text);
  releaseHold();
  pane.refresh();
  syncFontSelect();
  setFont(params.fontFamily);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
