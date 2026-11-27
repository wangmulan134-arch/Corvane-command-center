// Equipment artwork is shared by the WebGL and the vector fallback. The front
// panel has ten modular trays, each carrying a triplet of accelerator boards.
type Face = "front" | "rear" | "roof" | "side" | "floor";
const cache = new Map<string, HTMLCanvasElement>();

export function artwork(face: Face, accent = "#0c3c6c"): HTMLCanvasElement {
  const key = face + accent;
  const cached = cache.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  const floor = face === "floor";
  c.width = floor ? 1536 : face === "side" ? 320 : face === "front" ? 384 : 192;
  c.height = floor
    ? 1280
    : face === "roof"
      ? 266
      : face === "front"
        ? 768
        : 384;
  const g = c.getContext("2d")!;
  const w = c.width,
    h = c.height;
  function rect(x: number, y: number, ww: number, hh: number, color: string) {
    g.fillStyle = color;
    g.fillRect(x, y, ww, hh);
  }
  function circle(x: number, y: number, r: number, color: string) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  if (face === "front") {
    rect(0, 0, w, h, "#7d8388");
    rect(16, 14, w - 32, h - 28, "#8a9096");
    rect(40, 36, w - 80, h - 72, "#23272b");
    const pitch = (h - 88) / 10;
    for (let tray = 0; tray < 10; tray++) {
      const top = 48 + tray * pitch;
      const cardH = pitch * 0.7;
      for (let module = 0; module < 3; module++) {
        const cardW = (w - 104) / 3;
        const x = 46 + module * (cardW + 6);
        rect(x, top, cardW, cardH, "#3c4348");
        rect(x, top, cardW, Math.max(3, cardH * 0.14), "#525960");
      }
    }
  } else if (face === "rear") {
    rect(0, 0, w, h, "#7d8388");
    rect(8, 6, w - 16, h - 12, "#8a9096");
    for (let unit = 0; unit < 10; unit++) {
      const y = 16 + unit * 34;
      rect(22, y, 148, 24, "#2c3136");
      circle(58, y + 13, 8, "#3c4348");
      circle(108, y + 13, 8, "#3c4348");
    }
  } else if (face === "roof") {
    rect(0, 0, w, h, "#121416");
    rect(6, 6, w - 12, h - 12, accent);
    g.globalAlpha = 0.18;
    rect(6, 6, w - 12, h - 12, "#000");
    g.globalAlpha = 1;
    g.strokeStyle = "#101214";
    g.lineWidth = 4;
    g.strokeRect(6, 6, w - 12, h - 12);
  } else if (face === "side") {
    rect(0, 0, w, h, "#7d8388");
    rect(6, 4, w - 12, h - 8, "#8a9096");
    for (let tray = 0; tray < 10; tray++) {
      const y = 18 + tray * 36;
      rect(22, y, w - 44, 24, "#2c3136");
      rect(28, y + 5, w - 56, 12, "#3c4348");
    }
  } else {
    rect(0, 0, w, h, "#101214");
    const nx = 20,
      ny = 17;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const x = (i * w) / nx,
          y = (j * h) / ny,
          a = (i * 7 + j * 11) % 5;
        rect(
          x + 1,
          y + 1,
          w / nx - 2,
          h / ny - 2,
          ["#14171a", "#16191c", "#121416", "#1a1e22", "#101214"][a],
        );
        rect(x + 1, y + 1, w / nx - 2, 1, "#2a2e32");
        rect(x + 1, y + 1, 1, h / ny - 2, "#1e2226");
        for (const [dx, dy] of [
          [5, 5],
          [w / nx - 6, h / ny - 6],
        ])
          circle(x + dx, y + dy, 1.25, "#0c0e10");
      }
    // Recessed cable ducts and service grilles in the front maintenance aisle.
    for (let i = 0; i < 9; i++) {
      const x = 280 + i * 122,
        y = 1194;
      rect(x, y, 98, 35, "#1c2024");
      rect(x + 2, y + 2, 94, 31, "#121416");
      for (let slot = 0; slot < 15; slot++)
        rect(x + 5 + slot * 6, y + 4, 2.6, 26, "#2a2e32");
    }
  }
  cache.set(key, c);
  return c;
}

const plates = new Map<string, HTMLCanvasElement>();
const PLATE_FONT = '400 130px "IBM Plex Mono", ui-monospace, monospace';

function plateFontReady() {
  return document.fonts.check('400 16px "IBM Plex Mono"');
}

// Neutral door plate. The canvas matches the plate's world aspect so the id is not stretched.
export function nameplate(id: string): HTMLCanvasElement {
  const ready = plateFontReady();
  const cached = plates.get(id);
  if (ready && cached) return cached;
  const c = document.createElement("canvas");
  c.width = 396;
  c.height = 240;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2c3136";
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#6e747a";
  g.lineWidth = 12;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = "#f4f6f7";
  g.font = PLATE_FONT;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(id, c.width / 2, c.height / 2 + 5);
  if (ready) plates.set(id, c);
  return c;
}
