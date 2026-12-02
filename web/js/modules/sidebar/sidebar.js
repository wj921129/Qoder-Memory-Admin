/**
 * Qoder Memory Topology Console - 侧边栏模块 (Sidebar Module)
 * 职责：去框化官方四大分类、底层物理细分子目录、高频标签云统计与联动过滤
 */
window.QM = window.QM || {};

window.QM.sidebar = (function() {
  let isEventsBound = false;

  function getCurrentGalaxyMemories() {
    const state = window.QM.state.state;
    const activeGalaxyId = state.activeGalaxyId;
    if (!activeGalaxyId || activeGalaxyId === 'all') {
      return state.memories || [];
    }
    return (state.memories || []).filter(m =>
      m.projectId === activeGalaxyId ||
      m.galaxyId === activeGalaxyId ||
      (state.galaxies && state.galaxies.find(g => g.id === activeGalaxyId)?.memories?.some(gm => gm.id === m.id))
    );
  }

  function bindEvents() {
    if (isEventsBound) return;
    isEventsBound = true;

    const officialListEl = document.getElementById('official-category-list');
    if (officialListEl) {
      officialListEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.official-cat-item');
        if (btn && officialListEl.contains(btn)) {
          selectOfficialCategory(btn.dataset.group || 'all');
        }
      });
    }

    const catListEl = document.getElementById('category-list');
    if (catListEl) {
      catListEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.cat-item');
        if (btn && catListEl.contains(btn) && btn.dataset.category) {
          selectCategory(btn.dataset.category);
        }
      });
    }

    const tagCloudEl = document.getElementById('tag-cloud');
    if (tagCloudEl) {
      tagCloudEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.tag-pill');
        if (btn && tagCloudEl.contains(btn) && btn.dataset.tag) {
          toggleTag(btn.dataset.tag);
        }
      });
    }
  }

  function render() {
    bindEvents();
    const { activeCategory } = window.QM.state.state;
    const { CATEGORY_MAP, OFFICIAL_CATEGORIES, mapToOfficialGroup } = window.QM.constants;
    const { escapeHtml, stripEmoji, icon } = window.QM.utils;
    const state = window.QM.state.state;

    const targetMemories = getCurrentGalaxyMemories();
    const targetGalaxy = (state.galaxies || []).find(g => g.id === state.activeGalaxyId);
    const galaxyName = targetGalaxy ? stripEmoji(targetGalaxy.rawName || targetGalaxy.name) : null;

    // 0. 官方四大分类统计与去框化渲染
    const groupCounts = { spec: 0, project: 0, experience: 0, task: 0 };
    targetMemories.forEach(m => {
      const gid = (m.officialGroup && m.officialGroup.id) || mapToOfficialGroup(m.category).id;
      groupCounts[gid] = (groupCounts[gid] || 0) + 1;
    });

    const officialListEl = document.getElementById('official-category-list');
    if (officialListEl) {
      const currOfficial = state.officialCategory || 'all';
      const allLabel = galaxyName ? `${galaxyName} 全部` : '全部记忆';
      const isAllActive = currOfficial === 'all';

      let officialHtml = `
        <button type="button" class="official-cat-item spotlight-surface${isAllActive ? ' active' : ''}" data-group="all" aria-pressed="${isAllActive}" title="${escapeHtml(allLabel)}">
          <span class="cat-active-rail" aria-hidden="true"></span>
          <span class="cat-icon" style="color: var(--aurora-cyan);">${icon('grid', 'qm-icon-md')}</span>
          <span class="cat-label">${escapeHtml(allLabel)}</span>
          <span class="cat-count-mono">${targetMemories.length}</span>
        </button>
      `;

      for (const [gid, grp] of Object.entries(OFFICIAL_CATEGORIES)) {
        const count = groupCounts[gid] || 0;
        const isActive = currOfficial === gid;
        officialHtml += `
          <button type="button" class="official-cat-item spotlight-surface${isActive ? ' active' : ''}" data-group="${escapeHtml(gid)}" aria-pressed="${isActive}" title="${escapeHtml(grp.name)}">
            <span class="cat-active-rail" aria-hidden="true"></span>
            <span class="cat-icon" style="color: ${escapeHtml(grp.color || 'var(--text-silver)')};">${icon(grp.iconName || 'bookmark', 'qm-icon-md')}</span>
            <span class="cat-label">${escapeHtml(grp.name)}</span>
            <span class="cat-count-mono">${count}</span>
          </button>
        `;
      }
      officialListEl.innerHTML = officialHtml;
    }

    const officialTotalEl = document.getElementById('official-cat-total-count');
    if (officialTotalEl) officialTotalEl.innerText = targetMemories.length;

    // 1. 底层物理子目录细分列表 (专业模式专属，与当前星系及官方大类联动)
    const catCounts = {};
    const currOfficial = state.officialCategory || 'all';
    const targetOfficialGroup = (currOfficial !== 'all' && OFFICIAL_CATEGORIES) ? OFFICIAL_CATEGORIES[currOfficial] : null;
    const allowedSubs = targetOfficialGroup ? new Set(targetOfficialGroup.subs || []) : null;

    targetMemories.forEach(m => {
      const c = m.category || 'other';
      if (allowedSubs && !allowedSubs.has(c)) return;
      catCounts[c] = (catCounts[c] || 0) + 1;
    });

    const catListEl = document.getElementById('category-list');
    if (catListEl) {
      const catKeys = Object.keys(catCounts).sort();
      if (catKeys.length === 0) {
        catListEl.innerHTML = `<div class="sidebar-empty-tip">当前星系分类下暂无切片</div>`;
      } else {
        catListEl.innerHTML = catKeys.map(cat => {
          const label = (CATEGORY_MAP[cat] && CATEGORY_MAP[cat].name) || cat;
          const isActive = activeCategory === cat;
          return `
            <button type="button" class="cat-item spotlight-surface${isActive ? ' active' : ''}" data-category="${escapeHtml(cat)}" aria-pressed="${isActive}" title="${escapeHtml(label)}">
              <span class="cat-active-rail" aria-hidden="true"></span>
              <span class="cat-label">${escapeHtml(label)}</span>
              <span class="cat-count">${catCounts[cat]}</span>
            </button>
          `;
        }).join('');
      }
    }

    const catTotalEl = document.getElementById('cat-total-count');
    if (catTotalEl) catTotalEl.innerText = Object.keys(catCounts).length;

    // 2. 高频标签云渲染
    renderTagCloud();
  }

  function renderTagCloud() {
    bindEvents();
    const { activeTag } = window.QM.state.state;
    const { escapeHtml } = window.QM.utils;
    const topology = window.QM.topology;

    const focusedMemories = topology?.getFocusedRelatedMemories ? topology.getFocusedRelatedMemories() : null;
    const isFocused = focusedMemories !== null;
    const galaxyMemories = getCurrentGalaxyMemories();
    const targetMemories = isFocused ? focusedMemories : galaxyMemories;

    const tagCounts = {};
    targetMemories.forEach(m => {
      (m.keywords || []).forEach(k => {
        const t = String(k).trim();
        if (t) tagCounts[t] = (tagCounts[t] || 0) + 1;
      });
    });

    const tagCloudEl = document.getElementById('tag-cloud');
    if (tagCloudEl) {
      const sortedTags = Object.keys(tagCounts).sort((a, b) => tagCounts[b] - tagCounts[a]);
      if (sortedTags.length === 0) {
        const emptyTip = isFocused ? '当前关联星体暂无标签' : '当前星系暂无高频标签';
        tagCloudEl.innerHTML = `<div class="sidebar-empty-tip">${emptyTip}</div>`;
      } else {
        tagCloudEl.innerHTML = sortedTags.slice(0, 30).map(tag => {
          const isActive = activeTag === tag;
          return `
            <button type="button" class="tag-pill spotlight-surface${isActive ? ' active' : ''}" data-tag="${escapeHtml(tag)}" aria-pressed="${isActive}" title="${escapeHtml(tag)} (${tagCounts[tag]})">
              <span class="tag-name">${escapeHtml(tag)}</span>
              <span class="tag-count-num">${tagCounts[tag]}</span>
            </button>
          `;
        }).join('');
      }
    }

    const tagTotalEl = document.getElementById('tag-total-count');
    if (tagTotalEl) {
      tagTotalEl.innerText = Object.keys(tagCounts).length;
      tagTotalEl.title = isFocused ? '当前所选星体及关联星体包含的独立标签数' : '当前星系高频语义标签总数';
    }
  }

  function highlightCategory(catKey, shouldScroll = true) {
    const state = window.QM.state.state;
    state.activeCategory = catKey || 'all';

    const catListEl = document.getElementById('category-list');
    if (catListEl) {
      let targetItem = null;
      catListEl.querySelectorAll('.cat-item').forEach(item => {
        const isMatch = item.dataset.category === state.activeCategory;
        item.classList.toggle('active', isMatch);
        item.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
        if (isMatch) targetItem = item;
      });

      if (shouldScroll && targetItem) {
        targetItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    if (window.QM.cards) {
      const galaxyMemories = getCurrentGalaxyMemories();
      const filtered = window.QM.cards.getFilteredMemories();
      const viewStatsEl = document.getElementById('view-stats');
      if (viewStatsEl) {
        viewStatsEl.innerText = `显示 ${filtered.length} / ${galaxyMemories.length} 条记忆`;
      }

      if (state.viewMode === 'cards' || state.viewMode === 'timeline') {
        window.QM.cards.renderCardsGrid(filtered);
      }
    }
  }

  function selectOfficialCategory(groupKey = 'all') {
    const state = window.QM.state.state;
    state.officialCategory = groupKey || 'all';
    state.activeCategory = 'all';

    if (window.QM.cards) {
      window.QM.cards.renderUI();
    } else {
      render();
    }

    if (window.QM.topology?.onOfficialCategoryChanged) {
      window.QM.topology.onOfficialCategoryChanged(state.officialCategory);
    }
  }

  function selectCategory(cat = 'all') {
    highlightCategory(cat, false);

    if (window.QM.state.state.viewMode === 'galaxy') {
      window.QM.topology?.focusOnCategory(cat);
    }
  }

  function toggleTag(tag) {
    const state = window.QM.state.state;
    state.activeTag = state.activeTag === tag ? null : tag;

    renderTagCloud();
    window.QM.cards?.renderUI();

    const hudText = document.getElementById('hud-text');
    const hudIndicator = document.getElementById('hud-indicator');

    if (state.activeTag) {
      const matchedUnits = getCurrentGalaxyMemories().filter(m => (m.keywords || []).includes(state.activeTag));
      if (hudText) hudText.innerText = `关键词共振激活：【${state.activeTag}】 · 聚焦 ${matchedUnits.length} 个记忆切片`;
      if (hudIndicator) {
        hudIndicator.style.background = 'var(--nebula-violet)';
        hudIndicator.style.boxShadow = '0 0 8px rgba(var(--nebula-violet-rgb), 0.7)';
      }
      window.QM.utils?.showToast(`已激活「${state.activeTag}」语义共振场（${matchedUnits.length} 条切片聚焦）`);
    } else {
      window.QM.topology?.updateFocusRelatedSet();
      window.QM.utils?.showToast('已重置关键词共振，恢复全域星系');
    }
  }

  return {
    getCurrentGalaxyMemories,
    render,
    renderUI: render,
    renderTagCloud,
    selectOfficialCategory,
    selectCategory,
    highlightCategory,
    toggleTag
  };
})();

window.QM_SIDEBAR = window.QM.sidebar;
