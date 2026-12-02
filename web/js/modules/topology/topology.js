/**
 * Qoder Memory Admin - 深空认知引力拓扑主引擎 (Topology Engine)
 * 职责：多星系排布 · 视差星尘与克制星云 · 悬停关联高亮与平滑淡化 · 屏幕空间防重叠微标签
 */
window.QM = window.QM || {};

window.QM.topology = (function() {
  const SYSTEM_TILT_X = 0;
  const CAMERA_DISTANCE = 1100;

  function isUniverseZoomedOut() {
    return (transform.scale || 1.0) < 0.65;
  }

  let canvas, ctx, container;
  let nodes = [];
  let edges = [];
  const nodeMap = new Map();
  const universeGalaxies = [];
  let hoveredNode = null;
  let draggedNode = null;
  let dragStartMouse = { x: 0, y: 0 };
  let grabOffsetX = 0;
  let grabOffsetY = 0;
  const dragSnapshotMap = new Map();

  let focusTarget = null;
  const focusRelatedIds = new Set();
  const hoverRelatedIds = new Set();
  let animationTime = 0;

  let cameraTargetNode = null;
  let cameraTargetPos = null;
  let cameraTargetScale = 1.0;
  let isAutoCameraActive = false;
  let initialScale = 0.85;

  function getDomainCameraScale(cardCount = 10) {
    return cardCount > 25 ? 0.95 : (cardCount > 12 ? 1.05 : 1.15);
  }

  const celestialStore = new Map();
  const transform = { x: 0, y: 0, scale: 0.85 };
  let isDragging = false;
  let dragStart = { x: 0, y: 0 };
  let clickOrigin = { x: 0, y: 0 };
  let isWheelInteracting = false;
  let wheelDebounceTimer = null;
  let hasDomainExpanding = false;
  let hasAlphaSettling = false;

  // 3 层视差深空星尘粒子 (归一化屏幕坐标，平移自动无缝循环)
  const parallaxStars = [];
  const STRATA = [
    { count: 48, depth: 0.14, sizeMin: 0.5, sizeMax: 1.0, alpha: 0.24 },
    { count: 32, depth: 0.34, sizeMin: 0.8, sizeMax: 1.35, alpha: 0.38 },
    { count: 18, depth: 0.60, sizeMin: 1.1, sizeMax: 1.65, alpha: 0.52 }
  ];
  STRATA.forEach(st => {
    for (let i = 0; i < st.count; i++) {
      parallaxStars.push({
        nx: Math.random(),
        ny: Math.random(),
        depth: st.depth,
        size: st.sizeMin + Math.random() * (st.sizeMax - st.sizeMin),
        alpha: st.alpha * (0.65 + Math.random() * 0.55),
        twinklePhase: Math.random() * Math.PI * 2,
        tint: i % 5 === 0 ? 'rgba(186, 230, 253,' : (i % 7 === 0 ? 'rgba(199, 210, 254,' : 'rgba(226, 232, 240,')
      });
    }
  });

  function getStageSize() {
    return {
      w: (canvas && canvas.clientWidth) || window.innerWidth || 1200,
      h: (canvas && canvas.clientHeight) || window.innerHeight || 800
    };
  }

  function getSafeAreaInsets() {
    const headerRect = document.querySelector('header')?.getBoundingClientRect();
    const sideRect = document.getElementById('sidebar-filter')?.getBoundingClientRect();
    const drawerEl = document.getElementById('editor-drawer');
    const isDrawerOpen = drawerEl && drawerEl.classList.contains('open');
    const left = sideRect ? (sideRect.right + 12) : 0;
    const top = headerRect ? (headerRect.bottom + 12) : 0;
    const right = isDrawerOpen ? ((drawerEl.offsetWidth || 560) + 28) : 14;
    return { left, top, right, bottom: 14 };
  }

  function getViewportBounds(padding = 120) {
    if (!container) return null;
    const { w, h } = getStageSize();
    const s = transform.scale || 1.0;
    return {
      minX: -transform.x / s - padding,
      maxX: (w - transform.x) / s + padding,
      minY: -transform.y / s - padding,
      maxY: (h - transform.y) / s + padding,
      w,
      h,
      scale: s
    };
  }

  function getTagHitCategories(activeTag, memories) {
    if (!activeTag) return null;
    const matched = new Set();
    (memories || []).forEach(m => {
      if (m.category && (m.keywords || []).includes(activeTag)) {
        matched.add(m.category);
      }
    });
    return matched;
  }

  function init() {
    canvas = document.getElementById('galaxy-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    container = document.getElementById('galaxy-container');

    window.addEventListener('resize', () => {
      resizeCanvas();
      requestRender();
    });
    resizeCanvas();
    bindEvents();
    bindSpacingControllerEvents();

    window.QM.state.on('effects-changed', (enabled) => {
      if (enabled) startGalaxyLoop();
      else if (!hasAlphaSettling && !hasDomainExpanding && !isAutoCameraActive) stopGalaxyLoop();
    });

    window.QM.state.on('view-changed', (mode) => {
      if (mode === 'galaxy') {
        if (window.QM.state.state.enableEffects) startGalaxyLoop();
        else requestRender();
      } else {
        stopGalaxyLoop();
      }
    });

    window.QM.state.on('planet-spacing-changed', ({ planetId, scale }) => {
      const pNode = nodeMap.get(planetId);
      if (pNode) {
        pNode.satelliteSpacingScale = scale;
        if (!pNode.expansionProgress || pNode.expansionProgress < 1.0) {
          pNode.expansionProgress = 1.0;
        }
        simulateCelestialSystem(true);
        drawGalaxy();
      }
    });

    if (window.QM.state.state.enableEffects) startGalaxyLoop();
    else requestRender();
  }

  function resizeCanvas() {
    if (!canvas || !container) return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = getStageSize();
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!transform.x && !transform.y) {
      const insets = getSafeAreaInsets();
      transform.x = insets.left + (w - insets.left - insets.right) / 2;
      transform.y = insets.top + (h - insets.top - insets.bottom) / 2;
    }
  }

  function fitGalaxyView() {
    if (!container || !nodes.length) return;
    const { w, h } = getStageSize();
    const insets = getSafeAreaInsets();
    const usableW = Math.max(300, w - insets.left - insets.right);
    const usableH = Math.max(260, h - insets.top - insets.bottom);

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    nodes.forEach(n => {
      if (n.type === 'core') {
        const span = n.radius * 3.5;
        minX = Math.min(minX, n.x - span);
        maxX = Math.max(maxX, n.x + span);
        minY = Math.min(minY, n.y - span);
        maxY = Math.max(maxY, n.y + span);
      } else if (n.type === 'domain' && n.celestial) {
        const star = nodeMap.get(n.parentStarId) || { x: 0, y: 0 };
        const dX = (n.celestial.semiMajor || 200) + 120;
        const dY = (n.celestial.semiMinor || 180) + 120;
        minX = Math.min(minX, star.x - dX);
        maxX = Math.max(maxX, star.x + dX);
        minY = Math.min(minY, star.y - dY);
        maxY = Math.max(maxY, star.y + dY);
      }
    });

    if (minX === Infinity) {
      minX = -520; maxX = 520;
      minY = -360; maxY = 360;
    }

    const totalW = (maxX - minX) + 220;
    const totalH = (maxY - minY) + 180;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const idealScale = Math.min(usableW / totalW, usableH / totalH) * 0.94;
    const targetScale = Math.max(0.18, Math.min(0.95, idealScale));
    initialScale = targetScale;

    cameraTargetNode = null;
    cameraTargetPos = { x: centerX, y: centerY };
    cameraTargetScale = targetScale;
    isAutoCameraActive = true;
    startGalaxyLoop();
    requestRender();
  }

  function focusOnGalaxy(galaxyId) {
    if (!galaxyId || galaxyId === 'all') {
      window.QM.state.state.activeGalaxyId = null;
      window.QM.state.state.currentProject = 'all';
      window.QM.utils?.syncNavDropdown?.('galaxy-dd', 'all');
      window.QM.drawer?.closeDrawer();
      hideCelestialCard();
      resetSpacingControllerUI();
      window.QM.sidebar?.render();
      fitGalaxyView();
      return;
    }
    const starNode = nodeMap.get(`star-${galaxyId}`);
    if (starNode) {
      focusTarget = starNode;
      updateFocusRelatedSet();
      cameraTargetNode = starNode;
      cameraTargetPos = null;
      cameraTargetScale = 0.80;
      isAutoCameraActive = true;
      hasDomainExpanding = true;
      hasAlphaSettling = true;
      startGalaxyLoop();
      showCelestialCard(starNode);
      updateSpacingControllerUI(starNode);
      if (window.QM.state.state.viewMode !== 'galaxy') {
        window.QM.drawer?.closeDrawer();
      } else {
        window.QM.drawer?.openCoreDrawer(starNode);
      }
      window.QM.state.state.activeGalaxyId = galaxyId;
      window.QM.state.state.currentProject = galaxyId;
      window.QM.utils?.syncNavDropdown?.('galaxy-dd', galaxyId);
      window.QM.sidebar?.render();
      requestRender();
    }
  }

  function buildGalaxyGraph() {
    nodes = [];
    edges = [];
    nodeMap.clear();
    universeGalaxies.length = 0;

    const state = window.QM.state.state;
    const { CATEGORY_MAP } = window.QM.constants;
    const { stripEmoji } = window.QM.utils;
    const star = window.QM.star;
    const planet = window.QM.planet;
    const satellite = window.QM.satellite;

    let galaxyList = (state.galaxies && state.galaxies.length > 0) ? state.galaxies.slice() : [];
    if (galaxyList.length === 0) {
      galaxyList = [{
        id: state.currentProject || 'default',
        name: state.currentDirName || '意图核心',
        rawName: state.currentDirName || '意图核心',
        count: (state.memories && state.memories.length) || 0,
        scope: state.currentProjectScope || 'project',
        memories: state.memories || []
      }];
    }

    galaxyList.sort((a, b) => (b.count || (b.memories ? b.memories.length : 0)) - (a.count || (a.memories ? a.memories.length : 0)));

    const numGalaxies = galaxyList.length;
    const galaxyPositions = [];
    if (numGalaxies === 1) {
      galaxyPositions.push({ cx: 0, cy: 0 });
    } else {
      galaxyList.forEach((g, idx) => {
        if (idx === 0) {
          galaxyPositions.push({ cx: -80, cy: 0 });
        } else {
          const angle = idx * 2.39996;
          const dist = 1020 + Math.sqrt(idx) * 760 + (g.count > 15 ? 240 : 0);
          galaxyPositions.push({
            cx: Math.cos(angle) * dist - 80,
            cy: Math.sin(angle) * dist
          });
        }
      });
    }

    // 克制低饱和星体星云配色 (opacity 0.08~0.13)
    const GALAXY_COLORS = [
      { name: 'Aurora Cyan',    aura: 'rgba(56, 189, 248, 0.12)',  ring: '#38BDF8' },
      { name: 'Glacial Teal',   aura: 'rgba(94, 234, 212, 0.11)',  ring: '#5EEAD4' },
      { name: 'Stellar Gold',   aura: 'rgba(245, 194, 107, 0.11)', ring: '#F5C26B' },
      { name: 'Nebula Violet',  aura: 'rgba(167, 139, 250, 0.12)', ring: '#A78BFA' },
      { name: 'Coral Rose',     aura: 'rgba(251, 113, 133, 0.10)', ring: '#FB7185' },
      { name: 'Sky Azure',      aura: 'rgba(96, 165, 250, 0.12)',  ring: '#60A5FA' }
    ];

    const tierCapacities = [6, 12, 18, 24, 30, 36, 42];

    galaxyList.forEach((g, gIdx) => {
      const pos = galaxyPositions[gIdx] || { cx: 0, cy: 0 };
      const gColor = GALAXY_COLORS[gIdx % GALAXY_COLORS.length];
      const gMemories = g.memories || [];
      const totalCards = gMemories.length;

      const starNode = star.createStarNode(g, pos.cx, pos.cy);
      starNode.satelliteSpacingScale = window.QM.state.getPlanetSpacing(starNode.id) || 1.0;
      nodes.push(starNode);
      nodeMap.set(starNode.id, starNode);

      const categoriesFound = new Set();
      const catCountMap = new Map();
      gMemories.forEach(m => {
        if (m.category) {
          categoriesFound.add(m.category);
          catCountMap.set(m.category, (catCountMap.get(m.category) || 0) + 1);
        }
      });

      const catList = Array.from(categoriesFound);
      const numDomains = catList.length;
      const domainNodeMap = new Map();

      const R_MIN = totalCards > 30 ? 150 : (totalCards > 10 ? 120 : 95);
      const domainTiers = numDomains > 8 ? 4 : (numDomains > 4 ? 3 : (numDomains > 1 ? 2 : 1));
      const domainSpread = Math.min(150, Math.log2(Math.max(1, numDomains)) * 42);
      const cardSpread = Math.min(130, Math.sqrt(Math.max(0, totalCards)) * 10);
      const R_MAX = Math.min(580, Math.max(R_MIN + 120, R_MIN + domainSpread + cardSpread));
      const tierBandWidth = (R_MAX - R_MIN) / Math.max(domainTiers, 1);
      const galaxyBasePhase = Math.random() * Math.PI * 2;

      const galaxyRadius = R_MAX + 80;
      universeGalaxies.push({
        id: g.id,
        name: stripEmoji(g.name) || g.id,
        rawName: stripEmoji(g.rawName || g.name) || g.id,
        count: totalCards,
        cx: pos.cx,
        cy: pos.cy,
        radius: galaxyRadius,
        starNode,
        colorTheme: gColor
      });

      catList.sort((a, b) => {
        const countA = catCountMap.get(a) || 0;
        const countB = catCountMap.get(b) || 0;
        return countA !== countB ? countA - countB : a.localeCompare(b);
      });

      const tierBuckets = Array.from({ length: domainTiers }, () => []);
      catList.forEach((cat, idx) => {
        const dTier = Math.min(domainTiers - 1, Math.floor((idx / numDomains) * domainTiers));
        tierBuckets[dTier].push(cat);
      });

      tierBuckets.forEach((bucket, dTier) => {
        const tierCount = bucket.length;
        bucket.forEach((cat, idxInTier) => {
          const catCfg = CATEGORY_MAP[cat] || { name: cat, color: '#60A5FA', border: '#3B82F6', core: '#DBEAFE' };
          const cardCount = catCountMap.get(cat) || 0;

          const storeKey = `domain-${g.id}-${cat}`;
          let pStore = celestialStore.get(storeKey);
          if (!pStore) {
            pStore = planet.initPlanetCelestial(cat, idxInTier, tierCount, dTier, domainTiers, tierBandWidth, R_MIN, galaxyBasePhase);
            celestialStore.set(storeKey, pStore);
          }

          const domainNode = planet.createPlanetNode(cat, catCfg, cardCount, pStore, g.id, starNode.radius);
          domainNode.parentStarId = starNode.id;
          domainNode.satelliteSpacingScale = window.QM.state.getPlanetSpacing(domainNode.id) || 1.0;

          nodes.push(domainNode);
          nodeMap.set(domainNode.id, domainNode);
          domainNodeMap.set(cat, domainNode);

          edges.push({
            from: starNode.id,
            to: domainNode.id,
            type: 'hierarchy',
            isChain: false
          });
        });
      });

      const domainUnitsMap = new Map();
      gMemories.forEach(m => {
        const cat = m.category || 'other';
        if (!domainUnitsMap.has(cat)) domainUnitsMap.set(cat, []);
        domainUnitsMap.get(cat).push(m);
      });

      const calcRelationScore = m => {
        let score = 0;
        if (Array.isArray(m.chains)) score += m.chains.length * 2;
        const b = m.body || '';
        const wikiMatches = b.match(/\[\[[^\]]+\]\]/g);
        if (wikiMatches) score += wikiMatches.length * 2;
        const mdMatches = b.match(/\[[^\]]+\]\([^)]+\.md\)/g);
        if (mdMatches) score += mdMatches.length * 2;
        if (Array.isArray(m.keywords)) score += Math.min(5, m.keywords.length * 0.6);
        return score;
      };

      domainUnitsMap.forEach((mList, cat) => {
        const parentDomain = domainNodeMap.get(cat) || starNode;
        const parentOmega = parentDomain.celestial ? parentDomain.celestial.omega : 0.0006;
        const unitCount = mList.length;

        mList.sort((a, b) => calcRelationScore(a) - calcRelationScore(b));

        mList.forEach((m, mIdx) => {
          let mStore = celestialStore.get(m.id);
          const relScore = calcRelationScore(m);
          if (!mStore) {
            mStore = satellite.initSatelliteCelestial(m, mIdx, unitCount, parentOmega, tierCapacities, relScore);
            celestialStore.set(m.id, mStore);
          }

          const unitNode = satellite.createSatelliteNode(m, parentDomain, mStore);
          nodes.push(unitNode);
          nodeMap.set(unitNode.id, unitNode);

          edges.push({
            from: parentDomain.id,
            to: unitNode.id,
            type: 'belongs_to',
            isChain: false
          });
        });
      });

      gMemories.forEach(m => {
        const targetIds = new Set(m.chains || []);
        const wikiMatches = (m.body || '').matchAll(/\[\[([^\]]+)\]\]/g);
        for (const wm of wikiMatches) targetIds.add(wm[1].trim().replace(/\.md$/, ''));

        const mdLinkMatches = (m.body || '').matchAll(/\[([^\]]+)\]\(([^)]+\.md)\)/g);
        for (const mlm of mdLinkMatches) targetIds.add(mlm[2].trim().replace(/\.md$/, ''));

        targetIds.forEach(tId => {
          const targetItem = gMemories.find(item =>
            item.id === tId ||
            item.id === `${g.id}__${tId}` ||
            item.filename === (tId + '.md') ||
            item.filename === tId
          );
          if (targetItem && targetItem.id !== m.id) {
            edges.push({
              from: m.id,
              to: targetItem.id,
              type: 'chain',
              isChain: true
            });
          }
        });
      });
    });

    const kwInvertedIndex = new Map();
    nodes.filter(n => n.type === 'unit' && n.rawItem).forEach(n => {
      const m = n.rawItem;
      (m.keywords || []).forEach(k => {
        if (!k || k.length < 2) return;
        if (!kwInvertedIndex.has(k)) kwInvertedIndex.set(k, []);
        kwInvertedIndex.get(k).push(m.id);
      });
    });

    const candidatePairs = new Map();
    kwInvertedIndex.forEach(idList => {
      if (idList.length > 1 && idList.length <= 25) {
        for (let i = 0; i < idList.length; i++) {
          for (let j = i + 1; j < idList.length; j++) {
            const pairKey = idList[i] < idList[j] ? `${idList[i]}___${idList[j]}` : `${idList[j]}___${idList[i]}`;
            candidatePairs.set(pairKey, (candidatePairs.get(pairKey) || 0) + 1);
          }
        }
      }
    });

    const validPairs = [];
    candidatePairs.forEach((count, key) => {
      if (count >= 2) {
        const [from, to] = key.split('___');
        validPairs.push({ from, to, count });
      }
    });
    validPairs.sort((a, b) => b.count - a.count);
    validPairs.slice(0, 150).forEach(p => {
      edges.push({
        from: p.from,
        to: p.to,
        type: 'shared_keywords',
        isChain: false
      });
    });

    const degreeMap = new Map();
    edges.forEach(e => {
      degreeMap.set(e.from, (degreeMap.get(e.from) || 0) + 1);
      degreeMap.set(e.to, (degreeMap.get(e.to) || 0) + 1);
    });

    nodes.forEach(n => {
      const deg = degreeMap.get(n.id) || 0;
      n.degree = deg;
      if (n.type === 'domain') {
        const parentStar = nodeMap.get(n.parentStarId);
        const starR = parentStar ? parentStar.radius : 26;
        const baseR = planet.calcPlanetRadius ? planet.calcPlanetRadius(n.cardCount || 0, starR) : 20;
        const degBonus = Math.min(5, Math.sqrt(deg) * 1.1);
        n.radius = Math.min(Math.round(starR * 2.5), Math.round(baseR + degBonus));
        n.screenRadius = n.radius;
      } else if (n.type === 'unit') {
        n.radius = Math.round(8.5 + Math.min(4.5, Math.sqrt(deg) * 1.2));
        n.screenRadius = n.radius;
      }
    });

    updateFocusRelatedSet();
    simulateCelestialSystem(true);
    requestRender();
  }

  function collectRelatedSet(rootNode, targetSet) {
    targetSet.clear();
    if (!rootNode) return 0;

    targetSet.add(rootNode.id);
    const primaryGroupIds = new Set([rootNode.id]);

    if (rootNode.type === 'core') {
      nodes.forEach(n => {
        if (n.type === 'domain' && n.parentStarId === rootNode.id) {
          primaryGroupIds.add(n.id);
          targetSet.add(n.id);
        } else if (n.type === 'unit' && (n.galaxyId === rootNode.galaxyId || n.projectId === rootNode.galaxyId)) {
          primaryGroupIds.add(n.id);
          targetSet.add(n.id);
        }
      });
    } else if (rootNode.type === 'domain') {
      if (rootNode.parentStarId) {
        primaryGroupIds.add(rootNode.parentStarId);
        targetSet.add(rootNode.parentStarId);
      }
      nodes.forEach(n => {
        if (n.type === 'unit' && n.parentId === rootNode.id) {
          primaryGroupIds.add(n.id);
          targetSet.add(n.id);
        }
      });
    } else {
      if (rootNode.parentId) {
        primaryGroupIds.add(rootNode.parentId);
        targetSet.add(rootNode.parentId);
        const pNode = nodeMap.get(rootNode.parentId);
        if (pNode && pNode.parentStarId) {
          primaryGroupIds.add(pNode.parentStarId);
          targetSet.add(pNode.parentStarId);
        }
      }
    }

    const externalRelatedIds = new Set();
    edges.forEach(e => {
      const fromIn = primaryGroupIds.has(e.from);
      const toIn = primaryGroupIds.has(e.to);
      if (fromIn && !toIn) externalRelatedIds.add(e.to);
      else if (!fromIn && toIn) externalRelatedIds.add(e.from);
    });

    externalRelatedIds.forEach(extId => {
      targetSet.add(extId);
      const extNode = nodeMap.get(extId);
      if (extNode) {
        if (extNode.type === 'unit' && extNode.parentId) {
          targetSet.add(extNode.parentId);
          const pDomain = nodeMap.get(extNode.parentId);
          if (pDomain && pDomain.parentStarId) targetSet.add(pDomain.parentStarId);
        } else if (extNode.type === 'domain' && extNode.parentStarId) {
          targetSet.add(extNode.parentStarId);
        }
      }
    });

    return externalRelatedIds.size;
  }

  function updateHoverRelatedSet() {
    collectRelatedSet(hoveredNode, hoverRelatedIds);
    hasAlphaSettling = true;
    startGalaxyLoop();
  }

  function updateFocusRelatedSet() {
    const hudText = document.getElementById('hud-text');
    const hudIndicator = document.getElementById('hud-indicator');
    const { stripEmoji } = window.QM.utils;

    if (!focusTarget) {
      focusRelatedIds.clear();
      if (hudText) hudText.innerText = '宏观全宇宙引力网络就绪 · 多星系拓扑待命';
      if (hudIndicator) {
        hudIndicator.style.background = '';
        hudIndicator.style.boxShadow = '';
      }
      window.QM.sidebar?.renderTagCloud?.();
      hasAlphaSettling = true;
      startGalaxyLoop();
      return;
    }

    const extCount = collectRelatedSet(focusTarget, focusRelatedIds);
    const extNote = extCount > 0 ? ` · 跨星系关联 ${extCount} 个星体` : '';
    const displayName = stripEmoji(focusTarget.name);

    if (focusTarget.type === 'core') {
      if (hudText) hudText.innerText = `聚焦【${displayName}】星系恒星${extNote}`;
    } else if (focusTarget.type === 'domain') {
      if (hudText) hudText.innerText = `聚焦主题认知行星：【${displayName}】${extNote}`;
    } else {
      if (hudText) hudText.innerText = `聚焦记忆切片：${displayName}${extNote}`;
    }

    if (hudIndicator) {
      hudIndicator.style.background = 'var(--aurora-cyan)';
      hudIndicator.style.boxShadow = '0 0 8px rgba(var(--aurora-cyan-rgb), 0.7)';
    }

    hasAlphaSettling = true;
    startGalaxyLoop();
    window.QM.sidebar?.renderTagCloud?.();
  }

  function getFocusedRelatedMemories() {
    if (!focusTarget) return null;
    const relatedMemories = [];
    const seenMemoryIds = new Set();
    nodes.forEach(n => {
      if (n.type === 'unit' && n.rawItem && focusRelatedIds.has(n.id)) {
        if (!seenMemoryIds.has(n.rawItem.id)) {
          seenMemoryIds.add(n.rawItem.id);
          relatedMemories.push(n.rawItem);
        }
      }
    });
    return relatedMemories;
  }

  function isNodeDimmed(node, tagHitCategories = null) {
    if (!node) return false;
    if (hoveredNode) {
      if (hoveredNode.id === node.id || hoverRelatedIds.has(node.id)) return false;
      return true;
    }

    const { activeTag, searchQuery, activeCategory, memories, activeGalaxyId, officialCategory } = window.QM.state.state;

    if (activeTag) {
      let isTagHit = false;
      if (node.type === 'unit') {
        isTagHit = node.rawItem ? (node.rawItem.keywords || []).includes(activeTag) : false;
      } else if (node.type === 'domain') {
        isTagHit = tagHitCategories
          ? tagHitCategories.has(node.categoryKey)
          : (memories || []).some(m => m.category === node.categoryKey && (m.keywords || []).includes(activeTag));
      } else if (node.type === 'core') {
        isTagHit = true;
      }
      return !isTagHit;
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = (node.name || '').toLowerCase().includes(q);
      const matchBody = node.rawItem ? (node.rawItem.body || '').toLowerCase().includes(q) : false;
      const matchDesc = node.rawItem ? (node.rawItem.description || '').toLowerCase().includes(q) : false;
      const matchKw = node.rawItem ? (node.rawItem.keywords || []).some(k => k.toLowerCase().includes(q)) : false;
      if (!(matchName || matchBody || matchDesc || matchKw)) return true;
    }

    if (focusTarget) {
      if (node.id === focusTarget.id || focusRelatedIds.has(node.id)) return false;
      return true;
    }

    if (activeGalaxyId && activeGalaxyId !== 'all' && node.galaxyId && node.galaxyId !== activeGalaxyId) {
      return true;
    }

    if (activeCategory && activeCategory !== 'all') {
      if (node.type === 'core') return false;
      if (node.type === 'domain' && node.categoryKey !== activeCategory) return true;
      if (node.type === 'unit' && node.rawItem && node.rawItem.category !== activeCategory) return true;
    }

    if (officialCategory && officialCategory !== 'all') {
      const { OFFICIAL_CATEGORIES } = window.QM.constants || {};
      const targetGroup = OFFICIAL_CATEGORIES?.[officialCategory];
      const allowedSubs = targetGroup ? new Set(targetGroup.subs || []) : null;

      if (node.type === 'core') return false;
      if (node.type === 'domain') {
        if (!(allowedSubs ? allowedSubs.has(node.categoryKey) : false)) return true;
      } else if (node.type === 'unit' && node.rawItem) {
        if (!(allowedSubs ? allowedSubs.has(node.rawItem.category) : false)) return true;
      }
    }

    return false;
  }

  function simulateCelestialSystem(forceFull = false) {
    const { enableEffects, activeTag, memories } = window.QM.state.state;
    if (enableEffects) {
      animationTime += 1;
    }

    const star = window.QM.star;
    const planet = window.QM.planet;
    const satellite = window.QM.satellite;

    const activeStarId = (focusTarget && focusTarget.type === 'core') ? focusTarget.id : null;
    nodes.filter(n => n.type === 'core').forEach(c => {
      c.satelliteSpacingScale = window.QM.state.getPlanetSpacing(c.id) || c.satelliteSpacingScale || 1.0;
      const starTargetExp = (c.id === activeStarId) ? 1.0 : 0.0;
      c.expansionProgress = (c.expansionProgress || 0) + (starTargetExp - (c.expansionProgress || 0)) * 0.08;
      star?.simulateStar(c, enableEffects);
    });

    let activeDomainId = null;
    const selPlanet = window.QM.state?.state?.selectedPlanet;
    if (focusTarget) {
      if (focusTarget.type === 'domain') activeDomainId = focusTarget.id;
      else if (focusTarget.type === 'unit' && focusTarget.parentId) activeDomainId = focusTarget.parentId;
    } else if (selPlanet) {
      activeDomainId = selPlanet.id;
    }

    hasDomainExpanding = false;
    nodes.forEach(n => {
      if (n.type !== 'domain' && n.type !== 'core') return;
      const anchorId = (n.type === 'core') ? activeStarId : activeDomainId;
      const targetExp = (n.id === anchorId) ? 1.0 : 0.0;
      if (Math.abs(targetExp - (n.expansionProgress || 0)) > 0.005) {
        hasDomainExpanding = true;
      }
    });

    const hasUnpositionedNodes = nodes.some(n => n.type !== 'core' && n.screenX === 0 && n.screenY === 0);
    const shouldSimulateDynamics = forceFull || hasUnpositionedNodes || enableEffects || Boolean(draggedNode) || hasDomainExpanding;

    if (shouldSimulateDynamics) {
      nodes.forEach(n => {
        if (n.type !== 'domain') return;
        const isBeingDragged = draggedNode && (draggedNode === n || (draggedNode.type === 'domain' && n.parentId === draggedNode.id));
        const parentStar = nodeMap.get(n.parentStarId);
        n.satelliteSpacingScale = window.QM.state.getPlanetSpacing(n.id) || n.satelliteSpacingScale || 1.0;
        n.galaxySpacingMult = planet.getGalaxySpacingMultiplier(parentStar);
        planet.simulatePlanet(n, isBeingDragged, activeDomainId, SYSTEM_TILT_X, CAMERA_DISTANCE, enableEffects, parentStar);
      });

      const isFar = isUniverseZoomedOut();
      nodes.forEach(n => {
        if (n.type !== 'unit') return;
        if (isFar && !focusTarget && !hoveredNode && !forceFull && n.screenX !== 0) return;
        const isBeingDragged = draggedNode && (draggedNode === n || (draggedNode.type === 'domain' && n.parentId === draggedNode.id));
        const parentDomain = nodeMap.get(n.parentId);
        satellite.simulateSatellite(n, parentDomain, isBeingDragged, SYSTEM_TILT_X, CAMERA_DISTANCE, enableEffects);
      });
    }

    // 节点透明度平滑过渡 (Dimming Effect)
    const tagHitCategories = getTagHitCategories(activeTag, memories);
    hasAlphaSettling = false;
    nodes.forEach(n => {
      const targetAlpha = isNodeDimmed(n, tagHitCategories) ? 0.16 : 1.0;
      const cur = (typeof n.renderAlpha === 'number') ? n.renderAlpha : 1.0;
      const diff = targetAlpha - cur;
      if (Math.abs(diff) > 0.01) {
        n.renderAlpha = cur + diff * 0.18;
        hasAlphaSettling = true;
      } else {
        n.renderAlpha = targetAlpha;
      }
    });

    // 悬浮玻璃岛安全视区运镜插值
    if (isAutoCameraActive && container) {
      const panLerp = 0.12;
      const { w: stageW, h: stageH } = getStageSize();
      const insets = getSafeAreaInsets();
      const effectiveW = Math.max(stageW - insets.left - insets.right, 280);
      const effectiveH = Math.max(stageH - insets.top - insets.bottom, 240);
      const targetCenterX = insets.left + effectiveW / 2;
      const targetCenterY = insets.top + effectiveH / 2;

      let targetX = 0, targetY = 0;
      if (cameraTargetNode) {
        targetX = cameraTargetNode.screenX;
        targetY = cameraTargetNode.screenY;
      } else if (cameraTargetPos) {
        targetX = cameraTargetPos.x;
        targetY = cameraTargetPos.y;
      }

      const curScale = transform.scale || 1.0;
      let curCamX = (targetCenterX - transform.x) / curScale;
      let curCamY = (targetCenterY - transform.y) / curScale;

      curCamX += (targetX - curCamX) * panLerp;
      curCamY += (targetY - curCamY) * panLerp;
      transform.scale += (cameraTargetScale - curScale) * panLerp;

      transform.x = targetCenterX - curCamX * transform.scale;
      transform.y = targetCenterY - curCamY * transform.scale;

      const scaleDist = Math.abs(cameraTargetScale - transform.scale);
      const worldDist = Math.hypot(targetX - curCamX, targetY - curCamY);

      if (scaleDist < 0.003 && worldDist < 0.8) {
        transform.scale = cameraTargetScale;
        transform.x = targetCenterX - targetX * cameraTargetScale;
        transform.y = targetCenterY - targetY * cameraTargetScale;
        isAutoCameraActive = false;
        cameraTargetNode = null;
        cameraTargetPos = null;
      }
    }
  }

  function drawGalaxy() {
    if (!ctx || !container) return;

    if (nodes.some(n => n.type !== 'core' && n.screenX === 0 && n.screenY === 0)) {
      simulateCelestialSystem(true);
    }

    const dpr = window.devicePixelRatio || 1;
    const { w, h } = getStageSize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. 屏幕空间视差星尘背景
    drawParallaxStars(w, h);

    const { activeTag, memories } = window.QM.state.state;
    const tagHitCategories = getTagHitCategories(activeTag, memories);
    const bounds = getViewportBounds(120);
    const nodeDimmedMap = new Map();
    nodes.forEach(n => {
      nodeDimmedMap.set(n.id, isNodeDimmed(n, tagHitCategories));
    });

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);

    // 2. 世界空间克制星云光斑
    drawDeepSpaceNebulae(bounds);
    // 3. 引力椭圆轨道
    drawOrbits(bounds, nodeDimmedMap);
    // 4. 半透明发光丝线连接
    drawEdges(bounds, nodeDimmedMap);
    // 5. 天体球体与光环
    drawCelestialBodies(bounds, nodeDimmedMap, tagHitCategories);

    ctx.restore();

    // 6. 屏幕空间防重叠毛玻璃微标签
    drawLabelsOverlay(w, h, nodeDimmedMap, tagHitCategories);
  }

  function drawParallaxStars(w, h) {
    ctx.save();
    parallaxStars.forEach(st => {
      const sx = (((st.nx * w + transform.x * st.depth) % w) + w) % w;
      const sy = (((st.ny * h + transform.y * st.depth) % h) + h) % h;
      const twinkle = 0.82 + 0.18 * Math.sin(animationTime * 0.02 + st.twinklePhase);
      ctx.beginPath();
      ctx.arc(sx, sy, st.size, 0, Math.PI * 2);
      ctx.fillStyle = `${st.tint} ${(st.alpha * twinkle).toFixed(3)})`;
      ctx.fill();
    });
    ctx.restore();
  }

  function drawDeepSpaceNebulae(bounds) {
    ctx.save();
    universeGalaxies.forEach(g => {
      const cx = g.cx;
      const cy = g.cy;
      const nebR = g.radius;

      if (bounds) {
        if (cx + nebR < bounds.minX || cx - nebR > bounds.maxX || cy + nebR < bounds.minY || cy - nebR > bounds.maxY) {
          return;
        }
      }

      const nebulaGrad = ctx.createRadialGradient(cx, cy, nebR * 0.08, cx, cy, nebR);
      const auraColor = (g.colorTheme && g.colorTheme.aura) || 'rgba(56, 189, 248, 0.11)';
      nebulaGrad.addColorStop(0, auraColor);
      nebulaGrad.addColorStop(0.45, auraColor.replace(/[\d.]+\)$/, '0.045)'));
      nebulaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.beginPath();
      ctx.arc(cx, cy, nebR, 0, Math.PI * 2);
      ctx.fillStyle = nebulaGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, nebR * 0.94, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
      ctx.lineWidth = 0.6;
      ctx.setLineDash([2, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
    });
    ctx.restore();
  }

  function drawOrbits(bounds, nodeDimmedMap) {
    nodes.forEach(n => {
      if (n.type !== 'domain' || !n.celestial) return;
      const parentStar = nodeMap.get(n.parentStarId);
      const isRelated = focusRelatedIds.has(n.id) || hoverRelatedIds.has(n.id) || (focusTarget && focusTarget.id === n.id) || (hoveredNode && hoveredNode.id === n.id);
      const isDimmed = nodeDimmedMap ? Boolean(nodeDimmedMap.get(n.id)) : isNodeDimmed(n);
      window.QM.planet?.drawPlanetOrbit(ctx, n, isRelated, SYSTEM_TILT_X, isDimmed, parentStar);
    });
  }

  function strokeFilamentCurve(fx, fy, tx, ty, curvature = 0.14) {
    const mx = (fx + tx) / 2;
    const my = (fy + ty) / 2;
    const dx = tx - fx;
    const dy = ty - fy;
    const cpx = mx - dy * curvature;
    const cpy = my + dx * curvature;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(cpx, cpy, tx, ty);
    return { cpx, cpy };
  }

  function drawEdges(bounds, nodeDimmedMap) {
    ctx.save();
    const { activeTag, searchQuery, activeCategory, officialCategory } = window.QM.state.state;
    const isFilterActive = Boolean(activeTag || searchQuery || activeCategory !== 'all' || (officialCategory && officialCategory !== 'all'));
    const isFocusActive = Boolean(focusTarget || hoveredNode);

    const normalPath = new Path2D();
    const activeFilaments = [];
    const kwFilaments = [];
    const chainEdgesList = [];

    edges.forEach(e => {
      const fromNode = nodeMap.get(e.from);
      const toNode = nodeMap.get(e.to);
      if (!fromNode || !toNode) return;

      const fx = fromNode.screenX;
      const fy = fromNode.screenY;
      const tx = toNode.screenX;
      const ty = toNode.screenY;

      if (bounds) {
        if ((fx < bounds.minX && tx < bounds.minX) ||
            (fx > bounds.maxX && tx > bounds.maxX) ||
            (fy < bounds.minY && ty < bounds.minY) ||
            (fy > bounds.maxY && ty > bounds.maxY)) {
          return;
        }
      }

      const fromDimmed = nodeDimmedMap ? Boolean(nodeDimmedMap.get(fromNode.id)) : isNodeDimmed(fromNode);
      const toDimmed = nodeDimmedMap ? Boolean(nodeDimmedMap.get(toNode.id)) : isNodeDimmed(toNode);

      const isFar = isUniverseZoomedOut();
      const isSatelliteEdge = fromNode.type === 'unit' || toNode.type === 'unit';
      if (isFar && isSatelliteEdge) {
        const isHoverLink = hoveredNode && (hoverRelatedIds.has(e.from) && hoverRelatedIds.has(e.to));
        const isFocusLink = focusTarget && (focusRelatedIds.has(e.from) && focusRelatedIds.has(e.to));
        if (!isHoverLink && !isFocusLink) return;
      }

      if (isFilterActive && (fromDimmed || toDimmed)) return;

      const isHoverEdge = Boolean(hoveredNode && hoverRelatedIds.has(e.from) && hoverRelatedIds.has(e.to));
      const isFocusEdge = Boolean(focusTarget && focusRelatedIds.has(e.from) && focusRelatedIds.has(e.to));
      const isActivePath = isHoverEdge || isFocusEdge;

      if (isFocusActive && !isActivePath && (fromDimmed || toDimmed)) {
        // 未激活的暗化边保持极弱存在感，不抢视觉重心
        if (e.type === 'shared_keywords') return;
      }

      if (e.isChain) {
        chainEdgesList.push({ fromNode, toNode, isActivePath });
      } else if (e.type === 'shared_keywords') {
        if (isActivePath) kwFilaments.push({ fx, fy, tx, ty, isHoverEdge });
      } else {
        if (isActivePath) {
          activeFilaments.push({ fx, fy, tx, ty });
        } else {
          normalPath.moveTo(fx, fy);
          normalPath.lineTo(tx, ty);
        }
      }
    });

    // 1. 普通层级丝线
    ctx.strokeStyle = isFocusActive ? 'rgba(148, 163, 184, 0.06)' : 'rgba(148, 163, 184, 0.13)';
    ctx.lineWidth = 0.65;
    ctx.stroke(normalPath);

    // 2. 高亮关联路径发光丝线 (极细半透明双层光丝)
    if (activeFilaments.length) {
      const activePath = new Path2D();
      activeFilaments.forEach(({ fx, fy, tx, ty }) => {
        activePath.moveTo(fx, fy);
        activePath.lineTo(tx, ty);
      });
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.lineWidth = 2.6;
      ctx.stroke(activePath);

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
      ctx.lineWidth = 0.9;
      ctx.stroke(activePath);
    }

    // 3. 关键词关联弧形丝线
    kwFilaments.forEach(({ fx, fy, tx, ty, isHoverEdge }) => {
      strokeFilamentCurve(fx, fy, tx, ty, 0.12);
      ctx.strokeStyle = isHoverEdge ? 'rgba(167, 139, 250, 0.58)' : 'rgba(129, 140, 248, 0.36)';
      ctx.lineWidth = isHoverEdge ? 1.0 : 0.75;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // 4. 链式脉冲激活流 (优雅曲线 + 冰川青微粒脉冲)
    chainEdgesList.forEach(({ fromNode, toNode, isActivePath }) => {
      const fx = fromNode.screenX, fy = fromNode.screenY;
      const tx = toNode.screenX, ty = toNode.screenY;
      const { cpx, cpy } = strokeFilamentCurve(fx, fy, tx, ty, 0.16);
      ctx.strokeStyle = isActivePath ? 'rgba(94, 234, 212, 0.82)' : 'rgba(94, 234, 212, 0.28)';
      ctx.lineWidth = isActivePath ? 1.25 : 0.8;
      ctx.stroke();

      const t = (animationTime * 0.014) % 1.0;
      const oneMinusT = 1 - t;
      const px = oneMinusT * oneMinusT * fx + 2 * oneMinusT * t * cpx + t * t * tx;
      const py = oneMinusT * oneMinusT * fy + 2 * oneMinusT * t * cpy + t * t * ty;
      ctx.beginPath();
      ctx.arc(px, py, isActivePath ? 2.4 : 1.7, 0, Math.PI * 2);
      ctx.fillStyle = '#5EEAD4';
      ctx.fill();
    });

    ctx.restore();
  }

  function drawCelestialBodies(bounds, nodeDimmedMap, tagHitCategories = null) {
    const { activeTag } = window.QM.state.state;
    const hasFocus = Boolean(focusTarget || hoveredNode);

    const isFar = isUniverseZoomedOut();
    const visibleNodes = nodes.filter(n => {
      if (isFar && n.type === 'unit') {
        const isKeep =
          (focusTarget && (focusTarget.id === n.id || focusRelatedIds.has(n.id))) ||
          (hoveredNode && (hoveredNode.id === n.id || hoverRelatedIds.has(n.id)));
        if (!isKeep) return false;
      }
      if (!bounds) return true;
      const extraMargin = n.type === 'core' ? 160 : (n.type === 'domain' ? 80 : 32);
      const r = (n.screenRadius || n.radius || 12) + extraMargin;
      return (
        n.screenX + r >= bounds.minX &&
        n.screenX - r <= bounds.maxX &&
        n.screenY + r >= bounds.minY &&
        n.screenY - r <= bounds.maxY
      );
    });

    visibleNodes.sort((a, b) => (a.z || 0) - (b.z || 0));

    const star = window.QM.star;
    const planet = window.QM.planet;
    const satellite = window.QM.satellite;

    visibleNodes.forEach(n => {
      const isCore = n.type === 'core';
      const isDomain = n.type === 'domain';
      const isUnit = n.type === 'unit';
      const isFocus = Boolean(focusTarget && focusTarget.id === n.id);
      const isHover = Boolean(hoveredNode && hoveredNode.id === n.id);
      const isRelated = focusRelatedIds.has(n.id) || hoverRelatedIds.has(n.id);
      const isDimmed = nodeDimmedMap ? Boolean(nodeDimmedMap.get(n.id)) : isNodeDimmed(n, tagHitCategories);

      let isTagHit = false;
      if (activeTag) {
        if (isUnit) isTagHit = n.rawItem ? (n.rawItem.keywords || []).includes(activeTag) : false;
        else if (isDomain) isTagHit = tagHitCategories ? tagHitCategories.has(n.categoryKey) : false;
        else if (isCore) isTagHit = true;
      }

      const nodeAlpha = typeof n.renderAlpha === 'number' ? n.renderAlpha : (isDimmed ? 0.16 : 1.0);

      ctx.save();
      ctx.translate(n.screenX, n.screenY);
      ctx.globalAlpha = nodeAlpha;

      if (isCore) {
        star?.drawStar(ctx, n, animationTime, isDimmed, isFocus, isHover);
      } else if (isDomain) {
        planet?.drawPlanet(ctx, n, isFocus, isHover, isRelated, isDimmed);
      } else if (isUnit) {
        satellite?.drawSatellite(ctx, n, isFocus, isHover, isRelated, activeTag, isTagHit, isDimmed, hasFocus);
      }

      ctx.restore();
    });
  }

  /**
   * 屏幕空间防重叠毛玻璃微标签调度器
   * 仅在悬浮/选中/放大到一定层级时展示副标题，碰撞矩形互斥防止文字重叠
   */
  function drawLabelsOverlay(w, h, nodeDimmedMap, tagHitCategories = null) {
    if (!ctx || !container) return;

    const scale = transform.scale || 1.0;
    const insets = getSafeAreaInsets();
    const { activeTag } = window.QM.state.state;
    const { CATEGORY_MAP } = window.QM.constants;
    const { stripEmoji } = window.QM.utils;
    const placedBoxes = [];

    const overlaps = (box) => {
      for (let i = 0; i < placedBoxes.length; i++) {
        const b = placedBoxes[i];
        if (box.x < b.x + b.w + 6 && box.x + box.w + 6 > b.x &&
            box.y < b.y + b.h + 5 && box.y + box.h + 5 > b.y) {
          return true;
        }
      }
      return false;
    };

    const truncate = (str, maxLen) => {
      if (!str) return '';
      return str.length > maxLen ? (str.slice(0, maxLen) + '…') : str;
    };

    const candidates = [];
    nodes.forEach(n => {
      const sp = getNodeScreenPos(n);
      if (sp.x < insets.left - 20 || sp.x > w - insets.right + 20 || sp.y < insets.top - 10 || sp.y > h - 10) {
        return;
      }

      const isHover = Boolean(hoveredNode && hoveredNode.id === n.id);
      const isFocus = Boolean(focusTarget && focusTarget.id === n.id);
      const isRelated = focusRelatedIds.has(n.id) || hoverRelatedIds.has(n.id);
      const isDimmed = nodeDimmedMap ? Boolean(nodeDimmedMap.get(n.id)) : false;
      const alpha = typeof n.renderAlpha === 'number' ? n.renderAlpha : (isDimmed ? 0.16 : 1.0);

      if (alpha < 0.25 && !isHover && !isFocus) return;

      let isTagHit = false;
      if (activeTag) {
        if (n.type === 'unit') isTagHit = n.rawItem ? (n.rawItem.keywords || []).includes(activeTag) : false;
        else if (n.type === 'domain') isTagHit = tagHitCategories ? tagHitCategories.has(n.categoryKey) : false;
      }

      if (n.type === 'unit') {
        const showUnit = isHover || isFocus || isTagHit || isRelated || scale >= 0.90;
        if (!showUnit) return;
      }

      let priority = 5;
      if (isHover) priority = 0;
      else if (isFocus) priority = 1;
      else if (n.type === 'core') priority = 2;
      else if (n.type === 'domain' || isTagHit) priority = 3;
      else if (isRelated) priority = 4;

      candidates.push({ node: n, sp, priority, isHover, isFocus, isRelated, isTagHit, alpha });
    });

    candidates.sort((a, b) => a.priority - b.priority);

    ctx.save();
    const fontFamily = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif';

    candidates.forEach(item => {
      const { node: n, sp, isHover, isFocus, isTagHit, alpha } = item;
      const showSub = isHover || isFocus || (n.type !== 'unit' && scale >= 1.15);
      const cleanName = stripEmoji(n.name || '');

      const title = (isHover || isFocus)
        ? cleanName
        : truncate(cleanName, n.type === 'core' ? 22 : (n.type === 'domain' ? 14 : 15));
      if (!title) return;

      let subtitle = '';
      if (showSub) {
        if (n.type === 'core') {
          subtitle = n.cardCount > 0 ? `${n.cardCount} 篇记忆切片` : '初始星系';
        } else if (n.type === 'domain') {
          subtitle = `${n.cardCount || 0} 篇切片`;
        } else if (n.rawItem) {
          const catCfg = CATEGORY_MAP[n.rawItem.category];
          const catName = catCfg ? catCfg.name : (n.rawItem.category || '切片');
          const trackLabel = n.rawItem.storeType === 'agent' ? 'Agent' : 'IDE';
          subtitle = `${catName} · ${trackLabel}`;
        }
      }

      ctx.font = (isHover || isFocus || n.type === 'core')
        ? `600 11.5px ${fontFamily}`
        : `500 10.5px ${fontFamily}`;
      const titleW = ctx.measureText(title).width;

      let subW = 0;
      if (subtitle) {
        ctx.font = `500 9.5px ${fontFamily}`;
        subW = ctx.measureText(subtitle).width;
      }

      const padX = subtitle ? 11 : 9;
      const pillW = Math.max(titleW, subW) + padX * 2;
      const pillH = subtitle ? 36 : 21;
      const gapY = isHover || isFocus ? 10 : 7;

      // 默认放置于节点上方(悬停/选中)或下方(常规)，若超出边界自动翻转
      let bx = sp.x - pillW / 2;
      let by = (isHover || isFocus) ? (sp.y - sp.r - gapY - pillH) : (sp.y + sp.r + gapY);

      bx = Math.max(insets.left + 4, Math.min(w - insets.right - pillW - 4, bx));
      if (by < insets.top + 4) by = sp.y + sp.r + gapY;
      if (by + pillH > h - 10) by = sp.y - sp.r - gapY - pillH;

      const box = { x: bx, y: by, w: pillW, h: pillH };
      if (!isHover && !isFocus && overlaps(box)) return;
      placedBoxes.push(box);

      ctx.save();
      ctx.globalAlpha = (isHover || isFocus) ? 1.0 : Math.min(1, alpha + 0.08);

      // 毛玻璃微标签背板
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, pillW, pillH, subtitle ? 9 : 999);
      else ctx.rect(bx, by, pillW, pillH);

      ctx.fillStyle = (isHover || isFocus) ? 'rgba(9, 13, 24, 0.86)' : 'rgba(9, 13, 24, 0.68)';
      ctx.fill();

      const accentStroke = isHover || isFocus
        ? 'rgba(56, 189, 248, 0.58)'
        : (isTagHit ? 'rgba(167, 139, 250, 0.52)' : 'rgba(255, 255, 255, 0.10)');
      ctx.strokeStyle = accentStroke;
      ctx.lineWidth = isHover || isFocus ? 1.0 : 0.75;
      ctx.stroke();

      // 标题排版
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = (isHover || isFocus || n.type === 'core')
        ? `600 11.5px ${fontFamily}`
        : `500 10.5px ${fontFamily}`;
      ctx.fillStyle = (isHover || isFocus)
        ? '#F4F7FF'
        : (n.type === 'core' ? '#F5C26B' : (isTagHit ? '#C4B5FD' : '#E2E8F0'));

      const titleY = subtitle ? (by + 12) : (by + pillH / 2 + 0.5);
      ctx.fillText(title, bx + pillW / 2, titleY);

      if (subtitle) {
        ctx.font = `500 9.5px ${fontFamily}`;
        ctx.fillStyle = '#94A3B8';
        ctx.fillText(subtitle, bx + pillW / 2, by + 25.5);
      }

      ctx.restore();
    });

    ctx.restore();
  }

  let animLoopId = null;
  let isRenderPending = false;

  function requestRender() {
    if (animLoopId) return;
    if (!isRenderPending) {
      isRenderPending = true;
      requestAnimationFrame(() => {
        isRenderPending = false;
        if (window.QM.state.state.viewMode === 'galaxy') {
          drawGalaxy();
        }
      });
    }
  }

  function startGalaxyLoop() {
    if (animLoopId) return;
    function loop() {
      const { viewMode, enableEffects } = window.QM.state.state;
      const isStillAnimating = Boolean(enableEffects || isAutoCameraActive || hasDomainExpanding || hasAlphaSettling);
      if (viewMode === 'galaxy' && isStillAnimating) {
        simulateCelestialSystem();
        drawGalaxy();
        animLoopId = requestAnimationFrame(loop);
      } else {
        animLoopId = null;
      }
    }
    animLoopId = requestAnimationFrame(loop);
  }

  function stopGalaxyLoop() {
    if (animLoopId) {
      cancelAnimationFrame(animLoopId);
      animLoopId = null;
    }
  }

  function getNodeAtScreen(sx, sy) {
    const worldPos = screenToWorld(sx, sy);
    const sorted = [...nodes].sort((a, b) => {
      const priority = { unit: 3, domain: 2, core: 1 };
      if (priority[a.type] !== priority[b.type]) return priority[b.type] - priority[a.type];
      return (b.z || 0) - (a.z || 0);
    });

    const isFar = isUniverseZoomedOut();
    for (const n of sorted) {
      if (isFar && n.type === 'unit') {
        const isKeep =
          (focusTarget && (focusTarget.id === n.id || focusRelatedIds.has(n.id))) ||
          (hoveredNode && (hoveredNode.id === n.id || hoverRelatedIds.has(n.id)));
        if (!isKeep) continue;
      }
      const hitMargin = n.type === 'unit' ? 8 : (n.type === 'domain' ? 10 : 12);
      const hitR = (n.screenRadius || n.radius) + hitMargin;
      const dist = Math.hypot(worldPos.x - n.screenX, worldPos.y - n.screenY);
      if (dist <= hitR) return n;
    }
    return null;
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - transform.x) / transform.scale,
      y: (sy - transform.y) / transform.scale
    };
  }

  function getNodeScreenPos(node) {
    if (!node) return { x: 0, y: 0, r: 0 };
    return {
      x: transform.x + node.screenX * transform.scale,
      y: transform.y + node.screenY * transform.scale,
      r: (node.screenRadius || node.radius) * transform.scale
    };
  }

  let currentCardNode = null;

  function showCelestialCard(node) {
    if (!node) return;
    currentCardNode = node;
    const cardEl = document.getElementById('celestial-card');
    const badgeDot = document.getElementById('c-card-dot');
    const typeEl = document.getElementById('c-card-type');
    const titleEl = document.getElementById('c-card-title');
    const subEl = document.getElementById('c-card-sub');
    const descEl = document.getElementById('c-card-desc');
    const tagsEl = document.getElementById('c-card-tags');
    const openBtn = document.getElementById('c-card-open-btn');

    if (!cardEl) return;

    const state = window.QM.state.state;
    const constants = window.QM.constants;
    const { escapeHtml, stripEmoji, icon } = window.QM.utils;

    if (node.type === 'core') {
      if (typeEl) typeEl.innerText = '星系意图恒星';
      if (badgeDot) {
        badgeDot.style.background = '#F5C26B';
        badgeDot.style.boxShadow = '0 0 8px rgba(245, 194, 107, 0.7)';
      }
      if (titleEl) titleEl.innerText = stripEmoji(node.name);
      if (subEl) subEl.innerText = `宏观星系 · ${node.cardCount || 0} 篇切片`;
      if (descEl) descEl.innerText = `承载【${stripEmoji(node.name)}】工程全局意图架构与认知引力中心，所属规约与避坑经验受其牵引。`;
      if (tagsEl) {
        const projMemories = state.memories.filter(m => m.projectId === node.galaxyId);
        const allKeywords = Array.from(new Set(projMemories.flatMap(m => m.keywords || []))).slice(0, 8);
        tagsEl.innerHTML = allKeywords.map(k => `<span class="c-card-tag">${escapeHtml(k)}</span>`).join('');
      }
      if (openBtn) openBtn.innerHTML = `${icon('book-open', 'qm-icon-sm')}<span>查看索引</span>`;
    } else if (node.type === 'domain') {
      const color = node.color || '#38BDF8';
      if (typeEl) typeEl.innerText = '主题认知行星';
      if (badgeDot) {
        badgeDot.style.background = color;
        badgeDot.style.boxShadow = `0 0 8px ${color}`;
      }
      if (titleEl) titleEl.innerText = stripEmoji(node.name);
      if (subEl) subEl.innerText = `${node.categoryKey} · ${node.cardCount || 0} 篇切片`;
      const catMemories = state.memories.filter(m => m.category === node.categoryKey && (!node.galaxyId || m.projectId === node.galaxyId));
      const catKeywords = Array.from(new Set(catMemories.flatMap(m => m.keywords || []))).slice(0, 8);
      if (descEl) descEl.innerText = `该主题汇聚 ${catMemories.length} 篇知识切片。可在右下角滑块调节卫星环绕间距。`;
      if (tagsEl) {
        tagsEl.innerHTML = catKeywords.map(k => `<span class="c-card-tag">${escapeHtml(k)}</span>`).join('');
      }
      if (openBtn) openBtn.innerHTML = `${icon('layers', 'qm-icon-sm')}<span>认知域详情</span>`;
    } else if (node.rawItem) {
      const item = node.rawItem;
      const color = node.parentColor || '#A78BFA';
      if (typeEl) typeEl.innerText = '记忆切片卫星';
      if (badgeDot) {
        badgeDot.style.background = color;
        badgeDot.style.boxShadow = `0 0 8px ${color}`;
      }
      if (titleEl) titleEl.innerText = item.name || '记忆切片';
      const catCfg = constants.CATEGORY_MAP[item.category];
      const catName = catCfg ? catCfg.name : (item.category || '知识切片');
      if (subEl) subEl.innerText = `${catName}${item.filename ? ' · ' + item.filename : ''}`;
      if (descEl) descEl.innerText = item.description || '暂无特定触发场景描述，点击「详细规约」查看 Markdown 详细内容。';
      if (tagsEl) {
        const kws = (item.keywords || []).slice(0, 8);
        tagsEl.innerHTML = kws.map(k => `<span class="c-card-tag">${escapeHtml(k)}</span>`).join('');
      }
      if (openBtn) {
        openBtn.innerHTML = state.isEditMode
          ? `${icon('edit', 'qm-icon-sm')}<span>编辑切片</span>`
          : `${icon('book-open', 'qm-icon-sm')}<span>详细规约</span>`;
      }
    }

    const cardDeleteBtn = document.getElementById('c-card-delete-btn');
    if (cardDeleteBtn) {
      cardDeleteBtn.style.display = (node.rawItem && node.rawItem.id) ? 'inline-flex' : 'none';
    }

    cardEl.style.display = 'flex';
  }

  function hideCelestialCard() {
    const cardEl = document.getElementById('celestial-card');
    if (cardEl) cardEl.style.display = 'none';
  }

  function deselectFocus(shouldSyncSidebar = true) {
    focusTarget = null;
    cameraTargetNode = null;
    cameraTargetPos = null;
    isAutoCameraActive = false;
    hasDomainExpanding = true;
    hasAlphaSettling = true;
    startGalaxyLoop();
    updateFocusRelatedSet();

    window.QM.drawer?.closeDrawer();
    hideCelestialCard();
    resetSpacingControllerUI();

    const moreMenu = document.getElementById('more-menu');
    if (moreMenu) moreMenu.classList.remove('show');
    const indexModal = document.getElementById('index-modal');
    if (indexModal) indexModal.classList.add('hidden');

    window.QM.state.state.activeGalaxyId = null;
    window.QM.state.state.currentProject = 'all';
    window.QM.utils?.syncNavDropdown?.('galaxy-dd', 'all');

    if (shouldSyncSidebar) {
      window.QM.sidebar?.render?.();
      window.QM.sidebar?.highlightCategory('all', true);
    }
    requestRender();
  }

  function focusOnCategory(catKey) {
    const activeGalaxyId = window.QM.state?.state?.activeGalaxyId;
    const isGalaxyScoped = !!(activeGalaxyId && activeGalaxyId !== 'all');
    const domainNode = (catKey && catKey !== 'all')
      ? nodes.find(n => n.type === 'domain' && n.categoryKey === catKey && (!isGalaxyScoped || n.galaxyId === activeGalaxyId))
      : null;

    if (!domainNode) {
      if (isGalaxyScoped) {
        onOfficialCategoryChanged(window.QM.state?.state?.officialCategory || 'all');
      } else {
        deselectFocus(false);
      }
      return;
    }

    focusTarget = domainNode;
    updateFocusRelatedSet();

    cameraTargetNode = domainNode;
    cameraTargetScale = getDomainCameraScale(domainNode.cardCount);
    isAutoCameraActive = true;
    hasDomainExpanding = true;
    hasAlphaSettling = true;
    startGalaxyLoop();

    showCelestialCard(domainNode);
    updateSpacingControllerUI(domainNode);

    const drawerEl = document.getElementById('editor-drawer');
    if (drawerEl && drawerEl.classList.contains('open')) {
      window.QM.drawer?.openDomainDrawer(domainNode);
    }
    requestRender();
  }

  function onOfficialCategoryChanged(groupKey = 'all') {
    const activeGalaxyId = window.QM.state?.state?.activeGalaxyId;
    const isGalaxyScoped = !!(activeGalaxyId && activeGalaxyId !== 'all');
    const starNode = isGalaxyScoped ? nodeMap.get(`star-${activeGalaxyId}`) : null;

    isAutoCameraActive = false;
    cameraTargetNode = null;
    cameraTargetPos = null;
    window.QM.drawer?.closeDrawer();

    const hudText = document.getElementById('hud-text');
    const hudIndicator = document.getElementById('hud-indicator');
    const { OFFICIAL_CATEGORIES } = window.QM.constants || {};
    const { stripEmoji } = window.QM.utils;

    if (groupKey && groupKey !== 'all' && OFFICIAL_CATEGORIES?.[groupKey]) {
      focusTarget = null;
      updateFocusRelatedSet();
      hideCelestialCard();
      resetSpacingControllerUI();

      const grp = OFFICIAL_CATEGORIES[groupKey];
      const allowedSubs = new Set(grp.subs || []);
      const matchedPlanets = nodes.filter(n => n.type === 'domain' && allowedSubs.has(n.categoryKey) && (!isGalaxyScoped || n.galaxyId === activeGalaxyId));

      if (hudText) {
        hudText.innerText = `认知域聚焦：【${grp.name}】 · 高亮 ${matchedPlanets.length} 个主题行星`;
      }
      if (hudIndicator) {
        hudIndicator.style.background = grp.color || 'var(--aurora-cyan)';
        hudIndicator.style.boxShadow = `0 0 8px ${grp.color || 'var(--aurora-cyan)'}`;
      }

      window.QM.utils?.showToast(`已聚焦认知分类：${grp.name}（${matchedPlanets.length} 个主题行星高亮）`);
    } else if (starNode) {
      focusTarget = starNode;
      updateFocusRelatedSet();
      showCelestialCard(starNode);
      updateSpacingControllerUI(starNode);
      window.QM.utils?.showToast(`已恢复【${stripEmoji(starNode.name)}】星系全部记忆`);
    } else {
      focusTarget = null;
      updateFocusRelatedSet();
      hideCelestialCard();
      resetSpacingControllerUI();
      if (hudText) hudText.innerText = '认知引力网络待命 · 全局拓扑就绪';
      if (hudIndicator) {
        hudIndicator.style.background = '';
        hudIndicator.style.boxShadow = '';
      }
      window.QM.utils?.showToast('已恢复全宇宙宏观全貌');
    }

    hasAlphaSettling = true;
    startGalaxyLoop();
    requestRender();
  }

  function updateSpacingControllerUI(targetNode) {
    const ctrl = document.getElementById('satellite-spacing-controller');
    const targetName = document.getElementById('spacing-target-name');
    const titleEl = document.getElementById('spacing-title');
    const tipEl = document.getElementById('spacing-tip');
    const slider = document.getElementById('spacing-slider');
    const valText = document.getElementById('spacing-val');
    const btnDec = document.getElementById('btn-spacing-dec');
    const btnInc = document.getElementById('btn-spacing-inc');
    const btnReset = document.getElementById('btn-spacing-reset');
    const { icon, stripEmoji } = window.QM.utils;

    if (!ctrl || !targetNode) return;

    const isStar = targetNode.type === 'core';
    ctrl.classList.add('is-active');
    if (targetName) targetName.innerText = stripEmoji(targetNode.name);
    if (titleEl) {
      titleEl.innerHTML = `${icon('sliders', 'qm-icon-sm')}<span>${isStar ? '星系间距控制' : '卫星间距控制'}</span>`;
    }
    if (tipEl) {
      tipEl.innerText = isStar
        ? '选中恒星后，可整体扩展或聚拢该星系的行星与卫星轨道间距'
        : '选中行星后，可自由扩展或聚拢所属记忆切片卫星的环绕间距';
    }

    const currentSpacing = window.QM.state.getPlanetSpacing(targetNode.id) || targetNode.satelliteSpacingScale || 1.0;
    targetNode.satelliteSpacingScale = currentSpacing;
    if (slider) {
      slider.disabled = false;
      slider.value = currentSpacing;
    }
    if (valText) valText.innerText = currentSpacing.toFixed(2) + 'x';
    if (btnDec) btnDec.disabled = false;
    if (btnInc) btnInc.disabled = false;
    if (btnReset) btnReset.disabled = false;

    window.QM.state.setSelectedPlanet(targetNode);
    hasDomainExpanding = true;
    startGalaxyLoop();
  }

  function resetSpacingControllerUI() {
    const ctrl = document.getElementById('satellite-spacing-controller');
    const targetName = document.getElementById('spacing-target-name');
    const slider = document.getElementById('spacing-slider');
    const valText = document.getElementById('spacing-val');
    const btnDec = document.getElementById('btn-spacing-dec');
    const btnInc = document.getElementById('btn-spacing-inc');
    const btnReset = document.getElementById('btn-spacing-reset');

    if (!ctrl) return;

    ctrl.classList.remove('is-active');
    if (targetName) targetName.innerText = '未选中天体';
    if (slider) {
      slider.disabled = true;
      slider.value = 1.0;
    }
    if (valText) valText.innerText = '1.0x';
    if (btnDec) btnDec.disabled = true;
    if (btnInc) btnInc.disabled = true;
    if (btnReset) btnReset.disabled = true;

    window.QM.state.setSelectedPlanet(null);
  }

  function bindSpacingControllerEvents() {
    const slider = document.getElementById('spacing-slider');
    const valText = document.getElementById('spacing-val');
    const btnDec = document.getElementById('btn-spacing-dec');
    const btnInc = document.getElementById('btn-spacing-inc');
    const btnReset = document.getElementById('btn-spacing-reset');

    function applySpacing(newScale) {
      const clamped = Math.max(0.4, Math.min(2.6, parseFloat(newScale) || 1.0));
      const selPlanet = window.QM.state.state.selectedPlanet;
      if (selPlanet) {
        selPlanet.satelliteSpacingScale = clamped;
        if (!selPlanet.expansionProgress || selPlanet.expansionProgress < 1.0) {
          selPlanet.expansionProgress = 1.0;
        }
        window.QM.state.setPlanetSpacing(selPlanet.id, clamped);
        if (slider) slider.value = clamped;
        if (valText) valText.innerText = clamped.toFixed(2) + 'x';
        simulateCelestialSystem(true);
        drawGalaxy();
      }
    }

    if (slider) slider.addEventListener('input', e => applySpacing(e.target.value));
    if (btnDec) btnDec.addEventListener('click', () => applySpacing(parseFloat(slider?.value || 1.0) - 0.1));
    if (btnInc) btnInc.addEventListener('click', () => applySpacing(parseFloat(slider?.value || 1.0) + 0.1));
    if (btnReset) btnReset.addEventListener('click', () => applySpacing(1.0));
  }

  function bindEvents() {
    // 仅在点击画布本身时开启画布拖拽
    canvas.addEventListener('mousedown', e => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      clickOrigin = { x: e.clientX, y: e.clientY };
      const worldPos = screenToWorld(sx, sy);
      const hit = getNodeAtScreen(sx, sy);

      if (hit) {
        draggedNode = hit;
        isAutoCameraActive = false;
        cameraTargetNode = null;
        cameraTargetPos = null;
        dragStartMouse = worldPos;
        grabOffsetX = worldPos.x - hit.screenX;
        grabOffsetY = worldPos.y - hit.screenY;

        dragSnapshotMap.clear();
        nodes.forEach(n => {
          dragSnapshotMap.set(n.id, {
            x: n.x, y: n.y, z: n.z || 0,
            screenX: n.screenX, screenY: n.screenY,
            relX: hit.type === 'domain' && n.parentId === hit.id ? (n.x - hit.x) : 0,
            relY: hit.type === 'domain' && n.parentId === hit.id ? (n.y - hit.y) : 0,
            relZ: 0
          });
        });
      } else {
        isDragging = true;
        isAutoCameraActive = false;
        cameraTargetNode = null;
        cameraTargetPos = null;
        dragStart = { x: e.clientX - transform.x, y: e.clientY - transform.y };
      }
    });

    window.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const worldPos = screenToWorld(sx, sy);

      if (!draggedNode && !isDragging) {
        // 如果指针落在悬浮面板上，不命中画布节点
        const overPanel = e.target && e.target !== canvas;
        const hit = overPanel ? null : getNodeAtScreen(sx, sy);
        if (hit !== hoveredNode) {
          hoveredNode = hit;
          canvas.style.cursor = hit ? 'pointer' : 'grab';
          updateHoverRelatedSet();
          requestRender();
        }
      }

      if (draggedNode) {
        if ((e.buttons & 1) !== 1) {
          draggedNode = null;
          dragSnapshotMap.clear();
          return;
        }

        canvas.style.cursor = 'grabbing';
        const targetScreenX = worldPos.x - grabOffsetX;
        const targetScreenY = worldPos.y - grabOffsetY;
        const planet = window.QM.planet;
        const satellite = window.QM.satellite;

        if (draggedNode.type !== 'core') {
          if (draggedNode.type === 'domain') {
            const parentStar = nodeMap.get(draggedNode.parentStarId) || { x: 0, y: 0, z: 0, screenX: 0, screenY: 0 };
            const solved = planet.solvePlanetCoordsFromScreen(targetScreenX, targetScreenY, parentStar.x || 0, parentStar.y || 0);
            draggedNode.x = (parentStar.x || 0) + solved.localX;
            draggedNode.y = (parentStar.y || 0) + solved.localY;
            draggedNode.z = 0;
            draggedNode.scale = 1;
            draggedNode.screenX = targetScreenX;
            draggedNode.screenY = targetScreenY;
            draggedNode.screenRadius = draggedNode.radius;

            nodes.forEach(other => {
              if (other.type === 'unit' && other.parentId === draggedNode.id) {
                const snap = dragSnapshotMap.get(other.id);
                if (snap) {
                  other.x = draggedNode.x + snap.relX;
                  other.y = draggedNode.y + snap.relY;
                  other.z = 0;
                  other.scale = 1;
                  other.screenX = other.x;
                  other.screenY = other.y;
                  other.screenRadius = other.radius;
                }
              }
            });
          } else if (draggedNode.type === 'unit') {
            const parent = draggedNode.parentId ? nodeMap.get(draggedNode.parentId) : null;
            if (parent) {
              const solved = satellite.solveSatelliteCoordsFromScreen(targetScreenX, targetScreenY, parent);
              draggedNode.x = parent.x + solved.mLocalX;
              draggedNode.y = parent.y + solved.mLocalY;
              draggedNode.z = 0;
              draggedNode.scale = 1;
              draggedNode.screenX = targetScreenX;
              draggedNode.screenY = targetScreenY;
              draggedNode.screenRadius = draggedNode.radius;
            }
          }
        }
        requestRender();
      } else if (isDragging) {
        isAutoCameraActive = false;
        transform.x = e.clientX - dragStart.x;
        transform.y = e.clientY - dragStart.y;
        requestRender();
      }
    });

    window.addEventListener('mouseup', e => {
      if (!draggedNode && !isDragging) return;
      try {
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const worldPos = screenToWorld(sx, sy);
        const screenMoved = Math.hypot(e.clientX - clickOrigin.x, e.clientY - clickOrigin.y);

        const drawer = window.QM.drawer;
        const sidebar = window.QM.sidebar;
        const planet = window.QM.planet;
        const satellite = window.QM.satellite;

        if (draggedNode) {
          if (screenMoved < 6) {
            const clicked = draggedNode;
            draggedNode = null;
            dragSnapshotMap.clear();

            focusTarget = clicked;
            updateFocusRelatedSet();

            if (clicked.type === 'unit') {
              isAutoCameraActive = false;
              cameraTargetNode = null;
              cameraTargetPos = null;
              hasDomainExpanding = true;
              startGalaxyLoop();
              if (clicked.rawItem && drawer) drawer.openDrawer(clicked.rawItem.id);
              if (sidebar && typeof sidebar.highlightCategory === 'function') {
                sidebar.highlightCategory((clicked.rawItem && clicked.rawItem.category) || 'all', true);
              }
              resetSpacingControllerUI();
            } else if (clicked.type === 'domain') {
              cameraTargetNode = clicked;
              cameraTargetPos = null;
              cameraTargetScale = getDomainCameraScale(clicked.cardCount);
              isAutoCameraActive = true;
              hasDomainExpanding = true;
              startGalaxyLoop();
              if (drawer) drawer.openDomainDrawer(clicked);

              if (clicked.galaxyId && clicked.galaxyId !== window.QM.state.state.activeGalaxyId) {
                window.QM.state.state.activeGalaxyId = clicked.galaxyId;
                window.QM.state.state.currentProject = clicked.galaxyId;
                window.QM.utils?.syncNavDropdown?.('galaxy-dd', clicked.galaxyId);
                sidebar?.render?.();
              }
              sidebar?.highlightCategory?.(clicked.categoryKey, true);
              updateSpacingControllerUI(clicked);
            } else if (clicked.type === 'core') {
              cameraTargetNode = clicked;
              cameraTargetPos = null;
              cameraTargetScale = 0.80;
              isAutoCameraActive = true;
              hasDomainExpanding = true;
              startGalaxyLoop();
              if (drawer) drawer.openCoreDrawer(clicked);

              const gId = clicked.galaxyId || 'all';
              window.QM.state.state.activeGalaxyId = gId === 'all' ? null : gId;
              window.QM.state.state.currentProject = gId;
              window.QM.utils?.syncNavDropdown?.('galaxy-dd', gId);
              sidebar?.render?.();
              sidebar?.highlightCategory?.('all', true);
              updateSpacingControllerUI(clicked);
            }

            showCelestialCard(clicked);
          } else {
            const finalDropPos = { x: worldPos.x - grabOffsetX, y: worldPos.y - grabOffsetY };
            if (draggedNode.type !== 'core') {
              if (draggedNode.type === 'domain') {
                const childSats = nodes.filter(n => n.type === 'unit' && n.parentId === draggedNode.id);
                const parentStar = nodeMap.get(draggedNode.parentStarId);
                planet.recalculatePlanetOrbit(
                  draggedNode, finalDropPos.x, finalDropPos.y,
                  parentStar ? parentStar.radius : 26, SYSTEM_TILT_X, CAMERA_DISTANCE, childSats, parentStar
                );
              } else if (draggedNode.type === 'unit') {
                const parent = draggedNode.parentId ? nodeMap.get(draggedNode.parentId) : null;
                satellite.recalculateSatelliteOrbit(draggedNode, parent, finalDropPos.x, finalDropPos.y);
              }
            }
          }
        } else {
          const hit = getNodeAtScreen(sx, sy);
          if (!hit && screenMoved < 6) {
            deselectFocus();
          }
        }
      } catch (err) {
        console.error('mouseup 处理异常:', err);
      } finally {
        draggedNode = null;
        dragSnapshotMap.clear();
        isDragging = false;
        canvas.style.cursor = hoveredNode ? 'pointer' : 'grab';
        requestRender();
      }
    });

    const cardCloseBtn = document.getElementById('c-card-close');
    if (cardCloseBtn) cardCloseBtn.addEventListener('click', () => hideCelestialCard());

    const cardCenterBtn = document.getElementById('c-card-center-btn');
    if (cardCenterBtn) {
      cardCenterBtn.addEventListener('click', () => {
        if (currentCardNode) {
          focusTarget = currentCardNode;
          updateFocusRelatedSet();
          cameraTargetNode = currentCardNode;
          cameraTargetPos = null;
          cameraTargetScale = currentCardNode.type === 'domain'
            ? getDomainCameraScale(currentCardNode.cardCount)
            : (currentCardNode.type === 'core' ? 0.80 : 1.35);
          isAutoCameraActive = true;
          hasDomainExpanding = true;
          startGalaxyLoop();
          if (currentCardNode.type === 'domain' || currentCardNode.type === 'core') {
            updateSpacingControllerUI(currentCardNode);
          } else {
            resetSpacingControllerUI();
          }
          requestRender();
        }
      });
    }

    const cardOpenBtn = document.getElementById('c-card-open-btn');
    if (cardOpenBtn) {
      cardOpenBtn.addEventListener('click', () => {
        if (currentCardNode) {
          const drawer = window.QM.drawer;
          if (drawer) {
            if (currentCardNode.type === 'core') drawer.openCoreDrawer(currentCardNode);
            else if (currentCardNode.type === 'domain') drawer.openDomainDrawer(currentCardNode);
            else if (currentCardNode.rawItem) drawer.openDrawer(currentCardNode.rawItem.id);
          }
        }
      });
    }

    const cardDeleteBtn = document.getElementById('c-card-delete-btn');
    if (cardDeleteBtn) {
      cardDeleteBtn.addEventListener('click', () => {
        if (currentCardNode && currentCardNode.rawItem) {
          window.QM.drawer?.deleteCard?.(currentCardNode.rawItem.id);
        }
      });
    }

    const legendEl = document.getElementById('galaxy-legend');
    if (legendEl) {
      legendEl.addEventListener('click', () => {
        legendEl.classList.toggle('is-pinned');
      });
    }

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      isAutoCameraActive = false;
      cameraTargetNode = null;
      cameraTargetPos = null;

      isWheelInteracting = true;
      if (wheelDebounceTimer) clearTimeout(wheelDebounceTimer);
      wheelDebounceTimer = setTimeout(() => {
        isWheelInteracting = false;
        requestRender();
      }, 140);

      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const newScale = Math.min(Math.max(0.08, transform.scale * factor), 4.0);
      if (newScale !== transform.scale) {
        transform.x = sx - (sx - transform.x) * (newScale / transform.scale);
        transform.y = sy - (sy - transform.y) * (newScale / transform.scale);
        transform.scale = newScale;
        requestRender();
      }
    }, { passive: false });
  }

  function clearCelestialStore() {
    celestialStore.clear();
    focusTarget = null;
    focusRelatedIds.clear();
    hoverRelatedIds.clear();
    hoveredNode = null;
    cameraTargetNode = null;
    cameraTargetPos = null;
    isAutoCameraActive = false;
    hideCelestialCard();
    resetSpacingControllerUI();
    requestRender();
  }

  return {
    init,
    resizeCanvas,
    fitGalaxyView,
    focusOnGalaxy,
    buildGalaxyGraph,
    updateFocusRelatedSet,
    clearCelestialStore,
    showCelestialCard,
    hideCelestialCard,
    deselectFocus,
    focusOnCategory,
    onOfficialCategoryChanged,
    updateSpacingControllerUI,
    resetSpacingControllerUI,
    getFocusedRelatedMemories,
    requestRender,
    startGalaxyLoop,
    stopGalaxyLoop
  };
})();

window.QM_GALAXY = window.QM.topology;
