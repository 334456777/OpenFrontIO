// Writes this fork's own stand-ins for the proprietary/ assets the build
// references, so a public build can leave OpenFront's proprietary assets out
// (see LICENSE-ASSETS and proprietary/LICENSE).
//
//   node deploy/self-hosted/make-assets.mjs <outDir> <title> <subtitle>
//
// <outDir> takes the proprietary/ layout. Only what a page visibly needs is
// made: the nav logo (christmas.css also bundles it as a mask), the favicon and
// the home-screen icons. The rest (title font, music, the Halloween logo
// PNGs, social preview art) is simply absent; the client tolerates that.
//
// These images were made for this fork and are licensed CC BY-SA 4.0, like
// the open assets in resources/.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const [outDir, title = "疆域争霸", subtitle = "基于 OpenFront"] =
  process.argv.slice(2);
if (!outDir) {
  console.error("usage: make-assets.mjs <outDir> [title] [subtitle]");
  process.exit(2);
}

// An 8x8 pixel "map": water and three territories, the game in miniature.
const GRID = [
  "..GGGG..",
  ".GGGGRR.",
  "GGGGRRRR",
  "GGGRRRRR",
  "YYGRRRR.",
  "YYYYRR..",
  ".YYYY...",
  "..YY....",
];
const COLORS = {
  ".": [29, 78, 137],
  G: [67, 160, 71],
  R: [229, 57, 53],
  Y: [251, 192, 45],
};
const hex = (rgb) =>
  "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

function emblemRects(x0, y0, cell) {
  let out = "";
  GRID.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      out += `<rect x="${x0 + x * cell}" y="${y0 + y * cell}" width="${cell}" height="${cell}" fill="${hex(COLORS[ch])}"/>`;
    }),
  );
  return out;
}

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const FONT =
  "'PingFang SC','Microsoft YaHei','Noto Sans CJK SC','Source Han Sans SC','Hiragino Sans GB',sans-serif";

// Same 1364x259 box as the logo it replaces: the nav sizes it by that ratio.
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1364 259" shape-rendering="crispEdges">
${emblemRects(18, 18, 28)}
<text x="290" y="182" font-family="${FONT}" font-size="160" font-weight="900" fill="#ffffff" textLength="640" lengthAdjust="spacingAndGlyphs">${esc(title)}</text>
<text x="955" y="178" font-family="${FONT}" font-size="58" font-weight="700" fill="#ffffff" fill-opacity="0.75" textLength="390" lengthAdjust="spacingAndGlyphs">${esc(subtitle)}</text>
</svg>
`;

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${emblemRects(0, 0, 1)}</svg>
`;

// --- minimal PNG encoder (RGBA, no filtering) --------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++)
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// size x size icon; `radius` > 0 rounds the corners (transparent outside).
function iconPng(size, radius) {
  const cell = size / GRID.length;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rgb = COLORS[GRID[Math.floor(y / cell)][Math.floor(x / cell)]];
      let alpha = 255;
      if (radius > 0) {
        const cx = Math.min(Math.max(x + 0.5, radius), size - radius);
        const cy = Math.min(Math.max(y + 0.5, radius), size - radius);
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > radius * radius)
          alpha = 0;
      }
      px.set([...rgb, alpha], (y * size + x) * 4);
    }
  }
  return encodePng(size, size, px);
}

const files = {
  "images/OpenFrontLogo.svg": logo,
  "images/Favicon.svg": favicon,
  "icons/icon512_maskable.png": iconPng(512, 0),
  "icons/icon512_rounded.png": iconPng(512, 96),
  LICENSE:
    "Replacement assets made for this fork (not OpenFront's proprietary assets).\n" +
    "Licensed under Creative Commons BY-SA 4.0.\n",
};
for (const [rel, content] of Object.entries(files)) {
  const p = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
console.log(
  `wrote ${Object.keys(files).length} replacement assets to ${outDir}`,
);
