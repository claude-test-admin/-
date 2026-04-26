/* =========================================================
   Liquid Glass — Refraction Engine
   Inspired by kube.io / winaviation/liquid-glass-demo
   ---
   要素サイズに応じた屈折ベクトル場(displacement map)を Canvas で
   動的に生成し、SVG <feDisplacementMap> で背景を歪ませる
   ========================================================= */

(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let _idCounter = 0;
  const _mapCache = new Map();

  /* ----- SVG <defs> コンテナを準備 ----- */
  function getDefs() {
    let svg = document.getElementById('lg-svg-root');
    if (svg) return svg.querySelector('defs');
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = 'lg-svg-root';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText =
      'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    const defs = document.createElementNS(SVG_NS, 'defs');
    svg.appendChild(defs);
    document.body.appendChild(svg);
    return defs;
  }

  /* ----- 値を 0–255 にクランプ ----- */
  function clamp255(v) {
    return Math.max(0, Math.min(255, Math.round(v)));
  }

  /* ===========================================================
     Displacement Map 生成
     ベゼル(縁の丸み)を持つ凸レンズの屈折を Snell の法則で計算
     R/G チャンネルに X/Y 方向の変位を 128 中心で格納
     ----------------------------------------------------------- */
  function generateDisplacementMap(width, height, opts) {
    const {
      bezelWidth = 28,        // ベゼル幅(縁の屈折ゾーン)
      cornerRadius = 28,      // 角丸半径
      refractiveIndex = 1.5,  // ガラスの屈折率
      displaceFactor = 1.0,   // 全体的な変位の強さ
    } = opts;

    const cacheKey = `${width}x${height}_${bezelWidth}_${cornerRadius}_${refractiveIndex}_${displaceFactor}`;
    if (_mapCache.has(cacheKey)) return _mapCache.get(cacheKey);

    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(w, h);
    const data = imageData.data;

    const bw = Math.min(bezelWidth, Math.min(w, h) / 2 - 1);
    const r = Math.min(cornerRadius, Math.min(w, h) / 2);
    const eta = 1 / refractiveIndex;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;

        /* --- 角丸を考慮した最近接エッジまでの距離と外向き法線 --- */
        let edgeDist;
        let nx = 0, ny = 0;

        const inLeft = x < r;
        const inRight = x >= w - r;
        const inTop = y < r;
        const inBottom = y >= h - r;

        let cx = null, cy = null;
        if (inLeft && inTop)        { cx = r;       cy = r; }
        else if (inRight && inTop)  { cx = w - r;   cy = r; }
        else if (inLeft && inBottom){ cx = r;       cy = h - r; }
        else if (inRight && inBottom){ cx = w - r;  cy = h - r; }

        if (cx !== null) {
          /* 角丸領域 */
          const ddx = x - cx, ddy = y - cy;
          const dist = Math.sqrt(ddx * ddx + ddy * ddy);
          edgeDist = r - dist;
          if (dist > 0.0001) { nx = ddx / dist; ny = ddy / dist; }
        } else {
          /* 直線エッジ領域 */
          const dl = x, dr = w - 1 - x, dt = y, db = h - 1 - y;
          const m = Math.min(dl, dr, dt, db);
          edgeDist = m;
          if (m === dl)      { nx = -1; ny = 0; }
          else if (m === dr) { nx = 1;  ny = 0; }
          else if (m === dt) { nx = 0;  ny = -1; }
          else               { nx = 0;  ny = 1; }
        }

        /* dirX, dirY を [-1, 1] の正規化方向として扱う
           実際のピクセル変位量は SVG <feDisplacementMap> の scale で決まる */
        let dirX = 0, dirY = 0;

        if (edgeDist < 0) {
          /* 形状の外側(角丸の外):無変位 */
        } else if (edgeDist < bw) {
          /* ベゼルゾーン:屈折を計算
             t: 0=外縁, 1=内側(平面部) */
          const t = edgeDist / bw;
          const u = 1 - t; // 1=外縁, 0=平面

          /* 凸レンズの四分円表面: y = sqrt(1 - u^2)
             表面接線と入射光のなす角(の sin) ≒ u */
          const sinI = Math.min(1, u);
          const sinT = eta * sinI;
          /* 屈折による進路の偏角 [rad] */
          const refractAngle = Math.asin(sinI) - Math.asin(sinT);
          /* 屈折強度を 0..1 に正規化(最大は asin(1) = π/2) */
          const norm = refractAngle / (Math.PI / 2);
          /* 外縁で最大、平面側で 0 になる滑らかなフェード */
          const strength = norm * Math.pow(u, 0.6) * displaceFactor * 1.6;

          /* 変位方向は内側(外向き法線の逆)
             値域は ±1 にクリップして 127 倍することで R/G チャンネル全域を活用 */
          dirX = Math.max(-1, Math.min(1, -nx * strength));
          dirY = Math.max(-1, Math.min(1, -ny * strength));
        }

        data[i]     = clamp255(128 + dirX * 127); // R = X 変位
        data[i + 1] = clamp255(128 + dirY * 127); // G = Y 変位
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }

    ctx.putImageData(imageData, 0, 0);
    const url = canvas.toDataURL('image/png');
    _mapCache.set(cacheKey, url);
    return url;
  }

  /* ===========================================================
     Specular Map 生成 — 縁に走る鏡面ハイライト
     ----------------------------------------------------------- */
  function generateSpecularMap(width, height, opts) {
    const { bezelWidth = 28, cornerRadius = 28 } = opts;
    const cacheKey = `spec_${width}x${height}_${bezelWidth}_${cornerRadius}`;
    if (_mapCache.has(cacheKey)) return _mapCache.get(cacheKey);

    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');

    const bw = Math.min(bezelWidth, Math.min(w, h) / 2 - 1);
    const r = Math.min(cornerRadius, Math.min(w, h) / 2);

    /* 黒で初期化 */
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    /* 上端〜左上の白いハイライト(光が右上から差し込む想定) */
    const grad = ctx.createLinearGradient(0, 0, w * 0.4, h * 0.6);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.15)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');

    /* 角丸矩形の縁だけ描画 */
    ctx.save();
    ctx.beginPath();
    roundedRectPath(ctx, 0, 0, w, h, r);
    ctx.clip();
    /* 外形を縁取りで描いて発光 */
    ctx.lineWidth = bw * 0.7;
    ctx.strokeStyle = grad;
    ctx.beginPath();
    roundedRectPath(ctx, bw / 2, bw / 2, w - bw, h - bw, Math.max(0, r - bw / 2));
    ctx.stroke();
    ctx.restore();

    const url = canvas.toDataURL('image/png');
    _mapCache.set(cacheKey, url);
    return url;
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }

  /* ===========================================================
     SVG フィルターを生成 / 更新
     ----------------------------------------------------------- */
  function buildOrUpdateFilter(id, mapUrl, specUrl, w, h, scale) {
    const defs = getDefs();
    let filter = document.getElementById(id);
    if (!filter) {
      filter = document.createElementNS(SVG_NS, 'filter');
      filter.id = id;
      filter.setAttribute('x', '0%');
      filter.setAttribute('y', '0%');
      filter.setAttribute('width', '100%');
      filter.setAttribute('height', '100%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');

      const feImage = document.createElementNS(SVG_NS, 'feImage');
      feImage.id = `${id}_dispImg`;
      feImage.setAttribute('x', '0'); feImage.setAttribute('y', '0');
      feImage.setAttribute('width', String(w));
      feImage.setAttribute('height', String(h));
      feImage.setAttribute('result', 'dispMap');
      feImage.setAttribute('preserveAspectRatio', 'none');
      filter.appendChild(feImage);

      const feDisp = document.createElementNS(SVG_NS, 'feDisplacementMap');
      feDisp.id = `${id}_disp`;
      feDisp.setAttribute('in', 'SourceGraphic');
      feDisp.setAttribute('in2', 'dispMap');
      feDisp.setAttribute('scale', String(scale));
      feDisp.setAttribute('xChannelSelector', 'R');
      feDisp.setAttribute('yChannelSelector', 'G');
      feDisp.setAttribute('result', 'displaced');
      filter.appendChild(feDisp);

      const feSat = document.createElementNS(SVG_NS, 'feColorMatrix');
      feSat.setAttribute('in', 'displaced');
      feSat.setAttribute('type', 'saturate');
      feSat.setAttribute('values', '1.4');
      feSat.setAttribute('result', 'saturated');
      filter.appendChild(feSat);

      const feSpec = document.createElementNS(SVG_NS, 'feImage');
      feSpec.id = `${id}_specImg`;
      feSpec.setAttribute('x', '0'); feSpec.setAttribute('y', '0');
      feSpec.setAttribute('width', String(w));
      feSpec.setAttribute('height', String(h));
      feSpec.setAttribute('result', 'specularLayer');
      feSpec.setAttribute('preserveAspectRatio', 'none');
      filter.appendChild(feSpec);

      const feFade = document.createElementNS(SVG_NS, 'feComponentTransfer');
      feFade.setAttribute('in', 'specularLayer');
      feFade.setAttribute('result', 'specularFaded');
      const feFunc = document.createElementNS(SVG_NS, 'feFuncA');
      feFunc.setAttribute('type', 'linear');
      feFunc.setAttribute('slope', '0.6');
      feFade.appendChild(feFunc);
      filter.appendChild(feFade);

      const feBlend = document.createElementNS(SVG_NS, 'feBlend');
      feBlend.setAttribute('in', 'specularFaded');
      feBlend.setAttribute('in2', 'saturated');
      feBlend.setAttribute('mode', 'screen');
      filter.appendChild(feBlend);

      defs.appendChild(filter);
    }

    /* 値を更新 */
    const dispImg = document.getElementById(`${id}_dispImg`);
    const specImg = document.getElementById(`${id}_specImg`);
    const feDisp = document.getElementById(`${id}_disp`);
    dispImg.setAttribute('width', String(w));
    dispImg.setAttribute('height', String(h));
    dispImg.setAttribute('href', mapUrl);
    dispImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', mapUrl);
    specImg.setAttribute('width', String(w));
    specImg.setAttribute('height', String(h));
    specImg.setAttribute('href', specUrl);
    specImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', specUrl);
    feDisp.setAttribute('scale', String(scale));
  }

  /* ===========================================================
     要素にリキッドグラスを適用
     ----------------------------------------------------------- */
  function applyTo(el, userOpts) {
    const opts = Object.assign({
      bezelRatio: 0.18,        // 短辺に対するベゼル幅の比率
      maxBezel: 36,
      minBezel: 14,
      refractiveIndex: 1.5,
      displaceScale: null,     // null なら自動計算
      blur: 2,
      saturate: 180,
      autoTransparent: true,   // 背景を半透明に上書き
    }, userOpts || {});

    const id = el.dataset.lgId || ('lg-filter-' + (++_idCounter));
    el.dataset.lgId = id;

    /* 背景を透明にしてバックドロップが透けるようにする */
    if (opts.autoTransparent) {
      el.style.background = 'rgba(255,255,255,0.04)';
    }

    let lastW = 0, lastH = 0;

    function update() {
      const rect = el.getBoundingClientRect();
      const w = Math.max(8, Math.round(rect.width));
      const h = Math.max(8, Math.round(rect.height));
      if (w === lastW && h === lastH) return;
      lastW = w; lastH = h;

      /* 角丸を CSS から取得 */
      const cs = getComputedStyle(el);
      const radius = parseFloat(cs.borderTopLeftRadius) || 24;

      const shortSide = Math.min(w, h);
      const bezel = Math.max(opts.minBezel, Math.min(opts.maxBezel, shortSide * opts.bezelRatio));
      /* 最大変位量(px)は bezel の 1.4 倍程度。強い屈折感を演出 */
      const scale = opts.displaceScale != null
        ? opts.displaceScale
        : Math.min(70, bezel * 1.4);

      const mapUrl = generateDisplacementMap(w, h, {
        bezelWidth: bezel,
        cornerRadius: radius,
        refractiveIndex: opts.refractiveIndex,
        displaceFactor: 1.0,
      });
      const specUrl = generateSpecularMap(w, h, {
        bezelWidth: bezel,
        cornerRadius: radius,
      });

      buildOrUpdateFilter(id, mapUrl, specUrl, w, h, scale);

      /* backdrop-filter に SVG フィルター + ぼかし + 彩度 を適用 */
      const bf = `url(#${id}) blur(${opts.blur}px) saturate(${opts.saturate}%)`;
      el.style.backdropFilter = bf;
      el.style.webkitBackdropFilter = bf;
    }

    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
    } else {
      window.addEventListener('resize', update);
    }
  }

  /* ===========================================================
     公開 API
     ----------------------------------------------------------- */
  window.LiquidGlass = {
    apply: applyTo,
    applyAll: function (selector, opts) {
      document.querySelectorAll(selector).forEach(el => applyTo(el, opts));
    }
  };

  /* ----- 自動適用 ----- */
  function autoInit() {
    /* カード類 */
    window.LiquidGlass.applyAll('.glass-card', {
      bezelRatio: 0.14, maxBezel: 36, blur: 1,
    });
    /* ナビゲーションバー */
    window.LiquidGlass.applyAll('.glass-nav', {
      bezelRatio: 0.45, minBezel: 12, maxBezel: 22, blur: 2, saturate: 200,
    });
    /* ピル型ボタン */
    window.LiquidGlass.applyAll('.glass-button-pill', {
      bezelRatio: 0.45, minBezel: 8, maxBezel: 18, blur: 2,
    });
    /* 角丸ボタン(プライマリは色付き背景なので除外) */
    document.querySelectorAll('.glass-button:not(.primary)').forEach(el => {
      applyTo(el, { bezelRatio: 0.3, minBezel: 10, maxBezel: 18, blur: 2 });
    });

    /* カスタムカーソル(球体ガラス) — 全面がベゼルで強い屈折 */
    const cursorEl = document.getElementById('cursor-glass');
    if (cursorEl && window.matchMedia('(hover: hover)').matches) {
      applyTo(cursorEl, {
        bezelRatio: 0.5,        // 短辺の半分 = 半径全域がベゼル
        minBezel: 18,
        maxBezel: 28,
        refractiveIndex: 1.55,
        displaceScale: 38,      // 強めの屈折
        blur: 0.5,
        saturate: 200,
        autoTransparent: false, // CSS の背景設定を優先
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit);
  } else {
    autoInit();
  }
})();
