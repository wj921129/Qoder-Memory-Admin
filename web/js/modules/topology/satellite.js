/**
 * Qoder Memory Topology Console - 记忆切片卫星模块 (Satellite System)
 * 职责：开普勒层级分布 + 高亮内核/细微轨道环/按需星晕渲染
 */
window.QM = window.QM || {};

window.QM.satellite = (function() {
  const rgbaCache = new Map();

  function initSatelliteCelestial(m, mIdx, unitCount, parentOmega, tierCapacities, relScore = 0) {
    const capacities = tierCapacities || [6, 12, 18, 24, 30, 36, 42];
    let temp = mIdx;
    let myTier = 0, myIndexInTier = 0, myTierCount = capacities[0];
    for (let t = 0; t < capacities.length; t++) {
      const cap = capacities[t];
      if (temp < cap) {
        myTier = t;
        myIndexInTier = temp;
        const tierStart = mIdx - temp;
        myTierCount = Math.min(cap, unitCount - tierStart);
        break;
      }
      temp -= cap;
      if (t === capacities.length - 1) {
        myTier = t;
        myIndexInTier = temp;
        myTierCount = cap;
      }
    }

    const baseR = 46 + Math.min(8, unitCount * 0.12);
    const tierStep = 30;
    const relOffset = Math.min(12, Math.sqrt(Math.max(0, relScore)) * 2.5);
    const semiMajor = baseR + myTier * tierStep + relOffset + (Math.random() * 2 - 1);
    const eccentricity = 0.015;
    const semiMinor = semiMajor * Math.sqrt(1 - eccentricity * eccentricity);
    const speedMultiplier = Math.max(1.15, 2.4 - myTier * 0.3) + Math.random() * 0.15;
    const omega = (parentOmega || 0.0006) * speedMultiplier;
    const inclination = 0;

    const goldenOffset = myTier * (0.61803398875 * Math.PI * 2);
    const initialTheta = ((myIndexInTier / Math.max(myTierCount, 1)) * Math.PI * 2) + goldenOffset;

    return {
      semiMajor,
      semiMinor,
      eccentricity,
      omega,
      inclination,
      theta: initialTheta,
      tier: myTier
    };
  }

  function createSatelliteNode(m, parentDomain, mStore) {
    return {
      id: m.id,
      name: m.name,
      filename: m.filename,
      type: 'unit',
      parentId: parentDomain.id,
      galaxyId: parentDomain.galaxyId || 'global',
      projectId: m.projectId || parentDomain.galaxyId || 'global',
      radius: 10,
      x: 0, y: 0, z: 0,
      screenX: 0, screenY: 0, screenRadius: 10,
      scale: 1,
      renderAlpha: 1,
      color: '#94A3B8',
      border: 'rgba(148, 163, 184, 0.4)',
      core: '#F4F7FF',
      parentColor: parentDomain.color || '#38BDF8',
      rawItem: m,
      celestial: mStore
    };
  }

  function solveSatelliteCoordsFromScreen(dropX, dropY, parentNode) {
    const parent = parentNode || { x: 0, y: 0, z: 0 };
    return {
      mLocalX: dropX - (parent.x || 0),
      mLocalY: dropY - (parent.y || 0),
      satZ: 0, depthScale: 1, tilt: 0, cosTilt: 1, sinTilt: 0
    };
  }

  function simulateSatellite(node, parentNode, isBeingDragged, SYSTEM_TILT_X, CAMERA_DISTANCE, enableEffects = true) {
    if (!node || node.type !== 'unit' || !node.celestial) return;
    if (isBeingDragged) return;

    const c = node.celestial;
    const parent = parentNode || { x: 0, y: 0, z: 0, expansionProgress: 0, satelliteSpacingScale: 1.0 };
    const expansion = parent.expansionProgress || 0;
    const spacingScale = (parent.satelliteSpacingScale !== undefined) ? parent.satelliteSpacingScale : 1.0;

    const galaxyMult = parent.galaxySpacingMult || 1.0;
    const expansionMult = (1.0 + expansion * (0.48 * spacingScale + (spacingScale - 1.0) * 0.4)) * galaxyMult;

    if (enableEffects) {
      c.theta = (c.theta + c.omega) % (Math.PI * 2);
    }
    const curMajor = c.semiMajor * expansionMult;
    const curMinor = c.semiMinor * expansionMult;
    const mLocalX = curMajor * Math.cos(c.theta);
    const mLocalY = curMinor * Math.sin(c.theta);

    node.x = parent.x + mLocalX;
    node.y = parent.y + mLocalY;
    node.z = 0;
    node.scale = 1;
    node.screenX = node.x;
    node.screenY = node.y;
    node.screenRadius = node.radius;
  }

  function hexToRgba(color, alpha = 1) {
    const key = `${color || ''}_${alpha}`;
    const cached = rgbaCache.get(key);
    if (cached) return cached;

    let res = `rgba(56, 189, 248, ${alpha})`;
    if (color) {
      if (color.startsWith('rgba')) {
        res = color.replace(/[\d.]+\)$/g, `${alpha})`);
      } else if (color.startsWith('rgb')) {
        res = color.replace('rgb', 'rgba').replace(')', `, ${alpha})`);
      } else {
        let c = color.replace('#', '');
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        const num = parseInt(c.slice(0, 6), 16);
        if (!isNaN(num)) {
          res = `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
        }
      }
    }
    if (rgbaCache.size < 256) rgbaCache.set(key, res);
    return res;
  }

  function drawSatellite(ctx, node, isFocus, isHover, isRelated, activeTag, isTagHit) {
    const r = node.screenRadius || 10;
    const isHighlightedTag = Boolean(activeTag && isTagHit);
    const isActive = isFocus || isHover || isHighlightedTag;
    const baseHue = isHighlightedTag ? '#A78BFA' : (node.parentColor || '#38BDF8');
    const isAgentTrack = node.rawItem && node.rawItem.storeType === 'agent';

    // 1. 柔和外扩散星晕 (ponytail: 常规节点用单层纯色圆盘免每帧创建渐变，仅激活态开启径向渐变以守护 60fps)
    const haloR = r * (isActive ? 2.6 : 1.85);
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    if (isActive) {
      const halo = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, haloR);
      halo.addColorStop(0, hexToRgba(baseHue, 0.30));
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
    } else {
      ctx.fillStyle = hexToRgba(baseHue, 0.08);
    }
    ctx.fill();

    // 2. 细微轨道光环
    const ringR = r + 3.0;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = isFocus
      ? 'rgba(244, 247, 255, 0.88)'
      : (isHover || isHighlightedTag
          ? hexToRgba(baseHue, 0.78)
          : (isAgentTrack ? 'rgba(245, 194, 107, 0.42)' : hexToRgba(baseHue, 0.32)));
    ctx.lineWidth = isFocus || isHover ? 1.1 : 0.7;
    ctx.stroke();

    // 3. 高亮实心内核 (仅激活态使用径向渐变高光)
    const coreR = r * 0.72;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    if (isActive) {
      const coreGrad = ctx.createRadialGradient(-coreR * 0.25, -coreR * 0.25, 0.5, 0, 0, coreR);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.42, isFocus ? '#F4F7FF' : hexToRgba(baseHue, 0.85));
      coreGrad.addColorStop(1, baseHue);
      ctx.fillStyle = coreGrad;
    } else {
      ctx.fillStyle = hexToRgba(baseHue, 0.88);
    }
    ctx.fill();
  }

  function recalculateSatelliteOrbit(node, parentNode, dropX, dropY) {
    if (!node || !node.celestial) return;
    const c = node.celestial;
    const parent = parentNode || { x: 0, y: 0, z: 0, screenX: 0, screenY: 0, radius: 22, expansionProgress: 0, satelliteSpacingScale: 1.0 };

    const solved = solveSatelliteCoordsFromScreen(dropX, dropY, parent);
    const mLocalX = solved.mLocalX;
    const mLocalY = solved.mLocalY;

    const ecc = c.eccentricity || 0.015;
    const oneMinusEcc2 = Math.max(0.01, 1 - ecc * ecc);

    const expansion = parent.expansionProgress || 0;
    const spacingScale = (parent.satelliteSpacingScale !== undefined) ? parent.satelliteSpacingScale : 1.0;
    const galaxyMult = parent.galaxySpacingMult || 1.0;
    const expansionMult = (1.0 + expansion * (0.48 * spacingScale + (spacingScale - 1.0) * 0.4)) * galaxyMult;

    const localX = mLocalX / (expansionMult || 1);
    const localY = mLocalY / (expansionMult || 1);

    let newSemiMajor = Math.sqrt(localX * localX + (localY * localY) / oneMinusEcc2);
    newSemiMajor = Math.max(10, newSemiMajor);
    const newSemiMinor = newSemiMajor * Math.sqrt(oneMinusEcc2);

    let newTheta = Math.atan2(localY / (newSemiMinor || 1), localX / (newSemiMajor || 1));
    if (newTheta < 0) newTheta += Math.PI * 2;

    const parentOmega = parent.celestial ? parent.celestial.omega : 0.0006;
    const speedMultiplier = Math.max(1.1, Math.min(4.0, 1.2 + 60 / newSemiMajor));
    const newOmega = parentOmega * speedMultiplier;

    c.semiMajor = newSemiMajor;
    c.semiMinor = newSemiMinor;
    c.theta = newTheta;
    c.omega = newOmega;

    node.x = parent.x + mLocalX;
    node.y = parent.y + mLocalY;
    node.z = 0;
    node.scale = 1;
    node.screenX = dropX;
    node.screenY = dropY;
    node.screenRadius = node.radius;
  }

  return {
    initSatelliteCelestial,
    createSatelliteNode,
    solveSatelliteCoordsFromScreen,
    simulateSatellite,
    drawSatellite,
    recalculateSatelliteOrbit
  };
})();

window.QM_SATELLITE = window.QM.satellite;
