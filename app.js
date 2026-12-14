(() => {
  'use strict';

  // Selezione del portfolio: solo le opere in PORTFOLIO_SELECTION (data.js); l'archivio completo vive nella galleria.
  // Gli id vengono rinumerati 1..N per contatori, lightbox e navigazione; l'originale resta in origId.
  const allWorks = Array.isArray(window.VISIONARY_WORKS) ? window.VISIONARY_WORKS : [];
  const selection = Array.isArray(window.PORTFOLIO_SELECTION) ? window.PORTFOLIO_SELECTION : null;
  const works = (selection ? allWorks.filter((w) => selection.includes(w.id)) : allWorks)
    .map((w, i) => ({ ...w, origId: w.id, id: i + 1 }));

  // Link alla galleria completa (visibile solo se l'URL è configurato in data.js)
  const galleryFullLink = document.getElementById('link-galleria-completa');
  if (galleryFullLink && window.PORTFOLIO_GALLERY_URL) {
    galleryFullLink.href = window.PORTFOLIO_GALLERY_URL;
    galleryFullLink.hidden = false;
  }
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReduced = reducedMotionQuery.matches;
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const smoothstep = (edge0, edge1, x) => {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const formatTitleCase = (upper) => {
    if (!upper) return '';
    const lower = String(upper).toLocaleLowerCase('it-IT');
    return lower.charAt(0).toLocaleUpperCase('it-IT') + lower.slice(1);
  };

  reducedMotionQuery.addEventListener('change', (e) => {
    prefersReduced = e.matches;
  });

  /* ==========================================================================
     1. 3D BUILDING ENGINE + PURE LEFT PALAZZO SILHOUETTE (4 FLOORS: 0..3)
     ========================================================================== */
  const floorScenes = [...document.querySelectorAll('.floor-scene')];
  const slabs = [...document.querySelectorAll('.solaio-slab')];
  const palStories = [...document.querySelectorAll('.pal-story')];
  const palHitBtns = [...document.querySelectorAll('.pal-hit-btn')];
  const mobileBtns = [...document.querySelectorAll('.mobile-floor-bar .shaft-btn')];
  const snapStops = [...document.querySelectorAll('.floor-snap-stop')];
  const cameraViewport = document.getElementById('camera-viewport');
  const MAX_FLOOR = 3;

  let targetCam = 0;
  let currentCam = 0;
  let camVelocity = 0;
  let animRaf = 0;
  let lastInterFloorScrollMs = 0;
  let isUserPointerScroll = false;
  let scrollSettleTimer = 0;
  let programmaticScrollUntilMs = 0;

  // Hooks notified whenever building floor camera moves
  let onFloorCameraUpdated = () => {};

  function getStableViewportHeight() {
    return cameraViewport?.clientHeight || window.innerHeight || 900;
  }

  function getFloorScrollPositions() {
    const vh = window.innerHeight || getStableViewportHeight();
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    if (snapStops.length === MAX_FLOOR + 1) {
      return snapStops.map((stop) => Math.min(maxScroll, stop.offsetTop));
    }
    return Array.from({ length: MAX_FLOOR + 1 }, (_, i) => Math.round((i / MAX_FLOOR) * maxScroll));
  }

  function computeTargetCam() {
    const stops = getFloorScrollPositions();
    const y = window.scrollY;
    if (y <= stops[0]) return 0;
    if (y >= stops[MAX_FLOOR]) return MAX_FLOOR;
    for (let i = 0; i < MAX_FLOOR; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (y <= b) {
        const span = Math.max(1, b - a);
        return i + (y - a) / span;
      }
    }
    return MAX_FLOOR;
  }

  function applyCameraTransform(cam) {
    const vh = getStableViewportHeight();
    const slabRatio = 0.28;
    const floorPitch = vh * (1 + slabRatio);
    const slabHeightPx = Math.round(vh * slabRatio);
    const nearestFloor = Math.max(0, Math.min(MAX_FLOOR, Math.round(cam)));

    for (const scene of floorScenes) {
      const f = Number(scene.getAttribute('data-floor')) || 0;
      const rel = f - cam;
      const absRel = Math.abs(rel);

      if (absRel > 1.18) {
        scene.style.visibility = 'hidden';
        scene.style.pointerEvents = 'none';
        continue;
      }

      scene.style.visibility = 'visible';
      scene.style.pointerEvents = f === nearestFloor ? 'auto' : 'none';

      const yPx = rel * floorPitch;
      const zPx = prefersReduced ? 0 : -Math.pow(absRel, 1.25) * 165;
      const rotX = prefersReduced ? 0 : rel * -7.5;
      const scale = prefersReduced ? 1 : Math.max(0.92, 1 - absRel * 0.065);
      const opacity = Math.max(0.16, 1 - Math.pow(absRel, 1.15) * 0.78);

      scene.style.opacity = opacity.toFixed(3);
      scene.style.transform = `translate3d(0, ${yPx.toFixed(1)}px, ${zPx.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) scale(${scale.toFixed(3)})`;

      const bw = scene.querySelector('.room-backwall');
      if (bw && !prefersReduced) {
        bw.style.transform = `translate3d(0, ${(rel * -72).toFixed(1)}px, -110px) scale(1.12)`;
      }
    }

    for (const slab of slabs) {
      const s = Number(slab.getAttribute('data-slab')) || 0;
      const relFloorAbove = s - cam;
      if (relFloorAbove < -1.25 || relFloorAbove > 0.3) {
        slab.style.visibility = 'hidden';
        continue;
      }
      slab.style.visibility = 'visible';
      slab.style.height = `${slabHeightPx}px`;
      const slabTopY = relFloorAbove * floorPitch + vh;
      const zSlab = prefersReduced ? 0 : 48;
      slab.style.transform = `translate3d(0, ${slabTopY.toFixed(1)}px, ${zSlab}px)`;
    }

    palStories.forEach((st, idx) => {
      st.classList.toggle('is-active', idx === nearestFloor);
    });

    palHitBtns.forEach((btn, idx) => {
      const active = idx === nearestFloor;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });

    mobileBtns.forEach((btn, idx) => {
      const active = idx === nearestFloor;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });

    onFloorCameraUpdated(cam);
  }

  function tickCamera() {
    targetCam = computeTargetCam();
    const diff = targetCam - currentCam;

    if (prefersReduced || Math.abs(diff) < 0.0008) {
      camVelocity = 0;
      currentCam = targetCam;
      applyCameraTransform(currentCam);
      animRaf = 0;
      return;
    }

    const followFactor = isCoarsePointer ? 0.24 : 0.14;
    const step = diff * followFactor;
    camVelocity = step;
    currentCam += step;
    applyCameraTransform(currentCam);
    animRaf = requestAnimationFrame(tickCamera);
  }

  function requestCameraUpdate() {
    targetCam = computeTargetCam();
    if (Math.abs(targetCam - 2) > 0.08 && performance.now() >= programmaticScrollUntilMs) {
      lastInterFloorScrollMs = performance.now();
    }
    if (!animRaf) {
      animRaf = requestAnimationFrame(tickCamera);
    }
  }

  function scrollToFloor(floorIndex, forceInstant = false) {
    const targetIdx = Math.max(0, Math.min(MAX_FLOOR, Number(floorIndex) || 0));
    const stops = getFloorScrollPositions();
    const top = stops[targetIdx];
    if (typeof top === 'number') {
      if (targetIdx === 2) lastInterFloorScrollMs = 0;
      programmaticScrollUntilMs = performance.now() + 900;
      window.scrollTo({
        top,
        behavior: prefersReduced || forceInstant ? 'auto' : 'smooth',
      });
    }
  }

  function settleFloorAlignmentIfStranded() {
    if (isUserPointerScroll || performance.now() < programmaticScrollUntilMs) return;
    const cam = computeTargetCam();
    const nearest = Math.round(cam);
    const dist = Math.abs(cam - nearest);
    // Avoid landing stranded over a concrete slab transition band (0.34..0.66)
    if (dist > 0.34 && dist < 0.66) {
      scrollToFloor(nearest);
    }
  }

  window.__syncBuildingCamera = () => {
    currentCam = computeTargetCam();
    camVelocity = 0;
    applyCameraTransform(currentCam);
  };

  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') isUserPointerScroll = true;
  }, { passive: true });
  window.addEventListener('pointerup', () => { isUserPointerScroll = false; }, { passive: true });
  window.addEventListener('pointercancel', () => { isUserPointerScroll = false; }, { passive: true });

  window.addEventListener('scroll', () => {
    requestCameraUpdate();
    if (!('onscrollend' in window)) {
      clearTimeout(scrollSettleTimer);
      scrollSettleTimer = window.setTimeout(settleFloorAlignmentIfStranded, 220);
    }
  }, { passive: true });

  if ('onscrollend' in window) {
    window.addEventListener('scrollend', settleFloorAlignmentIfStranded, { passive: true });
  }

  window.addEventListener('resize', () => {
    currentCam = computeTargetCam();
    applyCameraTransform(currentCam);
  });

  document.addEventListener('click', (e) => {
    const gotoBtn = e.target.closest('[data-goto-floor]');
    if (!gotoBtn) return;
    e.preventDefault();
    const targetFloor = Number(gotoBtn.getAttribute('data-goto-floor')) || 0;
    scrollToFloor(targetFloor);
    if (gotoBtn.classList.contains('skip-link') && targetFloor === 2) {
      miniCorridorPane?.focus({ preventScroll: true });
    }
  });

  /* ==========================================================================
     2. FLOOR 2 ("OPERE") — EMBEDDED MINIATURE "GALLERIA BUIA" (SELECTED WORKS)
        + INLINE SWITCHABLE DARK GALLERY GRID
     ========================================================================== */
  const miniShell = document.getElementById('mini-galleria-shell');
  const miniCorridorPane = document.getElementById('mini-corridor-pane');
  const miniMountsEl = document.getElementById('mini-corridor-mounts');
  const miniCanvas = document.getElementById('mini-corridor-canvas');
  const miniCtx = miniCanvas ? miniCanvas.getContext('2d') : null;

  const miniReadoutEl = document.getElementById('mini-plate-readout');
  const miniProgressRail = document.getElementById('mini-progress-rail');
  const miniProgressFill = document.getElementById('mini-progress-fill');
  const miniStepPrev = document.getElementById('mini-step-prev');
  const miniStepNext = document.getElementById('mini-step-next');
  const miniJumpPills = [...document.querySelectorAll('.mini-jump-pill[data-mini-chap]')];
  const carouselStatus = document.getElementById('carousel-status');

  const btnViewCorridor = document.getElementById('btn-view-corridor');
  const btnViewGrid = document.getElementById('btn-view-grid');
  const miniGridPane = document.getElementById('mini-grid-pane');
  const miniGridList = document.getElementById('mini-grid-list');
  const inlineFilterBtns = [...document.querySelectorAll('[data-inline-filter]')];
  const opereBottomHint = document.getElementById('opere-bottom-hint');

  const MINI_STEP_Z = 680;
  const miniStations = [];
  const MAX_MINI_Z = Math.max(0, (works.length - 1) * MINI_STEP_Z);

  if (miniProgressRail && works.length) {
    miniProgressRail.setAttribute('aria-valuemax', String(works.length));
    miniProgressRail.setAttribute('aria-label', `Avanzamento tra le ${works.length} opere`);
  }

  let miniViewMode = 'corridor'; // 'corridor' | 'grid'
  let miniTorchEnabled = true;
  let stageW = 960;
  let stageH = 480;
  let miniDpr = 1;

  let targetMiniZ = 0;
  let miniCameraZ = 0;
  let prevMiniCameraZ = 0;
  let nearestMiniIdx = 0;
  let lastMiniReadout = '';
  let lastMiniChapter = '';

  let miniPointerNormX = 0;
  let miniPointerNormY = 0;
  let miniSmoothPtrX = 0;
  let miniSmoothPtrY = 0;
  let lastClientX = window.innerWidth * 0.5;
  let lastClientY = window.innerHeight * 0.5;

  // Build frameless 3D perspective stations inside Miniature Galleria Buia
  if (miniMountsEl && works.length) {
    const frag = document.createDocumentFragment();

    works.forEach((work, idx) => {
      const isLandscape = work.orientation === 'landscape';
      const side = idx % 2 === 0 ? -1 : 1;
      const isHeroCached = idx === 0;
      const eager = idx < 5;
      const cleanTitle = formatTitleCase(work.title);
      const thumbPath = `photos/thumbs/${work.code}.webp`;
      const fullPath = `photos/full/${work.code}.webp`;

      const art = document.createElement('article');
      art.className = `mini-z-station${isLandscape ? ' is-landscape' : ''}`;
      art.dataset.workId = String(work.id);
      art.style.display = 'none';

      const initialSrc = isHeroCached ? fullPath : thumbPath;
      const imgAttrs = eager
        ? `src="${initialSrc}" decoding="async"`
        : `data-src="${thumbPath}" decoding="async"`;

      art.innerHTML = `
        <div class="mini-plate-assembly">
          <button
            type="button"
            class="mini-plate-btn"
            data-corridor-plate="${work.id}"
            data-station-idx="${idx}"
            aria-label="Apri opera ${String(work.id).padStart(2, '0')} di ${works.length}: ${cleanTitle}"
          >
            <div class="mini-plate-img-wrap">
              <img
                ${imgAttrs}
                alt="${cleanTitle}"
                data-full-src="${fullPath}"
                width="${work.tw}"
                height="${work.th}"
                draggable="false"
              >
              <div class="darkness-veil"></div>
            </div>
          </button>
          <p class="mini-plate-title">${cleanTitle}</p>
        </div>
      `;

      frag.appendChild(art);

      miniStations.push({
        idx,
        work,
        worldZ: idx * MINI_STEP_Z,
        side,
        chapter: work.chapter || 'cap1',
        el: art,
        btnEl: art.querySelector('.mini-plate-btn'),
        veilEl: art.querySelector('.darkness-veil'),
        titleEl: art.querySelector('.mini-plate-title'),
        imgEl: art.querySelector('img'),
        loaded: eager,
        hiResLoaded: isHeroCached,
        visible: false,
        isFront: false,
      });
    });

    miniMountsEl.appendChild(frag);
  }

  // Volumetric 3D Dust Motes inside Miniature Galleria Buia
  const MINI_DUST_DEPTH = 2400;
  const MINI_DUST_COUNT = 460;
  const miniDustMotes = Array.from({ length: MINI_DUST_COUNT }, (_, i) => {
    const tier = i % 26 === 0
      ? 'bokeh'
      : i % 8 === 0
        ? 'glint'
        : i % 3 === 0
          ? 'mid'
          : 'fine';

    const r = tier === 'bokeh'
      ? 2.8 + Math.random() * 2.4
      : tier === 'glint'
        ? 1.5 + Math.random() * 1.0
        : tier === 'mid'
          ? 1.0 + Math.random() * 0.75
          : 0.5 + Math.random() * 0.55;

    const baseAlpha = tier === 'bokeh'
      ? 0.16 + Math.random() * 0.08
      : tier === 'glint'
        ? 0.56 + Math.random() * 0.2
        : tier === 'mid'
          ? 0.42 + Math.random() * 0.16
          : 0.32 + Math.random() * 0.15;

    return {
      tier,
      x: (Math.random() - 0.5) * 1450,
      y: (Math.random() - 0.5) * 960,
      z: Math.random() * MINI_DUST_DEPTH,
      r,
      warm: i % 3 !== 1,
      baseAlpha,
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      speedX: 0.18 + Math.random() * 0.4,
      speedY: 0.14 + Math.random() * 0.3,
      settle: 0.06 + Math.random() * 0.18,
    };
  });

  function updateMiniMetrics() {
    if (!miniShell) return;
    const rect = miniShell.getBoundingClientRect();
    if (rect.width > 40 && rect.height > 40) {
      stageW = Math.round(rect.width);
      stageH = Math.round(rect.height);
    } else {
      stageW = Math.max(320, window.innerWidth - 160);
      stageH = Math.max(280, Math.round(window.innerHeight * 0.6));
    }

    const hudReserve = stageW < 640 ? 118 : 82;
    const plateH = Math.round(clamp((stageH - hudReserve) * 0.84, 148, 430));
    if (miniCorridorPane) {
      miniCorridorPane.style.setProperty('--mini-plate-h', `${plateH}px`);
    }

    if (miniCanvas && miniCtx) {
      miniDpr = Math.min(window.devicePixelRatio || 1, 2);
      miniCanvas.width = Math.round(stageW * miniDpr);
      miniCanvas.height = Math.round(stageH * miniDpr);
      miniCtx.setTransform(miniDpr, 0, 0, miniDpr, 0, 0);
    }
  }

  function renderMiniCorridorCanvas(timeSec, deltaZ) {
    if (!miniCtx) return;
    miniCtx.clearRect(0, 0, stageW, stageH);

    const focal = stageW < 640 ? 720 : 960;
    const vpX = stageW * 0.5;
    const vpY = stageH * 0.46;

    const torchX = vpX + miniSmoothPtrX * (stageW * 0.28);
    const torchY = vpY + miniSmoothPtrY * (stageH * 0.24);

    const ambGrad = miniCtx.createRadialGradient(
      stageW * 0.5,
      stageH * 0.18,
      0,
      stageW * 0.5,
      stageH * 0.46,
      Math.max(stageW, stageH) * 0.72
    );
    ambGrad.addColorStop(0, 'rgba(196, 181, 146, 0.036)');
    ambGrad.addColorStop(0.55, 'rgba(154, 152, 147, 0.014)');
    ambGrad.addColorStop(1, 'rgba(4, 4, 5, 0)');
    miniCtx.fillStyle = ambGrad;
    miniCtx.fillRect(0, 0, stageW, stageH);

    if (miniTorchEnabled) {
      const coneR = Math.max(stageW, stageH) * 0.56;
      const coneGrad = miniCtx.createRadialGradient(torchX, torchY, 0, torchX, torchY, coneR);
      coneGrad.addColorStop(0, 'rgba(239, 232, 216, 0.082)');
      coneGrad.addColorStop(0.38, 'rgba(196, 181, 146, 0.036)');
      coneGrad.addColorStop(0.76, 'rgba(154, 152, 147, 0.01)');
      coneGrad.addColorStop(1, 'rgba(4, 4, 5, 0)');
      miniCtx.fillStyle = coneGrad;
      miniCtx.fillRect(0, 0, stageW, stageH);
    }

    const speedStreak = clamp(Math.abs(deltaZ) * 0.045, 0, 2.2);
    const beamR = Math.max(stageW, stageH) * 0.44;
    const beamRSq = beamR * beamR;

    for (let i = 0; i < MINI_DUST_COUNT; i++) {
      const m = miniDustMotes[i];

      if (deltaZ !== 0) {
        m.z -= deltaZ * 0.95;
        while (m.z < 20) m.z += MINI_DUST_DEPTH;
        while (m.z >= MINI_DUST_DEPTH + 20) m.z -= MINI_DUST_DEPTH;
      }

      if (!prefersReduced) {
        m.x += Math.sin(timeSec * m.speedX + m.phaseX) * 0.25;
        m.y += Math.cos(timeSec * m.speedY + m.phaseY) * 0.18 + m.settle;
        if (m.y > 490) m.y = -490;
        if (m.x > 740) m.x = -740;
        if (m.x < -740) m.x = 740;
      }

      const s = focal / (focal + m.z);
      const sx = vpX + m.x * s;
      const sy = vpY + m.y * s;

      if (sx < -20 || sx > stageW + 20 || sy < -20 || sy > stageH + 20) continue;

      const depthFade = smoothstep(20, 160, m.z) * (1 - smoothstep(1750, MINI_DUST_DEPTH + 20, m.z));
      if (depthFade <= 0.01) continue;

      let lightBoost = 0.78;
      if (miniTorchEnabled) {
        const dx = sx - torchX;
        const dy = sy - torchY;
        const inBeam = Math.max(0, 1 - (dx * dx + dy * dy) / beamRSq);
        lightBoost = 0.62 + inBeam * 1.68;
      }

      const alpha = clamp(m.baseAlpha * depthFade * lightBoost, 0, 0.9);
      if (alpha <= 0.015) continue;

      const radius = Math.max(0.45, m.r * (0.44 + s * 1.04));
      const colorStr = m.warm
        ? `rgba(196, 181, 146, ${alpha.toFixed(3)})`
        : `rgba(239, 232, 216, ${alpha.toFixed(3)})`;

      if (m.tier === 'bokeh') {
        const g = miniCtx.createRadialGradient(sx, sy, 0, sx, sy, radius * 2.1);
        g.addColorStop(0, colorStr);
        g.addColorStop(0.45, m.warm
          ? `rgba(196, 181, 146, ${(alpha * 0.42).toFixed(3)})`
          : `rgba(239, 232, 216, ${(alpha * 0.42).toFixed(3)})`);
        g.addColorStop(1, 'rgba(4, 4, 5, 0)');
        miniCtx.fillStyle = g;
        miniCtx.beginPath();
        miniCtx.arc(sx, sy, radius * 2.1, 0, Math.PI * 2);
        miniCtx.fill();
        continue;
      }

      miniCtx.beginPath();
      if (speedStreak > 0.26 && !prefersReduced) {
        const dirX = sx - vpX;
        const dirY = sy - vpY;
        const len = Math.hypot(dirX, dirY) || 1;
        const tail = radius * (1 + speedStreak * s * 2.8);
        miniCtx.strokeStyle = colorStr;
        miniCtx.lineWidth = Math.max(0.7, radius * 1.25);
        miniCtx.moveTo(sx, sy);
        miniCtx.lineTo(sx - (dirX / len) * tail, sy - (dirY / len) * tail);
        miniCtx.stroke();
      } else {
        miniCtx.fillStyle = colorStr;
        miniCtx.arc(sx, sy, radius, 0, Math.PI * 2);
        miniCtx.fill();
      }
    }
  }

  function updateMiniStations3D() {
    if (!miniStations.length) return;

    const focal = 520;
    const torchScreenX = stageW * 0.5 + miniSmoothPtrX * (stageW * 0.28);
    const torchScreenY = stageH * 0.46 + miniSmoothPtrY * (stageH * 0.24);
    const torchRadiusSq = Math.pow(Math.max(stageW, stageH) * 0.38, 2);

    let closestDist = Infinity;
    let bestIdx = 0;

    for (let i = 0; i < miniStations.length; i++) {
      const st = miniStations[i];
      const dz = st.worldZ - miniCameraZ;
      const absDz = Math.abs(dz);

      if (absDz < closestDist) {
        closestDist = absDz;
        bestIdx = i;
      }

      // Lazy-hydrate thumbnails ahead in the corridor
      if (!st.loaded && dz < 4600 && dz > -750) {
        st.loaded = true;
        if (st.imgEl && st.imgEl.dataset.src) {
          st.imgEl.src = st.imgEl.dataset.src;
          st.imgEl.removeAttribute('data-src');
        }
      }

      // Upgrade foreground photograph to high-resolution WebP
      if (!st.hiResLoaded && dz < 1450 && dz > -360 && st.imgEl) {
        st.hiResLoaded = true;
        const fullUrl = st.imgEl.getAttribute('data-full-src');
        if (fullUrl) {
          const hi = new Image();
          hi.onload = () => {
            if (st.imgEl) st.imgEl.src = fullUrl;
          };
          hi.src = fullUrl;
        }
      }

      const minDz = -380;
      const maxDz = 1360;

      if (dz < minDz || dz > maxDz) {
        if (st.visible) {
          st.el.style.display = 'none';
          st.el.classList.remove('is-interactive', 'is-front');
          st.visible = false;
          st.isFront = false;
        }
        continue;
      }

      if (!st.visible) {
        st.el.style.display = 'block';
        st.visible = true;
      }

      // Pure central Z-axis progression: zero lateral left/right movement
      let scale;
      if (prefersReduced) {
        scale = absDz < MINI_STEP_Z * 0.45 ? 1 : clamp(focal / (focal + Math.max(0, dz)), 0.35, 1);
      } else if (dz >= 0) {
        scale = focal / (focal + dz);
      } else {
        scale = 1 + clamp(-dz / MINI_STEP_Z, 0, 0.6) * 0.22;
      }

      const enterOp = 1 - smoothstep(480, 1120, dz);
      const exitOp = smoothstep(minDz, -55, dz);
      const outerOp = clamp(enterOp * exitOp, 0, 1);

      let veilOp = smoothstep(70, 760, Math.max(0, dz));
      if (miniTorchEnabled && st.veilEl && dz > 90) {
        const cardCenterX = stageW * 0.5;
        const cardCenterY = stageH * 0.45;
        const dSq = Math.pow(cardCenterX - torchScreenX, 2) + Math.pow(cardCenterY - torchScreenY, 2);
        const beamHit = Math.max(0, 1 - dSq / torchRadiusSq);
        veilOp *= 1 - beamHit * 0.4;
      }

      st.el.style.opacity = outerOp.toFixed(3);
      st.el.style.zIndex = String(Math.round(10000 - dz));
      st.el.style.transform = `translate3d(-50%, -50%, 0) scale(${scale.toFixed(4)})`;

      if (st.veilEl) {
        st.veilEl.style.opacity = clamp(veilOp, 0, 0.96).toFixed(3);
      }

      if (st.titleEl) {
        const titleOp = 1 - smoothstep(180, 520, Math.max(0, dz));
        st.titleEl.style.opacity = titleOp.toFixed(3);
      }

      const isFront = dz >= -190 && dz <= MINI_STEP_Z * 0.5 && outerOp > 0.35;
      st.isFront = isFront;
      st.el.classList.toggle('is-front', isFront);
      st.el.classList.toggle('is-interactive', isFront);
      if (st.btnEl) {
        st.btnEl.tabIndex = isFront ? 0 : -1;
      }
    }

    nearestMiniIdx = bestIdx;
    const activeSt = miniStations[bestIdx];

    if (miniProgressFill) {
      const ratio = MAX_MINI_Z > 0 ? clamp(miniCameraZ / MAX_MINI_Z, 0, 1) : 1;
      const visualScale = 0.018 + ratio * 0.982;
      miniProgressFill.style.transform = `scaleX(${visualScale.toFixed(4)})`;
    }

    if (activeSt) {
      const workNum = activeSt.work.id;
      const pad = String(workNum).padStart(2, '0');
      const readout = `${pad} / ${works.length}`;
      if (readout !== lastMiniReadout) {
        const hadReadout = lastMiniReadout !== '';
        lastMiniReadout = readout;
        if (miniReadoutEl) miniReadoutEl.textContent = readout;
        if (miniProgressRail) miniProgressRail.setAttribute('aria-valuenow', String(workNum));
        if (hadReadout && carouselStatus) {
          carouselStatus.textContent = `Opera ${workNum} di ${works.length}: ${formatTitleCase(activeSt.work.title)}`;
        }
      }

      if (activeSt.chapter !== lastMiniChapter) {
        lastMiniChapter = activeSt.chapter;
        miniJumpPills.forEach((pill) => {
          pill.classList.toggle('is-active', pill.dataset.miniChap === activeSt.chapter);
        });
      }
    }
  }

  let miniRafId = 0;
  let lastMiniTickMs = 0;

  function isFloor2Visible() {
    return Math.abs(currentCam - 2) <= 1.18 && miniViewMode === 'corridor';
  }

  function hydrateStationsAroundZ(centerZ, radiusStations = 4) {
    if (!miniStations.length) return;
    const centerIdx = clamp(Math.round(centerZ / MINI_STEP_Z), 0, miniStations.length - 1);
    const from = Math.max(0, centerIdx - 2);
    const to = Math.min(miniStations.length - 1, centerIdx + radiusStations);
    for (let i = from; i <= to; i++) {
      const st = miniStations[i];
      if (!st.loaded && st.imgEl && st.imgEl.dataset.src) {
        st.loaded = true;
        st.imgEl.src = st.imgEl.dataset.src;
        st.imgEl.removeAttribute('data-src');
      }
    }
  }

  function tickMiniCorridor(nowMs) {
    const dt = lastMiniTickMs ? clamp((nowMs - lastMiniTickMs) * 0.001, 0.004, 0.065) : 0.016;
    lastMiniTickMs = nowMs;

    if (prefersReduced) {
      miniCameraZ = targetMiniZ;
      miniSmoothPtrX = 0;
      miniSmoothPtrY = 0;
    } else {
      const diff = targetMiniZ - miniCameraZ;
      const zEase = 1 - Math.exp(-dt * 11.5);
      const ptrEase = 1 - Math.exp(-dt * 7.5);
      miniCameraZ = Math.abs(diff) < 0.35 ? targetMiniZ : miniCameraZ + diff * zEase;
      miniSmoothPtrX += (miniPointerNormX - miniSmoothPtrX) * ptrEase;
      miniSmoothPtrY += (miniPointerNormY - miniSmoothPtrY) * ptrEase;
    }

    const deltaZ = miniCameraZ - prevMiniCameraZ;
    prevMiniCameraZ = miniCameraZ;

    updateMiniStations3D();
    renderMiniCorridorCanvas(nowMs * 0.001, deltaZ);

    if (loupeEnabled && Math.abs(deltaZ) > 0.2) {
      updateLoupeAt(lastClientX, lastClientY, false);
    }

    const keepRunning =
      !document.hidden &&
      (Math.abs(targetMiniZ - miniCameraZ) > 0.35 || (!prefersReduced && isFloor2Visible()));

    if (keepRunning) {
      miniRafId = requestAnimationFrame(tickMiniCorridor);
    } else {
      miniRafId = 0;
      lastMiniTickMs = 0;
    }
  }

  function ensureMiniLoop() {
    if (!miniRafId && miniStations.length) {
      lastMiniTickMs = 0;
      miniRafId = requestAnimationFrame(tickMiniCorridor);
    }
  }

  function setMiniTargetZ(nextZ, instant = false) {
    targetMiniZ = clamp(nextZ, 0, MAX_MINI_Z);
    hydrateStationsAroundZ(targetMiniZ, 4);
    if (instant || prefersReduced) {
      miniCameraZ = targetMiniZ;
      prevMiniCameraZ = targetMiniZ;
    }
    ensureMiniLoop();
  }

  function stepMiniCorridorBy(deltaStations) {
    const baseIdx = Math.round(targetMiniZ / MINI_STEP_Z);
    const nextIdx = clamp(baseIdx + deltaStations, 0, miniStations.length - 1);
    setMiniTargetZ(nextIdx * MINI_STEP_Z, false);
    if (carouselStatus && miniStations[nextIdx]) {
      const w = miniStations[nextIdx].work;
      carouselStatus.textContent = `Opera ${w.id} di ${works.length}: ${formatTitleCase(w.title)}`;
    }
  }

  if (miniShell) {
    updateMiniMetrics();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        updateMiniMetrics();
        updateMiniStations3D();
        ensureMiniLoop();
      });
      ro.observe(miniShell);
    } else {
      window.addEventListener('resize', () => {
        updateMiniMetrics();
        updateMiniStations3D();
        ensureMiniLoop();
      });
    }
  }

  // Pointer torch tracking inside Miniature Galleria Buia
  if (miniCorridorPane) {
    miniCorridorPane.addEventListener('pointermove', (e) => {
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (e.pointerType === 'touch') return;
      const r = miniCorridorPane.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        miniPointerNormX = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        miniPointerNormY = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
        if (miniTorchEnabled && !prefersReduced) ensureMiniLoop();
      }
    }, { passive: true });

    // Wheel / trackpad scrolling along the Z-axis gallery with boundary handoff to adjacent floors
    let wheelSettleTimer = 0;
    let wheelStartIdx = 0;
    let wheelNetDelta = 0;
    let wheelActive = false;
    let lastBoundaryWheelMs = 0;
    let lastWheelBoundarySide = 0;

    miniCorridorPane.addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      if (miniViewMode !== 'corridor' || !miniStations.length) return;
      if (lightbox?.open || regestoDialog?.open || registerDialog?.open) return;

      const cam = computeTargetCam();
      if (Math.abs(cam - 2) > 0.16) return;

      const modeScale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * modeScale;
      const dy = e.deltaY * modeScale;
      const isHorizontal = Math.abs(dx) > Math.abs(dy);
      const delta = isHorizontal ? dx : dy;
      if (Math.abs(delta) < 0.5) return;

      const now = performance.now();
      if (!isHorizontal && now - lastInterFloorScrollMs < 320) {
        return;
      }

      const atStart = targetMiniZ <= 1;
      const atEnd = targetMiniZ >= MAX_MINI_Z - 1;

      if (!isHorizontal) {
        if (delta < 0 && atStart) {
          if (lastWheelBoundarySide === -1 && now - lastBoundaryWheelMs < 280) {
            lastBoundaryWheelMs = now;
            e.preventDefault();
            return;
          }
          lastWheelBoundarySide = 0;
          return;
        }
        if (delta > 0 && atEnd) {
          if (lastWheelBoundarySide === 1 && now - lastBoundaryWheelMs < 280) {
            lastBoundaryWheelMs = now;
            e.preventDefault();
            return;
          }
          lastWheelBoundarySide = 0;
          return;
        }
      }

      e.preventDefault();

      if (Math.abs(cam - 2) > 0.015) {
        scrollToFloor(2, prefersReduced);
      }

      if (!wheelActive) {
        wheelActive = true;
        wheelStartIdx = Math.round(targetMiniZ / MINI_STEP_Z);
        wheelNetDelta = 0;
      }
      wheelNetDelta += delta;

      const nextZ = clamp(targetMiniZ + delta * 6.5, 0, MAX_MINI_Z);
      if (nextZ <= 1 && delta < 0) {
        lastWheelBoundarySide = -1;
        lastBoundaryWheelMs = now;
      } else if (nextZ >= MAX_MINI_Z - 1 && delta > 0) {
        lastWheelBoundarySide = 1;
        lastBoundaryWheelMs = now;
      } else {
        lastWheelBoundarySide = 0;
      }

      setMiniTargetZ(nextZ, false);

      clearTimeout(wheelSettleTimer);
      wheelSettleTimer = window.setTimeout(() => {
        wheelActive = false;
        let snapIdx = Math.round(targetMiniZ / MINI_STEP_Z);
        if (snapIdx === wheelStartIdx && Math.abs(wheelNetDelta) >= 24) {
          snapIdx = clamp(wheelStartIdx + Math.sign(wheelNetDelta), 0, miniStations.length - 1);
        }
        setMiniTargetZ(snapIdx * MINI_STEP_Z, false);
        wheelNetDelta = 0;
      }, 150);
    }, { passive: false });

    // Desktop drag & touch horizontal swipe along Z
    let isDraggingCorridor = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartZ = 0;
    let dragStartIdx = 0;
    let lastDragShift = 0;

    miniCorridorPane.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.mini-corridor-hud')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (loupeEnabled && e.pointerType === 'touch') return;
      isDraggingCorridor = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartZ = targetMiniZ;
      dragStartIdx = Math.round(targetMiniZ / MINI_STEP_Z);
      lastDragShift = 0;
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDraggingCorridor) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;

      if (e.pointerType === 'touch') {
        // On touch, horizontal swipe traverses the 24-work corridor; vertical swipe scrolls floors
        if (!dragMoved) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
            isDraggingCorridor = false;
            return;
          }
          if (Math.abs(dx) > 8) {
            dragMoved = true;
          }
        }
        if (dragMoved) {
          lastDragShift = -dx;
          setMiniTargetZ(dragStartZ - dx * 3.8, false);
        }
      } else {
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          dragMoved = true;
          miniCorridorPane.classList.add('is-dragging');
        }
        if (dragMoved) {
          const dominant = Math.abs(dx) >= Math.abs(dy) ? -dx : -dy;
          lastDragShift = dominant;
          setMiniTargetZ(dragStartZ + dominant * 2.8, false);
        }
      }
    }, { passive: true });

    const endCorridorDrag = () => {
      if (!isDraggingCorridor) return;
      isDraggingCorridor = false;
      miniCorridorPane.classList.remove('is-dragging');
      if (dragMoved) {
        let snapIdx = Math.round(targetMiniZ / MINI_STEP_Z);
        if (snapIdx === dragStartIdx && Math.abs(lastDragShift) >= 42) {
          snapIdx = clamp(dragStartIdx + Math.sign(lastDragShift), 0, miniStations.length - 1);
        }
        setMiniTargetZ(snapIdx * MINI_STEP_Z, false);
        setTimeout(() => { dragMoved = false; }, 45);
      }
    };

    window.addEventListener('pointerup', endCorridorDrag);
    window.addEventListener('pointercancel', endCorridorDrag);

    miniCorridorPane.addEventListener('click', (e) => {
      if (dragMoved) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const plateBtn = e.target.closest('[data-corridor-plate]');
      if (!plateBtn) return;
      const stIdx = Number(plateBtn.getAttribute('data-station-idx'));
      const workId = Number(plateBtn.getAttribute('data-corridor-plate'));
      const st = miniStations[stIdx];
      if (!st) return;

      // If foreground plate: open full-res lightbox; if deeper visible plate: glide corridor up to it!
      if (st.isFront || Math.abs(st.worldZ - miniCameraZ) < MINI_STEP_Z * 0.52) {
        openPlate(workId);
      } else {
        setMiniTargetZ(st.worldZ, false);
      }
    }, true);

    miniCorridorPane.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepMiniCorridorBy(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepMiniCorridorBy(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setMiniTargetZ(0, false);
      } else if (e.key === 'End') {
        e.preventDefault();
        setMiniTargetZ(MAX_MINI_Z, false);
      }
    });
  }

  // Scrubber Progress Rail interaction
  if (miniProgressRail) {
    let scrubbing = false;
    const scrubToClientX = (clientX) => {
      const r = miniProgressRail.getBoundingClientRect();
      if (r.width <= 0) return;
      const ratio = clamp((clientX - r.left) / r.width, 0, 1);
      setMiniTargetZ(ratio * MAX_MINI_Z, false);
    };

    miniProgressRail.addEventListener('pointerdown', (e) => {
      scrubbing = true;
      miniProgressRail.setPointerCapture?.(e.pointerId);
      scrubToClientX(e.clientX);
    });
    miniProgressRail.addEventListener('pointermove', (e) => {
      if (scrubbing) scrubToClientX(e.clientX);
    });
    miniProgressRail.addEventListener('pointerup', () => { scrubbing = false; });
    miniProgressRail.addEventListener('pointercancel', () => { scrubbing = false; });

    miniProgressRail.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepMiniCorridorBy(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepMiniCorridorBy(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setMiniTargetZ(0, false);
      } else if (e.key === 'End') {
        e.preventDefault();
        setMiniTargetZ(MAX_MINI_Z, false);
      }
    });
  }

  if (miniStepPrev) miniStepPrev.addEventListener('click', () => stepMiniCorridorBy(-1));
  if (miniStepNext) miniStepNext.addEventListener('click', () => stepMiniCorridorBy(1));

  miniJumpPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const chap = pill.dataset.miniChap;
      const targetSt = miniStations.find((s) => s.chapter === chap);
      if (targetSt) {
        setMiniTargetZ(targetSt.worldZ, false);
      }
    });
  });


  // Inline Grid View Mode inside Opere (built once, filtered via hidden attribute)
  let inlineGridFilter = 'all';
  let inlineGridBuilt = false;

  function ensureInlineGridBuilt() {
    if (!miniGridList || inlineGridBuilt) return;
    inlineGridBuilt = true;
    miniGridList.innerHTML = works.map((w) => {
      const cleanTitle = formatTitleCase(w.title);
      return `
        <li data-grid-chap="${w.chapter || ''}">
          <button
            type="button"
            class="mini-grid-item-btn"
            data-open-plate="${w.id}"
            aria-label="Apri fotografia: ${cleanTitle}"
          >
            <div class="mini-grid-thumb">
              <img
                src="photos/thumbs/${w.code}.webp"
                alt="${cleanTitle}"
                width="${w.tw}"
                height="${w.th}"
                draggable="false"
              >
            </div>
            <span class="mini-grid-title">${cleanTitle}</span>
          </button>
        </li>
      `;
    }).join('');
  }

  function renderInlineGrid() {
    if (!miniGridList) return;
    ensureInlineGridBuilt();
    for (const li of miniGridList.children) {
      const chap = li.getAttribute('data-grid-chap');
      li.hidden = inlineGridFilter !== 'all' && chap !== inlineGridFilter;
    }
  }

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => ensureInlineGridBuilt(), { timeout: 1200 });
  } else {
    window.setTimeout(ensureInlineGridBuilt, 650);
  }

  function setOpereViewMode(mode) {
    miniViewMode = mode === 'grid' ? 'grid' : 'corridor';
    const isCorridor = miniViewMode === 'corridor';

    if (btnViewCorridor) {
      btnViewCorridor.classList.toggle('is-active', isCorridor);
      btnViewCorridor.setAttribute('aria-pressed', String(isCorridor));
    }
    if (btnViewGrid) {
      btnViewGrid.classList.toggle('is-active', !isCorridor);
      btnViewGrid.setAttribute('aria-pressed', String(!isCorridor));
    }

    if (miniCorridorPane) miniCorridorPane.hidden = !isCorridor;
    if (miniGridPane) {
      miniGridPane.hidden = isCorridor;
      if (!isCorridor) renderInlineGrid();
    }

    if (opereBottomHint) {
      opereBottomHint.textContent = isCorridor
        ? `Scorri con rotella, frecce ← → o trascina per attraversare le ${works.length} opere · Clicca una foto per scheda e lente`
        : `Visione in griglia delle ${works.length} opere · Filtra per capitolo o clicca una fotografia per aprirla`;
    }

    if (!isCorridor && loupeEnabled) {
      hideLoupe();
    }
    if (isCorridor) {
      updateMiniMetrics();
      ensureMiniLoop();
    }
  }

  if (btnViewCorridor) btnViewCorridor.addEventListener('click', () => setOpereViewMode('corridor'));
  if (btnViewGrid) btnViewGrid.addEventListener('click', () => setOpereViewMode('grid'));

  inlineFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      inlineGridFilter = btn.getAttribute('data-inline-filter') || 'all';
      inlineFilterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-selected', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderInlineGrid();
    });
  });

  /* ==========================================================================
     3. GLOBAL SUBTLE DUST (#dust-canvas) + HANGAR 68 VOLUMETRIC DUST CHAMBER
     ========================================================================== */
  const dustCanvas = document.getElementById('dust-canvas');
  if (dustCanvas && !prefersReduced) {
    const ctx = dustCanvas.getContext('2d');
    let cw = 0;
    let ch = 0;
    const motes = [];
    const MOTE_COUNT = 46;

    const resizeGlobalDust = () => {
      cw = window.innerWidth;
      ch = window.innerHeight;
      dustCanvas.width = cw;
      dustCanvas.height = ch;
    };
    resizeGlobalDust();
    window.addEventListener('resize', resizeGlobalDust);

    for (let i = 0; i < MOTE_COUNT; i++) {
      motes.push({
        x: Math.random() * cw,
        y: Math.random() * ch,
        z: 0.35 + Math.random() * 0.95,
        r: 0.6 + Math.random() * 1.4,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -0.08 - Math.random() * 0.16,
        alpha: 0.12 + Math.random() * 0.26,
      });
    }

    const drawGlobalDust = () => {
      ctx.clearRect(0, 0, cw, ch);
      const camPushY = -camVelocity * ch * 0.85;

      for (const m of motes) {
        m.x += m.vx * m.z;
        m.y += m.vy * m.z + camPushY * m.z;

        if (m.y < -10) m.y = ch + 10;
        else if (m.y > ch + 10) m.y = -10;
        if (m.x < -10) m.x = cw + 10;
        else if (m.x > cw + 10) m.x = -10;

        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * m.z, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(239, 232, 216, ${m.alpha})`;
        ctx.fill();
      }
      requestAnimationFrame(drawGlobalDust);
    };
    requestAnimationFrame(drawGlobalDust);
  }

  // Dedicated High-Density Volumetric Dust Simulation for Floor 3: HANGAR 68
  const hangarDustCanvas = document.getElementById('hangar-dust-canvas');
  let ensureHangarDustLoop = () => {};

  if (hangarDustCanvas) {
    const hCtx = hangarDustCanvas.getContext('2d');
    let hw = window.innerWidth;
    let hh = window.innerHeight;
    let hDpr = 1;
    let hangarRaf = 0;

    let hPtrX = hw * 0.55;
    let hPtrY = hh * 0.42;
    let hPrevPtrX = hPtrX;
    let hPrevPtrY = hPtrY;
    let hPtrVelX = 0;
    let hPtrVelY = 0;

    const HANGAR_MOTE_COUNT = 580;
    const hangarMotes = [];

    const resizeHangarCanvas = () => {
      const box = hangarDustCanvas.parentElement?.getBoundingClientRect();
      hw = box && box.width > 40 ? Math.round(box.width) : window.innerWidth;
      hh = box && box.height > 40 ? Math.round(box.height) : window.innerHeight;
      hDpr = Math.min(window.devicePixelRatio || 1, 2);
      hangarDustCanvas.width = Math.round(hw * hDpr);
      hangarDustCanvas.height = Math.round(hh * hDpr);
      hCtx?.setTransform(hDpr, 0, 0, hDpr, 0, 0);
    };

    resizeHangarCanvas();
    window.addEventListener('resize', () => {
      resizeHangarCanvas();
      if (prefersReduced) drawHangarDustFrame(0);
      else ensureHangarDustLoop();
    });

    for (let i = 0; i < HANGAR_MOTE_COUNT; i++) {
      const tier = i % 24 === 0
        ? 'bokeh'
        : i % 7 === 0
          ? 'glint'
          : i % 3 === 0
            ? 'mid'
            : 'fine';

      const z = tier === 'bokeh'
        ? 1.15 + Math.random() * 0.55
        : tier === 'glint'
          ? 0.8 + Math.random() * 0.45
          : tier === 'mid'
            ? 0.55 + Math.random() * 0.45
            : 0.3 + Math.random() * 0.45;

      const r = tier === 'bokeh'
        ? 4.2 + Math.random() * 4.4
        : tier === 'glint'
          ? 1.65 + Math.random() * 1.15
          : tier === 'mid'
            ? 1.05 + Math.random() * 0.8
            : 0.55 + Math.random() * 0.55;

      const alpha = tier === 'bokeh'
        ? 0.14 + Math.random() * 0.1
        : tier === 'glint'
          ? 0.52 + Math.random() * 0.28
          : tier === 'mid'
            ? 0.34 + Math.random() * 0.2
            : 0.22 + Math.random() * 0.18;

      hangarMotes.push({
        tier,
        x: Math.random() * hw,
        y: Math.random() * hh,
        z,
        r,
        alpha,
        warm: i % 3 !== 0,
        driftX: (Math.random() - 0.46) * 0.26,
        driftY: -0.06 - Math.random() * 0.22,
        wakeX: 0,
        wakeY: 0,
        phase: Math.random() * Math.PI * 2,
        freq: 0.35 + Math.random() * 0.75,
      });
    }

    window.addEventListener('pointermove', (e) => {
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (Math.abs(currentCam - 3) > 1.18) return;
      const rect = hangarDustCanvas.getBoundingClientRect();
      const nx = e.clientX - rect.left;
      const ny = e.clientY - rect.top;
      hPtrVelX = clamp((nx - hPrevPtrX) * 0.18, -6, 6);
      hPtrVelY = clamp((ny - hPrevPtrY) * 0.18, -6, 6);
      hPrevPtrX = nx;
      hPrevPtrY = ny;
      hPtrX = nx;
      hPtrY = ny;
    }, { passive: true });

    function drawHangarDustFrame(timeSec) {
      if (!hCtx) return;
      hCtx.clearRect(0, 0, hw, hh);

      // Volumetric raking light glow from Hangar 68 clerestory skylights
      const skylightGrad = hCtx.createRadialGradient(
        hw * 0.72,
        hh * 0.14,
        0,
        hw * 0.64,
        hh * 0.42,
        Math.max(hw, hh) * 0.76
      );
      skylightGrad.addColorStop(0, 'rgba(196, 181, 146, 0.11)');
      skylightGrad.addColorStop(0.42, 'rgba(239, 232, 216, 0.045)');
      skylightGrad.addColorStop(1, 'rgba(6, 6, 7, 0)');
      hCtx.fillStyle = skylightGrad;
      hCtx.fillRect(0, 0, hw, hh);

      const ptrConeR = Math.max(hw, hh) * 0.34;
      const ptrConeRSq = ptrConeR * ptrConeR;
      const camPushY = -camVelocity * hh * 1.1;

      hPtrVelX *= 0.9;
      hPtrVelY *= 0.9;

      for (let i = 0; i < HANGAR_MOTE_COUNT; i++) {
        const m = hangarMotes[i];

        if (!prefersReduced) {
          // Cursor aerodynamic turbulence wake
          const dx = m.x - hPtrX;
          const dy = m.y - hPtrY;
          const distSq = dx * dx + dy * dy;
          if (distSq < 21000 && distSq > 4) {
            const influence = (1 - distSq / 21000) * 0.08 * m.z;
            const dist = Math.sqrt(distSq);
            m.wakeX += hPtrVelX * influence + (dx / dist) * influence * 0.45;
            m.wakeY += hPtrVelY * influence + (dy / dist) * influence * 0.45;
          }

          m.wakeX *= 0.94;
          m.wakeY *= 0.94;

          const swayX = Math.sin(timeSec * m.freq + m.phase) * 0.24;
          const swayY = Math.cos(timeSec * m.freq * 0.85 + m.phase) * 0.14;

          m.x += (m.driftX + swayX) * m.z + m.wakeX;
          m.y += (m.driftY + swayY) * m.z + m.wakeY + camPushY * m.z;

          if (m.x < -18) m.x = hw + 18;
          else if (m.x > hw + 18) m.x = -18;
          if (m.y < -18) m.y = hh + 18;
          else if (m.y > hh + 18) m.y = -18;
        }

        // Diagonal skylight shaft intensity (24deg beam cutting across Hangar 68)
        const beamCoord = (m.x / Math.max(1, hw)) + (m.y / Math.max(1, hh)) * 0.42;
        const inPrimaryBeam = Math.max(0, 1 - Math.abs(beamCoord - 0.82) / 0.3);
        const inSecondaryBeam = Math.max(0, 1 - Math.abs(beamCoord - 0.36) / 0.22);

        const pdx = m.x - hPtrX;
        const pdy = m.y - hPtrY;
        const inPtrLight = Math.max(0, 1 - (pdx * pdx + pdy * pdy) / ptrConeRSq);

        const shimmer = m.tier === 'glint' && !prefersReduced
          ? 0.82 + 0.34 * Math.sin(timeSec * 2.4 + m.phase)
          : 1;

        const lightFactor = (0.68 + inPrimaryBeam * 1.15 + inSecondaryBeam * 0.55 + inPtrLight * 0.85) * shimmer;
        const finalAlpha = clamp(m.alpha * lightFactor, 0, 0.92);
        if (finalAlpha <= 0.015) continue;

        const rad = m.r * (0.65 + m.z * 0.52);
        const col = m.warm
          ? `rgba(196, 181, 146, ${finalAlpha.toFixed(3)})`
          : `rgba(239, 232, 216, ${finalAlpha.toFixed(3)})`;

        if (m.tier === 'bokeh') {
          const g = hCtx.createRadialGradient(m.x, m.y, 0, m.x, m.y, rad * 1.85);
          g.addColorStop(0, col);
          g.addColorStop(0.48, m.warm
            ? `rgba(196, 181, 146, ${(finalAlpha * 0.38).toFixed(3)})`
            : `rgba(239, 232, 216, ${(finalAlpha * 0.38).toFixed(3)})`);
          g.addColorStop(1, 'rgba(6, 6, 7, 0)');
          hCtx.fillStyle = g;
          hCtx.beginPath();
          hCtx.arc(m.x, m.y, rad * 1.85, 0, Math.PI * 2);
          hCtx.fill();
        } else {
          hCtx.fillStyle = col;
          hCtx.beginPath();
          hCtx.arc(m.x, m.y, rad, 0, Math.PI * 2);
          hCtx.fill();
        }
      }
    }

    const tickHangarDust = (nowMs) => {
      if (document.hidden || Math.abs(currentCam - 3) > 1.18) {
        hangarRaf = 0;
        return;
      }
      drawHangarDustFrame(nowMs * 0.001);
      if (!prefersReduced) {
        hangarRaf = requestAnimationFrame(tickHangarDust);
      } else {
        hangarRaf = 0;
      }
    };

    ensureHangarDustLoop = () => {
      if (prefersReduced) {
        drawHangarDustFrame(0);
        return;
      }
      if (!hangarRaf && Math.abs(currentCam - 3) <= 1.18) {
        hangarRaf = requestAnimationFrame(tickHangarDust);
      }
    };
  }

  // Connect building floor camera updates to Floor 2 (Galleria Buia) and Floor 3 (Hangar 68 Dust)
  onFloorCameraUpdated = (cam) => {
    if (Math.abs(cam - 2) <= 1.18 && miniViewMode === 'corridor') {
      ensureMiniLoop();
    }
    if (Math.abs(cam - 3) <= 1.18) {
      ensureHangarDustLoop();
    }
  };

  /* ==========================================================================
     4. OPTICAL LOUPE (2.6x HIGH-RES MAGNIFYING LENS FOR CORRIDOR & LIGHTBOX)
     ========================================================================== */
  const loupeEl = document.getElementById('optical-loupe');
  const loupeGlass = document.getElementById('loupe-glass');
  const loupeToast = document.getElementById('loupe-toast');
  const btnMiniLoupe = document.getElementById('btn-mini-loupe');
  const lbToggleLoupe = document.getElementById('lb-toggle-loupe');

  const regestoDialog = document.getElementById('regesto-dialog');
  const lightbox = document.getElementById('lightbox');
  const registerDialog = document.getElementById('register-dialog');
  const lbImg = document.getElementById('lb-img');

  const LOUPE_ZOOM = 2.6;
  const fullImageCache = new Map();
  let loupeEnabled = false;
  let activeLoupeUrl = '';
  let toastTimer = 0;

  function showLoupeToast(msg) {
    if (!loupeToast) return;
    loupeToast.textContent = msg;
    loupeToast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      loupeToast.classList.remove('is-visible');
    }, 2300);
  }

  function ensureLoupeHost() {
    const desiredParent = lightbox && lightbox.open ? lightbox : document.body;
    if (loupeEl && loupeEl.parentElement !== desiredParent) {
      desiredParent.appendChild(loupeEl);
    }
    if (loupeToast && loupeToast.parentElement !== desiredParent) {
      desiredParent.appendChild(loupeToast);
    }
  }

  function resolveHighResUrl(imgEl) {
    const fullAttr = imgEl.getAttribute('data-full-src');
    const fallbackSrc = imgEl.currentSrc || imgEl.src || '';
    if (!fullAttr) return fallbackSrc;

    let cached = fullImageCache.get(fullAttr);
    if (!cached) {
      const pre = new Image();
      cached = { img: pre, ready: false };
      pre.onload = () => {
        cached.ready = true;
        if (loupeEnabled) updateLoupeAt(lastClientX, lastClientY, false);
      };
      pre.src = fullAttr;
      fullImageCache.set(fullAttr, cached);
    }
    return cached.ready ? fullAttr : fallbackSrc;
  }

  function findPhotoUnderPoint(cx, cy) {
    if ((regestoDialog && regestoDialog.open) || (registerDialog && registerDialog.open)) {
      return null;
    }

    if (lightbox && lightbox.open) {
      if (!lbImg) return null;
      const r = lbImg.getBoundingClientRect();
      if (r.width > 10 && r.height > 10 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        return { imgEl: lbImg, rect: r };
      }
      return null;
    }

    if (Math.abs(currentCam - 2) > 0.45 || miniViewMode !== 'corridor' || !miniCorridorPane) {
      return null;
    }

    const paneRect = miniCorridorPane.getBoundingClientRect();
    if (cx < paneRect.left || cx > paneRect.right || cy < paneRect.top || cy > paneRect.bottom) {
      return null;
    }

    const candidates = miniStations
      .filter((s) => s.visible && s.el.classList.contains('is-interactive') && s.imgEl)
      .sort((a, b) => Math.abs(a.worldZ - miniCameraZ) - Math.abs(b.worldZ - miniCameraZ));

    for (const st of candidates) {
      const r = st.imgEl.getBoundingClientRect();
      if (r.width > 20 && r.height > 20 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        return { imgEl: st.imgEl, rect: r };
      }
    }
    return null;
  }

  function hideLoupe() {
    if (!loupeEl) return;
    loupeEl.classList.remove('is-active');
    document.body.classList.remove('loupe-dragging');
  }

  function updateLoupeAt(cx, cy, isTouch) {
    if (!loupeEnabled || !loupeEl || !loupeGlass) {
      hideLoupe();
      return;
    }

    ensureLoupeHost();
    const hit = findPhotoUnderPoint(cx, cy);
    if (!hit) {
      hideLoupe();
      return;
    }

    const { imgEl, rect } = hit;
    const srcUrl = resolveHighResUrl(imgEl);
    if (!srcUrl) {
      hideLoupe();
      return;
    }

    if (activeLoupeUrl !== srcUrl) {
      activeLoupeUrl = srcUrl;
      loupeGlass.style.backgroundImage = `url("${srcUrl}")`;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const loupeSize = loupeEl.offsetWidth || (vw < 760 ? 172 : 216);
    const half = loupeSize / 2;

    const u = clamp((cx - rect.left) / rect.width, 0, 1);
    const v = clamp((cy - rect.top) / rect.height, 0, 1);

    const bgW = rect.width * LOUPE_ZOOM;
    const bgH = rect.height * LOUPE_ZOOM;
    const bgX = half - u * bgW;
    const bgY = half - v * bgH;

    const touchLiftY = isTouch ? -Math.round(loupeSize * 0.58) : 0;
    const posX = clamp(cx - half, 6, vw - loupeSize - 6);
    const posY = clamp(cy - half + touchLiftY, 6, vh - loupeSize - 6);

    loupeGlass.style.backgroundSize = `${bgW.toFixed(1)}px ${bgH.toFixed(1)}px`;
    loupeGlass.style.backgroundPosition = `${bgX.toFixed(1)}px ${bgY.toFixed(1)}px`;
    loupeEl.style.transform = `translate3d(${posX.toFixed(1)}px, ${posY.toFixed(1)}px, 0) scale(1)`;
    loupeEl.classList.add('is-active');
    document.body.classList.add('loupe-dragging');
  }

  function setLoupeEnabled(nextState) {
    loupeEnabled = Boolean(nextState);
    document.body.classList.toggle('loupe-mode', loupeEnabled);
    if (btnMiniLoupe) btnMiniLoupe.setAttribute('aria-pressed', String(loupeEnabled));
    if (lbToggleLoupe) lbToggleLoupe.setAttribute('aria-pressed', String(loupeEnabled));

    if (loupeEnabled) {
      if (miniViewMode === 'grid' && !(lightbox && lightbox.open)) {
        setOpereViewMode('corridor');
      }
      ensureLoupeHost();
      showLoupeToast('Lente 2.6× attiva · Passa sulle fotografie per esplorare i dettagli');
      updateLoupeAt(lastClientX, lastClientY, false);
    } else {
      hideLoupe();
      showLoupeToast('Lente d’ingrandimento disattivata');
    }
  }

  if (btnMiniLoupe) btnMiniLoupe.addEventListener('click', () => setLoupeEnabled(!loupeEnabled));
  if (lbToggleLoupe) lbToggleLoupe.addEventListener('click', () => setLoupeEnabled(!loupeEnabled));

  window.addEventListener('pointermove', (e) => {
    if (!loupeEnabled) return;
    updateLoupeAt(e.clientX, e.clientY, e.pointerType === 'touch');
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!loupeEnabled || !e.touches.length) return;
    const t = e.touches[0];
    lastClientX = t.clientX;
    lastClientY = t.clientY;
    const hit = findPhotoUnderPoint(t.clientX, t.clientY);
    if (hit) {
      e.preventDefault();
      updateLoupeAt(t.clientX, t.clientY, true);
    } else {
      hideLoupe();
    }
  }, { passive: false });

  window.addEventListener('touchend', () => {
    if (loupeEnabled) hideLoupe();
  }, { passive: true });

  /* ==========================================================================
     5. TOP-LAYER DIALOGS: 55-WORK FULLSCREEN GRID, LIGHTBOX & REGISTRATION
     ========================================================================== */
  let supportsDisplayTransition;
  function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
  }

  async function closeTopLayer(el) {
    if (!el || !el.open) return;
    if (!supportsTopLayerExit()) {
      el.setAttribute('data-closing', '');
      const animations = el.getAnimations ? el.getAnimations({ subtree: true }) : [];
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400)),
        ]);
      }
      if (!el.hasAttribute('data-closing')) return;
      el.removeAttribute('data-closing');
    }
    el.close();
  }

  function attachDialogBehaviors(dlg) {
    if (!dlg) return;
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeTopLayer(dlg);
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (ev) => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', (ev) => {
        pressedOutside = ev.target === dlg && isOutside(ev);
      });
      dlg.addEventListener('pointerup', (ev) => {
        if (pressedOutside && ev.target === dlg && isOutside(ev)) {
          closeTopLayer(dlg);
        }
        pressedOutside = false;
      });
    }
  }

  /* 5A. Full-Screen 55-Work Grid Modal (#regesto-dialog) */
  const btnInlineRegesto = document.getElementById('btn-inline-regesto');
  const btnCloseRegesto = document.getElementById('regesto-close');
  const regestoList = document.getElementById('regesto-list');
  const regestoPanel = document.getElementById('regesto-panel');
  const regTabs = [...document.querySelectorAll('#regesto-tablist [role="tab"]')];

  let regFilter = 'all';

  function renderRegestoModal() {
    if (!regestoList) return;
    const filtered = works.filter((w) => {
      if (regFilter.startsWith('cap')) return w.chapter === regFilter;
      return true;
    });

    regestoList.innerHTML = filtered.map((w) => {
      const cleanTitle = formatTitleCase(w.title);
      return `
        <li>
          <button
            type="button"
            class="reg-card-btn"
            data-open-plate="${w.id}"
            aria-label="Apri fotografia: ${cleanTitle}"
          >
            <div class="reg-card-thumb">
              <img
                src="photos/thumbs/${w.code}.webp"
                alt="${cleanTitle}"
                width="${w.tw}"
                height="${w.th}"
                decoding="async"
                draggable="false"
              >
            </div>
            <div class="rcb-title">${cleanTitle}</div>
          </button>
        </li>
      `;
    }).join('');
  }

  function selectRegTab(targetTab, moveFocus = false) {
    if (!targetTab) return;
    regFilter = targetTab.dataset.filter || 'all';
    for (const t of regTabs) {
      const sel = t === targetTab;
      t.setAttribute('aria-selected', String(sel));
      t.tabIndex = sel ? 0 : -1;
    }
    if (regestoPanel) regestoPanel.setAttribute('aria-labelledby', targetTab.id);
    if (moveFocus) targetTab.focus();
    renderRegestoModal();
  }

  regTabs.forEach((t) => {
    t.addEventListener('click', () => selectRegTab(t, false));
    t.addEventListener('keydown', (e) => {
      const idx = regTabs.indexOf(t);
      let next = -1;
      if (e.key === 'ArrowRight') next = (idx + 1) % regTabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + regTabs.length) % regTabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = regTabs.length - 1;
      if (next !== -1) {
        e.preventDefault();
        selectRegTab(regTabs[next], true);
      }
    });
  });

  const openRegestoModal = () => {
    if (!regestoDialog) return;
    regestoDialog.removeAttribute('data-closing');
    renderRegestoModal();
    if (!regestoDialog.open) regestoDialog.showModal();
  };

  if (btnInlineRegesto) btnInlineRegesto.addEventListener('click', openRegestoModal);
  if (btnCloseRegesto && regestoDialog) {
    btnCloseRegesto.addEventListener('click', () => closeTopLayer(regestoDialog));
  }
  attachDialogBehaviors(regestoDialog);

  /* 5B. Full-Screen Museum Lightbox (#lightbox — All 55 Works + Description + Loupe) */
  const lbPlate = document.getElementById('lb-plate');
  const lbCategory = document.getElementById('lb-category');
  const lbTitle = document.getElementById('lb-title');
  const lbDesc = document.getElementById('lb-desc');
  const lbClose = document.getElementById('lb-close');
  const lbPrev = document.getElementById('lb-prev');
  const lbNext = document.getElementById('lb-next');
  const lbStage = document.getElementById('lb-stage');
  const lbGotoCorridor = document.getElementById('lb-goto-corridor');

  let currentWorkIdx = 0;

  function populatePlate(id) {
    const idx = works.findIndex((x) => x.id === Number(id));
    if (idx === -1 || !lbImg) return;
    currentWorkIdx = idx;
    const w = works[idx];
    const cleanTitle = formatTitleCase(w.title);
    const fullPath = `photos/full/${w.code}.webp`;

    if (lbPlate) lbPlate.textContent = `${String(w.id).padStart(2, '0')} / ${works.length}`;
    if (lbTitle) lbTitle.textContent = cleanTitle;
    if (lbCategory) lbCategory.textContent = formatTitleCase(w.category);
    if (lbDesc) lbDesc.textContent = w.desc || '';

    lbImg.width = w.fw;
    lbImg.height = w.fh;
    lbImg.alt = `${cleanTitle}: ${w.desc || ''}`;
    lbImg.src = fullPath;
    lbImg.setAttribute('data-full-src', fullPath);

    if (loupeEnabled) hideLoupe();

    for (const delta of [-1, 1]) {
      const adj = works[(idx + delta + works.length) % works.length];
      if (adj) {
        const pre = new Image();
        pre.src = `photos/full/${adj.code}.webp`;
      }
    }
  }

  function openPlate(id) {
    if (!lightbox) return;
    if (regestoDialog?.open) regestoDialog.close();
    lightbox.removeAttribute('data-closing');
    populatePlate(id);
    if (!lightbox.open) lightbox.showModal();
    ensureLoupeHost();
  }

  function stepPlate(delta) {
    if (!works.length) return;
    const nextWork = works[(currentWorkIdx + delta + works.length) % works.length];
    if (nextWork) populatePlate(nextWork.id);
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-open-plate]');
    if (!trigger) return;
    const id = Number(trigger.getAttribute('data-open-plate'));
    if (id) openPlate(id);
  });

  if (lightbox) {
    attachDialogBehaviors(lightbox);
    lightbox.addEventListener('close', () => {
      hideLoupe();
      ensureLoupeHost();
    });

    if (lbClose) lbClose.addEventListener('click', () => closeTopLayer(lightbox));
    if (lbPrev) lbPrev.addEventListener('click', () => stepPlate(-1));
    if (lbNext) lbNext.addEventListener('click', () => stepPlate(1));

    for (const mBtn of lightbox.querySelectorAll('[data-lb-step]')) {
      mBtn.addEventListener('click', () => stepPlate(Number(mBtn.getAttribute('data-lb-step')) || 1));
    }

    if (lbGotoCorridor) {
      lbGotoCorridor.addEventListener('click', () => {
        const w = works[currentWorkIdx];
        closeTopLayer(lightbox);
        setOpereViewMode('corridor');
        scrollToFloor(2);
        if (w) {
          const st = miniStations.find((s) => s.work.id === w.id);
          if (st) setMiniTargetZ(st.worldZ, true);
        }
      });
    }

    lightbox.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPlate(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPlate(1);
      }
    });

    if (lbStage) {
      let sx = 0;
      let sy = 0;
      lbStage.addEventListener('touchstart', (e) => {
        if (loupeEnabled) return;
        if (e.touches.length === 1) {
          sx = e.touches[0].clientX;
          sy = e.touches[0].clientY;
        }
      }, { passive: true });

      lbStage.addEventListener('touchend', (e) => {
        if (loupeEnabled || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepPlate(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }
  }

  /* 5C. Free Exhibition Registration Modal — Hangar 68 (Netlify Forms) */
  const btnOpenRegister = document.getElementById('btn-open-register');
  const btnCloseRegister = document.getElementById('register-close');
  const regForm = document.getElementById('hangar-register-form');
  const regSubmitBtn = document.getElementById('reg-submit-btn');
  const regErrorMsg = document.getElementById('reg-error-msg');
  const regConfirmation = document.getElementById('reg-confirmation');
  const passHolderName = document.getElementById('pass-holder-name');
  const passDateVal = document.getElementById('pass-date-val');
  const passGuestsVal = document.getElementById('pass-guests-val');
  const passRefCode = document.getElementById('pass-ref-code');
  const regResetBtn = document.getElementById('reg-reset-btn');
  const regDoneBtn = document.getElementById('reg-done-btn');

  function openRegisterModal() {
    if (!registerDialog) return;
    registerDialog.removeAttribute('data-closing');
    if (!registerDialog.open) registerDialog.showModal();
  }

  if (btnOpenRegister) btnOpenRegister.addEventListener('click', openRegisterModal);
  if (btnCloseRegister && registerDialog) {
    btnCloseRegister.addEventListener('click', () => closeTopLayer(registerDialog));
  }
  if (regDoneBtn && registerDialog) {
    regDoneBtn.addEventListener('click', () => closeTopLayer(registerDialog));
  }
  attachDialogBehaviors(registerDialog);

  if (regResetBtn && regForm && regConfirmation) {
    regResetBtn.addEventListener('click', () => {
      regForm.reset();
      regConfirmation.hidden = true;
      regForm.hidden = false;
      if (regErrorMsg) regErrorMsg.hidden = true;
      document.getElementById('reg-nome')?.focus();
    });
  }

  if (regForm) {
    const LIVE_NETLIFY_FORM_URL = 'https://urbexvisionary.netlify.app/';
    const regSubjectInput = document.getElementById('reg-subject');
    const regCodiceInput = document.getElementById('reg-codice');
    const regNumPersoneInput = document.getElementById('reg-num-persone');

    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (regErrorMsg) regErrorMsg.hidden = true;

      const initialData = new FormData(regForm);
      if (String(initialData.get('bot-field') || '').trim()) {
        return;
      }

      const nome = String(initialData.get('nome') || '').trim();
      const email = String(initialData.get('email') || '').trim();
      const giorno = String(initialData.get('giorno') || 'Sabato 13 febbraio 2027').trim();
      const partecipanti = String(initialData.get('partecipanti') || '1 persona').trim();

      if (!nome || !email) return;

      const parsedCount = Number.parseInt(partecipanti, 10);
      const numPersone = Number.isFinite(parsedCount) && parsedCount > 0
        ? parsedCount
        : (partecipanti.includes('5') ? 5 : 1);

      const codeHash = String(
        Math.abs(
          Array.from(`${nome}${email}${giorno}`).reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
        ) % 9000 + 1000
      );
      const passCode = `H68-${codeHash}`;
      const subjectLine = `Accredito Hangar 68 · ${nome} (${partecipanti} · ${giorno})`;

      if (regCodiceInput) regCodiceInput.value = passCode;
      if (regNumPersoneInput) regNumPersoneInput.value = String(numPersone);
      if (regSubjectInput) regSubjectInput.value = subjectLine;

      const submitSpan = regSubmitBtn?.querySelector('span');
      const prevBtnLabel = submitSpan ? submitSpan.textContent : 'Conferma registrazione gratuita';
      if (regSubmitBtn) regSubmitBtn.disabled = true;
      if (submitSpan) submitSpan.textContent = 'Registrazione in corso…';

      const encodedBody = new URLSearchParams(new FormData(regForm)).toString();
      const isNetlifyOrigin = window.location.hostname.endsWith('netlify.app');

      let succeeded = false;
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 9500);
        try {
          if (isNetlifyOrigin) {
            const res = await fetch('/', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: encodedBody,
              signal: ctrl.signal,
            });
            succeeded = res.ok;
          } else {
            // Works from Desktop file://, localhost, or any mirror domain by posting directly to Netlify Forms
            await fetch(LIVE_NETLIFY_FORM_URL, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: encodedBody,
              signal: ctrl.signal,
            });
            succeeded = true;
          }
        } finally {
          window.clearTimeout(timer);
        }
      } catch (_err) {
        succeeded = false;
      } finally {
        if (regSubmitBtn) regSubmitBtn.disabled = false;
        if (submitSpan) submitSpan.textContent = prevBtnLabel;
      }

      if (!succeeded) {
        if (regErrorMsg) {
          regErrorMsg.textContent =
            'Impossibile completare l’invio in questo momento. Verifica la connessione internet e riprova.';
          regErrorMsg.hidden = false;
        }
        return;
      }

      if (passHolderName) passHolderName.textContent = nome;
      if (passDateVal) passDateVal.textContent = giorno;
      if (passGuestsVal) passGuestsVal.textContent = `${partecipanti} · Ingresso gratuito`;
      if (passRefCode) passRefCode.textContent = passCode;

      regForm.hidden = true;
      if (regConfirmation) regConfirmation.hidden = false;
    });
  }

  // Global keyboard shortcuts (L for 2.6x Loupe, ArrowLeft/ArrowRight & J/K for corridor on Floor 2)
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.composedPath ? e.composedPath()[0] : e.target;
    if (target?.matches?.('input, textarea, select, [contenteditable="true"]')) return;

    if (e.key === 'l' || e.key === 'L') {
      if (Math.abs(currentCam - 2) < 0.48 || (lightbox && lightbox.open)) {
        setLoupeEnabled(!loupeEnabled);
      }
      return;
    }

    if (lightbox?.open || regestoDialog?.open || registerDialog?.open) return;

    if (Math.abs(currentCam - 2) < 0.45 && miniViewMode === 'corridor') {
      if (e.key === 'ArrowRight' || e.key === 'j' || e.key === 'J') {
        if (e.key === 'ArrowRight') e.preventDefault();
        stepMiniCorridorBy(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'k' || e.key === 'K') {
        if (e.key === 'ArrowLeft') e.preventDefault();
        stepMiniCorridorBy(-1);
      }
    }
  });

  // Initial synchronous render of Building, Miniature Galleria Buia, and Hangar 68 Dust
  currentCam = computeTargetCam();
  updateMiniStations3D();
  renderMiniCorridorCanvas(0, 0);
  applyCameraTransform(currentCam);
})();
