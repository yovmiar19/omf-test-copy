// ==UserScript==
// @name         Gold Clicker - Auto Open Crates + Auto Merge Workers
// @namespace    xoos.earngcm.automerge
// @version      2.7.0
// @description  Auto-opens all wooden crates first, then auto-merges workers in Gold Clicker (play.earngcm.fun) using the game's own merge highlight: press-hold a worker, find the green partner tile by scanning the whole grid, drag onto the green tile's exact center. Slot detection searches vertically and self-calibrates row positions, so crates are found even when window size shifts the grid. If a non-MERGE popup covers the grid it auto-closes it (Escape, then the red X in the popup's top-right corner) so Gold Bars can never be spent; it never clicks the popup body or any BUY/claim button, and pauses if no X is found.
// @match        https://play.earngcm.fun/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/yovmiar19/omf-test-copy/main/gold-clicker-automerge.user.js
// @downloadURL  https://raw.githubusercontent.com/yovmiar19/omf-test-copy/main/gold-clicker-automerge.user.js
// ==/UserScript==

(function () {
  'use strict';

  // --- Make the WebGL canvas readable -------------------------------------
  // Unity WebGL normally clears the drawing buffer after each frame, which
  // makes pixel reads return black. Forcing preserveDrawingBuffer lets this
  // script see the grid and the green merge highlight. Must run before the
  // game creates its context, hence @run-at document-start. Reload the
  // page after installing.
  var origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
      attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
    }
    return origGetContext.call(this, type, attrs);
  };

  var SETTINGS_KEY = 'gcm-automerge-settings';
  var settings = { open: true, merge: true };
  try {
    var saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (saved && typeof saved.open === 'boolean') settings.open = saved.open;
    if (saved && typeof saved.merge === 'boolean') settings.merge = saved.merge;
  } catch (e) { /* ignore */ }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }

  // Grid geometry, measured from the rendered game (fractions of canvas).
  // Row centers self-calibrate at runtime because window size shifts them.
  var COLS = [0.225, 0.404, 0.586, 0.767];
  var DEFAULT_ROWS = [0.454, 0.538, 0.621, 0.704, 0.783];
  var ROWS = DEFAULT_ROWS.slice();
  var SLOT_HALF_W = 0.062;
  var SLOT_HALF_H = 0.034;
  var SAMPLE = 56;        // slot sample width / window height (px)
  var STRIP_H = 112;      // vertical search strip height (px)
  var STRIP_HALF_H = SLOT_HALF_H * STRIP_H / SAMPLE; // 0.068 of canvas height

  // Whole-grid green scan region (fractions of canvas).
  var GRID = { x0: 0.06, y0: 0.39, x1: 0.94, y1: 0.85 };
  var GRID_W = 352;
  var GRID_H = 184;
  var GREEN_COUNT_DELTA = 220;

  var running = false;
  var generation = 0;
  var gameCanvas = null;
  var toggleBtn = null;
  var statusEl = null;
  var actionCount = 0;

  var prevType = new Array(20).fill(null);
  var stableCount = new Array(20).fill(0);
  var triedWorkers = {};
  var crateAttempts = {};
  var crateBlacklist = {};
  var cursor = 0; // round-robin start slot, so lower rows are not starved

  // Popup auto-close state (v2.7.0): never let a non-MERGE window sit over
  // the grid where a stray tap could spend Gold Bars.
  var lastPopupCloseAt = 0;
  var popupCloseAttempts = 0;

  var strip = document.createElement('canvas');
  strip.width = SAMPLE;
  strip.height = STRIP_H;
  var stripCtx = strip.getContext('2d', { willReadFrequently: true });

  var gridSample = document.createElement('canvas');
  gridSample.width = GRID_W;
  gridSample.height = GRID_H;
  var gridCtx = gridSample.getContext('2d', { willReadFrequently: true });

  // Full-canvas sample for finding the popup's red X close button.
  var POP_W = 212;
  var POP_H = 413;
  var popSample = document.createElement('canvas');
  popSample.width = POP_W;
  popSample.height = POP_H;
  var popCtx = popSample.getContext('2d', { willReadFrequently: true });

  function nowMs() { return Date.now(); }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function findCanvas() {
    var canvases = document.querySelectorAll('canvas');
    var best = null;
    var bestArea = 0;
    canvases.forEach(function (c) {
      var r = c.getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = c; }
    });
    return best;
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    var h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: mx ? d / mx : 0, v: mx };
  }

  // Classify one slot by searching a vertical strip around the expected
  // row center, so crates/workers are found even when the actual row is
  // shifted by window size. Returns {type, hue, pressRelX, pressRelY,
  // impliedRowY} where impliedRowY is the detected sprite-row center used
  // for row self-calibration.
  function analyzeSlot(index) {
    var col = index % 4;
    var row = Math.floor(index / 4);
    var W = gameCanvas.width;
    var H = gameCanvas.height;
    var sx = (COLS[col] - SLOT_HALF_W) * W;
    var sy = (ROWS[row] - STRIP_HALF_H) * H;
    var sw = SLOT_HALF_W * 2 * W;
    var sh = STRIP_HALF_H * 2 * H;
    var data;
    try {
      stripCtx.drawImage(gameCanvas, sx, sy, sw, sh, 0, 0, SAMPLE, STRIP_H);
      data = stripCtx.getImageData(0, 0, SAMPLE, STRIP_H).data;
    } catch (e) {
      return { type: 'unknown' };
    }

    // Per-row feature sums over the strip.
    var rowBrown = new Float64Array(STRIP_H);
    var rowEdgeBrown = new Float64Array(STRIP_H);
    var rowDigitWhite = new Float64Array(STRIP_H);
    var rowHelmet = new Float64Array(STRIP_H);
    var rowBright = new Float64Array(STRIP_H);
    var rowHueX = new Float64Array(STRIP_H);
    var rowHueY = new Float64Array(STRIP_H);
    var rowSprX = new Float64Array(STRIP_H);
    var rowSprN = new Float64Array(STRIP_H);

    for (var y = 0; y < STRIP_H; y++) {
      for (var x = 0; x < SAMPLE; x++) {
        var i = (y * SAMPLE + x) * 4;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        rowBright[y] += mx / 255;
        var saturated = mx > 76 && (mx - mn) > 0.4 * mx;
        if (mx > 71 || saturated) { rowSprX[y] += x; rowSprN[y]++; }
        if (r >= 70 && r <= 190 && g >= 40 && g <= 130 && b < 90 &&
            r - g > 25 && g - b > 8) {
          rowBrown[y]++;
          if (x < 9 || x >= SAMPLE - 9) rowEdgeBrown[y]++;
        }
        if (x < 24 && r > 195 && g > 195 && b > 195) rowDigitWhite[y]++;
        if (saturated) {
          rowHelmet[y]++;
          var hsv = rgbToHsv(r, g, b);
          var rad = hsv.h * Math.PI / 180;
          var wgt = hsv.s * hsv.v;
          rowHueX[y] += Math.cos(rad) * wgt;
          rowHueY[y] += Math.sin(rad) * wgt;
        }
      }
    }

    function prefix(arr) {
      var p = new Float64Array(STRIP_H + 1);
      for (var y = 0; y < STRIP_H; y++) p[y + 1] = p[y] + arr[y];
      return p;
    }
    var pBrown = prefix(rowBrown);
    var pEdgeBrown = prefix(rowEdgeBrown);
    var pDigitWhite = prefix(rowDigitWhite);
    var pHelmet = prefix(rowHelmet);
    var pBright = prefix(rowBright);
    var pHueX = prefix(rowHueX);
    var pHueY = prefix(rowHueY);
    var pSprX = prefix(rowSprX);
    var pSprN = prefix(rowSprN);
    function rangeSum(p, y0, y1) { return p[y1] - p[y0]; }

    // Slide a SAMPLE-tall window over the strip; score each position.
    var bestCrate = null;   // {offset, brownFrac}
    var bestWorker = null;  // {offset, helmetFrac, avgBright}
    var maxDigitWhite = 0;
    var centerWin = null;
    for (var offset = 14; offset <= 42; offset += 7) {
      var lowerPx = (SAMPLE - 17) * SAMPLE;
      var topPx = 22 * SAMPLE;
      var brownFrac = rangeSum(pBrown, offset + 17, offset + SAMPLE) / lowerPx;
      var edgeBrownFrac = rangeSum(pEdgeBrown, offset + 17, offset + SAMPLE) /
        ((SAMPLE - 17) * 18);
      var digitWhite = rangeSum(pDigitWhite, offset + 33, offset + SAMPLE);
      var helmetFrac = rangeSum(pHelmet, offset, offset + 22) / topPx;
      var avgBright = rangeSum(pBright, offset, offset + SAMPLE) / (SAMPLE * SAMPLE);
      var win = {
        offset: offset, brownFrac: brownFrac, edgeBrownFrac: edgeBrownFrac,
        digitWhite: digitWhite, helmetFrac: helmetFrac, avgBright: avgBright
      };
      if (!bestCrate || brownFrac > bestCrate.brownFrac) bestCrate = win;
      if (!bestWorker || helmetFrac > bestWorker.helmetFrac) bestWorker = win;
      if (digitWhite > maxDigitWhite) maxDigitWhite = digitWhite;
      if (offset === 28) centerWin = win;
    }
    if (!centerWin) centerWin = bestCrate;

    function windowCenterRelY(offset) {
      return ROWS[row] + ((offset + SAMPLE / 2) / STRIP_H - 0.5) * 2 * STRIP_HALF_H;
    }
    function pressPoint(offset) {
      var sprN = rangeSum(pSprN, offset, offset + SAMPLE);
      var pressRelX = COLS[col];
      var pressRelY = windowCenterRelY(offset);
      if (sprN > 40) {
        var avgX = rangeSum(pSprX, offset, offset + SAMPLE) / sprN;
        pressRelX = COLS[col] + (avgX / SAMPLE - 0.5) * 2 * SLOT_HALF_W;
        // Sprite vertical centroid within the window.
        var sprYsum = 0;
        for (var yy = offset; yy < offset + SAMPLE; yy++) sprYsum += rowSprN[yy] * yy;
        var avgY = sprYsum / sprN;
        pressRelY = ROWS[row] + (avgY / STRIP_H - 0.5) * 2 * STRIP_HALF_H;
      }
      pressRelY += SLOT_HALF_H * 0.35;
      var rowCenter = ROWS[row];
      pressRelY = Math.max(rowCenter - 0.045, Math.min(rowCenter + 0.045, pressRelY));
      return { pressRelX: pressRelX, pressRelY: pressRelY };
    }

    var digitPresent = maxDigitWhite >= 6;
    if (!digitPresent && bestCrate.brownFrac > 0.30 &&
        bestCrate.edgeBrownFrac > 0.18) {
      var cp = pressPoint(bestCrate.offset);
      return {
        type: 'crate',
        pressRelX: cp.pressRelX,
        pressRelY: cp.pressRelY,
        impliedRowY: windowCenterRelY(bestCrate.offset)
      };
    }
    if (bestWorker.helmetFrac > 0.035 && bestWorker.avgBright > 0.15) {
      var wp = pressPoint(bestWorker.offset);
      var hueX = rangeSum(pHueX, bestWorker.offset, bestWorker.offset + 22);
      var hueY = rangeSum(pHueY, bestWorker.offset, bestWorker.offset + 22);
      var hue = Math.atan2(hueY, hueX) * 180 / Math.PI;
      if (hue < 0) hue += 360;
      return {
        type: 'worker',
        hue: hue,
        pressRelX: wp.pressRelX,
        pressRelY: wp.pressRelY,
        impliedRowY: windowCenterRelY(bestWorker.offset)
      };
    }
    if (!digitPresent && bestCrate.brownFrac > 0.24) {
      var fp = pressPoint(bestCrate.offset);
      return {
        type: 'crate',
        pressRelX: fp.pressRelX,
        pressRelY: fp.pressRelY,
        impliedRowY: windowCenterRelY(bestCrate.offset)
      };
    }
    var ep = pressPoint(centerWin.offset);
    if (centerWin.avgBright < 0.18 && centerWin.brownFrac < 0.1 &&
        centerWin.helmetFrac < 0.02) {
      return { type: 'empty', pressRelX: ep.pressRelX, pressRelY: ep.pressRelY };
    }
    return { type: 'unknown', pressRelX: ep.pressRelX, pressRelY: ep.pressRelY };
  }

  // Scan the whole grid for green-highlight pixels, bucketed into 4x5
  // cells. Returns per-cell {count, relX, relY} (green centroid in canvas
  // fractions = exact merge drop point).
  function scanGreen() {
    var W = gameCanvas.width;
    var H = gameCanvas.height;
    var cells = [];
    for (var i = 0; i < 20; i++) cells.push({ count: 0, sumX: 0, sumY: 0 });
    var data;
    try {
      gridCtx.drawImage(
        gameCanvas,
        GRID.x0 * W, GRID.y0 * H,
        (GRID.x1 - GRID.x0) * W, (GRID.y1 - GRID.y0) * H,
        0, 0, GRID_W, GRID_H
      );
      data = gridCtx.getImageData(0, 0, GRID_W, GRID_H).data;
    } catch (e) {
      return cells;
    }
    for (var y = 0; y < GRID_H; y++) {
      var row = Math.min(4, Math.floor(y / GRID_H * 5));
      for (var x = 0; x < GRID_W; x++) {
        var i = (y * GRID_W + x) * 4;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        if (g > 85 && g - Math.max(r, b) > 42) {
          var col = Math.min(3, Math.floor(x / GRID_W * 4));
          var cell = cells[row * 4 + col];
          cell.count++;
          cell.sumX += x;
          cell.sumY += y;
        }
      }
    }
    cells.forEach(function (cell) {
      if (cell.count > 0) {
        cell.relX = GRID.x0 + (cell.sumX / cell.count / GRID_W) * (GRID.x1 - GRID.x0);
        cell.relY = GRID.y0 + (cell.sumY / cell.count / GRID_H) * (GRID.y1 - GRID.y0);
      }
    });
    return cells;
  }

  function relToClient(relX, relY) {
    var rect = gameCanvas.getBoundingClientRect();
    return {
      x: rect.left + relX * rect.width,
      y: rect.top + relY * rect.height
    };
  }

  function eventOpts(x, y, buttons, pressure) {
    return {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: 0,
      buttons: buttons,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      width: 1,
      height: 1,
      pressure: pressure
    };
  }

  function pressAt(p) {
    gameCanvas.dispatchEvent(new PointerEvent('pointermove', eventOpts(p.x, p.y, 0, 0)));
    gameCanvas.dispatchEvent(new PointerEvent('pointerdown', eventOpts(p.x, p.y, 1, 0.5)));
    gameCanvas.dispatchEvent(new MouseEvent('mousedown', eventOpts(p.x, p.y, 1, 0.5)));
  }

  function releaseAt(p) {
    gameCanvas.dispatchEvent(new PointerEvent('pointerup', eventOpts(p.x, p.y, 0, 0)));
    gameCanvas.dispatchEvent(new MouseEvent('mouseup', eventOpts(p.x, p.y, 0, 0)));
  }

  function tapAt(p) {
    pressAt(p);
    releaseAt(p);
    gameCanvas.dispatchEvent(new MouseEvent('click', eventOpts(p.x, p.y, 0, 0)));
  }

  // --- Popup auto-close (v2.7.0) ------------------------------------------
  // A window other than MERGE over the grid is dangerous: a stray tap on
  // its body can hit BUY and spend Gold Bars. Close it immediately, but
  // ONLY via Escape or the red X at the popup's top-right corner. Never
  // tap the popup body, a BUY button, or a paid claim. If no red X is
  // found, stay paused and click nothing.

  function countUnknownSlots() {
    var unknown = 0;
    for (var i = 0; i < 20; i++) {
      if (analyzeSlot(i).type === 'unknown') unknown++;
    }
    return unknown;
  }

  function sendEscape() {
    var opts = {
      key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
      bubbles: true, cancelable: true, composed: true, view: window
    };
    document.dispatchEvent(new KeyboardEvent('keydown', opts));
    document.dispatchEvent(new KeyboardEvent('keyup', opts));
    if (gameCanvas) {
      gameCanvas.dispatchEvent(new KeyboardEvent('keydown', opts));
      gameCanvas.dispatchEvent(new KeyboardEvent('keyup', opts));
    }
  }

  // Find the red X close button: scan the upper-right region of the canvas
  // for a compact cluster of saturated red pixels and return its centroid
  // in canvas fractions, or null. The search region deliberately excludes
  // the popup body center and the bottom button row, so a BUY/claim button
  // can never be mistaken for the X.
  function findRedX() {
    var data;
    try {
      popCtx.drawImage(gameCanvas, 0, 0, POP_W, POP_H);
      data = popCtx.getImageData(0, 0, POP_W, POP_H).data;
    } catch (e) {
      return null;
    }
    // Region: right half, top 55% of the canvas (popup title bar area).
    var x0 = Math.floor(POP_W * 0.52);
    var x1 = POP_W - 2;
    var y0 = Math.floor(POP_H * 0.03);
    var y1 = Math.floor(POP_H * 0.55);
    var buckets = {};
    for (var y = y0; y < y1; y++) {
      for (var x = x0; x < x1; x++) {
        var i = (y * POP_W + x) * 4;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        // Saturated red of the X button (not brown crate, not orange UI).
        if (r > 165 && g < 105 && b < 105 && r - g > 80 && r - b > 80) {
          var key = Math.floor(x / 8) + ':' + Math.floor(y / 8);
          var bk = buckets[key] || (buckets[key] = { count: 0, sumX: 0, sumY: 0 });
          bk.count++;
          bk.sumX += x;
          bk.sumY += y;
        }
      }
    }
    var best = null;
    Object.keys(buckets).forEach(function (key) {
      var bk = buckets[key];
      // Merge neighbouring buckets so an X split across bucket borders
      // still counts as one cluster.
      var parts = key.split(':');
      var bx = parseInt(parts[0], 10);
      var by = parseInt(parts[1], 10);
      var total = 0, sumX = 0, sumY = 0;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var nb = buckets[(bx + dx) + ':' + (by + dy)];
          if (nb) { total += nb.count; sumX += nb.sumX; sumY += nb.sumY; }
        }
      }
      if (!best || total > best.count) {
        best = { count: total, sumX: sumX, sumY: sumY };
      }
    });
    // Require a real cluster, not a few stray red pixels.
    if (!best || best.count < 14) return null;
    return {
      relX: (best.sumX / best.count) / POP_W,
      relY: (best.sumY / best.count) / POP_H,
      count: best.count
    };
  }

  // Try to close the popup covering the grid. Returns true if the grid is
  // visible again afterwards. Cooldown + attempt cap prevent tap spam; on
  // failure the caller stays paused and clicks nothing else.
  async function tryClosePopup(gen) {
    var now = nowMs();
    if (now - lastPopupCloseAt < 2000) {
      await sleep(600);
      return false;
    }
    lastPopupCloseAt = now;
    popupCloseAttempts++;

    // 1) Escape first: closes most windows without any tap at all.
    setStatus('Popup non-MERGE menutupi grid — tutup via Escape…');
    sendEscape();
    await sleep(500);
    if (!running || gen !== generation) return false;
    if (countUnknownSlots() < 12) {
      popupCloseAttempts = 0;
      setStatus('Popup tertutup (Escape). Lanjut MERGE.');
      return true;
    }

    // 2) Tap only the red X in the popup's top-right corner.
    var xBtn = findRedX();
    if (!xBtn) {
      setStatus('Popup menutupi grid, tombol X merah tidak ketemu — pause, tidak klik buta. Tutup manual (X/GOT IT).');
      return false;
    }
    setStatus('Popup non-MERGE — klik X merah di pojok kanan atas…');
    tapAt(relToClient(xBtn.relX, xBtn.relY));
    await sleep(600);
    if (!running || gen !== generation) return false;
    if (countUnknownSlots() < 12) {
      popupCloseAttempts = 0;
      setStatus('Popup tertutup (X). Lanjut MERGE.');
      return true;
    }
    if (popupCloseAttempts >= 5) {
      // Give up tapping for a while; stay paused rather than risk a
      // mis-tap near a BUY button.
      lastPopupCloseAt = nowMs() + 30000;
      popupCloseAttempts = 0;
      setStatus('Popup belum tertutup setelah 5x coba — pause 30 dtk, tutup manual kalau perlu.');
    }
    return false;
  }

  async function dragHeld(a, b, gen) {
    var dist = Math.hypot(b.x - a.x, b.y - a.y);
    var steps = Math.max(10, Math.min(24, Math.round(dist / 14)));
    for (var i = 1; i <= steps; i++) {
      if (!running || gen !== generation) return;
      var t = i / steps;
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var x = a.x + (b.x - a.x) * e;
      var y = a.y + (b.y - a.y) * e;
      gameCanvas.dispatchEvent(new PointerEvent('pointermove', eventOpts(x, y, 1, 0.5)));
      gameCanvas.dispatchEvent(new MouseEvent('mousemove', eventOpts(x, y, 1, 0.5)));
      await sleep(18);
    }
    await sleep(90);
    releaseAt(b);
  }

  function rotatedSlots() {
    var order = [];
    for (var i = 0; i < 20; i++) order.push((cursor + i) % 20);
    return order;
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  // Hold-test one worker: press on its sprite, scan the grid for the green
  // partner tile over the highlight pulse, drag onto the green centroid.
  // Returns 'merged' | 'failed' | 'nopartner'.
  async function holdTestMerge(source, classes, summary, gen) {
    var baseline = scanGreen();
    var pressPoint = relToClient(classes[source].pressRelX, classes[source].pressRelY);
    pressAt(pressPoint);

    var best = baseline.map(function (c) {
      return { count: c.count, relX: c.relX, relY: c.relY };
    });
    // The green tile itself is proof of a partner; do not require the
    // slot classification to agree (geometry may bucket it oddly).
    function findPartner() {
      var found = -1;
      var bestDelta = 0;
      for (var j = 0; j < 20; j++) {
        if (j === source) continue;
        var delta = best[j].count - baseline[j].count;
        if (delta >= GREEN_COUNT_DELTA && delta > bestDelta) {
          bestDelta = delta;
          found = j;
        }
      }
      return found;
    }
    var partner = -1;
    var waits = [150, 200, 200];
    for (var s = 0; s < waits.length; s++) {
      await sleep(waits[s]);
      if (!running || gen !== generation) { releaseAt(pressPoint); return { result: 'failed' }; }
      var frame = scanGreen();
      for (var i = 0; i < 20; i++) {
        if (frame[i].count > best[i].count) {
          best[i] = { count: frame[i].count, relX: frame[i].relX, relY: frame[i].relY };
        }
      }
      partner = findPartner();
      if (partner >= 0) break; // highlight is up: drag immediately
    }

    if (partner < 0) {
      releaseAt(pressPoint);
      return { result: 'nopartner' };
    }

    var dropPoint = relToClient(best[partner].relX, best[partner].relY);
    setStatus(summary + ' — partner hijau baris ' + (Math.floor(partner / 4) + 1) +
      ' kolom ' + (partner % 4 + 1) + ', drag ke situ…');
    await dragHeld(pressPoint, dropPoint, gen);
    await sleep(600);
    var after = analyzeSlot(source);
    return { result: after.type !== 'worker' ? 'merged' : 'failed', partner: partner };
  }

  // Nudge row centers toward where sprites are actually detected.
  function calibrateRows(classes) {
    for (var row = 0; row < 5; row++) {
      var samples = [];
      for (var col = 0; col < 4; col++) {
        var c = classes[row * 4 + col];
        if ((c.type === 'crate' || c.type === 'worker') &&
            typeof c.impliedRowY === 'number') {
          samples.push(c.impliedRowY);
        }
      }
      if (samples.length >= 2) {
        samples.sort(function (a, b) { return a - b; });
        var median = samples[Math.floor(samples.length / 2)];
        var next = ROWS[row] + 0.25 * (median - ROWS[row]);
        var lo = DEFAULT_ROWS[row] - 0.035;
        var hi = DEFAULT_ROWS[row] + 0.035;
        ROWS[row] = Math.max(lo, Math.min(hi, next));
      }
    }
  }

  async function loop(gen) {
    while (running && gen === generation) {
      if (!gameCanvas || !document.contains(gameCanvas)) {
        gameCanvas = findCanvas();
        if (!gameCanvas) {
          setStatus('Canvas game belum ditemukan…');
          await sleep(800);
          continue;
        }
      }

      var classes = [];
      var counts = { crate: 0, worker: 0, empty: 0, unknown: 0 };
      for (var i = 0; i < 20; i++) {
        var c = analyzeSlot(i);
        classes.push(c);
        counts[c.type]++;
        stableCount[i] = prevType[i] === c.type ? stableCount[i] + 1 : 0;
        prevType[i] = c.type;
      }
      calibrateRows(classes);
      var summary = 'Peti ' + counts.crate + ' · Worker ' + counts.worker +
        ' · Kosong ' + counts.empty;

      // Popup covering the grid = a non-MERGE window. Close it at once
      // (Escape, then red X top-right) so no tap can ever land on a BUY
      // button and spend Gold Bars. If it cannot be closed safely, pause
      // and click nothing.
      if (counts.unknown >= 12) {
        await tryClosePopup(gen);
        if (!running || gen !== generation) return;
        await sleep(400);
        continue;
      }
      popupCloseAttempts = 0;

      var acted = false;

      // Logic: open ALL crates first, then merge. A slot that stays a
      // "crate" after 3 taps is a false positive (e.g. brown-helmet
      // worker): blacklist it for 60s so merging is never starved.
      for (var b = 0; b < 20; b++) {
        if (classes[b].type !== 'crate') {
          crateAttempts[b] = 0;
          delete crateBlacklist[b];
        }
      }
      if (settings.open) {
        var openOrder = rotatedSlots();
        var openedAny = false;
        for (var oi = 0; oi < 20; oi++) {
          var k = openOrder[oi];
          if (classes[k].type === 'crate' &&
              !(crateBlacklist[k] && nowMs() < crateBlacklist[k])) {
            if (!openedAny) setStatus(summary + ' — buka semua peti dulu…');
            tapAt(relToClient(classes[k].pressRelX, classes[k].pressRelY));
            actionCount++;
            crateAttempts[k] = (crateAttempts[k] || 0) + 1;
            if (crateAttempts[k] >= 3) {
              crateBlacklist[k] = nowMs() + 60000;
              crateAttempts[k] = 0;
            }
            stableCount[k] = 0;
            prevType[k] = null;
            cursor = (k + 1) % 20;
            openedAny = true;
            await sleep(130);
            if (!running || gen !== generation) return;
          }
        }
        if (openedAny) {
          acted = true;
          await sleep(400);
        }
      }

      if (!acted && settings.merge) {
        var now = Date.now();
        var hueCounts = {};
        classes.forEach(function (c) {
          if (c.type === 'worker') {
            var bucket = Math.round((c.hue || 0) / 15);
            hueCounts[bucket] = (hueCounts[bucket] || 0) + 1;
          }
        });
        var mergeOrder = rotatedSlots().sort(function (a, b) {
          var ca = classes[a].type === 'worker'
            ? hueCounts[Math.round((classes[a].hue || 0) / 15)] : 0;
          var cb = classes[b].type === 'worker'
            ? hueCounts[Math.round((classes[b].hue || 0) / 15)] : 0;
          return cb - ca;
        });
        for (var mi = 0; mi < 20 && !acted; mi++) {
          var s = mergeOrder[mi];
          if (classes[s].type !== 'worker' || stableCount[s] < 1) continue;
          var key = s + ':' + Math.round((classes[s].hue || 0) / 15);
          if (triedWorkers[key] && now - triedWorkers[key] < 20000) continue;

          setStatus(summary + ' — tahan worker, cari tile hijau…');
          var outcome = await holdTestMerge(s, classes, summary, gen);
          if (!running || gen !== generation) return;
          if (outcome.result === 'merged') {
            actionCount++;
            Object.keys(triedWorkers).forEach(function (tk) {
              var slot = parseInt(tk.split(':')[0], 10);
              if (slot === s || slot === outcome.partner) delete triedWorkers[tk];
            });
            prevType[s] = null;
            stableCount[s] = 0;
            if (typeof outcome.partner === 'number') {
              prevType[outcome.partner] = null;
              stableCount[outcome.partner] = 0;
            }
            cursor = typeof outcome.partner === 'number'
              ? outcome.partner : (s + 1) % 20;
            setStatus(summary + ' — merge berhasil · aksi ke-' + actionCount);
            acted = true;
          } else {
            triedWorkers[key] = Date.now();
            if (outcome.result === 'failed') {
              setStatus(summary + ' — drag ke tile hijau gagal merge, worker ini dilewati dulu');
              acted = true;
            }
          }
        }
      }

      if (!acted) {
        setStatus(summary + ' — menunggu… · aksi ke-' + actionCount);
        await sleep(350);
      }
    }
  }

  function setRunning(on) {
    running = on;
    generation++;
    if (toggleBtn) toggleBtn.textContent = on ? 'Stop (F9)' : 'Start (F9)';
    if (on) {
      actionCount = 0;
      prevType.fill(null);
      stableCount.fill(0);
      triedWorkers = {};
      crateAttempts = {};
      crateBlacklist = {};
      cursor = 0;
      popupCloseAttempts = 0;
      lastPopupCloseAt = 0;
      ROWS = DEFAULT_ROWS.slice();
      setStatus('Jalan…');
      loop(generation);
    } else {
      setStatus('Berhenti. Total aksi: ' + actionCount);
    }
  }

  function buildPanel() {
    var panel = document.createElement('div');
    panel.id = 'gcm-automerge-panel';
    panel.style.cssText = [
      'position:fixed', 'top:196px', 'left:10px', 'z-index:2147483647',
      'background:rgba(10,22,14,0.92)', 'color:#c9f2d4',
      'font:13px/1.45 system-ui,sans-serif', 'padding:10px 12px',
      'border:1px solid #2e7d46', 'border-radius:10px', 'width:210px',
      'box-shadow:0 4px 18px rgba(0,0,0,0.45)', 'user-select:none'
    ].join(';');

    var title = document.createElement('div');
    title.textContent = 'Auto Open + Merge';
    title.style.cssText = 'font-weight:700;margin-bottom:6px;color:#5ee08a';
    panel.appendChild(title);

    toggleBtn = document.createElement('button');
    toggleBtn.textContent = 'Start (F9)';
    toggleBtn.style.cssText = 'width:100%;padding:6px 0;margin-bottom:8px;border:0;border-radius:6px;background:#2fae5f;color:#06180c;font-weight:700;cursor:pointer';
    toggleBtn.addEventListener('click', function () { setRunning(!running); });
    panel.appendChild(toggleBtn);

    function addToggle(label, key) {
      var row = document.createElement('label');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:4px;cursor:pointer';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = settings[key];
      box.addEventListener('change', function () {
        settings[key] = box.checked;
        saveSettings();
      });
      row.appendChild(box);
      row.appendChild(document.createTextNode(label));
      panel.appendChild(row);
    }
    addToggle('Buka peti kayu', 'open');
    addToggle('Merge worker sama', 'merge');

    statusEl = document.createElement('div');
    statusEl.style.cssText = 'font-size:12px;color:#a9dcbb;min-height:16px;margin-top:4px';
    statusEl.textContent = 'Siap. Tekan Start.';
    panel.appendChild(statusEl);

    document.body.appendChild(panel);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'F9') {
      e.preventDefault();
      setRunning(!running);
    }
  });

  function init() {
    if (document.getElementById('gcm-automerge-panel')) return;
    buildPanel();
    gameCanvas = findCanvas();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
