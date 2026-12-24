"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// icons.js - the icon set: 16 lab icons, tool/station icons and UI icons (24x24, stroke based, themeable).
(function (root) {
  const COA = root.COA = root.COA || {};
  const P = (d) => `<path d="${d}"/>`, R = (x, y, w, h, r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`, C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`, L = (a, b, c, d) => `<path d="M${a} ${b}L${c} ${d}"/>`;
  const T = (x, y, s, size = 7) => `<text x="${x}" y="${y}" font-size="${size}" font-family="monospace" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">${s}</text>`;
  const I = {
    // ---- the 16 labs
    lab1: R(2, 4, 5, 5) + R(9.5, 4, 5, 5) + R(17, 4, 5, 5) + P("M7 6.5h2.5M14.5 6.5H17") + P("M4.5 9v3.5h15V9M12 12.5V16") + R(8, 16, 8, 5) + T(12, 20, "ELF", 3.6),
    lab2: R(2, 5, 6, 6) + R(9, 5, 6, 6) + R(16, 5, 6, 6) + T(5, 9.6, "39", 4.4) + T(12, 9.6, "30", 4.4) + T(19, 9.6, "00", 4.4) + P("M5 15l-2 4M12 15v4M19 15l2 4") + P("M3 19h18"),
    lab3: C(12, 12, 8.5) + P("M12 3.5v17M3.5 12h17") + T(8, 9.5, "+", 6) + T(16, 9.5, "-", 6) + P("M12 3.5l-2 2M12 3.5l2 2"),
    lab4: R(2, 7, 4, 10, 1) + R(7, 7, 9, 10, 1) + R(17, 7, 5, 10, 1) + T(4, 14, "s", 5) + T(11.5, 14, "exp", 4.2) + T(19.5, 14, "frac", 3.2) + P("M2 20h20"),
    lab5: R(2, 4, 20, 16, 2) + P("M6 9l3 3-3 3") + P("M11.5 15h5") + R(13, 6.5, 6, 3, 0.6),
    lab6: C(6, 5, 2) + C(6, 19, 2) + C(18, 9, 2) + P("M6 7v10M6 12c0-3 12 0 12-1.5V11") + P("M18 11v0"),
    lab7: R(5, 3, 14, 4, 1) + R(5, 8.5, 14, 4, 1) + R(5, 14, 14, 4, 1) + P("M12 20.5V19M9.5 20.5h5") + P("M2.5 5v14M2.5 5l-1.2 1.4M2.5 5l1.2 1.4"),
    lab8: P("M8 3C5 3 5 5 5 7s0 3-2 5c2 2 2 3 2 5s0 4 3 4") + P("M16 3c3 0 3 2 3 4s0 3 2 5c-2 2-2 3-2 5s0 4-3 4") + R(9, 8, 6, 3, 0.5) + R(9, 13, 3, 3, 0.5),
    lab9: P("M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z") + R(9, 10.5, 6, 5, 1) + P("M10 10.5V9a2 2 0 0 1 4 0v1.5"),
    lab10: P("M3 6h6l2 2M3 12h18M3 18h6l2-2") + P("M14 6h4M14 18h4") + P("M16.5 4l2.5 2-2.5 2M16.5 16l2.5 2-2.5 2M18.5 10l2.5 2-2.5 2"),
    lab11: R(3, 3, 18, 8, 1.5) + T(7, 9, "30", 4.6) + T(12, 9, "F0", 4.6) + T(17, 9, "0A", 4.6) + R(7, 14, 10, 7, 1.5) + P("M9.5 14v-1.5M12 14v-1.5M14.5 14v-1.5M9.5 21v1.5M12 21v1.5M14.5 21v1.5") + P("M10 17.5h4"),
    lab12: P("M3 5h5c6 0 9 3 9 7s-3 7-9 7H3z") + P("M0.5 8.5H3M0.5 15.5H3M17 12h4.5") + C(18.4, 12, 1.4),
    lab13: C(12, 12, 8.5) + P("M12 6.5V12l4 2.5") + P("M2 12h2M20 12h2"),
    lab14: R(6, 6, 12, 12, 2) + P("M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3") + P("M14.5 10.5a3 3 0 1 0 .7 3") + P("M15.2 9.2v1.7h-1.7"),
    lab15: R(2, 3, 5, 3.6, 0.8) + R(7, 8, 5, 3.6, 0.8) + R(12, 13, 5, 3.6, 0.8) + R(17, 18, 5, 3.6, 0.8) + P("M2 9.5h3M7 14.5h3M12 19.5h3"),
    lab16: P("M3 21h18") + R(4, 12, 3.4, 9, 0.6) + R(9.2, 7, 3.4, 14, 0.6) + R(14.4, 15, 3.4, 6, 0.6) + P("M3 4l4 3 4-4 5 4 5-3"),
    // ---- stations / tools
    terminal: R(2, 4, 20, 16, 2) + P("M6 9l3 3-3 3M11.5 15H17"),
    editor: P("M4 20h4L19 9l-4-4L4 16z") + P("M13.5 6.5l4 4"),
    files: P("M5 3h9l5 5v13H5z") + P("M14 3v5h5M8 13h8M8 17h8"),
    cpu: R(6, 6, 12, 12, 2) + R(9.5, 9.5, 5, 5, 0.8) + P("M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3"),
    ram: R(2, 8, 20, 9, 1.5) + P("M6 8V5M10 8V5M14 8V5M18 8V5M6 17v2M10 17v2M14 17v2M18 17v2") + P("M5.5 11.5h2M9.5 11.5h2M13.5 11.5h2M17.5 11.5h1"),
    cache: R(3, 3, 18, 18, 2) + P("M3 9h18M3 15h18M9 3v18M15 3v18") + R(9.8, 9.8, 4.4, 4.4, 0.4),
    hierarchy: P("M12 3l8 4-8 4-8-4z") + P("M4 11l8 4 8-4M4 15l8 4 8-4"),
    stack: P("M4 5h16M4 10h16M4 15h16M4 20h16") + P("M20 3v18M20 21l-2-2M20 21l2-2"),
    pipeline: P("M3 5h8v3H3zM7 10.5h8v3H7zM11 16h8v3h-8z"),
    bits: R(2, 8, 4, 8, 1) + R(7, 8, 4, 8, 1) + R(12, 8, 4, 8, 1) + R(17, 8, 4, 8, 1) + T(4, 14, "1", 5) + T(9, 14, "0", 5) + T(14, 14, "1", 5) + T(19, 14, "1", 5),
    float: T(12, 14, "1.f", 10) + P("M3 18h18"),
    debug: C(12, 14, 5) + P("M12 9V6M9 7l-1.5-2M15 7l1.5-2M7 14H3M21 14h-4M8 18l-2 2M16 18l2 2M10 12h4") ,
    wave: P("M2 16h3V8h4v8h4V8h4v8h4V8"),
    gate: P("M3 5h5c6 0 9 3 9 7s-3 7-9 7H3z") + P("M0.5 9H3M0.5 15H3M17 12h4.5"),
    chart: P("M3 21h18M5 18V9M10 18V5M15 18v-6M20 18V11"),
    struct: R(3, 4, 18, 4, 0.6) + R(3, 10, 9, 4, 0.6) + R(3, 16, 6, 4, 0.6) + P("M13.5 10h7.5M13.5 14h7.5") ,
    shield: P("M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z"),
    // ---- UI
    play: P("M7 4l13 8-13 8z"), pause: P("M7 4v16M17 4v16"), step: P("M5 4l10 8-10 8zM19 4v16"), back: P("M19 4L9 12l10 8zM5 4v16"), reset: P("M4 12a8 8 0 1 0 3-6.2M4 4v4h4"), run: P("M4 4l9 8-9 8zM13 4l8 8-8 8z"),
    check: P("M4 12.5l5 5L20 6.5"), cross: P("M5 5l14 14M19 5L5 19"), info: C(12, 12, 9) + P("M12 11v6M12 7.5v.5"), warn: P("M12 3l10 18H2z") + P("M12 10v5M12 18v.5"),
    settings: C(12, 12, 3) + P("M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"), student: C(12, 8, 4) + P("M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"), pdf: P("M5 3h9l5 5v13H5z") + P("M14 3v5h5") + T(12, 18, "PDF", 5.5),
    book: P("M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a3 3 0 0 0-2 1 3 3 0 0 0-2-1H4z") + P("M12 5v15"), target: C(12, 12, 9) + C(12, 12, 5) + C(12, 12, 1), key: C(8, 15, 4) + P("M11 12l8-8M16 7l3 3"), lock: R(5, 11, 14, 10, 2) + P("M8 11V8a4 4 0 0 1 8 0v3"),
    save: P("M5 3h11l3 3v15H5z") + P("M8 3v6h7V3M8 21v-7h8v7"), plus: P("M12 4v16M4 12h16"), trash: P("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"), copy: R(8, 8, 12, 12, 2) + P("M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"), home: P("M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"),
    eye: P("M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z") + C(12, 12, 3), download: P("M12 3v12M7 11l5 5 5-5M4 20h16"), upload: P("M12 17V5M7 9l5-5 5 5M4 20h16"), moon: P("M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"), sun: C(12, 12, 4) + P("M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"),
    close: P("M5 5l14 14M19 5L5 19"), menu: P("M4 6h16M4 12h16M4 18h16"), arrow: P("M5 12h14M13 6l6 6-6 6"), up: P("M12 19V5M6 11l6-6 6 6"), down: P("M12 5v14M6 13l6 6 6-6"), flag: P("M5 21V4M5 4h12l-2 4 2 4H5"), bulb: P("M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"),
    code: P("M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"), mem: R(3, 5, 18, 14, 1.5) + P("M3 9.5h18M3 14.5h18M9 5v14M15 5v14"), clock: C(12, 12, 9) + P("M12 7v5l3 2"), chip: R(7, 7, 10, 10, 1.5) + P("M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3"),
  };
  COA.icon = (name, size = 20, cls = "") => `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || I.info}</svg>`;
  COA.iconNames = Object.keys(I);
  if (typeof module !== "undefined") module.exports = COA.icon;
})(typeof window !== "undefined" ? window : globalThis);
