import { TRYON_SWATCHES } from "../data/mockData";

const SIZE_RANK = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5 };

export const DEFAULT_USER_LANDMARKS = {
  centerX: 0.5,
  headTopY: 0.08,
  neckY: 0.22,
  neckWidth: 0.11,
  shoulderY: 0.246,
  shoulderWidth: 0.31,
  chestY: 0.325,
  chestWidth: 0.23,
  waistY: 0.415,
  waistWidth: 0.21,
  hipY: 0.495,
  hipWidth: 0.27,
  crotchY: 0.565,
  shortsBottomY: 0.615,
  thighWidth: 0.29,
  kneeY: 0.71,
  ankleY: 0.88,
  ankleWidth: 0.21,
  wristY: 0.545,
  armSpanWidth: 0.36,
  bottomY: 0.94,
};

export function getSwatch(colorName) {
  return (
    TRYON_SWATCHES.find(
      (s) => s.name.toLowerCase() === (colorName || "").toLowerCase()
    ) || TRYON_SWATCHES[0]
  );
}

export function computeFitMetrics(selectedSize = "M", modelSizeLabel = "M") {
  const gRank = SIZE_RANK[selectedSize] ?? 2;
  const mRank = SIZE_RANK[modelSizeLabel] ?? 2;
  const diff = gRank - mRank;

  let fitBadge = "Tailored Fit";
  if (diff <= -2) fitBadge = "Tight / Compression";
  else if (diff === -1) fitBadge = "Snug Fit";
  else if (diff === 1) fitBadge = "Relaxed Drape";
  else if (diff >= 2) fitBadge = "Oversized Fit";

  return {
    diff,
    easeX: 1 + Math.max(-0.04, Math.min(0.11, diff * 0.026)),
    easeY: 1 + Math.max(-0.02, Math.min(0.06, diff * 0.015)),
    fitBadge,
  };
}

/**
 * Estimates body landmarks from a user-uploaded portrait/full-body photo.
 * Wrapped in try/catch so it degrades cleanly on tainted file:// canvases.
 */
export function detectUserBodyLandmarks(img) {
  try {
    const cw = 180;
    const ch = 270;
    const off = document.createElement("canvas");
    off.width = cw;
    off.height = ch;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { ...DEFAULT_USER_LANDMARKS };

    const scale = Math.min(cw / img.width, ch / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;
    ctx.fillStyle = "#25282F";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);

    const data = ctx.getImageData(0, 0, cw, ch).data;
    const sample = (x, y) => {
      const i = (Math.floor(y) * cw + Math.floor(x)) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };

    const corners = [
      sample(4, 4),
      sample(cw - 5, 4),
      sample(4, 24),
      sample(cw - 5, 24),
    ];
    const bg = [
      corners.reduce((a, c) => a + c[0], 0) / 4,
      corners.reduce((a, c) => a + c[1], 0) / 4,
      corners.reduce((a, c) => a + c[2], 0) / 4,
    ];

    const isFg = (x, y) => {
      const [r, g, b] = sample(x, y);
      return (
        Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 42
      );
    };

    let headTopY = ch;
    let bottomY = 0;
    let sumX = 0;
    let countX = 0;

    for (let y = 4; y < ch - 4; y += 3) {
      let rowHits = 0;
      let rowSum = 0;
      for (let x = 10; x < cw - 10; x += 3) {
        if (isFg(x, y)) {
          rowHits++;
          rowSum += x;
        }
      }
      if (rowHits >= 4) {
        if (y < headTopY) headTopY = y;
        bottomY = y;
        sumX += rowSum / rowHits;
        countX++;
      }
    }

    if (countX < 10 || bottomY - headTopY < 60) {
      return { ...DEFAULT_USER_LANDMARKS };
    }

    const toNormY = (py) => Math.max(0.02, Math.min(0.98, (py - dy) / dh));
    const toNormX = (px) => Math.max(0.32, Math.min(0.68, (px - dx) / dw));

    const topN = toNormY(headTopY);
    const botN = toNormY(bottomY);
    const span = botN - topN;
    const centerX = toNormX(sumX / countX);
    const isFullBody = span > 0.62;
    const bodySpan = isFullBody ? span : Math.max(span, 0.72);
    const effTop = isFullBody ? topN : Math.min(topN, 0.08);

    const spanAt = (yNorm) => {
      const py = dy + yNorm * dh;
      if (py < 2 || py >= ch - 2) return 0.30;
      let l = cw;
      let r = -1;
      for (let x = 8; x < cw - 8; x += 2) {
        if (isFg(x, py)) {
          if (x < l) l = x;
          if (x > r) r = x;
        }
      }
      if (r < l) return 0.30;
      return Math.max(0.20, Math.min(0.45, (r - l) / dw));
    };

    const shoulderY = effTop + bodySpan * 0.194;
    const shoulderWidth = Math.max(0.26, Math.min(0.40, spanAt(shoulderY + 0.025) * 0.96));

    return {
      centerX,
      headTopY: effTop,
      neckY: effTop + bodySpan * 0.162,
      neckWidth: shoulderWidth * 0.38,
      shoulderY,
      shoulderWidth,
      chestY: effTop + bodySpan * 0.285,
      chestWidth: shoulderWidth * 0.74,
      waistY: effTop + bodySpan * 0.385,
      waistWidth: shoulderWidth * 0.67,
      hipY: effTop + bodySpan * 0.48,
      hipWidth: shoulderWidth * 0.84,
      crotchY: effTop + bodySpan * 0.555,
      shortsBottomY: effTop + bodySpan * 0.61,
      thighWidth: shoulderWidth * 0.88,
      kneeY: effTop + bodySpan * 0.72,
      ankleY: effTop + bodySpan * 0.91,
      ankleWidth: shoulderWidth * 0.64,
      wristY: effTop + bodySpan * 0.545,
      armSpanWidth: shoulderWidth * 1.14,
      bottomY: Math.min(0.97, effTop + bodySpan),
    };
  } catch {
    return { ...DEFAULT_USER_LANDMARKS };
  }
}

function resolveGarmentArchetype(product) {
  const id = (product?.id || "").toLowerCase();
  const cat = (product?.category || "").toLowerCase();
  const sub = (product?.subcategory || "").toLowerCase();
  const name = (product?.name || "").toLowerCase();

  if (id.includes("plunge-bodysuit") || name.includes("bodysuit")) return "lingerie-bodysuit";
  if (id.includes("teddy-garter") || name.includes("garter") || name.includes("lingerie set"))
    return "lingerie-strappy-set";
  if (id.includes("chemise") || name.includes("slip")) return "lingerie-slip";
  if (sub.includes("underwear & bras") || name.includes("bra & underwear"))
    return "womens-underwear-set";
  if (sub.includes("men's underwear") || name.includes("boxer") || name.includes("trunks"))
    return "mens-underwear";
  if (id.includes("leggings") || name.includes("legging")) return "active-leggings";
  if (id.includes("workout-set") || name.includes("tank & bra")) return "active-tank-bra";
  if (id.includes("running-shorts") || (cat.includes("activewear") && name.includes("short")))
    return "shorts";
  if (cat.includes("activewear")) return "tee";
  if (cat.includes("sweater") || sub.includes("sweater")) return "sweater";
  if (sub.includes("short") || name.includes("shorts")) return "shorts";
  if (cat.includes("pants") || sub.includes("pants")) return "pants";
  return "tee";
}

function createWeavePattern(ctx, archetype) {
  const p = document.createElement("canvas");
  p.width = 24;
  p.height = 24;
  const pc = p.getContext("2d");

  if (archetype === "sweater") {
    for (let x = 0; x < 24; x += 5) {
      pc.fillStyle = "rgba(255,255,255,0.045)";
      pc.fillRect(x, 0, 1.5, 24);
      pc.fillStyle = "rgba(0,0,0,0.08)";
      pc.fillRect(x + 2.5, 0, 1.5, 24);
    }
    for (let y = 0; y < 24; y += 6) {
      pc.fillStyle = "rgba(0,0,0,0.03)";
      pc.fillRect(0, y, 24, 1);
    }
  } else if (archetype === "lingerie-bodysuit" || archetype === "lingerie-strappy-set") {
    pc.strokeStyle = "rgba(255,255,255,0.12)";
    pc.lineWidth = 0.8;
    pc.beginPath();
    pc.moveTo(0, 12);
    pc.lineTo(12, 0);
    pc.lineTo(24, 12);
    pc.lineTo(12, 24);
    pc.closePath();
    pc.stroke();
    pc.fillStyle = "rgba(255,255,255,0.07)";
    pc.beginPath();
    pc.arc(12, 12, 1.9, 0, Math.PI * 2);
    pc.fill();
  } else if (archetype === "lingerie-slip") {
    const sg = pc.createLinearGradient(0, 0, 24, 24);
    sg.addColorStop(0, "rgba(255,255,255,0.05)");
    sg.addColorStop(0.5, "rgba(255,255,255,0)");
    sg.addColorStop(1, "rgba(255,255,255,0.05)");
    pc.fillStyle = sg;
    pc.fillRect(0, 0, 24, 24);
  } else {
    pc.fillStyle = "rgba(255,255,255,0.018)";
    for (let y = 0; y < 24; y += 3) {
      pc.fillRect(0, y, 24, 1);
    }
    pc.fillStyle = "rgba(0,0,0,0.025)";
    for (let x = 0; x < 24; x += 6) {
      pc.fillRect(x, 0, 1, 24);
    }
  }
  return ctx.createPattern(p, "repeat");
}

function paintFabric(ctx, bounds, archetype, swatch, alpha = 1.0) {
  const { x, y, w, h } = bounds;
  ctx.save();
  ctx.globalAlpha = alpha;

  // Base horizontal 3D cylindrical studio lighting gradient
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  if (archetype === "lingerie-slip") {
    grad.addColorStop(0, swatch.dark);
    grad.addColorStop(0.24, swatch.base);
    grad.addColorStop(0.42, swatch.light);
    grad.addColorStop(0.55, swatch.base);
    grad.addColorStop(0.74, swatch.light);
    grad.addColorStop(1, swatch.dark);
  } else {
    grad.addColorStop(0, swatch.dark);
    grad.addColorStop(0.18, swatch.base);
    grad.addColorStop(0.48, swatch.light);
    grad.addColorStop(0.78, swatch.base);
    grad.addColorStop(1, swatch.dark);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x - 16, y - 16, w + 32, h + 32);

  // Subtle vertical studio ambient falloff
  const vg = ctx.createLinearGradient(x, y, x, y + h);
  vg.addColorStop(0, "rgba(255,255,255,0.07)");
  vg.addColorStop(0.32, "rgba(255,255,255,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = vg;
  ctx.fillRect(x - 16, y - 16, w + 32, h + 32);

  // Procedural fabric micro-weave
  const pattern = createWeavePattern(ctx, archetype);
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(x - 16, y - 16, w + 32, h + 32);
  }

  // Soft natural feathered torso drape shadows (NO harsh lines!)
  const leftShadow = ctx.createLinearGradient(x + w * 0.12, 0, x + w * 0.34, 0);
  leftShadow.addColorStop(0, "rgba(0,0,0,0.22)");
  leftShadow.addColorStop(0.5, "rgba(0,0,0,0.06)");
  leftShadow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = leftShadow;
  ctx.fillRect(x + w * 0.12, y + h * 0.18, w * 0.22, h * 0.88);

  const rightShadow = ctx.createLinearGradient(x + w * 0.66, 0, x + w * 0.88, 0);
  rightShadow.addColorStop(0, "rgba(0,0,0,0)");
  rightShadow.addColorStop(0.5, "rgba(0,0,0,0.06)");
  rightShadow.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = rightShadow;
  ctx.fillRect(x + w * 0.66, y + h * 0.18, w * 0.22, h * 0.88);

  // Soft chest highlight glow
  const hl = ctx.createRadialGradient(
    x + w * 0.5,
    y + h * 0.28,
    w * 0.04,
    x + w * 0.5,
    y + h * 0.30,
    w * 0.42
  );
  hl.addColorStop(0, "rgba(255,255,255,0.11)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.fillRect(x - 16, y - 16, w + 32, h + 32);

  ctx.restore();
}

function drawCustomMotifOnGarment(ctx, cx, cy, scale, motif, inks, customText) {
  if (!motif || motif === "none") return;
  const c1 = inks?.[0]?.hex || "#00F2FE";
  const c2 = inks?.[1]?.hex || c1;
  const c3 = inks?.[2]?.hex || c2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (motif === "lotus") {
    ctx.strokeStyle = c1;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = c1 + "77";
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.bezierCurveTo(10, -8, 10, 7, 0, 18);
    ctx.bezierCurveTo(-10, 7, -10, -8, 0, -20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c2 + "88";
    ctx.strokeStyle = c2;
    ctx.beginPath();
    ctx.moveTo(-18, -5);
    ctx.bezierCurveTo(-7, -11, 4, -2, 16, 9);
    ctx.bezierCurveTo(2, 13, -11, 7, -18, -5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c3 + "88";
    ctx.strokeStyle = c3;
    ctx.beginPath();
    ctx.moveTo(18, -5);
    ctx.bezierCurveTo(7, -11, -4, -2, -16, 9);
    ctx.bezierCurveTo(-2, 13, 11, 7, 18, -5);
    ctx.fill();
    ctx.stroke();
  } else if (motif === "telluric" || motif === "waves") {
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    [
      { y: -11, c: c1 },
      { y: 0, c: c2 },
      { y: 11, c: c3 },
    ].forEach(({ y, c }) => {
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(-26, y);
      ctx.quadraticCurveTo(-13, y - 9, 0, y);
      ctx.quadraticCurveTo(13, y + 9, 26, y);
      ctx.stroke();
    });
  } else if (motif === "gaia") {
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = c1;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(20, 14);
    ctx.lineTo(-20, 14);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = c2;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(20, -14);
    ctx.lineTo(-20, -14);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = c3;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === "chakra-align") {
    ctx.strokeStyle = c1;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, 24);
    ctx.stroke();
    [
      { y: -15, r: 4.8, c: c1 },
      { y: 0, r: 6, c: c2 },
      { y: 15, r: 4.8, c: c3 },
    ].forEach(({ y, r, c }) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(0, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (customText && customText.trim()) {
    ctx.fillStyle = c1;
    ctx.font = "bold 9px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "center";
    ctx.fillText(customText.trim().slice(0, 18).toUpperCase(), 0, 40);
  }

  ctx.restore();
}

export function renderTryOnCanvas(
  canvas,
  {
    image,
    landmarks,
    product,
    selectedSize = "M",
    modelSizeLabel = "M",
    colorName,
    adjustments = {},
    showBefore = false,
    customMotif = "none",
    customInks = [],
    customText = "",
  }
) {
  if (!canvas || !image) return null;
  const W = 600;
  const H = 900;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Exact uniform studio backdrop matching generated model PNG corners (#25282F)
  ctx.fillStyle = "#25282F";
  ctx.fillRect(0, 0, W, H);

  const imgScale = Math.min(W / image.width, H / image.height);
  const dw = image.width * imgScale;
  const dh = image.height * imgScale;
  const dx = (W - dw) / 2;
  const dy = (H - dh) / 2;
  ctx.drawImage(image, dx, dy, dw, dh);

  if (showBefore || !product) {
    return { dx, dy, dw, dh };
  }

  const lm = landmarks || DEFAULT_USER_LANDMARKS;
  const { easeX, easeY } = computeFitMetrics(selectedSize, modelSizeLabel);
  const adjScale = adjustments.scale ?? 1;
  const adjWidth = adjustments.widthScale ?? 1;
  const adjX = (adjustments.offsetX ?? 0) * 1.4;
  const adjY = (adjustments.offsetY ?? 0) * 1.6;
  const opacity = adjustments.opacity ?? 1.0;

  const ex = easeX * adjScale * adjWidth;
  const ey = easeY * adjScale;

  const cx = dx + lm.centerX * dw + adjX;
  const neckY = dy + lm.neckY * dh + adjY;
  const neckHW = lm.neckWidth * dw * 0.54;
  const shY = dy + lm.shoulderY * dh + adjY;
  const shHW = lm.shoulderWidth * dw * 0.5 * ex;
  const chY = dy + lm.chestY * dh + adjY;
  const chHW = lm.chestWidth * dw * 0.5 * ex;
  const waY = dy + lm.waistY * dh + adjY;
  const waHW = lm.waistWidth * dw * 0.5 * ex;
  const hipY = dy + lm.hipY * dh + adjY;
  const hipHW = lm.hipWidth * dw * 0.5 * ex;
  const crotchY = dy + lm.crotchY * dh + adjY;
  const shortsY = dy + lm.shortsBottomY * dh + adjY;
  const thighHW = lm.thighWidth * dw * 0.5 * ex;
  const kneeY = dy + lm.kneeY * dh + adjY;
  const ankleY = dy + lm.ankleY * dh + adjY;
  const ankleHW = lm.ankleWidth * dw * 0.5 * ex;
  const wristY = dy + lm.wristY * dh + adjY;
  const armHW = lm.armSpanWidth * dw * 0.5 * ex;

  const archetype = resolveGarmentArchetype(product);
  const swatch = getSwatch(colorName || product.color_palette);
  const isSheer = archetype === "lingerie-bodysuit";
  const garmentAlpha = isSheer ? Math.min(opacity, 0.94) : 1.0;

  const layer = document.createElement("canvas");
  layer.width = W;
  layer.height = H;
  const lctx = layer.getContext("2d");

  const drawPathAndShade = (buildPath, bounds, alpha = garmentAlpha, extraFn) => {
    // Subtle grounding drop shadow onto model skin/pants
    lctx.save();
    lctx.shadowColor = "rgba(0,0,0,0.45)";
    lctx.shadowBlur = 10;
    lctx.shadowOffsetY = 3;
    lctx.fillStyle = swatch.base;
    lctx.beginPath();
    buildPath(lctx);
    lctx.fill();
    lctx.restore();

    // Clipped opaque textured fabric layer
    lctx.save();
    lctx.beginPath();
    buildPath(lctx);
    lctx.clip();
    paintFabric(lctx, bounds, archetype, swatch, alpha);
    if (extraFn) extraFn(lctx);
    lctx.restore();

    // Crisp subtle seam outline
    lctx.save();
    lctx.beginPath();
    buildPath(lctx);
    lctx.strokeStyle = "rgba(0,0,0,0.22)";
    lctx.lineWidth = 1.2;
    lctx.stroke();
    lctx.restore();
  };

  // ==================== ANATOMICALLY CALIBRATED SILHOUETTES ====================
  if (archetype === "tee") {
    const sleeveEndY = shY + (chY - shY) * 1.42;
    const hemY = hipY + (crotchY - hipY) * 0.24;
    const topY = neckY - 8;
    const outerCapX = shHW * 1.12; // Fully covers deltoid shoulders
    const armOuterX = Math.max(armHW * 1.03, outerCapX * 1.04);
    const armPitX = chHW * 1.08;

    drawPathAndShade(
      (c) => {
        c.moveTo(cx - neckHW, neckY - 4);
        // Clean crew neckline scoop
        c.quadraticCurveTo(cx, neckY + 26, cx + neckHW, neckY - 4);
        // Smooth shoulder slope hugging right deltoid cap (NO cold-shoulder gap!)
        c.bezierCurveTo(
          cx + shHW * 0.62,
          neckY - 2,
          cx + outerCapX * 0.96,
          shY - 12,
          cx + outerCapX,
          shY + 12
        );
        // Right short sleeve falling naturally down upper arm
        c.quadraticCurveTo(cx + armOuterX, shY + 42, cx + armOuterX, sleeveEndY);
        c.quadraticCurveTo(cx + (armOuterX + armPitX) * 0.5, sleeveEndY + 7, cx + armPitX * 0.96, sleeveEndY + 2);
        // Underarm to waist & straight-draped hip hem
        c.lineTo(cx + chHW * 1.05, chY + 22);
        c.quadraticCurveTo(cx + waHW * 1.12, waY, cx + hipHW * 1.04, hemY);
        c.quadraticCurveTo(cx, hemY + 10, cx - hipHW * 1.04, hemY);
        c.quadraticCurveTo(cx - waHW * 1.12, waY, cx - chHW * 1.05, chY + 22);
        // Left short sleeve back up over shoulder cap
        c.lineTo(cx - armPitX * 0.96, sleeveEndY + 2);
        c.quadraticCurveTo(cx - (armOuterX + armPitX) * 0.5, sleeveEndY + 7, cx - armOuterX, sleeveEndY);
        c.quadraticCurveTo(cx - armOuterX, shY + 42, cx - outerCapX, shY + 12);
        c.bezierCurveTo(
          cx - outerCapX * 0.96,
          shY - 12,
          cx - shHW * 0.62,
          neckY - 2,
          cx - neckHW,
          neckY - 4
        );
        c.closePath();
      },
      { x: cx - armOuterX, y: topY, w: armOuterX * 2, h: hemY - topY },
      1.0,
      (c) => {
        // Subtle armhole depth crease
        c.strokeStyle = "rgba(0,0,0,0.18)";
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(cx + shHW * 0.92, shY - 2);
        c.quadraticCurveTo(cx + chHW * 1.0, chY - 6, cx + chHW * 1.04, chY + 22);
        c.moveTo(cx - shHW * 0.92, shY - 2);
        c.quadraticCurveTo(cx - chHW * 1.0, chY - 6, cx - chHW * 1.04, chY + 22);
        c.stroke();
        // Ribbed crew collar band
        c.strokeStyle = swatch.dark;
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(cx - neckHW - 3, neckY - 4);
        c.quadraticCurveTo(cx, neckY + 28, cx + neckHW + 3, neckY - 4);
        c.stroke();
        c.strokeStyle = swatch.stitch + "CC";
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(cx - neckHW - 2, neckY + 2);
        c.quadraticCurveTo(cx, neckY + 32, cx + neckHW + 2, neckY + 2);
        c.stroke();
        // Bottom hem double-needle stitch
        c.setLineDash([4, 3]);
        c.beginPath();
        c.moveTo(cx - hipHW, hemY - 6);
        c.quadraticCurveTo(cx, hemY + 3, cx + hipHW, hemY - 6);
        c.stroke();
        c.setLineDash([]);
      }
    );
  } else if (archetype === "sweater") {
    const hemY = hipY + (crotchY - hipY) * 0.34;
    const cuffY = wristY - 8;
    const topY = neckY - 10;
    const outerCapX = shHW * 1.15;
    const armOuterX = Math.max(armHW * 1.06, outerCapX * 1.04);
    const armInnerX = chHW * 1.12;
    const cuffOuterX = armHW * 0.92;
    const cuffInnerX = armHW * 0.66;

    drawPathAndShade(
      (c) => {
        c.moveTo(cx - neckHW * 1.06, neckY - 6);
        c.quadraticCurveTo(cx, neckY + 26, cx + neckHW * 1.06, neckY - 6);
        // Full smooth shoulder cap to long tapered knit sleeve
        c.bezierCurveTo(
          cx + shHW * 0.65,
          neckY - 2,
          cx + outerCapX * 0.98,
          shY - 12,
          cx + outerCapX,
          shY + 14
        );
        c.bezierCurveTo(cx + armOuterX, chY + 20, cx + armOuterX, waY + 10, cx + cuffOuterX, cuffY);
        // Tapered ribbed wrist cuff
        c.quadraticCurveTo(cx + (cuffOuterX + cuffInnerX) * 0.5, cuffY + 5, cx + cuffInnerX, cuffY);
        // Inner sleeve back up cleanly into armpit (seamless single knit path)
        c.quadraticCurveTo(cx + armInnerX * 1.02, waY - 4, cx + chHW * 1.06, chY + 26);
        // Side torso down to ribbed waist hem
        c.quadraticCurveTo(cx + waHW * 1.14, waY, cx + hipHW * 1.06, hemY);
        c.quadraticCurveTo(cx, hemY + 12, cx - hipHW * 1.06, hemY);
        c.quadraticCurveTo(cx - waHW * 1.14, waY, cx - chHW * 1.06, chY + 26);
        // Left sleeve down to cuff and back over left shoulder
        c.quadraticCurveTo(cx - armInnerX * 1.02, waY - 4, cx - cuffInnerX, cuffY);
        c.quadraticCurveTo(cx - (cuffOuterX + cuffInnerX) * 0.5, cuffY + 5, cx - cuffOuterX, cuffY);
        c.bezierCurveTo(cx - armOuterX, waY + 10, cx - armOuterX, chY + 20, cx - outerCapX, shY + 14);
        c.bezierCurveTo(
          cx - outerCapX * 0.98,
          shY - 12,
          cx - shHW * 0.65,
          neckY - 2,
          cx - neckHW * 1.06,
          neckY - 6
        );
        c.closePath();
      },
      { x: cx - armOuterX, y: topY, w: armOuterX * 2, h: Math.max(hemY, cuffY) - topY },
      1.0,
      (c) => {
        // Subtle knit armpit shading
        c.strokeStyle = "rgba(0,0,0,0.20)";
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(cx + shHW * 0.95, shY + 2);
        c.quadraticCurveTo(cx + chHW * 1.02, chY, cx + chHW * 1.06, chY + 26);
        c.moveTo(cx - shHW * 0.95, shY + 2);
        c.quadraticCurveTo(cx - chHW * 1.02, chY, cx - chHW * 1.06, chY + 26);
        c.stroke();
        // Thick ribbed bottom waist hem
        c.fillStyle = "rgba(0,0,0,0.18)";
        c.fillRect(cx - hipHW * 1.12, hemY - 20, hipHW * 2.24, 28);
        c.strokeStyle = "rgba(255,255,255,0.14)";
        c.lineWidth = 1.4;
        for (let rx = cx - hipHW * 1.04; rx <= cx + hipHW * 1.04; rx += 6) {
          c.beginPath();
          c.moveTo(rx, hemY - 20);
          c.lineTo(rx, hemY + 8);
          c.stroke();
        }
        // Thick ribbed cuffs
        c.fillStyle = "rgba(0,0,0,0.18)";
        c.fillRect(cx - cuffOuterX - 4, cuffY - 18, cuffOuterX - cuffInnerX + 10, 26);
        c.fillRect(cx + cuffInnerX - 6, cuffY - 18, cuffOuterX - cuffInnerX + 10, 26);
        // Chunky ribbed collar
        c.strokeStyle = swatch.dark;
        c.lineWidth = 14;
        c.beginPath();
        c.moveTo(cx - neckHW * 1.08, neckY - 5);
        c.quadraticCurveTo(cx, neckY + 27, cx + neckHW * 1.08, neckY - 5);
        c.stroke();
      }
    );
  } else if (archetype === "pants" || archetype === "active-leggings") {
    const isLegging = archetype === "active-leggings";
    const waistTop = isLegging ? waY + 12 : waY + 24;
    const outerHemW = isLegging ? ankleHW * 0.90 : ankleHW * 1.06;
    const innerGap = Math.max(6, dw * 0.02);

    drawPathAndShade(
      (c) => {
        c.moveTo(cx - waHW * 0.98, waistTop);
        c.quadraticCurveTo(cx, waistTop + 8, cx + waHW * 0.98, waistTop);
        c.quadraticCurveTo(cx + hipHW * 1.08, hipY, cx + thighHW * 0.98, crotchY + 18);
        c.quadraticCurveTo(cx + thighHW * 0.88, kneeY, cx + outerHemW, ankleY + 8);
        c.lineTo(cx + innerGap * 1.4, ankleY + 10);
        c.quadraticCurveTo(cx + innerGap * 1.15, kneeY, cx + innerGap * 0.6, crotchY + 10);
        c.quadraticCurveTo(cx, crotchY + 4, cx - innerGap * 0.6, crotchY + 10);
        c.quadraticCurveTo(cx - innerGap * 1.15, kneeY, cx - innerGap * 1.4, ankleY + 10);
        c.lineTo(cx - outerHemW, ankleY + 8);
        c.quadraticCurveTo(cx - thighHW * 0.88, kneeY, cx - thighHW * 0.98, crotchY + 18);
        c.quadraticCurveTo(cx - hipHW * 1.08, hipY, cx - waHW * 0.98, waistTop);
        c.closePath();
      },
      { x: cx - hipHW * 1.1, y: waistTop, w: hipHW * 2.2, h: ankleY - waistTop + 12 },
      1.0,
      (c) => {
        c.fillStyle = "rgba(0,0,0,0.20)";
        c.fillRect(cx - waHW * 1.1, waistTop, waHW * 2.2, isLegging ? 24 : 18);
        if (!isLegging) {
          c.strokeStyle = swatch.stitch + "99";
          c.lineWidth = 1.4;
          c.beginPath();
          c.moveTo(cx, waistTop + 18);
          c.lineTo(cx, crotchY - 8);
          c.stroke();
        }
      }
    );
  } else if (archetype === "shorts") {
    const waistTop = waY + 24;
    const hemY = Math.max(shortsY + 18, crotchY + (kneeY - crotchY) * 0.28);
    const innerGap = Math.max(5, dw * 0.018);

    drawPathAndShade(
      (c) => {
        c.moveTo(cx - waHW * 0.98, waistTop);
        c.quadraticCurveTo(cx, waistTop + 8, cx + waHW * 0.98, waistTop);
        c.quadraticCurveTo(cx + hipHW * 1.08, hipY, cx + thighHW * 1.02, hemY);
        c.lineTo(cx + innerGap, hemY + 4);
        c.lineTo(cx + innerGap * 0.5, crotchY + 12);
        c.lineTo(cx - innerGap * 0.5, crotchY + 12);
        c.lineTo(cx - innerGap, hemY + 4);
        c.lineTo(cx - thighHW * 1.02, hemY);
        c.quadraticCurveTo(cx - hipHW * 1.08, hipY, cx - waHW * 0.98, waistTop);
        c.closePath();
      },
      { x: cx - thighHW * 1.08, y: waistTop, w: thighHW * 2.16, h: hemY - waistTop + 6 },
      1.0,
      (c) => {
        c.fillStyle = "rgba(0,0,0,0.18)";
        c.fillRect(cx - waHW * 1.08, waistTop, waHW * 2.16, 16);
        c.strokeStyle = "#E2E8F0AA";
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(cx - 5, waistTop + 12);
        c.quadraticCurveTo(cx - 9, waistTop + 32, cx - 6, waistTop + 42);
        c.moveTo(cx + 5, waistTop + 12);
        c.quadraticCurveTo(cx + 9, waistTop + 32, cx + 6, waistTop + 42);
        c.stroke();
      }
    );
  } else if (archetype === "active-tank-bra") {
    const hemY = waY + 10;
    const strapOut = shHW * 0.72;
    const strapIn = neckHW * 0.85;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - strapOut, neckY + 6);
        c.lineTo(cx - strapIn, neckY + 6);
        c.quadraticCurveTo(cx, chY - 18, cx + strapIn, neckY + 6);
        c.lineTo(cx + strapOut, neckY + 6);
        c.quadraticCurveTo(cx + chHW * 1.0, chY - 10, cx + chHW * 1.02, chY + 20);
        c.quadraticCurveTo(cx + waHW * 1.04, waY - 10, cx + waHW * 1.02, hemY);
        c.quadraticCurveTo(cx, hemY + 8, cx - waHW * 1.02, hemY);
        c.quadraticCurveTo(cx - waHW * 1.04, waY - 10, cx - chHW * 1.02, chY + 20);
        c.quadraticCurveTo(cx - chHW * 1.0, chY - 10, cx - strapOut, neckY + 6);
        c.closePath();
      },
      { x: cx - chHW * 1.05, y: neckY, w: chHW * 2.1, h: hemY - neckY + 8 },
      1.0,
      (c) => {
        c.fillStyle = "rgba(0,0,0,0.20)";
        c.fillRect(cx - waHW * 1.06, hemY - 14, waHW * 2.12, 18);
      }
    );
  } else if (archetype === "mens-underwear") {
    const waistTop = hipY - 14;
    const hemY = crotchY + 34;
    const innerGap = Math.max(5, dw * 0.018);
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - hipHW * 0.96, waistTop);
        c.quadraticCurveTo(cx, waistTop + 8, cx + hipHW * 0.96, waistTop);
        c.lineTo(cx + thighHW * 0.94, hemY);
        c.lineTo(cx + innerGap, hemY + 4);
        c.lineTo(cx, crotchY + 10);
        c.lineTo(cx - innerGap, hemY + 4);
        c.lineTo(cx - thighHW * 0.94, hemY);
        c.closePath();
      },
      { x: cx - thighHW, y: waistTop, w: thighHW * 2, h: hemY - waistTop + 6 },
      1.0,
      (c) => {
        c.fillStyle = "#0F131D";
        c.fillRect(cx - hipHW, waistTop, hipHW * 2, 18);
        c.strokeStyle = "#00F2FE66";
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(cx - hipHW * 0.96, waistTop + 18);
        c.lineTo(cx + hipHW * 0.96, waistTop + 18);
        c.stroke();
      }
    );
  } else if (archetype === "womens-underwear-set") {
    const strapOut = shHW * 0.72;
    const strapIn = neckHW * 0.88;
    const braBot = chY + 34;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - chHW * 1.0, braBot);
        c.lineTo(cx - strapOut, neckY + 8);
        c.lineTo(cx - strapIn, neckY + 8);
        c.quadraticCurveTo(cx, chY + 4, cx + strapIn, neckY + 8);
        c.lineTo(cx + strapOut, neckY + 8);
        c.lineTo(cx + chHW * 1.0, braBot);
        c.quadraticCurveTo(cx, braBot + 6, cx - chHW * 1.0, braBot);
        c.closePath();
      },
      { x: cx - chHW * 1.05, y: neckY, w: chHW * 2.1, h: braBot - neckY + 8 },
      1.0
    );
    const briefTop = hipY - 8;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - hipHW * 0.98, briefTop);
        c.quadraticCurveTo(cx, briefTop + 12, cx + hipHW * 0.98, briefTop);
        c.quadraticCurveTo(cx + hipHW * 0.36, crotchY - 10, cx + 10, crotchY + 6);
        c.lineTo(cx - 10, crotchY + 6);
        c.quadraticCurveTo(cx - hipHW * 0.36, crotchY - 10, cx - hipHW * 0.98, briefTop);
        c.closePath();
      },
      { x: cx - hipHW, y: briefTop, w: hipHW * 2, h: crotchY - briefTop + 8 },
      1.0
    );
  } else if (archetype === "lingerie-bodysuit") {
    // Full-coverage shoulder straps & wide torso bodice so white tank never shows through sides
    const strapOut = shHW * 0.78;
    const strapIn = neckHW * 0.88;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - strapOut, neckY + 4);
        c.lineTo(cx - strapIn, neckY + 4);
        c.quadraticCurveTo(cx - 16, chY + 8, cx, chY + 46);
        c.quadraticCurveTo(cx + 16, chY + 8, cx + strapIn, neckY + 4);
        c.lineTo(cx + strapOut, neckY + 4);
        c.quadraticCurveTo(cx + chHW * 1.08, chY + 12, cx + waHW * 1.08, waY);
        c.quadraticCurveTo(cx + hipHW * 1.04, hipY - 4, cx + hipHW * 1.0, hipY + 12);
        c.quadraticCurveTo(cx + hipHW * 0.36, crotchY - 8, cx + 12, crotchY + 10);
        c.lineTo(cx - 12, crotchY + 10);
        c.quadraticCurveTo(cx - hipHW * 0.36, crotchY - 8, cx - hipHW * 1.0, hipY + 12);
        c.quadraticCurveTo(cx - hipHW * 1.04, hipY - 4, cx - waHW * 1.08, waY);
        c.quadraticCurveTo(cx - chHW * 1.08, chY + 12, cx - strapOut, neckY + 4);
        c.closePath();
      },
      { x: cx - hipHW * 1.06, y: neckY, w: hipHW * 2.12, h: crotchY - neckY + 14 },
      0.96,
      (c) => {
        c.strokeStyle = "rgba(255,255,255,0.22)";
        c.lineWidth = 1.6;
        c.setLineDash([4, 3]);
        c.beginPath();
        c.moveTo(cx - strapIn, neckY + 6);
        c.quadraticCurveTo(cx - 16, chY + 8, cx, chY + 46);
        c.quadraticCurveTo(cx + 16, chY + 8, cx + strapIn, neckY + 6);
        c.stroke();
        c.setLineDash([]);
      }
    );
  } else if (archetype === "lingerie-strappy-set") {
    const strapOut = shHW * 0.72;
    const strapIn = neckHW * 0.88;
    const braBot = chY + 34;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - chHW * 1.0, braBot);
        c.quadraticCurveTo(cx - chHW * 0.96, chY - 12, cx - strapIn * 0.5, chY - 8);
        c.quadraticCurveTo(cx, chY + 12, cx + strapIn * 0.5, chY - 8);
        c.quadraticCurveTo(cx + chHW * 0.96, chY - 12, cx + chHW * 1.0, braBot);
        c.quadraticCurveTo(cx, braBot + 8, cx - chHW * 1.0, braBot);
        c.closePath();
      },
      { x: cx - chHW * 1.05, y: chY - 16, w: chHW * 2.1, h: braBot - chY + 26 },
      1.0
    );
    lctx.save();
    lctx.strokeStyle = swatch.base;
    lctx.lineWidth = 3.5;
    lctx.beginPath();
    lctx.moveTo(cx - strapOut, neckY + 6);
    lctx.lineTo(cx - strapOut * 0.92, chY - 4);
    lctx.moveTo(cx + strapOut, neckY + 6);
    lctx.lineTo(cx + strapOut * 0.92, chY - 4);
    lctx.moveTo(cx - waHW * 1.02, waY + 14);
    lctx.quadraticCurveTo(cx, waY + 20, cx + waHW * 1.02, waY + 14);
    lctx.moveTo(cx - waHW * 0.66, waY + 18);
    lctx.lineTo(cx - hipHW * 0.58, shortsY + 4);
    lctx.moveTo(cx + waHW * 0.66, waY + 18);
    lctx.lineTo(cx + hipHW * 0.58, shortsY + 4);
    lctx.stroke();
    lctx.restore();
    const briefTop = hipY - 2;
    drawPathAndShade(
      (c) => {
        c.moveTo(cx - hipHW * 0.98, briefTop);
        c.quadraticCurveTo(cx, briefTop + 26, cx + hipHW * 0.98, briefTop);
        c.quadraticCurveTo(cx + hipHW * 0.36, crotchY - 10, cx + 9, crotchY + 6);
        c.lineTo(cx - 9, crotchY + 6);
        c.quadraticCurveTo(cx - hipHW * 0.36, crotchY - 10, cx - hipHW * 0.98, briefTop);
        c.closePath();
      },
      { x: cx - hipHW, y: briefTop, w: hipHW * 2, h: crotchY - briefTop + 10 },
      1.0
    );
  } else if (archetype === "lingerie-slip") {
    const strapOut = shHW * 0.68;
    const hemY = crotchY + (kneeY - crotchY) * 0.45;
    lctx.save();
    lctx.strokeStyle = swatch.base;
    lctx.lineWidth = 3.2;
    lctx.beginPath();
    lctx.moveTo(cx - strapOut, neckY + 6);
    lctx.lineTo(cx - chHW * 0.85, chY - 14);
    lctx.moveTo(cx + strapOut, neckY + 6);
    lctx.lineTo(cx + chHW * 0.85, chY - 14);
    lctx.stroke();
    lctx.restore();

    drawPathAndShade(
      (c) => {
        c.moveTo(cx - chHW * 0.98, chY - 16);
        c.quadraticCurveTo(cx, chY + 24, cx + chHW * 0.98, chY - 16);
        c.quadraticCurveTo(cx + chHW * 1.06, chY + 26, cx + waHW * 1.08, waY);
        c.quadraticCurveTo(cx + hipHW * 1.15, hipY + 12, cx + thighHW * 1.12, hemY);
        c.quadraticCurveTo(cx, hemY + 14, cx - thighHW * 1.12, hemY);
        c.quadraticCurveTo(cx - hipHW * 1.15, hipY + 12, cx - waHW * 1.08, waY);
        c.quadraticCurveTo(cx - chHW * 1.06, chY + 26, cx - chHW * 0.98, chY - 16);
        c.closePath();
      },
      { x: cx - thighHW * 1.15, y: chY - 18, w: thighHW * 2.3, h: hemY - chY + 34 },
      1.0
    );
  }

  // Optional custom 3-ink botanical motif drawn cleanly on chest
  if (
    customMotif &&
    customMotif !== "none" &&
    (archetype === "tee" || archetype === "sweater" || archetype === "active-tank-bra")
  ) {
    drawCustomMotifOnGarment(
      lctx,
      cx,
      chY + (waY - chY) * 0.34,
      Math.max(0.75, (chHW * 2) / 150),
      customMotif,
      customInks,
      customText
    );
  }

  ctx.drawImage(layer, 0, 0);
  return { dx, dy, dw, dh };
}

export async function generateGeminiTryOn({
  apiKey,
  personDataUrl,
  product,
  selectedSize = "M",
  colorName,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error("Please add a Gemini API key in Studio Settings to enable AI HD Try-On.");
  }

  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(personDataUrl || "");
  if (!match) {
    throw new Error("Please upload your photo or select a studio model first.");
  }
  const [, mimeType, base64Data] = match;

  const prompt = [
    `Perform a realistic fashion virtual try-on edit on this photo.`,
    `Keep the exact same person, face, hairstyle, body proportions, pose, shoes, and dark studio background unchanged.`,
    `Dress the person naturally in: ${product.name}.`,
    `Garment category: ${product.category} (${product.subcategory || ""}).`,
    `Color: ${colorName || product.color_palette}. Material: ${product.material}.`,
    `Fit/Size: ${selectedSize}.`,
    `Details: ${product.description}`,
    `Ensure natural fabric drape, realistic wrinkles, accurate lighting, and seamless blending at the neck, shoulders, arms, waist, and legs. No text or watermarks.`,
  ].join(" ");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(
    apiKey.trim()
  )}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE", "TEXT"],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini AI request failed (${res.status}). ${
        errText ? errText.slice(0, 140) : "Check your API key or quota."
      }`
    );
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const imgPart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
  if (!imgPart) {
    throw new Error("AI response did not contain a try-on image. Showing Studio Canvas instead.");
  }
  const inline = imgPart.inlineData || imgPart.inline_data;
  const outMime = inline.mimeType || inline.mime_type || "image/png";
  return `data:${outMime};base64,${inline.data}`;
}

export async function urlToDataUrl(url) {
  const res = await fetch(url);
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
