/**
 * Qoder Memory Topology Console - 星系核心恒星模块 (Star System)
 * 职责：高亮恒星内核 + 细微轨道光环 + 柔和外扩散星晕
 */
window.QM = window.QM || {};

window.QM.star = (function() {
  function createStarNode(galaxyMeta = {}, cx = 0, cy = 0) {
    const stripEmoji = window.QM.utils?.stripEmoji || (s => s);
    const id = galaxyMeta.id ? `star-${galaxyMeta.id}` : 'core-root';
    const rawName = galaxyMeta.rawName || galaxyMeta.name || '意图核心';
    const name = stripEmoji(rawName) || galaxyMeta.id || '意图核心';
    const cardCount = typeof galaxyMeta.count === 'number' ? galaxyMeta.count : (galaxyMeta.cardCount || 0);

    const baseRadius = 22;
    const scaleBonus = Math.min(12, Math.sqrt(Math.max(0, cardCount)) * 1.5);
    const radius = Math.round(baseRadius + scaleBonus);

    return {
      id,
      galaxyId: galaxyMeta.id || 'global',
      name,
      shortName: stripEmoji(galaxyMeta.shortName || galaxyMeta.id || 'core'),
      type: 'core',
      radius,
      cardCount,
      cx, cy,
      x: cx, y: cy, z: 0,
      screenX: cx, screenY: cy, screenRadius: radius,
      scale: 1,
      renderAlpha: 1,
      color: '#F5C26B',
      border: '#C9953B',
      core: '#FFF8E7',
      coronaPhase: Math.random() * Math.PI * 2
    };
  }

  function simulateStar(node, enableEffects = true) {
    if (!node) return;
    node.x = node.cx || 0;
    node.y = node.cy || 0;
    node.z = 0;
    node.scale = 1;
    node.screenX = node.x;
    node.screenY = node.y;
    node.screenRadius = node.radius;

    if (!enableEffects) return;
    node.coronaPhase = ((node.coronaPhase || 0) + 0.012) % (Math.PI * 2);
  }

  function drawStar(ctx, node, animationTime, isDimmed = false, isFocus = false, isHover = false) {
    const r = node.screenRadius || node.radius;
    const phase = node.coronaPhase || (animationTime * 0.001);
    const breath = 1.0 + Math.sin(phase) * 0.025;

    // 1. 柔和外扩散星晕
    const outerHaloR = r * (isFocus || isHover ? 3.4 : 2.9) * breath;
    const outerHalo = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, outerHaloR);
    outerHalo.addColorStop(0, 'rgba(255, 248, 231, 0.24)');
    outerHalo.addColorStop(0.35, 'rgba(245, 194, 107, 0.12)');
    outerHalo.addColorStop(0.7, 'rgba(245, 194, 107, 0.035)');
    outerHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, outerHaloR, 0, Math.PI * 2);
    ctx.fillStyle = outerHalo;
    ctx.fill();

    // 2. 细微同心轨道测量光环
    const ringR = r * 1.46;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = isFocus || isHover ? 'rgba(255, 248, 231, 0.45)' : 'rgba(245, 194, 107, 0.24)';
    ctx.lineWidth = isFocus || isHover ? 1.0 : 0.75;
    ctx.stroke();

    if (!isDimmed) {
      const markerAngle = phase * 0.85;
      const mx = Math.cos(markerAngle) * ringR;
      const my = Math.sin(markerAngle) * ringR;
      ctx.beginPath();
      ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 248, 231, 0.78)';
      ctx.fill();
    }

    // 3. 克制光学十字星芒
    if (!isDimmed) {
      const spikeRot = animationTime * 0.001;
      const spikeLen = r * 2.5;
      ctx.save();
      for (let i = 0; i < 2; i++) {
        const angle = spikeRot + (i * Math.PI / 2);
        ctx.save();
        ctx.rotate(angle);
        const grad = ctx.createLinearGradient(-spikeLen, 0, spikeLen, 0);
        grad.addColorStop(0, 'rgba(245, 194, 107, 0)');
        grad.addColorStop(0.4, 'rgba(245, 194, 107, 0.14)');
        grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
        grad.addColorStop(0.6, 'rgba(245, 194, 107, 0.14)');
        grad.addColorStop(1, 'rgba(245, 194, 107, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-spikeLen, -0.55, spikeLen * 2, 1.1);
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. 清晰高亮恒星实心内核
    const coreR = r * 0.88;
    const coreGrad = ctx.createRadialGradient(-coreR * 0.22, -coreR * 0.22, 1, 0, 0, coreR);
    coreGrad.addColorStop(0, '#FFFFFF');
    coreGrad.addColorStop(0.32, '#FFF8E7');
    coreGrad.addColorStop(0.72, '#F5C26B');
    coreGrad.addColorStop(1, '#C9953B');

    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.strokeStyle = isFocus || isHover ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 248, 231, 0.38)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  return {
    createStarNode,
    simulateStar,
    drawStar
  };
})();

window.QM_STAR = window.QM.star;
