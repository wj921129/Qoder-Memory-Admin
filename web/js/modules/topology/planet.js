/**
 * Qoder Memory Topology Console - 主题认知域行星模块 (Planet System)
 * 职责：开普勒椭圆轨道动力学 + 实心内核/细微轨道环/柔和星晕层次渲染
 */
window.QM = window.QM || {};

window.QM.planet = (function() {
  const rgbaCache = new Map();

  function calcPlanetRadius(cardCount = 0, starRadius = 26) {
    const baseRadius = 13;
    const bonus = Math.sqrt(Math.max(0, cardCount)) * 4.4;
    const r = Math.round(baseRadius + bonus);
    const maxR = Math.round((starRadius || 26) * 2.4);
    return Math.min(r, maxR);
  }

  function initPlanetCelestial(cat, idxInTier, tierCount, dTier, domainTiers, tierBandWidth, R_MIN, basePhase) {
    if (typeof dTier === 'number' && typeof arguments[8] === 'number') {
      dTier = arguments[4];
      domainTiers = arguments[5];
      tierBandWidth = arguments[6];
      R_MIN = arguments[7];
      basePhase = arguments[8];
    }

    const tierBaseR = R_MIN + dTier * tierBandWidth;
    const intraTierRatio = tierCount > 1 ? (idxInTier / (tierCount - 1)) : 0.5;
    const intraTierOffset = (intraTierRatio - 0.5) * (tierBandWidth * 0.36);
    const semiMajor = tierBaseR + tierBandWidth * 0.45 + intraTierOffset + (Math.random() * 2 - 1);

    const eccentricity = 0.015 + Math.random() * 0.015;
    const semiMinor = semiMajor * Math.sqrt(1 - eccentricity * eccentricity);
    const baseOmega = (2.0 / Math.sqrt(Math.pow(semiMajor, 3))) * (0.95 + Math.random() * 0.1);
    const inclination = 0;

    const randomPhase = (typeof basePhase === 'number') ? basePhase : (Math.random() * Math.PI * 2);
    const tierPhaseOffset = dTier * (Math.PI * 0.61803398875);
    const jitter = (Math.random() - 0.5) * (Math.PI * 2 / Math.max(tierCount, 1) * 0.4);
    const initialTheta = (((idxInTier / Math.max(tierCount, 1)) * Math.PI * 2) + tierPhaseOffset + randomPhase + jitter) % (Math.PI * 2);

    return {
      semiMajor,
      semiMinor,
      eccentricity,
      omega: baseOmega,
      inclination,
      theta: initialTheta
    };
  }

  function createPlanetNode(cat, catCfg, cardCount, pStore, galaxyId = 'global', starRadius = 26) {
    const r = calcPlanetRadius(cardCount, starRadius);
    return {
      id: `domain-${galaxyId}-${cat}`,
      galaxyId,
      name: catCfg.name,
      categoryKey: cat,
      type: 'domain',
      radius: r,
      x: 0, y: 0, z: 0,
      screenX: 0, screenY: 0, screenRadius: r,
      starScreenX: 0, starScreenY: 0,
      scale: 1,
      renderAlpha: 1,
      color: catCfg.color,
      border: catCfg.border,
      core: catCfg.core,
      cardCount,
      celestial: pStore,
      expansionProgress: 0,
      satelliteSpacingScale: 1.0
    };
  }

  function solvePlanetCoordsFromScreen(dropX, dropY, starX = 0, starY = 0) {
    const localX = dropX - starX;
    const localY = dropY - starY;
    return { localX, localY, localZ: 0, planetZ: 0, depthScale: 1, tilt: 0, cosTilt: 1, sinTilt: 0 };
  }

  function getGalaxySpacingMultiplier(starNode) {
    if (!starNode) return 1.0;
    const scale = (starNode.satelliteSpacingScale !== undefined) ? starNode.satelliteSpacingScale : 1.0;
    const expansion = starNode.expansionProgress || 0;
    return 1.0 + expansion * (0.48 * scale + (scale - 1.0) * 0.4);
  }

  function simulatePlanet(node, isBeingDragged, activeDomainId, SYSTEM_TILT_X, CAMERA_DISTANCE, enableEffects = true, parentStar = null) {
    if (!node || node.type !== 'domain' || !node.celestial) return;

    const targetExpansion = (node.id === activeDomainId) ? 1.0 : 0.0;
    node.expansionProgress = (node.expansionProgress || 0) + (targetExpansion - (node.expansionProgress || 0)) * 0.08;

    const starX = parentStar ? (parentStar.x || 0) : 0;
    const starY = parentStar ? (parentStar.y || 0) : 0;
    node.starScreenX = parentStar ? parentStar.screenX : 0;
    node.starScreenY = parentStar ? parentStar.screenY : 0;

    if (isBeingDragged) return;

    const c = node.celestial;
    if (enableEffects) {
      c.theta = (c.theta + c.omega) % (Math.PI * 2);
    }
    const galaxyMult = getGalaxySpacingMultiplier(parentStar);
    const localX = c.semiMajor * galaxyMult * Math.cos(c.theta);
    const localY = c.semiMinor * galaxyMult * Math.sin(c.theta);

    node.x = starX + localX;
    node.y = starY + localY;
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

  function drawPlanetOrbit(ctx, node, isRelated, SYSTEM_TILT_X, isDimmed = false, parentStar = null) {
    if (!node || !node.celestial) return;
    const c = node.celestial;
    const cx = parentStar ? (parentStar.x || 0) : 0;
    const cy = parentStar ? (parentStar.y || 0) : 0;

    ctx.save();
    ctx.translate(cx, cy);
    const galaxyMult = getGalaxySpacingMultiplier(parentStar);
    ctx.beginPath();
    ctx.ellipse(0, 0, c.semiMajor * galaxyMult, c.semiMinor * galaxyMult, 0, 0, Math.PI * 2);

    if (isRelated) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
    } else if (isDimmed) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.03)';
      ctx.lineWidth = 0.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 0.55;
      ctx.setLineDash([2, 6]);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlanet(ctx, node, isFocus, isHover) {
    const r = node.screenRadius;
    const pColor = node.color || '#60A5FA';
    const pCore = node.core || '#E0F2FE';

    // 1. 柔和外扩散星晕
    const outerHaloR = r * (isFocus || isHover ? 2.4 : 1.95);
    const outerGrad = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, outerHaloR);
    const a1 = isFocus || isHover ? 0.24 : 0.16;
    const a2 = isFocus || isHover ? 0.08 : 0.04;
    outerGrad.addColorStop(0, hexToRgba(pColor, a1));
    outerGrad.addColorStop(0.55, hexToRgba(pColor, a2));
    outerGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, outerHaloR, 0, Math.PI * 2);
    ctx.fillStyle = outerGrad;
    ctx.fill();

    // 2. 细微轨道光环
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = isFocus
      ? 'rgba(244, 247, 255, 0.82)'
      : (isHover ? hexToRgba(pCore, 0.72) : hexToRgba(pColor, 0.30));
    ctx.lineWidth = isFocus ? 1.25 : (isHover ? 1.05 : 0.75);
    ctx.stroke();

    // 3. 清晰实心行星内核
    const bodyR = r * 0.86;
    const sphereGrad = ctx.createRadialGradient(-bodyR * 0.28, -bodyR * 0.28, bodyR * 0.08, 0, 0, bodyR);
    sphereGrad.addColorStop(0, '#FFFFFF');
    sphereGrad.addColorStop(0.28, pCore);
    sphereGrad.addColorStop(0.76, pColor);
    sphereGrad.addColorStop(1, node.border || pColor);

    ctx.beginPath();
    ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();

    // 4. 纤细镜面边缘高光
    ctx.beginPath();
    ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
    ctx.strokeStyle = isFocus ? 'rgba(255, 255, 255, 0.78)' : hexToRgba(pCore, 0.45);
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function recalculatePlanetOrbit(node, dropX, dropY, coreRadius, SYSTEM_TILT_X, CAMERA_DISTANCE, childSatellites, parentStar = null) {
    if (!node || !node.celestial) return;
    const c = node.celestial;
    const starX = parentStar ? (parentStar.x || 0) : 0;
    const starY = parentStar ? (parentStar.y || 0) : 0;

    const solved = solvePlanetCoordsFromScreen(dropX, dropY, starX, starY);
    const galaxyMult = getGalaxySpacingMultiplier(parentStar);
    const localX = solved.localX / (galaxyMult || 1);
    const localY = solved.localY / (galaxyMult || 1);

    const ecc = c.eccentricity || 0.02;
    const oneMinusEcc2 = Math.max(0.01, 1 - ecc * ecc);

    let newSemiMajor = Math.sqrt(localX * localX + (localY * localY) / oneMinusEcc2);
    newSemiMajor = Math.max(15, newSemiMajor);
    const newSemiMinor = newSemiMajor * Math.sqrt(oneMinusEcc2);

    let newTheta = Math.atan2(localY / (newSemiMinor || 1), localX / (newSemiMajor || 1));
    if (newTheta < 0) newTheta += Math.PI * 2;

    const newOmega = (2.0 / Math.sqrt(Math.pow(newSemiMajor, 3))) * (0.95 + Math.random() * 0.1);

    c.semiMajor = newSemiMajor;
    c.semiMinor = newSemiMinor;
    c.theta = newTheta;
    c.omega = newOmega;

    node.x = starX + solved.localX;
    node.y = starY + solved.localY;
    node.z = 0;
    node.scale = 1;
    node.screenX = dropX;
    node.screenY = dropY;
    node.screenRadius = node.radius;

    if (childSatellites && childSatellites.length) {
      childSatellites.forEach(other => {
        if (other.celestial) {
          const uC = other.celestial;
          const tier = uC.tier || 0;
          const speedMultiplier = Math.max(1.3, 3.2 - tier * 0.45);
          uC.omega = newOmega * speedMultiplier;
        }
      });
    }
  }

  return {
    initPlanetCelestial,
    calcPlanetRadius,
    createPlanetNode,
    solvePlanetCoordsFromScreen,
    simulatePlanet,
    drawPlanetOrbit,
    drawPlanet,
    recalculatePlanetOrbit,
    getGalaxySpacingMultiplier
  };
})();

window.QM_PLANET = window.QM.planet;
