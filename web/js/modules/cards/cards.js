/**
 * Qoder Memory Topology Console - 知识卡片流模块 (Cards Module)
 * 职责：知识卡片流网格渲染、记忆过滤、批量删除与排序控制
 */
window.QM = window.QM || {};

window.QM.cards = (function() {
  let isAllCollapsed = true;
  const expandedSet = new Set();
  const selectedIds = new Set();

  function getGalaxyScopedMemories() {
    if (window.QM.sidebar?.getCurrentGalaxyMemories) {
      return window.QM.sidebar.getCurrentGalaxyMemories();
    }
    const { memories, activeGalaxyId } = window.QM.state.state;
    if (!activeGalaxyId || activeGalaxyId === 'all') return memories || [];
    return (memories || []).filter(m => m.projectId === activeGalaxyId || m.galaxyId === activeGalaxyId);
  }

  function toggleCardCollapse(id) {
    const cardEl = document.getElementById(`card-${id}`);
    if (!cardEl) return;
    const isNowCollapsed = cardEl.classList.toggle('collapsed');
    if (isNowCollapsed) {
      expandedSet.delete(id);
    } else {
      expandedSet.add(id);
    }
  }

  function toggleAllCards() {
    isAllCollapsed = !isAllCollapsed;
    expandedSet.clear();
    const gridEl = document.getElementById('cards-grid');
    if (gridEl) {
      gridEl.querySelectorAll('.memory-card').forEach(card => {
        card.classList.toggle('collapsed', isAllCollapsed);
      });
    }
    updateToggleAllBtn();
  }

  function updateToggleAllBtn() {
    const textEl = document.getElementById('toggle-all-cards-text');
    if (textEl) {
      textEl.textContent = isAllCollapsed ? '全部展开' : '全部折叠';
    }
  }

  function getFilteredMemories() {
    const baseMemories = getGalaxyScopedMemories();
    const { officialCategory, activeCategory, activeTag, searchQuery, sortBy } = window.QM.state.state;
    const { mapToOfficialGroup } = window.QM.constants;

    const filtered = baseMemories.filter(m => {
      if (officialCategory && officialCategory !== 'all') {
        const gid = (m.officialGroup && m.officialGroup.id) || mapToOfficialGroup(m.category).id;
        if (gid !== officialCategory) return false;
      }
      if (activeCategory !== 'all' && m.category !== activeCategory) return false;
      if (activeTag && !(m.keywords || []).includes(activeTag)) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchName = (m.name || '').toLowerCase().includes(q);
        const matchDesc = (m.description || '').toLowerCase().includes(q);
        const matchBody = (m.body || '').toLowerCase().includes(q);
        const matchKw = (m.keywords || []).some(k => k.toLowerCase().includes(q));
        if (!matchName && !matchDesc && !matchBody && !matchKw) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'mtimeDesc') return (b.mtimeMs || 0) - (a.mtimeMs || 0) || (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'mtimeAsc') return (a.mtimeMs || 0) - (b.mtimeMs || 0) || (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'category') return (a.category || '').localeCompare(b.category || '');
      if (sortBy === 'source') return (a.source || '').localeCompare(b.source || '');
      return 0;
    });

    return filtered;
  }

  function syncBatchSelectUI(filteredList) {
    const allIds = new Set((window.QM.state.state.memories || []).map(m => m.id));
    for (const id of Array.from(selectedIds)) {
      if (!allIds.has(id)) selectedIds.delete(id);
    }

    const list = filteredList || getFilteredMemories();
    const countEl = document.getElementById('batch-delete-count');
    const batchBtn = document.getElementById('btn-batch-delete-cards');
    const selectAllCb = document.getElementById('cards-select-all-cb');

    if (countEl) countEl.innerText = selectedIds.size;
    if (batchBtn) batchBtn.classList.toggle('hidden', selectedIds.size === 0);

    if (selectAllCb) {
      const selectedInList = list.filter(m => selectedIds.has(m.id)).length;
      selectAllCb.disabled = list.length === 0;
      selectAllCb.checked = list.length > 0 && selectedInList === list.length;
      selectAllCb.indeterminate = selectedInList > 0 && selectedInList < list.length;
    }
  }

  function toggleCardSelect(id, checked) {
    if (checked) selectedIds.add(id);
    else selectedIds.delete(id);

    const cardEl = document.getElementById(`card-${id}`);
    if (cardEl) {
      cardEl.classList.toggle('is-selected', !!checked);
      const cb = cardEl.querySelector('.card-select-cb');
      if (cb && cb.checked !== !!checked) cb.checked = !!checked;
    }
    syncBatchSelectUI();
  }

  function toggleSelectAll(checked) {
    const list = getFilteredMemories();
    list.forEach(m => {
      if (checked) selectedIds.add(m.id);
      else selectedIds.delete(m.id);
    });

    const gridEl = document.getElementById('cards-grid');
    if (gridEl) {
      gridEl.querySelectorAll('.card-select-cb').forEach(cb => {
        const isSel = selectedIds.has(cb.dataset.id);
        cb.checked = isSel;
        cb.closest('.memory-card')?.classList.toggle('is-selected', isSel);
      });
    }
    syncBatchSelectUI(list);
  }

  function clearSelection() {
    selectedIds.clear();
    const gridEl = document.getElementById('cards-grid');
    if (gridEl) {
      gridEl.querySelectorAll('.memory-card.is-selected').forEach(el => el.classList.remove('is-selected'));
      gridEl.querySelectorAll('.card-select-cb').forEach(cb => { cb.checked = false; });
    }
    syncBatchSelectUI();
  }

  function batchDeleteSelected() {
    if (selectedIds.size === 0) return;
    window.QM.drawer?.batchDeleteCards?.(Array.from(selectedIds));
  }

  function updateOfficialTabs() {
    const baseMemories = getGalaxyScopedMemories();
    const { officialCategory } = window.QM.state.state;
    const { OFFICIAL_CATEGORIES, mapToOfficialGroup } = window.QM.constants;
    const { escapeHtml, icon } = window.QM.utils;

    const counts = { all: baseMemories.length, spec: 0, project: 0, experience: 0, task: 0 };
    baseMemories.forEach(m => {
      const gid = (m.officialGroup && m.officialGroup.id) || mapToOfficialGroup(m.category).id;
      counts[gid] = (counts[gid] || 0) + 1;
    });

    const tabsBar = document.getElementById('official-tabs-bar');
    if (tabsBar) {
      const activeKey = officialCategory || 'all';
      let html = `
        <button type="button" class="official-tab spotlight-surface${activeKey === 'all' ? ' active' : ''}" data-group="all" aria-pressed="${activeKey === 'all'}">
          ${icon('grid', 'qm-icon-sm')}
          <span>全部</span>
          <span class="tab-badge" id="tab-badge-all">${counts.all}</span>
        </button>
      `;
      Object.values(OFFICIAL_CATEGORIES).forEach(grp => {
        const isAct = activeKey === grp.id;
        html += `
          <button type="button" class="official-tab spotlight-surface${isAct ? ' active' : ''}" data-group="${escapeHtml(grp.id)}" aria-pressed="${isAct}">
            <span style="color:${escapeHtml(grp.color || 'currentColor')}; display:inline-flex;">${icon(grp.iconName || 'bookmark', 'qm-icon-sm')}</span>
            <span>${escapeHtml(grp.name)}</span>
            <span class="tab-badge" id="tab-badge-${escapeHtml(grp.id)}">${counts[grp.id] || 0}</span>
          </button>
        `;
      });
      tabsBar.innerHTML = html;
    }
  }

  const PAGE_SIZE = 36;
  let currentVisibleLimit = PAGE_SIZE;

  function resetVisibleLimit() {
    currentVisibleLimit = PAGE_SIZE;
  }

  function loadMore() {
    currentVisibleLimit += PAGE_SIZE;
    renderCardsGrid(getFilteredMemories());
  }

  function loadAll() {
    currentVisibleLimit = Infinity;
    renderCardsGrid(getFilteredMemories());
  }

  function getRelativeDayLabel(dateKey) {
    const { formatTimestamp } = window.QM.utils;
    if (!dateKey || dateKey === '未知时间') return '';
    const now = Date.now();
    if (dateKey === formatTimestamp(now, false)) return '今天';
    if (dateKey === formatTimestamp(now - 86400000, false)) return '昨天';
    return '';
  }

  function renderCardItem(m, ctx) {
    const { isPro, CATEGORY_MAP, TYPE_MAP, OFFICIAL_CATEGORIES, mapToOfficialGroup, memoryNameMap, escapeHtml, renderMarkdown, stripEmoji, formatTimestamp, icon } = ctx;
    const isCollapsed = isAllCollapsed ? !expandedSet.has(m.id) : expandedSet.has(m.id);
    const isSelected = selectedIds.has(m.id);
    const catLabel = (CATEGORY_MAP[m.category] && CATEGORY_MAP[m.category].name) || m.category;
    const kwHtml = (m.keywords || []).map(k => `<span class="keyword-pill">${escapeHtml(k)}</span>`).join('');
    const chainLabels = (m.chains || []).map(cid => memoryNameMap.get(cid) || cid);
    const chainHtml = (chainLabels.length > 0)
      ? `<span class="badge-tag badge-chain">${icon('link', 'qm-icon-sm')} 链向: ${escapeHtml(chainLabels.join(', '))}</span>`
      : '';

    const typeInfo = (TYPE_MAP && TYPE_MAP[m.type]) || { name: m.type || 'project', iconName: 'layers' };
    const typeHtml = `<span class="badge-tag" title="Qoder 官方规范类型: ${escapeHtml(typeInfo.name)}">${icon(typeInfo.iconName || 'layers', 'qm-icon-sm')} ${escapeHtml(m.type || 'project')}</span>`;

    const fallbackGrp = mapToOfficialGroup(m.category);
    const grpId = (m.officialGroup && m.officialGroup.id) || fallbackGrp.id;
    const officialMeta = OFFICIAL_CATEGORIES[grpId] || fallbackGrp;
    const officialHtml = `<span class="badge-tag grp-${escapeHtml(grpId)}">${icon(officialMeta.iconName || 'bookmark', 'qm-icon-sm')} ${escapeHtml(officialMeta.name)}</span>`;

    const trackBadge = m.storeType === 'agent'
      ? `<span class="badge-tag track-agent">${icon('cpu', 'qm-icon-sm')} Agent</span>`
      : `<span class="badge-tag track-ide">${icon('star', 'qm-icon-sm')} IDE</span>`;

    const cleanProj = stripEmoji(m.projectName || m.projectId);
    const projBadge = cleanProj ? `<span class="badge-tag badge-proj">${icon('folder', 'qm-icon-sm')} ${escapeHtml(cleanProj)}</span>` : '';

    const dateStr = m.mtimeMs ? formatTimestamp(m.mtimeMs, false) : '';
    const fullTimeStr = m.mtimeMs ? formatTimestamp(m.mtimeMs, true) : '';
    const timeBadge = dateStr
      ? `<span class="badge-tag badge-time" title="最近文件修改: ${escapeHtml(fullTimeStr)}">${icon('clock', 'qm-icon-sm')} ${escapeHtml(dateStr)}</span>`
      : '';

    return `
      <article class="memory-card spotlight-surface${isCollapsed ? ' collapsed' : ''}${isSelected ? ' is-selected' : ''}" id="card-${escapeHtml(m.id)}">
        <div class="card-header-row">
          <input type="checkbox" class="card-select-cb" data-id="${escapeHtml(m.id)}" ${isSelected ? 'checked' : ''} onclick="event.stopPropagation(); window.QM.cards.toggleCardSelect('${escapeHtml(m.id)}', this.checked)" title="勾选此记忆卡片" aria-label="勾选 ${escapeHtml(m.name)}">
          <div class="card-title" onclick="window.QM.drawer.openDrawer('${escapeHtml(m.id)}')">${escapeHtml(m.name)}</div>
          <button type="button" class="card-expand-btn" onclick="event.stopPropagation(); window.QM.cards.toggleCardCollapse('${escapeHtml(m.id)}')" aria-label="展开或收起记忆正文" title="展开/收起此篇内容">
            ${icon('chevron-down', 'qm-icon-sm')}
          </button>
        </div>
        <div class="card-badges">
          ${officialHtml}
          <span class="badge-tag">${escapeHtml(catLabel)}</span>
          ${trackBadge}
          ${typeHtml}
          <span class="badge-tag">${escapeHtml(m.source || 'auto')}</span>
          ${projBadge}
          ${timeBadge}
          ${chainHtml}
        </div>
        ${m.description ? `
          <div class="card-desc">
            <div class="card-desc-label">${icon('lightbulb', 'qm-icon-sm')} 适用场景 / 召回条件</div>
            <div>${escapeHtml(m.description)}</div>
          </div>
        ` : ''}
        <div class="card-content-preview md-body">
          ${renderMarkdown(m.body, 600)}
        </div>
        <div class="card-keywords">${kwHtml}</div>
        <div class="card-footer">
          <div class="card-file" title="${escapeHtml(m.filename)}">${escapeHtml(m.filename)}</div>
          <div class="card-actions">
            ${isPro ? `
              <button type="button" class="btn btn-subtle btn-sm spotlight-surface" onclick="window.QM.drawer.openDrawer('${escapeHtml(m.id)}')">${icon('edit', 'qm-icon-sm')}<span>编辑</span></button>
            ` : `
              <button type="button" class="btn btn-subtle btn-sm spotlight-surface" onclick="window.QM.drawer.openDrawer('${escapeHtml(m.id)}')">${icon('eye', 'qm-icon-sm')}<span>查阅</span></button>
            `}
            <button type="button" class="btn btn-danger btn-sm spotlight-surface" onclick="window.QM.drawer.deleteCard('${escapeHtml(m.id)}')">${icon('trash', 'qm-icon-sm')}<span>删除</span></button>
          </div>
        </div>
      </article>
    `;
  }

  function renderCardsGrid(filtered) {
    const isPro = window.QM.state.state.appMode === 'pro';
    const isTimeline = window.QM.state.state.viewMode === 'timeline';
    const { CATEGORY_MAP, TYPE_MAP, OFFICIAL_CATEGORIES, mapToOfficialGroup } = window.QM.constants;
    const { escapeHtml, renderMarkdown, stripEmoji, formatTimestamp, icon } = window.QM.utils;

    syncBatchSelectUI(filtered);

    const gridEl = document.getElementById('cards-grid');
    if (!gridEl) return;
    gridEl.classList.toggle('is-timeline', isTimeline);

    if (filtered.length === 0) {
      gridEl.innerHTML = `
        <div class="cards-empty">
          <p>未找到匹配的记忆条目</p>
          <p>您可以清除搜索或切换专业模式点击「新建」</p>
        </div>
      `;
      return;
    }

    const renderList = filtered.slice(0, currentVisibleLimit);
    const hasMore = filtered.length > renderList.length;

    const allMemories = window.QM.state.state.memories || [];
    const memoryNameMap = new Map(allMemories.map(item => [item.id, item.name || item.filename || item.id]));
    const cardCtx = {
      isPro,
      CATEGORY_MAP,
      TYPE_MAP,
      OFFICIAL_CATEGORIES,
      mapToOfficialGroup,
      memoryNameMap,
      escapeHtml,
      renderMarkdown,
      stripEmoji,
      formatTimestamp,
      icon
    };

    let html = '';
    if (isTimeline) {
      const buckets = new Map();
      renderList.forEach(m => {
        const key = (m.mtimeMs ? formatTimestamp(m.mtimeMs, false) : '') || '未知时间';
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(m);
      });
      buckets.forEach((items, dateKey) => {
        const relLabel = getRelativeDayLabel(dateKey);
        const metaText = `${relLabel ? relLabel + ' · ' : ''}${items.length} 篇`;
        html += `
          <section class="timeline-day-group">
            <div class="timeline-day-header">
              <span class="timeline-dot" aria-hidden="true"></span>
              <span class="timeline-date">${escapeHtml(dateKey)}</span>
              <span class="timeline-day-meta">${escapeHtml(metaText)}</span>
            </div>
            <div class="timeline-day-cards">
              ${items.map(m => renderCardItem(m, cardCtx)).join('')}
            </div>
          </section>
        `;
      });
    } else {
      html = renderList.map(m => renderCardItem(m, cardCtx)).join('');
    }

    if (hasMore) {
      const remainCount = filtered.length - renderList.length;
      html += `
        <div class="cards-more">
          <span class="cards-more-hint">已呈现前 ${renderList.length} 篇 · 还有 ${remainCount} 篇记忆</span>
          <button type="button" class="btn btn-subtle btn-sm spotlight-surface" onclick="window.QM.cards.loadMore()">${icon('arrow-down', 'qm-icon-sm')}<span>继续载入 ${Math.min(PAGE_SIZE, remainCount)} 篇</span></button>
          <button type="button" class="btn btn-subtle btn-sm spotlight-surface" onclick="window.QM.cards.loadAll()">${icon('zap', 'qm-icon-sm')}<span>一次载入全部 (${filtered.length} 篇)</span></button>
        </div>
      `;
    }

    gridEl.innerHTML = html;
  }

  function renderUI() {
    const { viewMode, sortBy } = window.QM.state.state;
    const baseMemories = getGalaxyScopedMemories();
    const filtered = getFilteredMemories();

    const viewStatsEl = document.getElementById('view-stats');
    if (viewStatsEl) viewStatsEl.innerText = `显示 ${filtered.length} / ${baseMemories.length} 条记忆`;

    updateOfficialTabs();
    window.QM.utils?.syncNavDropdown?.('sort-dd', sortBy || 'name');
    updateToggleAllBtn();
    window.QM.sidebar?.render();

    if (viewMode === 'cards' || viewMode === 'timeline') {
      renderCardsGrid(filtered);
    } else {
      syncBatchSelectUI(filtered);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const tabsBar = document.getElementById('official-tabs-bar');
    if (tabsBar) {
      tabsBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.official-tab');
        if (btn) {
          const group = btn.getAttribute('data-group') || 'all';
          window.QM.sidebar?.selectOfficialCategory(group);
        }
      });
    }

    const btnToggleAll = document.getElementById('btn-toggle-all-cards');
    if (btnToggleAll) {
      btnToggleAll.addEventListener('click', toggleAllCards);
    }

    const selectAllCb = document.getElementById('cards-select-all-cb');
    if (selectAllCb) {
      selectAllCb.addEventListener('change', (e) => toggleSelectAll(e.target.checked));
    }

    const btnBatchDelete = document.getElementById('btn-batch-delete-cards');
    if (btnBatchDelete) {
      btnBatchDelete.addEventListener('click', batchDeleteSelected);
    }

    // 卡片模式下点击空白处关闭右侧详情抽屉
    const cardsContainer = document.getElementById('cards-container');
    if (cardsContainer) {
      cardsContainer.addEventListener('click', (e) => {
        if (window.getSelection?.()?.toString()) return;
        if (e.target.closest('.memory-card, .official-tab, .cards-select-all-label, button, .nav-dd, input, select, textarea, a, label')) return;
        window.QM.drawer?.closeDrawer();
      });
    }
  });

  window.QM.state.on('view-changed', (mode) => {
    if (mode === 'cards' || mode === 'timeline') {
      if (mode === 'timeline' && !String(window.QM.state.state.sortBy || '').startsWith('mtime')) {
        window.QM.state.state.sortBy = 'mtimeDesc';
      }
      resetVisibleLimit();
      renderUI();
    } else if (mode === 'galaxy') {
      window.QM.topology?.focusOnCategory(window.QM.state.state.activeCategory);
    }
  });

  return {
    renderUI,
    getFilteredMemories,
    renderCardsGrid,
    resetVisibleLimit,
    loadMore,
    loadAll,
    toggleCardCollapse,
    toggleAllCards,
    toggleCardSelect,
    toggleSelectAll,
    clearSelection,
    batchDeleteSelected
  };
})();

window.QM_CARDS = window.QM.cards;
