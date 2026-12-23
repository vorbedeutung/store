const fs = require("fs");
const path = require("path");
require("dotenv").config({path: path.join(__dirname, ".env")});
const {MongoClient} = require("mongodb");

const PUBLIC_DIR = path.resolve(__dirname, process.env.PUBLIC_DIR || "public");
const SERVER_URL = process.env.SERVER_URL || "http://localhost:3001";

const BRAND_COLORS = [
  [/NVIDIA|GeForce|RTX/i, "#65a30d"],
  [/AMD|Ryzen|Radeon/i, "#dc2626"],
  [/Intel/i, "#2563eb"],
  [/ASUS|ROG|Prime/i, "#2563eb"],
  [/MSI|MAG|Gaming/i, "#dc2626"],
  [/Gigabyte|Aorus/i, "#ea580c"],
  [/ASRock/i, "#7c3aed"],
  [/Corsair/i, "#d97706"],
  [/Kingston|Fury/i, "#dc2626"],
  [/Samsung/i, "#2563eb"],
  [/Crucial/i, "#0891b2"],
  [/WD|Western/i, "#475569"],
  [/G\.Skill/i, "#db2777"],
  [/Logitech/i, "#0284c7"],
  [/Razer/i, "#16a34a"],
  [/HyperX/i, "#dc2626"],
  [/SteelSeries/i, "#ea580c"],
  [/Noctua/i, "#b45309"],
  [/be quiet/i, "#334155"],
  [/Deepcool/i, "#2563eb"],
  [/Arctic/i, "#0891b2"],
  [/ID-Cooling/i, "#7c3aed"],
  [/TP-Link|Keenetic/i, "#0284c7"],
  [/Lenovo/i, "#dc2626"],
  [/ASUS/i, "#2563eb"],
  [/HP/i, "#0891b2"],
  [/Acer/i, "#16a34a"],
  [/A4Tech|Bloody|Defender/i, "#e11d48"],
  [/Chieftec/i, "#ea580c"],
];

const CATEGORY_COLORS = {
  "Процессоры": "#2563eb",
  "Видеокарты": "#16a34a",
  "Материнские платы": "#0f766e",
  "Оперативная память": "#7c3aed",
  "SSD": "#0891b2",
  "Блоки питания": "#d97706",
  "Корпуса": "#4f46e5",
  "Кулеры": "#0284c7",
  "Мониторы": "#2563eb",
  "Клавиатуры": "#db2777",
  "Мыши": "#e11d48",
  "Наушники": "#9333ea",
  "Ноутбуки": "#0f766e",
  "Роутеры": "#0284c7",
  "Веб-камеры": "#ea580c",
};

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;",
  })[char]);
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hexToRgb(hex) {
  const normalized = hex.replace("#", "");
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function mixHex(left, right, ratio) {
  const a = hexToRgb(left);
  const b = hexToRgb(right);
  const channels = a.map((value, index) => Math.round(value + (b[index] - value) * ratio));
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function accentFor(title, category) {
  for (const [pattern, color] of BRAND_COLORS) {
    if (pattern.test(title)) {
      return color;
    }
  }
  return CATEGORY_COLORS[category] || "#2563eb";
}

function shortBrand(title) {
  return String(title || "").trim().split(/\s+/)[0] || "TECH";
}

function wrapTitle(title, maxChars = 36) {
  const words = String(title || "Товар").trim().split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (current && current.length + word.length + 1 > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) {
    lines.push(current);
  }
  if (lines.length > 2) {
    let second = lines.slice(1).join(" ");
    if (second.length > maxChars) {
      second = `${second.slice(0, maxChars - 1).trimEnd()}…`;
    }
    return [lines[0], second];
  }
  return lines;
}

function defs(accent) {
  const light = mixHex(accent, "#ffffff", 0.42);
  const dark = mixHex(accent, "#000000", 0.38);
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fbfdff"/>
      <stop offset="0.55" stop-color="#eef3f9"/>
      <stop offset="1" stop-color="#dfe8f3"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="0.62" stop-color="${accent}" stop-opacity="0.10"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f8fafc"/>
      <stop offset="0.45" stop-color="#cbd5e1"/>
      <stop offset="1" stop-color="#64748b"/>
    </linearGradient>
    <linearGradient id="darkMetal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#334155"/>
      <stop offset="0.48" stop-color="#1e293b"/>
      <stop offset="1" stop-color="#0b1220"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${light}"/>
      <stop offset="0.5" stop-color="${accent}"/>
      <stop offset="1" stop-color="${dark}"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="0.55" stop-color="#172554"/>
      <stop offset="1" stop-color="${dark}"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#0f172a" flood-opacity="0.28"/>
    </filter>
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#0f172a" flood-opacity="0.22"/>
    </filter>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M40 0H0V40" fill="none" stroke="#94a3b8" stroke-opacity="0.12"/>
    </pattern>
  </defs>`;
}

function backdrop(accent, seed) {
  const cx = 230 + (seed % 180);
  const cy = 175 + ((seed >> 3) % 60);
  const cornerX = 530 - (seed % 90);
  const cornerY = 80 + (seed % 55);
  return `<rect width="640" height="480" fill="url(#bg)"/>
  <rect width="640" height="480" fill="url(#grid)"/>
  <circle cx="${cx}" cy="${cy}" r="255" fill="url(#glow)"/>
  <circle cx="${cornerX}" cy="${cornerY}" r="78" fill="${accent}" fill-opacity="0.08"/>
  <path d="M0 380 C150 340 250 420 400 372 S590 342 640 362 V480 H0 Z" fill="${accent}" fill-opacity="0.06"/>`;
}

function categoryPill(category, accent) {
  const width = Math.max(116, Math.round(category.length * 8.4 + 42));
  return `<g>
    <rect x="24" y="22" width="${width}" height="34" rx="17" fill="#0f172a" fill-opacity="0.86"/>
    <circle cx="42" cy="39" r="5" fill="${accent}"/>
    <text x="55" y="44" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#ffffff" letter-spacing="0.3">${escapeXml(category)}</text>
  </g>`;
}

function footer(title) {
  const lines = wrapTitle(title);
  const oneLine = lines.length === 1;
  const fontSize = oneLine ? 26 : 22;
  const text = lines.map((line, index) => {
    const y = oneLine ? 426 : 405 + index * 29;
    return `<text x="320" y="${y}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#0f172a">${escapeXml(line)}</text>`;
  }).join("");
  return `<g>
    <rect x="28" y="382" width="584" height="76" rx="18" fill="#ffffff" fill-opacity="0.9" stroke="#cbd5e1" stroke-width="1.5"/>
    ${text}
  </g>`;
}

function fan(cx, cy, radius, accent, angle = 0) {
  const blades = Array.from({length: 7}, (_, index) => {
    return `<rect x="${cx - 6}" y="${cy - radius + 9}" width="12" height="${radius - 17}" rx="6" fill="#334155" transform="rotate(${angle + index * 360 / 7} ${cx} ${cy})"/>`;
  }).join("");
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="#0b1220" stroke="#64748b" stroke-width="5"/>
    ${blades}
    <circle cx="${cx}" cy="${cy}" r="${Math.max(10, Math.round(radius * 0.27))}" fill="url(#accent)"/>
    <circle cx="${cx}" cy="${cy}" r="${radius - 3}" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="2"/>
  </g>`;
}

function renderCpu({title, accent, seed}) {
  let pads = "";
  for (let index = 0; index < 12; index++) {
    const x = 206 + index * 19;
    pads += `<rect x="${x}" y="113" width="9" height="6" rx="2" fill="#fbbf24"/><rect x="${x}" y="331" width="9" height="6" rx="2" fill="#fbbf24"/>`;
  }
  for (let index = 0; index < 11; index++) {
    const y = 125 + index * 19;
    pads += `<rect x="199" y="${y}" width="6" height="9" rx="2" fill="#f59e0b"/><rect x="435" y="${y}" width="6" height="9" rx="2" fill="#f59e0b"/>`;
  }
  const brand = shortBrand(title).toUpperCase();
  const lineAngle = (seed % 5) * 4;
  return `<g filter="url(#shadow)">
    <rect x="190" y="99" width="260" height="252" rx="18" fill="#0b1220" stroke="#334155" stroke-width="4"/>
    ${pads}
    <path d="M202 333 L216 345 H202 Z" fill="#f59e0b"/>
    <rect x="228" y="138" width="184" height="174" rx="16" fill="url(#metal)" stroke="#e2e8f0" stroke-width="4"/>
    <rect x="244" y="154" width="152" height="142" rx="10" fill="#edf2f7" stroke="#94a3b8" stroke-width="2"/>
    <path d="M262 176 H378" stroke="${accent}" stroke-width="5" stroke-linecap="round" transform="rotate(${lineAngle - 6} 320 176)"/>
    <text x="320" y="225" text-anchor="middle" font-family="Arial, sans-serif" font-size="25" font-weight="800" fill="#334155">${escapeXml(brand)}</text>
    <rect x="285" y="244" width="70" height="22" rx="11" fill="${accent}" fill-opacity="0.9"/>
    <text x="320" y="260" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#ffffff">CPU</text>
  </g>`;
}

function renderGpu({title, accent, seed}) {
  const compact = /4060|7600|3050|3060/i.test(title);
  const fanCount = compact ? 2 : (seed % 3 === 0 ? 2 : 3);
  const radius = fanCount === 3 ? 47 : 61;
  const centers = fanCount === 3 ? [188, 327, 466] : [226, 434];
  let connector = "";
  for (let index = 0; index < 18; index++) {
    connector += `<rect x="${155 + index * 10}" y="290" width="5" height="19" rx="1.5" fill="#fbbf24"/>`;
  }
  const fans = centers.map((cx, index) => fan(cx, 192, radius, accent, 15 + index * 27 + seed % 40)).join("");
  return `<g filter="url(#shadow)">
    <rect x="84" y="82" width="18" height="234" rx="5" fill="url(#metal)" stroke="#94a3b8" stroke-width="2"/>
    <circle cx="93" cy="105" r="4" fill="#475569"/>
    <circle cx="93" cy="292" r="4" fill="#475569"/>
    <rect x="108" y="100" width="438" height="190" rx="18" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <path d="M128 286 H526" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>
    <text x="130" y="128" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#cbd5e1" letter-spacing="1.2">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <rect x="128" y="112" width="398" height="4" rx="2" fill="#64748b" fill-opacity="0.55"/>
    ${fans}
    ${connector}
    <path d="M137 310 H492" stroke="url(#accent)" stroke-width="8" stroke-linecap="round"/>
  </g>`;
}

function renderMotherboard({title, accent, seed}) {
  const ramSlots = Array.from({length: 4}, (_, index) => {
    return `<rect x="${402 + index * 16}" y="104" width="9" height="160" rx="4" fill="#0f172a" stroke="#475569" stroke-width="1.5"/>`;
  }).join("");
  let fanPins = "";
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 8; col++) {
      fanPins += `<circle cx="${220 + col * 10}" cy="${135 + row * 10}" r="1.8" fill="#94a3b8"/>`;
    }
  }
  return `<g filter="url(#shadow)">
    <rect x="124" y="68" width="392" height="290" rx="16" fill="#12352b" stroke="#1f4d3f" stroke-width="5"/>
    <path d="M148 112 H268 V170 M510 108 V204 H446 M154 326 H306 M492 322 V264 H430" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="3"/>
    <rect x="140" y="82" width="150" height="25" rx="4" fill="#0b1220"/>
    <rect x="302" y="82" width="70" height="25" rx="4" fill="#1e293b"/>
    <rect x="382" y="82" width="112" height="25" rx="4" fill="#0b1220"/>
    <rect x="194" y="126" width="114" height="110" rx="8" fill="url(#metal)" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="208" y="140" width="86" height="82" rx="4" fill="#1e293b"/>
    ${fanPins}
    <rect x="172" y="118" width="18" height="72" rx="4" fill="#334155"/>
    <rect x="176" y="196" width="18" height="42" rx="4" fill="#334155"/>
    ${ramSlots}
    <rect x="158" y="254" width="196" height="14" rx="5" fill="#0b1220" stroke="${accent}" stroke-width="2"/>
    <rect x="178" y="292" width="160" height="13" rx="5" fill="#0b1220"/>
    <rect x="386" y="286" width="94" height="42" rx="7" fill="url(#accent)"/>
    <text x="433" y="312" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#ffffff">${escapeXml(shortBrand(title).slice(0, 10).toUpperCase())}</text>
    <rect x="372" y="238" width="92" height="12" rx="4" fill="#1e293b"/>
    <circle cx="480" cy="335" r="7" fill="#cbd5e1"/>
  </g>`;
}

function renderRam({title, accent, seed}) {
  const capacity = (title.match(/(\d+)\s?GB/i)?.[1] || "").toString();
  const ddr = title.match(/DDR[45]/i)?.[0]?.toUpperCase() || "DDR";
  const sticks = capacity && Number(capacity) >= 32 ? 4 : 2;
  const width = 64;
  const gap = sticks === 4 ? 18 : 42;
  const total = sticks * width + (sticks - 1) * gap;
  const start = 320 - total / 2;
  const items = Array.from({length: sticks}, (_, index) => {
    const x = start + index * (width + gap);
    let pins = "";
    for (let pin = 0; pin < 8; pin++) {
      pins += `<rect x="${x + 6 + pin * 6.5}" y="304" width="3.5" height="24" rx="1" fill="#fbbf24"/>`;
    }
    return `<g>
      <rect x="${x}" y="102" width="${width}" height="228" rx="10" fill="url(#darkMetal)" stroke="#64748b" stroke-width="2.5"/>
      <path d="M${x + 8} 102 H${x + width - 8} L${x + width} 120 L${x + width} 138 L${x} 138 L${x} 120 Z" fill="#0b1220"/>
      <rect x="${x + 7}" y="113" width="${width - 14}" height="5" rx="2.5" fill="${accent}"/>
      <path d="M${x + 10} 152 L${x + width - 10} 182 L${x + width - 10} 286 L${x + 10} 286 Z" fill="${accent}" fill-opacity="0.18"/>
      <path d="M${x + 10} 270 L${x + width - 10} 240" stroke="${accent}" stroke-width="3" stroke-opacity="0.65"/>
      ${pins}
      ${index === 0 ? `<text x="${x + width / 2}" y="200" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="800" fill="#e2e8f0" transform="rotate(-90 ${x + width / 2} 200)">${escapeXml(ddr)} ${escapeXml(capacity)}GB</text>` : ""}
    </g>`;
  }).join("");
  return `<g filter="url(#shadow)" transform="rotate(${(seed % 5) - 2} 320 220)">
    ${items}
  </g>`;
}

function renderSsd({title, accent, seed}) {
  const capacity = title.match(/(\d+\s?(?:GB|TB))/i)?.[1]?.replace(/\s/g, "").toUpperCase() || "SSD";
  let contacts = "";
  for (let index = 0; index < 9; index++) {
    contacts += `<rect x="74" y="${182 + index * 5}" width="24" height="3" rx="1" fill="#fbbf24"/>`;
  }
  let chipLines = "";
  for (let index = 0; index < 7; index++) {
    chipLines += `<path d="M${158 + index * 10} 196 V266" stroke="#64748b" stroke-opacity="0.25" stroke-width="2"/>`;
  }
  return `<g filter="url(#shadow)" transform="rotate(${seed % 2 ? -5 : 5} 320 225)">
    <rect x="70" y="168" width="470" height="124" rx="12" fill="#0f172a" stroke="#475569" stroke-width="3"/>
    <rect x="88" y="180" width="442" height="100" rx="8" fill="#172554"/>
    ${contacts}
    <rect x="132" y="194" width="86" height="72" rx="6" fill="#334155" stroke="#64748b" stroke-width="2"/>
    <text x="175" y="236" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#cbd5e1">CTRL</text>
    ${chipLines}
    <rect x="238" y="194" width="102" height="72" rx="6" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
    <text x="289" y="236" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#94a3b8">NAND</text>
    <rect x="358" y="184" width="158" height="92" rx="9" fill="url(#accent)" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
    <text x="437" y="211" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#ffffff" fill-opacity="0.85">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <text x="437" y="248" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${escapeXml(capacity)}</text>
    <text x="437" y="268" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#ffffff" fill-opacity="0.75" letter-spacing="1.5">NVMe M.2</text>
    <circle cx="526" cy="230" r="9" fill="#cbd5e1"/>
    <circle cx="526" cy="230" r="4" fill="#334155"/>
  </g>`;
}

function psuWatts(title) {
  const match = title.match(/(?:\bRM|\bDQ)(\d{3,4})|(\d{3,4})\s*W/i);
  if (!match) {
    return "PSU";
  }
  return `${match[1] || match[2]}W`;
}

function renderPsu({title, accent, seed}) {
  const watts = psuWatts(title);
  let grille = "";
  for (let radius = 24; radius <= 66; radius += 14) {
    grille += `<circle cx="247" cy="198" r="${radius}" fill="none" stroke="#94a3b8" stroke-opacity="0.55" stroke-width="3"/>`;
  }
  let cable = "";
  for (let index = 0; index < 4; index++) {
    const offset = index * 17;
    cable += `<path d="M${356 + offset} 302 C${370 + offset} 338 ${420 + index * 18} 334 ${450 + index * 20} 364" fill="none" stroke="#0f172a" stroke-width="11" stroke-linecap="round"/>
      <path d="M${356 + offset} 302 C${370 + offset} 338 ${420 + index * 18} 334 ${450 + index * 20} 364" fill="none" stroke="${index % 2 ? accent : "#64748b"}" stroke-width="4" stroke-linecap="round"/>`;
  }
  return `<g filter="url(#shadow)">
    <rect x="164" y="90" width="312" height="214" rx="18" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <rect x="180" y="106" width="280" height="5" rx="2.5" fill="url(#accent)"/>
    <circle cx="247" cy="198" r="72" fill="#0b1220" stroke="#64748b" stroke-width="5"/>
    ${grille}
    ${fan(247, 198, 44, accent, 20 + seed % 45)}
    <rect x="338" y="128" width="118" height="120" rx="12" fill="#e2e8f0" fill-opacity="0.92" stroke="#94a3b8" stroke-width="2"/>
    <text x="397" y="157" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#475569">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <text x="397" y="208" text-anchor="middle" font-family="Arial, sans-serif" font-size="35" font-weight="800" fill="#0f172a">${escapeXml(watts)}</text>
    <text x="397" y="232" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="${accent}" letter-spacing="1.2">POWER SUPPLY</text>
    <path d="M190 286 H450" stroke="#64748b" stroke-width="2" stroke-opacity="0.4"/>
  </g>
  ${cable}`;
}

function renderCase({title, accent, seed}) {
  const fanYs = [132, 192, 252];
  const frontFans = fanYs.map((cy, index) => {
    const color = index % 2 ? "#38bdf8" : accent;
    return `<circle cx="386" cy="${cy}" r="19" fill="#0b1220" stroke="${color}" stroke-width="4"/>
      <circle cx="386" cy="${cy}" r="7" fill="${color}" fill-opacity="0.8"/>`;
  }).join("");
  return `<g filter="url(#shadow)">
    <rect x="202" y="66" width="230" height="292" rx="16" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <rect x="228" y="350" width="32" height="14" rx="4" fill="#0f172a"/>
    <rect x="374" y="350" width="32" height="14" rx="4" fill="#0f172a"/>
    <rect x="210" y="76" width="214" height="8" rx="4" fill="url(#accent)"/>
    <rect x="220" y="92" width="134" height="242" rx="9" fill="url(#glass)" stroke="#64748b" stroke-width="3"/>
    <path d="M232 100 L300 100 L248 324 L232 324 Z" fill="#ffffff" fill-opacity="0.07"/>
    <rect x="234" y="106" width="76" height="142" rx="5" fill="#0f172a" stroke="#334155" stroke-width="2"/>
    <circle cx="272" cy="148" r="23" fill="#1e293b" stroke="${accent}" stroke-width="4"/>
    <circle cx="272" cy="148" r="8" fill="${accent}"/>
    <rect x="244" y="194" width="96" height="26" rx="5" fill="#334155" stroke="#64748b" stroke-width="2"/>
    <rect x="254" y="202" width="72" height="8" rx="4" fill="${accent}"/>
    <rect x="230" y="276" width="114" height="48" rx="7" fill="#111827" stroke="#475569" stroke-width="2"/>
    <rect x="362" y="88" width="58" height="242" rx="8" fill="#0b1220" stroke="#475569" stroke-width="2"/>
    ${frontFans}
    <circle cx="415" cy="82" r="4" fill="${accent}"/>
    <text x="248" y="306" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#94a3b8">${escapeXml(shortBrand(title).toUpperCase())}</text>
  </g>`;
}

function renderCooler({title, accent, seed}) {
  const isAio = /LS520|Liquid|Freezer|AIO/i.test(title);
  if (isAio) {
    const fans = /360|LS520/i.test(title) ? 2 : 2;
    const fanBoxes = Array.from({length: fans}, (_, index) => {
      const width = fans === 2 ? 172 : 136;
      const gap = 16;
      const total = fans * width + (fans - 1) * gap;
      const x = 320 - total / 2 + index * (width + gap);
      return `<rect x="${x}" y="96" width="${width}" height="86" rx="12" fill="#0b1220" stroke="#64748b" stroke-width="3"/>
        ${fan(x + width / 2, 139, 33, accent, 10 + index * 35 + seed % 40)}`;
    }).join("");
    return `<g filter="url(#shadow)">
      <rect x="108" y="86" width="424" height="106" rx="14" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
      ${fanBoxes}
      <path d="M265 192 C250 235 276 252 286 280" fill="none" stroke="#0f172a" stroke-width="18" stroke-linecap="round"/>
      <path d="M375 192 C390 235 364 252 354 280" fill="none" stroke="#0f172a" stroke-width="18" stroke-linecap="round"/>
      <path d="M265 192 C250 235 276 252 286 280" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>
      <path d="M375 192 C390 235 364 252 354 280" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="320" cy="290" r="60" fill="url(#darkMetal)" stroke="${accent}" stroke-width="6"/>
      <circle cx="320" cy="290" r="36" fill="url(#accent)"/>
      <text x="320" y="297" text-anchor="middle" font-family="Arial, sans-serif" font-size="17" font-weight="800" fill="#ffffff">AIO</text>
    </g>`;
  }
  let fins = "";
  for (let index = 0; index < 13; index++) {
    fins += `<path d="M${190} ${112 + index * 13} H392" stroke="#64748b" stroke-opacity="0.45" stroke-width="3"/>`;
  }
  return `<g filter="url(#shadow)">
    <path d="M252 306 C246 326 244 338 244 350" fill="none" stroke="#d97706" stroke-width="10" stroke-linecap="round"/>
    <path d="M292 306 C292 330 292 340 292 350" fill="none" stroke="#f59e0b" stroke-width="10" stroke-linecap="round"/>
    <path d="M340 306 C342 328 344 340 344 350" fill="none" stroke="#d97706" stroke-width="10" stroke-linecap="round"/>
    <rect x="188" y="92" width="204" height="222" rx="12" fill="url(#metal)" stroke="#94a3b8" stroke-width="3"/>
    ${fins}
    <rect x="240" y="302" width="100" height="24" rx="8" fill="url(#darkMetal)" stroke="#64748b" stroke-width="2"/>
    ${fan(290, 198, 72, accent, 12 + seed % 55)}
    <path d="M212 100 V306" stroke="${accent}" stroke-opacity="0.55" stroke-width="4"/>
  </g>`;
}

function monitorSize(title) {
  const quoted = title.match(/(\d{2})\s*["”]/);
  if (quoted) return `${quoted[1]}"`;
  const patterns = [/(2[4-9]|3[0-9])G(?:N|2)?/i, /GW(2[4-9]|3[0-9])/i, /S(2[4-9]|3[0-9])\d/i];
  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (match) return `${match[1]}"`;
  }
  return "27\"";
}

function renderMonitor({title, accent, seed}) {
  const size = monitorSize(title);
  return `<g filter="url(#shadow)">
    <rect x="98" y="66" width="444" height="242" rx="16" fill="#0b1220" stroke="#334155" stroke-width="4"/>
    <rect x="112" y="80" width="416" height="207" rx="7" fill="url(#glass)"/>
    <circle cx="436" cy="142" r="96" fill="${accent}" fill-opacity="0.36"/>
    <circle cx="212" cy="243" r="122" fill="#22d3ee" fill-opacity="0.12"/>
    <path d="M112 244 C200 184 302 278 528 166 V287 H112 Z" fill="${accent}" fill-opacity="0.28"/>
    <path d="M112 228 C220 176 340 250 528 170" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3"/>
    <text x="140" y="118" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#ffffff" fill-opacity="0.72">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <text x="144" y="254" font-family="Arial, sans-serif" font-size="46" font-weight="800" fill="#ffffff" fill-opacity="0.9">${escapeXml(size)}</text>
    <rect x="296" y="306" width="48" height="42" fill="url(#metal)" stroke="#64748b" stroke-width="2"/>
    <rect x="230" y="346" width="180" height="14" rx="7" fill="url(#metal)" stroke="#94a3b8" stroke-width="2"/>
  </g>`;
}

function renderKeyboard({title, accent, seed}) {
  const rows = 5;
  const keyW = 29;
  const keyH = 27;
  const gap = 5;
  const startX = 86;
  const startY = 168;
  let keys = "";
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < 14; col++) {
      const x = startX + col * (keyW + gap);
      const y = startY + row * (keyH + gap);
      const highlight = (row * 7 + col * 11 + seed) % 19 === 0;
      keys += `<rect x="${x}" y="${y}" width="${keyW}" height="${keyH}" rx="5" fill="${highlight ? accent : ((row + col) % 3 ? "#334155" : "#1e293b")}" stroke="#0f172a" stroke-width="2"/>`;
    }
  }
  const lastY = startY + (rows - 1) * (keyH + gap);
  for (const col of [0, 1, 2, 12, 13]) {
    const x = startX + col * (keyW + gap);
    keys += `<rect x="${x}" y="${lastY}" width="${keyW}" height="${keyH}" rx="5" fill="#334155" stroke="#0f172a" stroke-width="2"/>`;
  }
  const spaceX = startX + 3 * (keyW + gap);
  const spaceW = 7 * keyW + 6 * gap;
  keys += `<rect x="${spaceX}" y="${lastY}" width="${spaceW}" height="${keyH}" rx="5" fill="${accent}" fill-opacity="0.88" stroke="#0f172a" stroke-width="2"/>`;
  return `<g filter="url(#shadow)" transform="rotate(${seed % 2 ? -3 : 3} 320 245)">
    <rect x="66" y="148" width="508" height="204" rx="20" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <rect x="142" y="152" width="356" height="6" rx="3" fill="url(#accent)"/>
    <text x="94" y="164" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#94a3b8">${escapeXml(shortBrand(title).toUpperCase())}</text>
    ${keys}
    <circle cx="534" cy="163" r="4" fill="${accent}"/>
  </g>`;
}

function renderMouse({title, accent, seed}) {
  return `<g filter="url(#shadow)" transform="rotate(${(seed % 5) - 2} 320 230)">
    <ellipse cx="320" cy="358" rx="122" ry="15" fill="${accent}" fill-opacity="0.22"/>
    <path d="M320 98 C412 98 446 168 442 246 C438 320 394 350 320 350 C246 350 202 320 198 246 C194 168 228 98 320 98 Z" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <path d="M320 102 V210" stroke="#64748b" stroke-width="3" stroke-opacity="0.8"/>
    <path d="M198 218 C252 194 388 194 442 218" fill="none" stroke="#64748b" stroke-width="3" stroke-opacity="0.7"/>
    <rect x="306" y="132" width="28" height="64" rx="14" fill="#0b1220" stroke="#64748b" stroke-width="2"/>
    <rect x="312" y="140" width="16" height="42" rx="8" fill="url(#accent)"/>
    <path d="M318 160 H322" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    <path d="M212 266 C244 322 396 322 428 266" fill="none" stroke="${accent}" stroke-width="5" stroke-opacity="0.8" stroke-linecap="round"/>
    <path d="M252 122 C286 106 354 106 388 122" fill="none" stroke="#94a3b8" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/>
    <text x="320" y="311" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#cbd5e1" fill-opacity="0.75">${escapeXml(shortBrand(title).toUpperCase())}</text>
  </g>`;
}

function renderHeadphones({title, accent, seed}) {
  return `<g filter="url(#shadow)">
    <path d="M180 236 C180 68 460 68 460 236" fill="none" stroke="#0b1220" stroke-width="38" stroke-linecap="round"/>
    <path d="M180 236 C180 68 460 68 460 236" fill="none" stroke="#334155" stroke-width="23" stroke-linecap="round"/>
    <path d="M206 216 C206 104 434 104 434 216" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>
    <rect x="132" y="204" width="98" height="152" rx="44" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <rect x="410" y="204" width="98" height="152" rx="44" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <ellipse cx="184" cy="280" rx="30" ry="50" fill="#0b1220" stroke="${accent}" stroke-width="5"/>
    <ellipse cx="456" cy="280" rx="30" ry="50" fill="#0b1220" stroke="${accent}" stroke-width="5"/>
    <path d="M160 260 C166 242 184 236 196 238" fill="none" stroke="#94a3b8" stroke-opacity="0.35" stroke-width="4" stroke-linecap="round"/>
    <path d="M438 260 C432 242 414 236 402 238" fill="none" stroke="#94a3b8" stroke-opacity="0.35" stroke-width="4" stroke-linecap="round"/>
    <path d="M414 316 C390 348 356 344 340 332" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>
    <circle cx="336" cy="330" r="9" fill="${accent}"/>
    <text x="320" y="112" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#cbd5e1" fill-opacity="0.65">${escapeXml(shortBrand(title).toUpperCase())}</text>
  </g>`;
}

function renderLaptop({title, accent, seed}) {
  let keyboard = "";
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 12; col++) {
      const x = 188 + col * 21;
      const y = 300 + row * 9;
      keyboard += `<rect x="${x}" y="${y}" width="16" height="5" rx="1.5" fill="#334155"/>`;
    }
  }
  return `<g filter="url(#shadow)">
    <rect x="168" y="68" width="304" height="220" rx="15" fill="#0b1220" stroke="#334155" stroke-width="4"/>
    <rect x="181" y="81" width="278" height="184" rx="6" fill="url(#glass)"/>
    <circle cx="424" cy="140" r="80" fill="${accent}" fill-opacity="0.4"/>
    <circle cx="236" cy="228" r="98" fill="#22d3ee" fill-opacity="0.12"/>
    <path d="M181 216 C260 166 342 254 459 156 V265 H181 Z" fill="${accent}" fill-opacity="0.3"/>
    <circle cx="320" cy="75" r="2.5" fill="#64748b"/>
    <path d="M170 288 H470 L536 348 H104 Z" fill="url(#darkMetal)" stroke="#475569" stroke-width="3"/>
    <path d="M136 292 H504 L540 342 H102 Z" fill="#1e293b" fill-opacity="0.45"/>
    ${keyboard}
    <rect x="290" y="331" width="76" height="11" rx="3" fill="#0f172a" stroke="#64748b" stroke-width="1.5"/>
    <text x="170" y="110" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#ffffff" fill-opacity="0.7">${escapeXml(shortBrand(title).toUpperCase())}</text>
  </g>`;
}

function renderRouter({title, accent, seed}) {
  return `<g filter="url(#shadow)">
    <g stroke="#1e293b" stroke-width="15" stroke-linecap="round">
      <path d="M190 172 L138 78"/>
      <path d="M245 160 L230 58"/>
      <path d="M395 160 L410 58"/>
      <path d="M450 172 L502 78"/>
    </g>
    <g stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-opacity="0.8">
      <path d="M190 172 L138 78"/>
      <path d="M245 160 L230 58"/>
      <path d="M395 160 L410 58"/>
      <path d="M450 172 L502 78"/>
    </g>
    <rect x="150" y="154" width="340" height="128" rx="26" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <path d="M176 168 H464" stroke="url(#accent)" stroke-width="5" stroke-linecap="round"/>
    <rect x="180" y="188" width="280" height="60" rx="14" fill="#0f172a" fill-opacity="0.45"/>
    <text x="200" y="175" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#94a3b8">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <g fill="${accent}">
      <circle cx="200" cy="250" r="4"/>
      <circle cx="218" cy="250" r="4" fill="#22c55e"/>
      <circle cx="236" cy="250" r="4" fill="#38bdf8"/>
    </g>
    <g fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round">
      <path d="M292 146 Q320 118 348 146" stroke-opacity="0.55"/>
      <path d="M278 138 Q320 94 362 138"/>
      <path d="M300 122 Q320 104 340 122" stroke-opacity="0.75"/>
    </g>
    <rect x="180" y="266" width="280" height="8" rx="4" fill="#0b1220" fill-opacity="0.45"/>
  </g>`;
}

function renderWebcam({title, accent, seed}) {
  let mics = "";
  for (let index = 0; index < 4; index++) {
    mics += `<circle cx="${224 + index * 13}" cy="160" r="3" fill="#64748b"/>`;
  }
  return `<g filter="url(#shadow)">
    <rect x="184" y="134" width="272" height="128" rx="64" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <rect x="205" y="150" width="230" height="96" rx="48" fill="#0f172a" stroke="#64748b" stroke-width="2"/>
    ${mics}
    <circle cx="320" cy="198" r="47" fill="url(#metal)" stroke="#94a3b8" stroke-width="3"/>
    <circle cx="320" cy="198" r="37" fill="#0b1220" stroke="#1e293b" stroke-width="5"/>
    <circle cx="320" cy="198" r="22" fill="#172554"/>
    <circle cx="313" cy="190" r="8" fill="#38bdf8" fill-opacity="0.65"/>
    <circle cx="328" cy="207" r="4" fill="${accent}"/>
    <circle cx="414" cy="166" r="5" fill="#22c55e"/>
    <text x="204" y="264" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#cbd5e1" fill-opacity="0.75">${escapeXml(shortBrand(title).toUpperCase())}</text>
    <rect x="286" y="258" width="68" height="54" rx="12" fill="url(#darkMetal)" stroke="#475569" stroke-width="3"/>
    <circle cx="320" cy="278" r="12" fill="#0b1220" stroke="${accent}" stroke-width="3"/>
    <rect x="232" y="310" width="176" height="26" rx="13" fill="url(#darkMetal)" stroke="#475569" stroke-width="3"/>
    <text x="320" y="328" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#94a3b8">WEBCAM</text>
  </g>`;
}

function renderFallback({title, accent}) {
  return `<g filter="url(#shadow)">
    <rect x="180" y="100" width="280" height="230" rx="24" fill="url(#darkMetal)" stroke="#475569" stroke-width="4"/>
    <circle cx="320" cy="215" r="72" fill="url(#accent)"/>
    <text x="320" y="225" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#ffffff">${escapeXml(shortBrand(title).toUpperCase())}</text>
  </g>`;
}

const RENDERERS = {
  "Процессоры": renderCpu,
  "Видеокарты": renderGpu,
  "Материнские платы": renderMotherboard,
  "Оперативная память": renderRam,
  "SSD": renderSsd,
  "Блоки питания": renderPsu,
  "Корпуса": renderCase,
  "Кулеры": renderCooler,
  "Мониторы": renderMonitor,
  "Клавиатуры": renderKeyboard,
  "Мыши": renderMouse,
  "Наушники": renderHeadphones,
  "Ноутбуки": renderLaptop,
  "Роутеры": renderRouter,
  "Веб-камеры": renderWebcam,
};

function renderProductSvg(item) {
  const title = String(item.title || "Товар");
  const category = Array.isArray(item.categories) && item.categories.length
    ? String(item.categories[0])
    : "Товар";
  const seed = hashString(`${item._id ?? ""}:${title}:${category}`);
  const accent = accentFor(title, category);
  const renderer = RENDERERS[category] || renderFallback;
  const product = renderer({title, category, accent, seed});
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480" role="img" aria-labelledby="product-title product-desc">
  <title id="product-title">${escapeXml(title)}</title>
  <desc id="product-desc">${escapeXml(`${category}: ${title}`)}</desc>
  ${defs(accent)}
  ${backdrop(accent, seed)}
  ${categoryPill(category, accent)}
  ${product}
  ${footer(title)}
</svg>`;
}

async function main() {
  const client = new MongoClient(process.env.DB_URL, {serverSelectionTimeoutMS: 8000});
  await client.connect();
  const collection = client.db(process.env.DB_NAME).collection("catalogue");
  const items = await collection.find({}).toArray();
  if (!items.length) {
    console.warn("Коллекция catalogue пуста — изображения не созданы.");
    await client.close();
    return;
  }
  const outputDir = path.join(PUBLIC_DIR, "products");
  fs.mkdirSync(outputDir, {recursive: true});
  let updated = 0;
  for (const item of items) {
    const id = String(item._id);
    const fileName = `${id}.svg`;
    fs.writeFileSync(path.join(outputDir, fileName), renderProductSvg(item), "utf8");
    await collection.updateOne({_id: item._id}, {$set: {img: `${SERVER_URL}/products/${fileName}`}});
    updated += 1;
  }
  console.log(`Создано и привязано изображений: ${updated}`);
  console.log(`Каталог изображений: ${outputDir}`);
  await client.close();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {renderProductSvg};
