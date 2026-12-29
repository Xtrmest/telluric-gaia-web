import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RotateCw, Camera, Sun, Flame, Maximize2 } from "lucide-react";
import { getSwatch, resolveGarmentArchetype, computeFitMetrics } from "../lib/tryOnEngine";

const SKIN_TONES = {
  "Studio Slate": { hex: 0x8d93a1, roughness: 0.56, metalness: 0.12 },
  Porcelain: { hex: 0xe6c8b5, roughness: 0.62, metalness: 0.02 },
  Olive: { hex: 0xc29370, roughness: 0.62, metalness: 0.02 },
  Umber: { hex: 0x7a5038, roughness: 0.58, metalness: 0.03 },
};

const SIZE_SCALES = {
  XS: { w: 0.88, d: 0.88, h: 0.96 },
  S: { w: 0.94, d: 0.94, h: 0.98 },
  M: { w: 1.0, d: 1.0, h: 1.0 },
  L: { w: 1.07, d: 1.07, h: 1.02 },
  XL: { w: 1.15, d: 1.14, h: 1.03 },
  XXL: { w: 1.23, d: 1.22, h: 1.04 },
};

function createFabricTexture(archetype, baseHex) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");

  const bump = document.createElement("canvas");
  bump.width = 256;
  bump.height = 256;
  const bctx = bump.getContext("2d");

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 256, 256);

  if (archetype === "sweater") {
    for (let x = 0; x < 256; x += 8) {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fillRect(x, 0, 3, 256);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(x + 4, 0, 3, 256);

      bctx.fillStyle = "#cfcfcf";
      bctx.fillRect(x, 0, 3, 256);
      bctx.fillStyle = "#3a3a3a";
      bctx.fillRect(x + 4, 0, 3, 256);
    }
    for (let y = 0; y < 256; y += 10) {
      bctx.fillStyle = "rgba(0,0,0,0.18)";
      bctx.fillRect(0, y, 256, 2);
    }
  } else if (archetype === "lingerie-bodysuit" || archetype === "lingerie-strappy-set") {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.6;
    bctx.strokeStyle = "#ffffff";
    bctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 24) {
      for (let x = 0; x < 256; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x + 12, y);
        ctx.lineTo(x + 24, y + 12);
        ctx.lineTo(x + 12, y + 24);
        ctx.lineTo(x, y + 12);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.beginPath();
        ctx.arc(x + 12, y + 12, 3, 0, Math.PI * 2);
        ctx.fill();

        bctx.beginPath();
        bctx.moveTo(x + 12, y);
        bctx.lineTo(x + 24, y + 12);
        bctx.lineTo(x + 12, y + 24);
        bctx.lineTo(x, y + 12);
        bctx.closePath();
        bctx.stroke();
      }
    }
  } else {
    // Organic bamboo-hemp slub micro-weave
    for (let y = 0; y < 256; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.035)";
      ctx.fillRect(0, y, 256, 1.5);
      bctx.fillStyle = y % 8 === 0 ? "#969696" : "#6c6c6c";
      bctx.fillRect(0, y, 256, 1.5);
    }
    for (let x = 0; x < 256; x += 6) {
      ctx.fillStyle = "rgba(0,0,0,0.025)";
      ctx.fillRect(x, 0, 1, 256);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  return { map, bumpMap };
}

function makeFabricMaterial(archetype, swatch, heatmap, fitDiff) {
  if (heatmap) {
    // Fit tension heatmap: amber = snug/tight, emerald = ideal, cyan = relaxed
    const color = fitDiff <= -1 ? 0xf59e0b : fitDiff === 0 ? 0x10b981 : 0x06b6d4;
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.45,
      metalness: 0.08,
      emissive: color,
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    });
  }

  const { map, bumpMap } = createFabricTexture(archetype, swatch.base);
  const isSatin = archetype === "lingerie-slip";
  const isKnit = archetype === "sweater";
  const isLace = archetype === "lingerie-bodysuit" || archetype === "lingerie-strappy-set";

  return new THREE.MeshPhysicalMaterial({
    map,
    bumpMap,
    bumpScale: isKnit ? 0.018 : isLace ? 0.014 : 0.004,
    roughness: isSatin ? 0.26 : isKnit ? 0.9 : 0.78,
    metalness: isSatin ? 0.14 : 0.02,
    sheen: isSatin ? 0.85 : isKnit ? 0.55 : 0.35,
    sheenRoughness: isSatin ? 0.3 : 0.75,
    sheenColor: new THREE.Color(swatch.light),
    side: THREE.DoubleSide,
  });
}

/**
 * Parametric elliptical torso shell builder so garments wrap the exact avatar silhouette seamlessly.
 */
function buildTorsoShellGeometry(ySamples, rxFn, rzFn, radialSegs = 40) {
  const rows = ySamples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const y = ySamples[i];
    const rx = rxFn(y);
    const rz = rzFn(y);
    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * rx;
      const z = Math.sin(theta) * rz;
      positions.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getTorsoProfiles(isWoman, morph) {
  const cw = morph.chest;
  const ww = morph.waist;
  const hw = morph.hips;

  // y spans from 0.88 (crotch/pelvis bottom) to 1.44 (base of neck)
  const rx = (y) => {
    const t = (y - 0.88) / (1.44 - 0.88); // 0 bottom .. 1 top
    if (isWoman) {
      if (t < 0.25) return (0.125 + Math.sin((t / 0.25) * Math.PI * 0.5) * 0.048) * hw;
      if (t < 0.55) {
        const k = (t - 0.25) / 0.3;
        return THREE.MathUtils.lerp(0.173 * hw, 0.122 * ww, Math.sin(k * Math.PI * 0.5));
      }
      if (t < 0.82) {
        const k = (t - 0.55) / 0.27;
        return THREE.MathUtils.lerp(0.122 * ww, 0.168 * cw, k);
      }
      const k = (t - 0.82) / 0.18;
      return THREE.MathUtils.lerp(0.168 * cw, 0.088, k);
    } else {
      if (t < 0.25) return (0.132 + Math.sin((t / 0.25) * Math.PI * 0.5) * 0.032) * hw;
      if (t < 0.52) {
        const k = (t - 0.25) / 0.27;
        return THREE.MathUtils.lerp(0.164 * hw, 0.145 * ww, Math.sin(k * Math.PI * 0.5));
      }
      if (t < 0.82) {
        const k = (t - 0.52) / 0.3;
        return THREE.MathUtils.lerp(0.145 * ww, 0.194 * cw, k);
      }
      const k = (t - 0.82) / 0.18;
      return THREE.MathUtils.lerp(0.194 * cw, 0.098, k);
    }
  };

  const rz = (y) => {
    const t = (y - 0.88) / (1.44 - 0.88);
    if (isWoman) {
      if (t < 0.25) return (0.092 + Math.sin((t / 0.25) * Math.PI * 0.5) * 0.034) * hw;
      if (t < 0.52) {
        const k = (t - 0.25) / 0.27;
        return THREE.MathUtils.lerp(0.126 * hw, 0.094 * ww, k);
      }
      if (t < 0.78) {
        const k = (t - 0.52) / 0.26;
        return THREE.MathUtils.lerp(0.094 * ww, 0.126 * cw, Math.sin(k * Math.PI * 0.5));
      }
      const k = (t - 0.78) / 0.22;
      return THREE.MathUtils.lerp(0.126 * cw, 0.072, k);
    } else {
      if (t < 0.25) return (0.098 + Math.sin((t / 0.25) * Math.PI * 0.5) * 0.022) * hw;
      if (t < 0.52) {
        const k = (t - 0.25) / 0.27;
        return THREE.MathUtils.lerp(0.120 * hw, 0.106 * ww, k);
      }
      if (t < 0.82) {
        const k = (t - 0.52) / 0.3;
        return THREE.MathUtils.lerp(0.106 * ww, 0.126 * cw, k);
      }
      const k = (t - 0.82) / 0.18;
      return THREE.MathUtils.lerp(0.126 * cw, 0.078, k);
    }
  };

  return { rx, rz };
}

function build3DSceneContent(group, config) {
  const {
    gender,
    avatarSize,
    garmentSize,
    bodyMorph,
    skinTone,
    topProduct,
    bottomProduct,
    colorName,
    heatmap,
  } = config;

  const isWoman = gender === "Women";
  const sz = SIZE_SCALES[avatarSize] || SIZE_SCALES.M;
  const morph = {
    chest: (bodyMorph.chest ?? 1) * sz.w,
    waist: (bodyMorph.waist ?? 1) * sz.w,
    hips: (bodyMorph.hips ?? 1) * sz.w,
  };
  const hScale = (bodyMorph.height ?? 1) * sz.h;

  const tone = SKIN_TONES[skinTone] || SKIN_TONES["Studio Slate"];
  const skinMat = new THREE.MeshStandardMaterial({
    color: tone.hex,
    roughness: tone.roughness,
    metalness: tone.metalness,
  });

  const bodyRoot = new THREE.Group();
  bodyRoot.scale.set(1, hScale, 1);

  const { rx, rz } = getTorsoProfiles(isWoman, morph);

  // ==================== 1. SCULPTED 3D AVATAR ====================
  // Torso
  const torsoYs = [];
  for (let i = 0; i <= 28; i++) torsoYs.push(0.88 + (i / 28) * (1.44 - 0.88));
  const torsoMesh = new THREE.Mesh(buildTorsoShellGeometry(torsoYs, rx, rz, 44), skinMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyRoot.add(torsoMesh);

  // Neck
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isWoman ? 0.052 : 0.062, isWoman ? 0.064 : 0.074, 0.12, 28),
    skinMat
  );
  neckMesh.position.y = 1.48;
  neckMesh.castShadow = true;
  bodyRoot.add(neckMesh);

  // Head
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 36, 36), skinMat);
  headMesh.scale.set(isWoman ? 0.84 : 0.88, 1.06, 0.94);
  headMesh.position.y = 1.635;
  headMesh.castShadow = true;
  bodyRoot.add(headMesh);

  // Subtle hair cap silhouette for realism
  const hairMat = new THREE.MeshStandardMaterial({
    color: isWoman ? 0x262120 : 0x1d1b1c,
    roughness: 0.72,
    metalness: 0.05,
  });
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.scale.set(isWoman ? 0.86 : 0.9, 1.08, 0.97);
  hairCap.position.set(0, 1.648, -0.008);
  hairCap.castShadow = true;
  bodyRoot.add(hairCap);

  // Shoulders & Arms
  const shX = (isWoman ? 0.188 : 0.214) * morph.chest;
  const armBaseR = (isWoman ? 0.044 : 0.052) * Math.sqrt(sz.w);
  const armAngle = isWoman ? 0.11 : 0.12;

  [-1, 1].forEach((side) => {
    const shBall = new THREE.Mesh(new THREE.SphereGeometry(armBaseR * 1.18, 22, 22), skinMat);
    shBall.position.set(side * (shX - 0.015), 1.372, 0);
    shBall.castShadow = true;
    bodyRoot.add(shBall);

    const armGroup = new THREE.Group();
    armGroup.position.set(side * shX, 1.365, 0);
    armGroup.rotation.z = side * armAngle;

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(armBaseR * 1.04, armBaseR * 0.84, 0.29, 22),
      skinMat
    );
    upperArm.position.y = -0.145;
    upperArm.castShadow = true;
    armGroup.add(upperArm);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(armBaseR * 0.84, 18, 18), skinMat);
    elbow.position.y = -0.29;
    armGroup.add(elbow);

    const foreArm = new THREE.Mesh(
      new THREE.CylinderGeometry(armBaseR * 0.82, armBaseR * 0.62, 0.27, 22),
      skinMat
    );
    foreArm.position.y = -0.425;
    foreArm.castShadow = true;
    armGroup.add(foreArm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(armBaseR * 0.72, 16, 16), skinMat);
    hand.scale.set(0.8, 1.35, 0.55);
    hand.position.y = -0.59;
    armGroup.add(hand);

    bodyRoot.add(armGroup);
  });

  // Legs & Sneakers
  const hipOffsetX = (isWoman ? 0.088 : 0.084) * morph.hips;
  const thighR = (isWoman ? 0.072 : 0.070) * Math.sqrt(morph.hips);
  const calfR = (isWoman ? 0.048 : 0.050) * Math.sqrt(sz.w);
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xe8ebf0, roughness: 0.52, metalness: 0.04 });

  [-1, 1].forEach((side) => {
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(thighR, calfR * 1.08, 0.42, 26),
      skinMat
    );
    thigh.position.set(side * hipOffsetX, 0.71, 0);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    bodyRoot.add(thigh);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(calfR * 1.06, 20, 20), skinMat);
    knee.position.set(side * hipOffsetX, 0.5, 0.005);
    bodyRoot.add(knee);

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(calfR * 1.02, calfR * 0.68, 0.41, 24),
      skinMat
    );
    calf.position.set(side * hipOffsetX, 0.295, -0.004);
    calf.castShadow = true;
    bodyRoot.add(calf);

    const sneaker = new THREE.Mesh(new THREE.SphereGeometry(0.056, 20, 16), shoeMat);
    sneaker.scale.set(0.84, 0.62, 1.82);
    sneaker.position.set(side * hipOffsetX, 0.036, 0.056);
    sneaker.castShadow = true;
    bodyRoot.add(sneaker);

    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.02, 20), shoeMat);
    sole.scale.set(0.95, 1, 2.05);
    sole.position.set(side * hipOffsetX, 0.012, 0.056);
    bodyRoot.add(sole);
  });

  // Base neutral studio under-layer (only subtle dark underwear if no bottom worn)
  if (!bottomProduct && !(topProduct && resolveGarmentArchetype(topProduct).startsWith("lingerie"))) {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e2330, roughness: 0.85 });
    const baseYs = [];
    for (let i = 0; i <= 10; i++) baseYs.push(0.88 + (i / 10) * 0.15);
    bodyRoot.add(
      new THREE.Mesh(
        buildTorsoShellGeometry(baseYs, (y) => rx(y) + 0.005, (y) => rz(y) + 0.005, 36),
        baseMat
      )
    );
  }

  // ==================== 2. 3D DRAPED GARMENT LAYERS ====================
  const { diff, easeX } = computeFitMetrics(garmentSize, avatarSize);
  const pad = 0.011 + Math.max(0, diff * 0.006);

  const renderGarmentMesh = (prod) => {
    if (!prod) return;
    const arch = resolveGarmentArchetype(prod);
    const swatch = getSwatch(colorName || prod.color_palette);
    const mat = makeFabricMaterial(arch, swatch, heatmap, diff);
    const rimMat = new THREE.MeshStandardMaterial({
      color: heatmap ? mat.color : new THREE.Color(swatch.dark),
      roughness: 0.88,
    });

    if (arch === "tee") {
      const yMin = 0.96;
      const yMax = 1.40;
      const ys = [];
      for (let i = 0; i <= 20; i++) ys.push(yMin + (i / 20) * (yMax - yMin));
      const shell = new THREE.Mesh(
        buildTorsoShellGeometry(
          ys,
          (y) => (rx(y) + pad) * easeX,
          (y) => (rz(y) + pad) * easeX,
          44
        ),
        mat
      );
      shell.castShadow = true;
      bodyRoot.add(shell);

      // Ribbed crew collar ring
      const collar = new THREE.Mesh(new THREE.TorusGeometry((isWoman ? 0.088 : 0.098) * easeX, 0.011, 12, 36), rimMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.405;
      bodyRoot.add(collar);

      // Short sleeves (sleek natural shoulder cap)
      [-1, 1].forEach((side) => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry((armBaseR + pad * 1.05) * 1.03, 22, 22), mat);
        cap.scale.set(1.0, 0.96, 1.02);
        cap.position.set(side * (shX - 0.008), 1.356, 0);
        cap.castShadow = true;
        bodyRoot.add(cap);

        const slv = new THREE.Group();
        slv.position.set(side * shX, 1.355, 0);
        slv.rotation.z = side * armAngle;
        const tube = new THREE.Mesh(
          new THREE.CylinderGeometry(
            (armBaseR + pad * 1.05) * 1.02,
            (armBaseR + pad * 1.0) * 0.96,
            0.19,
            24,
            1,
            true
          ),
          mat
        );
        tube.position.y = -0.095;
        tube.castShadow = true;
        slv.add(tube);
        bodyRoot.add(slv);
      });
    } else if (arch === "sweater") {
      const swPad = pad + 0.014;
      const yMin = 0.94;
      const yMax = 1.42;
      const ys = [];
      for (let i = 0; i <= 22; i++) ys.push(yMin + (i / 22) * (yMax - yMin));
      const shell = new THREE.Mesh(
        buildTorsoShellGeometry(
          ys,
          (y) => (rx(y) + swPad) * easeX,
          (y) => (rz(y) + swPad) * easeX,
          44
        ),
        mat
      );
      shell.castShadow = true;
      bodyRoot.add(shell);

      // Thick ribbed collar + waist hem band
      const collar = new THREE.Mesh(new THREE.TorusGeometry((isWoman ? 0.092 : 0.102) * easeX, 0.019, 14, 38), rimMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.425;
      bodyRoot.add(collar);

      const hemBand = new THREE.Mesh(
        new THREE.TorusGeometry(((rx(yMin) + rz(yMin)) * 0.5 + swPad) * easeX, 0.018, 12, 40),
        rimMat
      );
      hemBand.rotation.x = Math.PI / 2;
      hemBand.scale.set(1.12, 0.86, 1);
      hemBand.position.y = yMin + 0.01;
      bodyRoot.add(hemBand);

      // Full-length tapered knit sleeves + cuffs (sleek natural shoulder)
      [-1, 1].forEach((side) => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry((armBaseR + swPad) * 1.02, 22, 22), mat);
        cap.scale.set(1.0, 0.95, 1.02);
        cap.position.set(side * (shX - 0.008), 1.356, 0);
        cap.castShadow = true;
        bodyRoot.add(cap);

        const slv = new THREE.Group();
        slv.position.set(side * shX, 1.355, 0);
        slv.rotation.z = side * armAngle;
        const tube = new THREE.Mesh(
          new THREE.CylinderGeometry(armBaseR + swPad, armBaseR * 0.72 + swPad * 0.65, 0.52, 24),
          mat
        );
        tube.position.y = -0.26;
        tube.castShadow = true;
        slv.add(tube);

        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(armBaseR * 0.76 + swPad * 0.6, armBaseR * 0.7 + swPad * 0.5, 0.055, 22),
          rimMat
        );
        cuff.position.y = -0.525;
        slv.add(cuff);
        bodyRoot.add(slv);
      });
    } else if (arch === "pants" || arch === "active-leggings") {
      const isLeg = arch === "active-leggings";
      const lPad = isLeg ? 0.008 : pad + 0.008;
      const yMin = 0.855;
      const yMax = isLeg ? 1.12 : 1.07;
      const ys = [];
      for (let i = 0; i <= 14; i++) ys.push(yMin + (i / 14) * (yMax - yMin));
      const pelvis = new THREE.Mesh(
        buildTorsoShellGeometry(
          ys,
          (y) => (rx(Math.max(0.88, y)) + lPad) * (isLeg ? 1.0 : easeX),
          (y) => (rz(Math.max(0.88, y)) + lPad) * (isLeg ? 1.0 : easeX),
          40
        ),
        mat
      );
      pelvis.castShadow = true;
      bodyRoot.add(pelvis);

      [-1, 1].forEach((side) => {
        const legTop = new THREE.Mesh(
          new THREE.CylinderGeometry(
            (thighR + lPad) * (isLeg ? 1 : easeX),
            (calfR * 1.1 + lPad) * (isLeg ? 1 : easeX),
            0.48,
            26
          ),
          mat
        );
        legTop.position.set(side * hipOffsetX, 0.72, 0);
        legTop.castShadow = true;
        bodyRoot.add(legTop);

        const legBot = new THREE.Mesh(
          new THREE.CylinderGeometry(
            (calfR * 1.08 + lPad) * (isLeg ? 1 : easeX),
            (calfR * (isLeg ? 0.72 : 0.92) + lPad) * (isLeg ? 1 : easeX),
            0.41,
            26
          ),
          mat
        );
        legBot.position.set(side * hipOffsetX, 0.295, -0.004);
        legBot.castShadow = true;
        bodyRoot.add(legBot);
      });
    } else if (arch === "shorts" || arch === "mens-underwear") {
      const isBoxer = arch === "mens-underwear";
      const sPad = isBoxer ? 0.007 : pad + 0.008;
      const yMin = 0.88;
      const yMax = isBoxer ? 1.02 : 1.07;
      const ys = [];
      for (let i = 0; i <= 10; i++) ys.push(yMin + (i / 10) * (yMax - yMin));
      const pelvis = new THREE.Mesh(
        buildTorsoShellGeometry(ys, (y) => (rx(y) + sPad) * easeX, (y) => (rz(y) + sPad) * easeX, 38),
        mat
      );
      bodyRoot.add(pelvis);

      [-1, 1].forEach((side) => {
        const h = isBoxer ? 0.16 : 0.24;
        const shortLeg = new THREE.Mesh(
          new THREE.CylinderGeometry((thighR + sPad) * easeX, (thighR * 0.92 + sPad) * easeX, h, 26),
          mat
        );
        shortLeg.position.set(side * hipOffsetX, 0.88 - h * 0.44, 0);
        shortLeg.castShadow = true;
        bodyRoot.add(shortLeg);
      });
    } else if (arch === "active-tank-bra" || arch === "womens-underwear-set") {
      const yMin = arch === "active-tank-bra" ? 1.13 : 1.21;
      const yMax = 1.36;
      const ys = [];
      for (let i = 0; i <= 12; i++) ys.push(yMin + (i / 12) * (yMax - yMin));
      bodyRoot.add(
        new THREE.Mesh(
          buildTorsoShellGeometry(ys, (y) => rx(y) + 0.008, (y) => rz(y) + 0.008, 40),
          mat
        )
      );
      // Shoulder straps
      [-1, 1].forEach((side) => {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.08, 0.16), mat);
        strap.position.set(side * 0.098 * morph.chest, 1.39, 0);
        bodyRoot.add(strap);
      });
      if (arch === "womens-underwear-set") {
        const bys = [];
        for (let i = 0; i <= 8; i++) bys.push(0.89 + (i / 8) * 0.12);
        bodyRoot.add(
          new THREE.Mesh(
            buildTorsoShellGeometry(bys, (y) => rx(y) + 0.006, (y) => rz(y) + 0.006, 36),
            mat
          )
        );
      }
    } else {
      // Sexy Lingerie: bodysuit, strappy set, or bias-cut satin slip
      const isSlip = arch === "lingerie-slip";
      const yMin = isSlip ? 0.68 : 0.88;
      const yMax = 1.35;
      const ys = [];
      for (let i = 0; i <= 22; i++) ys.push(yMin + (i / 22) * (yMax - yMin));
      const mesh = new THREE.Mesh(
        buildTorsoShellGeometry(
          ys,
          (y) => (y < 0.88 ? 0.18 * morph.hips + (0.88 - y) * 0.14 : rx(y) + (isSlip ? 0.016 : 0.009)),
          (y) => (y < 0.88 ? 0.13 * morph.hips + (0.88 - y) * 0.12 : rz(y) + (isSlip ? 0.016 : 0.009)),
          44
        ),
        mat
      );
      mesh.castShadow = true;
      bodyRoot.add(mesh);

      // Straps over shoulders
      [-1, 1].forEach((side) => {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(isSlip ? 0.012 : 0.022, 0.11, 0.165), mat);
        strap.position.set(side * 0.095 * morph.chest, 1.385, 0);
        bodyRoot.add(strap);
      });
    }
  };

  renderGarmentMesh(bottomProduct);
  renderGarmentMesh(topProduct);

  group.add(bodyRoot);
}

export const ThreeDTryOnStage = ({
  gender = "Women",
  avatarSize = "M",
  garmentSize = "M",
  bodyMorph = { height: 1, chest: 1, waist: 1, hips: 1 },
  skinTone = "Studio Slate",
  topProduct = null,
  bottomProduct = null,
  colorName = "Obsidian Black",
}) => {
  const mountRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const avatarGroupRef = useRef(null);
  const lightsRef = useRef({});
  const orbitRef = useRef({
    yaw: 0.25,
    pitch: 0.08,
    dist: 2.75,
    dragging: false,
    lastX: 0,
    lastY: 0,
    targetYaw: 0.25,
    targetPitch: 0.08,
    targetDist: 2.75,
    autoSpin: false,
  });

  const [autoSpin, setAutoSpin] = useState(false);
  const [lighting, setLighting] = useState("studio"); // studio | daylight | runway
  const [heatmap, setHeatmap] = useState(false);

  useEffect(() => {
    orbitRef.current.autoSpin = autoSpin;
  }, [autoSpin]);

  // Initialize Three.js Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161922);
    scene.fog = new THREE.Fog(0x161922, 5.5, 11);
    sceneRef.current = scene;

    const width = container.clientWidth || 500;
    const height = container.clientHeight || 560;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 25);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 3-Point Studio Lighting
    const hemi = new THREE.HemisphereLight(0xeef3ff, 0x1a1d26, 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(2.4, 3.8, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xa8c7fa, 0.7);
    fill.position.set(-2.8, 2.2, 1.6);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x00f2fe, 1.1);
    rim.position.set(-0.6, 2.6, -2.8);
    scene.add(rim);

    lightsRef.current = { hemi, key, fill, rim };

    // Turntable floor & subtle glowing ring
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.22, 0.05, 64),
      new THREE.MeshStandardMaterial({ color: 0x20242f, roughness: 0.65, metalness: 0.25 })
    );
    floor.position.y = -0.025;
    floor.receiveShadow = true;
    scene.add(floor);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.008, 12, 80),
      new THREE.MeshBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.004;
    scene.add(ring);

    const avatarGroup = new THREE.Group();
    scene.add(avatarGroup);
    avatarGroupRef.current = avatarGroup;

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = container.clientWidth || 500;
      const h = container.clientHeight || 560;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    });
    ro.observe(container);

    // Smooth animation loop
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const o = orbitRef.current;
      if (o.autoSpin && !o.dragging) {
        o.targetYaw += 0.008;
      }
      o.yaw += (o.targetYaw - o.yaw) * 0.12;
      o.pitch += (o.targetPitch - o.pitch) * 0.12;
      o.dist += (o.targetDist - o.dist) * 0.12;

      const targetY = 0.92;
      camera.position.set(
        Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist,
        targetY + Math.sin(o.pitch) * o.dist,
        Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist
      );
      camera.lookAt(0, targetY, 0);
      renderer.render(scene, camera);
    };
    animate();

    // Non-passive wheel listener to prevent console warning in React 19 / Chrome
    const onWheelNative = (e) => {
      e.preventDefault();
      orbitRef.current.targetDist = Math.max(
        1.6,
        Math.min(4.2, orbitRef.current.targetDist + e.deltaY * 0.002)
      );
    };
    container.addEventListener("wheel", onWheelNative, { passive: false });

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener("wheel", onWheelNative);
      renderer.dispose();
    };
  }, []);

  // Update Lighting Preset
  useEffect(() => {
    const { hemi, key, fill, rim } = lightsRef.current;
    const scene = sceneRef.current;
    if (!key || !scene) return;
    if (lighting === "studio") {
      scene.background.setHex(0x161922);
      hemi.intensity = 0.9;
      key.color.setHex(0xffffff);
      key.intensity = 1.8;
      fill.color.setHex(0xa8c7fa);
      fill.intensity = 0.7;
      rim.color.setHex(0x00f2fe);
      rim.intensity = 1.1;
    } else if (lighting === "daylight") {
      scene.background.setHex(0x232834);
      hemi.intensity = 1.25;
      key.color.setHex(0xfff4e0);
      key.intensity = 2.0;
      fill.color.setHex(0xcbe0ff);
      fill.intensity = 0.95;
      rim.color.setHex(0xffffff);
      rim.intensity = 0.6;
    } else {
      scene.background.setHex(0x0b0d14);
      hemi.intensity = 0.45;
      key.color.setHex(0xdbeafe);
      key.intensity = 1.5;
      fill.color.setHex(0x6366f1);
      fill.intensity = 0.8;
      rim.color.setHex(0x00f2fe);
      rim.intensity = 2.2;
    }
  }, [lighting]);

  // Rebuild 3D Avatar + Layered Garments on change
  useEffect(() => {
    const grp = avatarGroupRef.current;
    if (!grp) return;
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
    }
    build3DSceneContent(grp, {
      gender,
      avatarSize,
      garmentSize,
      bodyMorph,
      skinTone,
      topProduct,
      bottomProduct,
      colorName,
      heatmap,
    });
  }, [gender, avatarSize, garmentSize, bodyMorph, skinTone, topProduct, bottomProduct, colorName, heatmap]);

  // Pointer drag-to-orbit & scroll zoom
  const handlePointerDown = (e) => {
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
  };
  const handlePointerMove = (e) => {
    if (!orbitRef.current.dragging) return;
    const dx = e.clientX - orbitRef.current.lastX;
    const dy = e.clientY - orbitRef.current.lastY;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    orbitRef.current.targetYaw -= dx * 0.01;
    orbitRef.current.targetPitch = Math.max(
      -0.25,
      Math.min(0.65, orbitRef.current.targetPitch + dy * 0.008)
    );
  };
  const handlePointerUp = () => {
    orbitRef.current.dragging = false;
  };

  const setViewAngle = (yaw, pitch = 0.08, dist = 2.75) => {
    setAutoSpin(false);
    orbitRef.current.targetYaw = yaw;
    orbitRef.current.targetPitch = pitch;
    orbitRef.current.targetDist = dist;
  };

  const handleSnapshot = () => {
    if (!rendererRef.current) return;
    const url = rendererRef.current.domElement.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `telluric-gaia-3d-look.png`;
    a.click();
  };

  return (
    <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#161922] shadow-2xl">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#1B1F2A] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#00F2FE]" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-200">
            Interactive 360° WebGL 3D Renderer
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setHeatmap((v) => !v)}
            data-testid="3d-heatmap-btn"
            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
              heatmap
                ? "border-amber-400 bg-amber-500/20 text-amber-300"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Flame className="h-3 w-3" /> Fit Map
          </button>
          <button
            onClick={() => setLighting((l) => (l === "studio" ? "daylight" : l === "daylight" ? "runway" : "studio"))}
            data-testid="3d-lighting-btn"
            className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold capitalize text-slate-300 hover:bg-white/10"
          >
            <Sun className="h-3 w-3" /> {lighting}
          </button>
          <button
            onClick={handleSnapshot}
            title="Save 3D Snapshot PNG"
            data-testid="3d-snapshot-btn"
            className="flex items-center gap-1 rounded-full border border-[#A8C7FA]/40 bg-[#A8C7FA]/15 px-2.5 py-1 text-[10px] font-semibold text-[#A8C7FA] hover:bg-[#A8C7FA]/25"
          >
            <Camera className="h-3 w-3" /> Snapshot
          </button>
        </div>
      </div>

      {/* Live 3D WebGL Viewport */}
      <div
        ref={mountRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative h-[490px] w-full cursor-grab select-none active:cursor-grabbing sm:h-[560px]"
        data-testid="three-d-viewport"
      />

      {/* Camera Orbit Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#1B1F2A] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["Front", 0],
            ["3/4", 0.55],
            ["Side", Math.PI / 2],
            ["Back", Math.PI],
          ].map(([label, yaw]) => (
            <button
              key={label}
              onClick={() => setViewAngle(yaw)}
              data-testid={`3d-cam-${label.toLowerCase().replace("/", "")}`}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[10px] uppercase text-slate-200 transition hover:border-[#A8C7FA] hover:text-[#A8C7FA]"
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => setViewAngle(0.15, 0.1, 1.85)}
            title="Zoom to upper garment"
            className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[10px] uppercase text-slate-200 hover:border-[#A8C7FA]"
          >
            <Maximize2 className="h-3 w-3" /> Zoom
          </button>
        </div>

        <button
          onClick={() => setAutoSpin((s) => !s)}
          data-testid="3d-autospin-btn"
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
            autoSpin
              ? "bg-[#A8C7FA] text-[#0F172A]"
              : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
          }`}
        >
          <RotateCw className={`h-3 w-3 ${autoSpin ? "animate-spin" : ""}`} />
          Auto-Spin
        </button>
      </div>

      {/* Heatmap Legend */}
      {heatmap && (
        <div className="flex items-center justify-center gap-4 border-t border-white/10 bg-[#12151E] py-2 font-mono text-[10px] text-slate-300">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Snug / Tension</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Ideal Tailored Ease</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Relaxed / Oversized</span>
        </div>
      )}
    </div>
  );
};
