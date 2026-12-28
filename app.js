/* LumaLens — 纯静态图片查看与调参工作台 */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const app = $('#app');
  const viewport = $('#viewport');
  const imageEl = $('#image');
  const galleryEl = $('#gallery');
  const fileInput = $('#fileInput');
  const toastEl = $('#toast');
  const hudEl = $('#hud');

  const DEFAULT_FILTERS = {
    brightness: 100, contrast: 100, saturate: 100, hue: 0,
    sepia: 0, grayscale: 0, blur: 0, invert: 0, opacity: 100
  };

  const FILTER_DEFS = [
    { key: 'brightness', label: '亮度', min: 0, max: 200, step: 1, unit: '%' },
    { key: 'contrast',   label: '对比度', min: 0, max: 200, step: 1, unit: '%' },
    { key: 'saturate',   label: '饱和度', min: 0, max: 200, step: 1, unit: '%' },
    { key: 'hue',        label: '色相', min: -180, max: 180, step: 1, unit: '°', css: 'hue-rotate' },
    { key: 'sepia',      label: '怀旧', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'grayscale',  label: '灰度', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'blur',       label: '模糊', min: 0, max: 20, step: 0.5, unit: 'px' },
    { key: 'invert',     label: '反相', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'opacity',    label: '不透明度', min: 10, max: 100, step: 1, unit: '%' }
  ];

  const PRESETS = [
    { name: '原图', color: '#8fa0c0', values: {} },
    { name: '黑白', color: '#d8dde8', values: { grayscale: 100, contrast: 115 } },
    { name: '复古', color: '#d8a56a', values: { sepia: 55, contrast: 110, saturate: 85, brightness: 102 } },
    { name: '暖阳', color: '#ff9d6b', values: { brightness: 108, contrast: 105, saturate: 125, sepia: 18 } },
    { name: '冷调', color: '#6aa7ff', values: { hue: -18, saturate: 115, brightness: 102, contrast: 108 } },
    { name: '高对比', color: '#ff6a8a', values: { contrast: 155, saturate: 130, brightness: 98 } },
    { name: '柔焦', color: '#c7a8ff', values: { blur: 1.5, brightness: 106, contrast: 92, saturate: 110 } },
    { name: '负片', color: '#7fd8be', values: { invert: 100, hue: 180 } }
  ];

  const MIN_ZOOM = 0.05;
  const MAX_ZOOM = 8;
  const RAD = Math.PI / 180;

  let items = [];
  let currentIndex = -1;
  let toastTimer = null;
  let hudTimer = null;
  let wheelCommitTimer = null;
  let continuousSnapshot = null;
  let nextId = 1;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const cloneState = (s) => ({ ...s, filters: { ...s.filters } });
  const round = (v, n = 2) => Number(v.toFixed(n));

  function defaultState() {
    return { tx: 0, ty: 0, zoom: 1, rot: 0, flipX: 1, flipY: 1, fitted: false, filters: { ...DEFAULT_FILTERS } };
  }

  const curItem = () => items[currentIndex] || null;
  const curState = () => curItem()?.state || null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function showHud(text) {
    hudEl.textContent = text;
    hudEl.classList.add('show');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => hudEl.classList.remove('show'), 900);
  }

  function filterString(f) {
    return [
      `brightness(${f.brightness}%)`,
      `contrast(${f.contrast}%)`,
      `saturate(${f.saturate}%)`,
      `hue-rotate(${f.hue}deg)`,
      `sepia(${f.sepia}%)`,
      `grayscale(${f.grayscale}%)`,
      `blur(${f.blur}px)`,
      `invert(${f.invert}%)`,
      `opacity(${f.opacity}%)`
    ].join(' ');
  }

  function rotatedBox(w, h, deg) {
    const r = Math.abs(deg * RAD);
    const c = Math.cos(r), s = Math.sin(r);
    return { w: w * c + h * s, h: w * s + h * c };
  }

  function fitZoom(rot = 0, mode = 'fit') {
    if (!curItem() || !curItem().img.naturalWidth) return 1;
    const rect = viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return 1;
    const box = rotatedBox(curItem().img.naturalWidth, curItem().img.naturalHeight, rot);
    const pad = mode === 'fill' ? 0 : 64;
    const z = mode === 'fill'
      ? Math.max((rect.width - pad) / box.w, (rect.height - pad) / box.h)
      : Math.min((rect.width - pad) / box.w, (rect.height - pad) / box.h, 1);
    return clamp(z, MIN_ZOOM, MAX_ZOOM);
  }

  /* ---------- 历史记录 ---------- */
  function pushHistory(snapshot) {
    if (!curItem() || !snapshot) return;
    if (JSON.stringify(snapshot) !== JSON.stringify(curItem().state)) {
      curItem().undo.push(snapshot);
      if (curItem().undo.length > 60) curItem().undo.shift();
      curItem().redo.length = 0;
    }
  }

  function beginContinuous() {
    if (!continuousSnapshot && curItem()) continuousSnapshot = cloneState(curItem().state);
  }
  function endContinuous() {
    clearTimeout(wheelCommitTimer);
    if (continuousSnapshot) {
      pushHistory(continuousSnapshot);
      continuousSnapshot = null;
    }
  }
  function commit(fn) {
    if (!curItem()) return;
    endContinuous();
    const snap = cloneState(curItem().state);
    fn();
    pushHistory(snap);
    render();
  }
  function undo() {
    if (!curItem() || !curItem().undo.length) return showToast('没有可撤销的操作');
    curItem().redo.push(cloneState(curItem().state));
    curItem().state = curItem().undo.pop();
    render();
    showHud('撤销');
  }
  function redo() {
    if (!curItem() || !curItem().redo.length) return showToast('没有可重做的操作');
    curItem().undo.push(cloneState(curItem().state));
    curItem().state = curItem().redo.pop();
    render();
    showHud('重做');
  }

  /* ---------- 变换 ---------- */
  function setZoom(z, around = null) {
    const s = curState();
    const next = clamp(z, MIN_ZOOM, MAX_ZOOM);
    if (around && curItem().img.naturalWidth) {
      const rect = viewport.getBoundingClientRect();
      const cx = rect.width / 2 + s.tx;
      const cy = rect.height / 2 + s.ty;
      const ux = around.x - cx;
      const uy = around.y - cy;
      const r = s.rot * RAD;
      const cos = Math.cos(r), sin = Math.sin(r);
      // 逆旋转、逆缩放，得到光标指向的图片局部坐标
      const vx = ux * cos + uy * sin;
      const vy = -ux * sin + uy * cos;
      const dx = vx / (s.zoom * s.flipX);
      const dy = vy / (s.zoom * s.flipY);
      // 用新缩放重新投影，保持光标下的像素不动
      const nx = dx * next * s.flipX;
      const ny = dy * next * s.flipY;
      s.tx = around.x - rect.width / 2 - (nx * cos - ny * sin);
      s.ty = around.y - rect.height / 2 - (nx * sin + ny * cos);
    }
    s.zoom = next;
  }

  function setRotation(deg) {
    curState().rot = ((((deg + 180) % 360) + 360) % 360) - 180;
  }

  function doFit() {
    const s = curState();
    s.zoom = fitZoom(s.rot, 'fit');
    s.tx = 0;
    s.ty = 0;
    s.fitted = true;
  }

  function doActual() {
    const s = curState();
    s.zoom = 1;
    s.tx = 0;
    s.ty = 0;
    s.fitted = false;
  }

  function doFill() {
    const s = curState();
    s.zoom = fitZoom(s.rot, 'fill');
    s.tx = 0;
    s.ty = 0;
    s.fitted = false;
  }

  function resetFilters() { curState().filters = { ...DEFAULT_FILTERS }; }
  function resetTransform() {
    curState().tx = 0;
    curState().ty = 0;
    curState().flipX = 1;
    curState().flipY = 1;
    setRotation(0);
    doFit();
  }

  /* ---------- 渲染 UI ---------- */
  const sliderEls = {};
  function buildFilterControls() {
    const host = $('#filterControls');
    FILTER_DEFS.forEach((def) => {
      const wrap = document.createElement('div');
      wrap.className = 'control';
      wrap.innerHTML = `
        <div class="control-label">
          <label for="f_${def.key}" title="双击重置此项">${def.label}</label>
          <output id="o_${def.key}"></output>
        </div>
        <input type="range" id="f_${def.key}" min="${def.min}" max="${def.max}" step="${def.step}" value="${DEFAULT_FILTERS[def.key]}">`;
      host.appendChild(wrap);
      const input = wrap.querySelector('input');
      sliderEls[def.key] = input;

      input.addEventListener('pointerdown', beginContinuous);
      input.addEventListener('keydown', beginContinuous);
      input.addEventListener('input', () => {
        if (!curItem()) return;
        curState().filters[def.key] = Number(input.value);
        render();
      });
      input.addEventListener('change', () => {
        beginContinuous();
        endContinuous();
      });
      wrap.querySelector('label').addEventListener('dblclick', () => {
        commit(() => { curState().filters[def.key] = DEFAULT_FILTERS[def.key]; });
      });
    });
  }

  function buildPresets() {
    const grid = $('#presetGrid');
    PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.dataset.preset = preset.name;
      btn.innerHTML = `<span class="preset-dot" style="background:${preset.color}"></span>${preset.name}`;
      btn.addEventListener('click', () => {
        commit(() => {
          curState().filters = { ...DEFAULT_FILTERS, ...preset.values };
        });
        showHud(`预设：${preset.name}`);
      });
      grid.appendChild(btn);
    });
  }

  function setSliderUI(input, value, min, max) {
    input.value = value;
    input.style.setProperty('--pct', `${((value - min) / (max - min)) * 100}%`);
  }

  function render() {
    if (!curItem()) return;
    const s = curState();
    const pct = Math.round(s.zoom * 100);
    const rot = Math.round(s.rot);

    imageEl.style.setProperty('--tx', `${s.tx}px`);
    imageEl.style.setProperty('--ty', `${s.ty}px`);
    imageEl.style.setProperty('--rot', `${s.rot}deg`);
    imageEl.style.setProperty('--sx', s.zoom * s.flipX);
    imageEl.style.setProperty('--sy', s.zoom * s.flipY);
    imageEl.style.filter = filterString(s.filters);

    setSliderUI($('#zoomRange'), clamp(pct, 5, 800), 5, 800);
    $('#zoomOut').textContent = `${pct}%`;
    setSliderUI($('#rotRange'), rot, -180, 180);
    $('#rotOut').textContent = `${rot}°`;

    FILTER_DEFS.forEach((def) => {
      const v = s.filters[def.key];
      setSliderUI(sliderEls[def.key], v, def.min, def.max);
      $(`#o_${def.key}`).textContent = `${v}${def.unit}`;
    });

    $$('[data-act="flipH"]').forEach((b) => b.classList.toggle('on', s.flipX < 0));
    $$('[data-act="flipV"]').forEach((b) => b.classList.toggle('on', s.flipY < 0));

    const fKey = JSON.stringify(s.filters);
    $$('.preset-btn').forEach((btn) => {
      const p = PRESETS.find((x) => x.name === btn.dataset.preset);
      btn.classList.toggle('on', JSON.stringify({ ...DEFAULT_FILTERS, ...p.values }) === fKey);
    });

    $('#fzValue').textContent = `${pct}%`;
    $('#stZoom').textContent = `${pct}%`;
    $('#stRotate').textContent = `${rot}°`;
    $('#stCount').textContent = `${currentIndex + 1} / ${items.length}`;
    $('#fileName').textContent = curItem().name;
    const detail = `${curItem().img.naturalWidth} × ${curItem().img.naturalHeight}`;
    $('#fileDetail').textContent = curItem().size ? `${detail} · ${formatSize(curItem().size)}` : detail;
    $('#stSize').textContent = detail;
  }

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(2)} MB`;
  }

  /* ---------- 图片载入与画廊 ---------- */
  function makeItem(img, name, src, size = 0, revoke = false) {
    return { id: nextId++, img, name, src, size, revoke, state: defaultState(), undo: [], redo: [] };
  }

  function addImage(img, name, src, size = 0, revoke = false, select = true) {
    const it = makeItem(img, name, src, size, revoke);
    items.push(it);
    renderGallery();
    if (select) selectItem(items.length - 1, true);
    return it;
  }

  function selectItem(index, fit = false) {
    if (index < 0 || index >= items.length) return;
    currentIndex = index;
    const it = curItem();
    imageEl.src = it.src;
    imageEl.alt = it.name;
    if (fit || !it.state.fitted) {
      doFit();
      it.state.fitted = true;
    }
    render();
    renderGallery();
    const activeThumb = galleryEl.children[index];
    if (activeThumb) activeThumb.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  function removeCurrent() {
    if (!curItem() || items.length <= 1) return showToast('至少保留一张图片');
    const it = items.splice(currentIndex, 1)[0];
    if (it.revoke) URL.revokeObjectURL(it.src);
    currentIndex = Math.min(currentIndex, items.length - 1);
    selectItem(currentIndex, true);
  }

  function renderGallery() {
    galleryEl.innerHTML = '';
    items.forEach((it, idx) => {
      const btn = document.createElement('button');
      btn.className = 'thumb' + (idx === currentIndex ? ' active' : '');
      btn.title = it.name;
      const thumbImg = document.createElement('img');
      thumbImg.src = it.src;
      thumbImg.alt = it.name;
      btn.appendChild(thumbImg);
      const del = document.createElement('span');
      del.className = 'thumb-del';
      del.textContent = '×';
      del.title = '移除';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (idx === currentIndex) return removeCurrent();
        const removed = items.splice(idx, 1)[0];
        if (removed.revoke) URL.revokeObjectURL(removed.src);
        if (idx < currentIndex) currentIndex--;
        renderGallery();
        render();
      });
      btn.appendChild(del);
      btn.addEventListener('click', () => selectItem(idx));
      galleryEl.appendChild(btn);
    });
  }

  function loadFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const it = addImage(img, file.name || '剪贴板图片', url, file.size, true, true);
        resolve(it);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(file.name)); };
      img.src = url;
    });
  }

  async function loadFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(f.name));
    if (!files.length) return showToast('未检测到受支持的图片文件');
    let ok = 0;
    for (const f of files) {
      try { await loadFile(f); ok++; } catch (_) { /* 忽略损坏文件 */ }
    }
    if (ok) showToast(`已载入 ${ok} 张图片`);
    else showToast('图片解析失败');
  }

  function loadUrl(url, replace = false) {
    const attempt = (crossOrigin) => new Promise((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('load failed'));
      img.src = url;
    });
    attempt(true)
      .catch(() => attempt(false))
      .then((img) => {
        if (replace) {
          items.forEach((it) => { if (it.revoke) URL.revokeObjectURL(it.src); });
          items = [];
          currentIndex = -1;
        }
        const name = decodeURIComponent(url.split('/').pop().split('?')[0]) || '远程图片';
        addImage(img, name, url, 0, false, true);
        showToast('已从链接载入图片');
      })
      .catch(() => showToast('无法载入该链接，请检查地址或跨域设置'));
  }

  /* ---------- 导出 ---------- */
  function exportPNG() {
    if (!curItem()) return;
    const img = curItem().img;
    const s = curState();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return showToast('图片尚未就绪');
    const box = rotatedBox(w, h, s.rot);
    const scale = clamp(s.zoom, 0.1, 4);
    let cw = Math.round(box.w * scale), ch = Math.round(box.h * scale);
    const maxSide = 8192;
    const down = Math.min(1, maxSide / Math.max(cw, ch));
    cw = Math.max(1, Math.round(cw * down));
    ch = Math.max(1, Math.round(ch * down));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    try {
      if ('filter' in ctx) ctx.filter = filterString(s.filters);
      ctx.translate(cw / 2, ch / 2);
      ctx.rotate(s.rot * RAD);
      ctx.scale(s.flipX * scale * down, s.flipY * scale * down);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      const dataUrl = canvas.toDataURL('image/png');
      const base = curItem().name.replace(/\.[^.]+$/, '') || 'image';
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${base}-lumalens.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('已导出 PNG 图片');
    } catch (err) {
      showToast('导出失败：图片跨域受限，请下载原图或使用本地文件');
    }
  }

  /* ---------- 交互：滚轮 / 拖拽 / 捏合 ---------- */
  const pointers = new Map();
  let panLast = null;
  let pinchLast = null;

  viewport.addEventListener('wheel', (e) => {
    if (!curItem()) return;
    e.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * rect.height : e.deltaY;
    const factor = Math.exp(-clamp(delta, -240, 240) * 0.0018);
    beginContinuous();
    setZoom(curState().zoom * factor, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    render();
    showHud(`${Math.round(curState().zoom * 100)}%`);
    clearTimeout(wheelCommitTimer);
    wheelCommitTimer = setTimeout(endContinuous, 260);
  }, { passive: false });

  function midPoint() {
    const pts = Array.from(pointers.values());
    const rect = viewport.getBoundingClientRect();
    return {
      x: (pts[0].x + pts[1].x) / 2 - rect.left,
      y: (pts[0].y + pts[1].y) / 2 - rect.top,
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
    };
  }

  viewport.addEventListener('pointerdown', (e) => {
    if (!curItem() || e.target.closest('.floating-zoom')) return;
    viewport.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    beginContinuous();
    imageEl.classList.add('dragging');
    if (pointers.size === 2) {
      pinchLast = midPoint();
      panLast = null;
    } else if (pointers.size === 1) {
      panLast = { x: e.clientX, y: e.clientY };
    }
  });

  viewport.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !curItem()) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const cur = midPoint();
      if (pinchLast && pinchLast.dist > 0) {
        setZoom(curState().zoom * (cur.dist / pinchLast.dist), { x: cur.x, y: cur.y });
        curState().tx += cur.x - pinchLast.x;
        curState().ty += cur.y - pinchLast.y;
        render();
        showHud(`${Math.round(curState().zoom * 100)}%`);
      }
      pinchLast = cur;
    } else if (panLast) {
      curState().tx += e.clientX - panLast.x;
      curState().ty += e.clientY - panLast.y;
      panLast = { x: e.clientX, y: e.clientY };
      render();
    }
  });

  function releasePointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchLast = null;
    if (pointers.size === 1) {
      const p = Array.from(pointers.values())[0];
      panLast = { x: p.x, y: p.y };
    } else if (pointers.size === 0) {
      panLast = null;
      imageEl.classList.remove('dragging');
      endContinuous();
    }
  }
  viewport.addEventListener('pointerup', releasePointer);
  viewport.addEventListener('pointercancel', releasePointer);

  viewport.addEventListener('dblclick', (e) => {
    if (!curItem() || e.target.closest('.floating-zoom')) return;
    commit(() => {
      const fit = fitZoom(curState().rot, 'fit');
      if (Math.abs(curState().zoom - fit) < 0.02) doActual();
      else doFit();
    });
  });

  /* ---------- 拖放与粘贴 ---------- */
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepth++;
    $('#dropOverlay').classList.add('show');
  });
  window.addEventListener('dragover', (e) => { if (dragDepth) e.preventDefault(); });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $('#dropOverlay').classList.remove('show');
  });
  window.addEventListener('drop', (e) => {
    if (!dragDepth) return;
    e.preventDefault();
    dragDepth = 0;
    $('#dropOverlay').classList.remove('show');
    loadFiles(e.dataTransfer.files);
  });

  window.addEventListener('paste', (e) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((i) => i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter(Boolean);
    if (files.length) {
      e.preventDefault();
      loadFiles(files);
    }
  });

  /* ---------- 按钮与控件 ---------- */
  function updateRangeFill(input) {
    const min = Number(input.min), max = Number(input.max);
    input.style.setProperty('--pct', `${((Number(input.value) - min) / (max - min)) * 100}%`);
  }

  $('#zoomRange').addEventListener('pointerdown', beginContinuous);
  $('#zoomRange').addEventListener('keydown', beginContinuous);
  $('#zoomRange').addEventListener('input', (e) => {
    if (!curItem()) return;
    curState().zoom = clamp(Number(e.target.value) / 100, MIN_ZOOM, MAX_ZOOM);
    curState().fitted = false;
    render();
  });
  $('#zoomRange').addEventListener('change', () => { beginContinuous(); endContinuous(); });

  $('#rotRange').addEventListener('pointerdown', beginContinuous);
  $('#rotRange').addEventListener('keydown', beginContinuous);
  $('#rotRange').addEventListener('input', (e) => {
    if (!curItem()) return;
    curState().rot = Number(e.target.value);
    render();
  });
  $('#rotRange').addEventListener('change', () => { beginContinuous(); endContinuous(); });

  $$('[data-act]').forEach((btn) => btn.addEventListener('click', () => {
    if (!curItem()) return;
    const act = btn.dataset.act;
    commit(() => {
      switch (act) {
        case 'zoomIn': setZoom(curState().zoom * 1.25); showHud(`${Math.round(curState().zoom * 100)}%`); break;
        case 'zoomOut': setZoom(curState().zoom / 1.25); showHud(`${Math.round(curState().zoom * 100)}%`); break;
        case 'fit': doFit(); break;
        case 'actual': doActual(); break;
        case 'fill': doFill(); break;
        case 'rotCW': setRotation(curState().rot + 90); showHud(`${Math.round(curState().rot)}°`); break;
        case 'rotCCW': setRotation(curState().rot - 90); showHud(`${Math.round(curState().rot)}°`); break;
        case 'rot0': setRotation(0); break;
        case 'flipH': curState().flipX *= -1; break;
        case 'flipV': curState().flipY *= -1; break;
      }
    });
  }));

  $('#fzIn').addEventListener('click', () => $('[data-act="zoomIn"]').click());
  $('#fzOut').addEventListener('click', () => $('[data-act="zoomOut"]').click());
  $('#fzFit').addEventListener('click', () => $('[data-act="fit"]').click());
  $('#fzActual').addEventListener('click', () => $('[data-act="actual"]').click());
  $('#fzValue').addEventListener('click', () => $('[data-act="fit"]').click());

  $$('[data-reset]').forEach((btn) => btn.addEventListener('click', () => {
    if (!curItem()) return;
    commit(() => {
      if (btn.dataset.reset === 'filters') resetFilters();
      if (btn.dataset.reset === 'transform') resetTransform();
    });
    showToast('已重置');
  }));

  $('#btnResetAll').addEventListener('click', () => {
    if (!curItem()) return;
    commit(() => { resetTransform(); resetFilters(); });
    showToast('已重置全部参数');
  });

  $('#btnOpen').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { loadFiles(fileInput.files); fileInput.value = ''; });

  $('#btnExport').addEventListener('click', exportPNG);
  $('#btnFullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => showToast('全屏不可用'));
    else document.exitFullscreen?.();
  });
  document.addEventListener('fullscreenchange', () => {
    $('#btnFullscreen').classList.toggle('active', !!document.fullscreenElement);
    setTimeout(() => { if (curItem()) { doFit(); render(); } }, 120);
  });

  $('#btnTogglePanel').addEventListener('click', () => {
    app.classList.toggle('panel-hidden');
    $('#btnTogglePanel').classList.toggle('active', !app.classList.contains('panel-hidden'));
  });
  $('#btnTogglePanel').classList.add('active');

  $('#btnHelp').addEventListener('click', () => openModal('helpModal'));
  $('#btnUrl').addEventListener('click', () => { $('#urlInput').value = ''; openModal('urlModal'); $('#urlInput').focus(); });
  $('#btnLoadUrl').addEventListener('click', () => {
    const url = $('#urlInput').value.trim();
    if (!/^https?:\/\//i.test(url)) return showToast('请输入有效的 http(s) 图片地址');
    loadUrl(url);
    closeModal('urlModal');
  });
  $('#urlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnLoadUrl').click(); });

  function openModal(id) { $(`#${id}`).hidden = false; }
  function closeModal(id) { $(`#${id}`).hidden = true; }
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $$('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));

  $('#chkChecker').addEventListener('change', (e) => viewport.classList.toggle('checker', e.target.checked));
  $('#chkGrid').addEventListener('change', (e) => viewport.classList.toggle('no-grid', !e.target.checked));

  $('#galleryPrev').addEventListener('click', () => selectItem((currentIndex - 1 + items.length) % items.length));
  $('#galleryNext').addEventListener('click', () => selectItem((currentIndex + 1) % items.length));

  /* ---------- 快捷键 ---------- */
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $$('.modal').forEach((m) => { m.hidden = true; });
      return;
    }
    if (!$('#urlModal').hidden || !$('#helpModal').hidden) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();

    if (mod && k === 'o') { e.preventDefault(); fileInput.click(); return; }
    if (mod && k === 's') { e.preventDefault(); exportPNG(); return; }
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod) return;
    if (k === 'm') { e.preventDefault(); cycleTheme(); return; }
    if (!curItem()) return;

    switch (e.key) {
      case '+': case '=': commit(() => setZoom(curState().zoom * 1.25)); break;
      case '-': case '_': commit(() => setZoom(curState().zoom / 1.25)); break;
      case '0': commit(doFit); break;
      case '1': commit(doActual); break;
      case 'q': commit(() => setRotation(curState().rot - 90)); break;
      case 'e': commit(() => setRotation(curState().rot + 90)); break;
      case '[': commit(() => setRotation(curState().rot - 15)); break;
      case ']': commit(() => setRotation(curState().rot + 15)); break;
      case 'h': commit(() => { curState().flipX *= -1; }); break;
      case 'v': commit(() => { curState().flipY *= -1; }); break;
      case 'ArrowLeft': selectItem((currentIndex - 1 + items.length) % items.length); break;
      case 'ArrowRight': selectItem((currentIndex + 1) % items.length); break;
      case 'Delete': removeCurrent(); break;
      case 'f': $('#btnFullscreen').click(); break;
      case 't': $('#btnTogglePanel').click(); break;
      case '?': openModal('helpModal'); break;
      case 'R': commit(() => { resetTransform(); resetFilters(); }); showToast('已重置全部参数'); break;
      default: return;
    }
    e.preventDefault();
  });

  /* ---------- 窗口尺寸变化 ---------- */
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (curItem() && curState().fitted) { doFit(); render(); }
    }, 120);
  });

  /* ---------- 主题（默认跟随系统） ---------- */
  const THEME_KEY = 'lumalens-theme-mode';
  const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
  let themeMode = document.documentElement.dataset.themeMode || 'auto';

  function applyTheme() {
    const effective = themeMode === 'auto' ? (themeMedia.matches ? 'dark' : 'light') : themeMode;
    document.documentElement.dataset.theme = effective;
    document.documentElement.dataset.themeMode = themeMode;
    const label = { auto: '跟随系统', light: '浅色', dark: '深色' }[themeMode];
    $('#btnTheme').title = `主题：${label}（当前${effective === 'dark' ? '深色' : '浅色'}）`;
  }

  function cycleTheme() {
    themeMode = themeMode === 'auto' ? 'light' : themeMode === 'light' ? 'dark' : 'auto';
    try { localStorage.setItem(THEME_KEY, themeMode); } catch (_) {}
    applyTheme();
    showToast(`主题：${{ auto: '跟随系统', light: '浅色', dark: '深色' }[themeMode]}`);
  }

  function initTheme() {
    $('#btnTheme').addEventListener('click', cycleTheme);
    const onSystemChange = () => { if (themeMode === 'auto') applyTheme(); };
    if (themeMedia.addEventListener) themeMedia.addEventListener('change', onSystemChange);
    else if (themeMedia.addListener) themeMedia.addListener(onSystemChange);
    applyTheme();
  }

  /* ---------- Pick 插件：自动跟随 GitHub Latest Release ---------- */
  const PICK_REPO = 'TopSea/Pick';
  const PICK_CACHE_KEY = 'lumalens-pick-latest';
  const PICK_REFRESH_GAP = 60 * 1000;
  let pickLastFetch = 0;
  let pickFetching = false;

  function applyPickRelease(tag, assets) {
    if (!tag || typeof tag !== 'string') return;
    const zip = Array.isArray(assets) && assets.find((a) => /\.zip$/i.test(a.name || ''));
    const url = zip && zip.browser_download_url
      ? zip.browser_download_url
      : `https://github.com/${PICK_REPO}/archive/refs/tags/${encodeURIComponent(tag)}.zip`;
    const filename = zip ? zip.name : `Pick-${tag}.zip`;
    const ver = $('#pluginVer');
    if (ver) ver.textContent = tag;
    const barBtn = $('#btnPlugin');
    if (barBtn) {
      barBtn.href = url;
      barBtn.download = filename;
      barBtn.title = `直接下载 Pick 插件最新版 ${tag} ZIP`;
    }
    const cardBtn = $('#pluginDownload');
    if (cardBtn) { cardBtn.href = url; cardBtn.download = filename; }
    const icon = $('#pluginIcon');
    if (icon) {
      const iconUrl = `https://raw.githubusercontent.com/${PICK_REPO}/${encodeURIComponent(tag)}/icons/icon128.png`;
      const probe = new Image();
      probe.onload = () => { icon.src = iconUrl; };
      probe.src = iconUrl;
    }
  }

  function fetchPickLatest() {
    if (pickFetching) return;
    pickFetching = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller && controller.abort(), 6000);
    fetch(`https://api.github.com/repos/${PICK_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-cache',
      signal: controller ? controller.signal : undefined
    })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((data) => {
        const tag = data && data.tag_name;
        const assets = data && data.assets;
        if (!tag) return;
        applyPickRelease(tag, assets);
        try { localStorage.setItem(PICK_CACHE_KEY, JSON.stringify({ tag, assets, ts: Date.now() })); } catch (_) {}
      })
      .catch(() => {}) // 网络受限时保留缓存 / 静态兜底版本
      .finally(() => {
        clearTimeout(timer);
        pickLastFetch = Date.now();
        pickFetching = false;
      });
  }

  function initPickRelease() {
    // 缓存仅用于即时显示，随后始终尝试拉取真正的 Latest Release
    try {
      const cached = JSON.parse(localStorage.getItem(PICK_CACHE_KEY) || 'null');
      if (cached && cached.tag) applyPickRelease(cached.tag, cached.assets);
    } catch (_) {}
    fetchPickLatest();
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - pickLastFetch > PICK_REFRESH_GAP) fetchPickLatest();
    };
    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
  }

  /* ---------- 初始化 ---------- */
  function init() {
    window.__lumalensReady = true;
    const loadErr = document.getElementById('loadError');
    if (loadErr) loadErr.hidden = true;
    initTheme();
    initPickRelease();
    buildFilterControls();
    buildPresets();
    $$('input[type="range"]').forEach(updateRangeFill);
    if (window.innerWidth <= 700) {
      app.classList.add('panel-hidden');
      $('#btnTogglePanel').classList.remove('active');
    }

    $$('.btn-plugin, .plugin-download').forEach((a) => {
      a.addEventListener('click', () => showToast('正在下载 Pick 插件 ZIP'));
    });

    const sample = new Image();
    sample.onload = () => {
      addImage(sample, 'sample.svg', 'assets/sample.svg', 0, false, true);
      const params = new URLSearchParams(location.search);
      const remote = params.get('img');
      if (remote && /^https?:\/\//i.test(remote)) loadUrl(remote, true);
    };
    sample.onerror = () => showToast('示例图片载入失败，请拖入本地图片');
    sample.src = 'assets/sample.svg?v=20261228b';
  }

  init();
})();
