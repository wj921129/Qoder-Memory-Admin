/**
 * Qoder Memory Topology Console - 宏观宇宙应用主入口与事件中枢 (Application Bootstrap)
 * 职责：宏观全宇宙数据聚合初始化、星系定位穿梭、多星系数据流协调与增量原子落盘
 */
window.QM = window.QM || {};

window.QM.app = (function() {
  async function initApp() {
    window.QM.utils?.initSpotlightTracking?.();

    if (window.QM.topology?.init) {
      window.QM.topology.init();
    }
    if (window.QM.state?.setAppMode) {
      window.QM.state.setAppMode(window.QM.state.state.appMode || 'default');
    }
    if (window.QM.state?.setEffectsMode) {
      window.QM.state.setEffectsMode(window.QM.state.state.enableEffects, true);
    }

    bindUIEvents();
    setupSegmentedPillObserver();
    await connectServer();
  }

  function setupSegmentedPillObserver() {
    const switcher = document.getElementById('view-toggle-switch');
    if (!switcher) return;
    const sync = () => window.QM.state?.syncViewSwitchPill?.();
    requestAnimationFrame(sync);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(sync);
      ro.observe(switcher);
      switcher.querySelectorAll('.view-switch-btn').forEach(btn => ro.observe(btn));
    }
    window.addEventListener('resize', sync);
  }

  function populateEditionAndAccountSelect(ctx) {
    const { renderNavDropdown, syncNavDropdown, stripEmoji } = window.QM.utils;
    const state = window.QM.state.state;

    if (ctx.editions) {
      renderNavDropdown('edition-dd', ctx.editions.map(e => ({
        value: e.id,
        label: stripEmoji(e.name) || e.id,
        iconName: 'globe',
        title: stripEmoji(e.name) || e.id
      })));
      syncNavDropdown('edition-dd', state.edition);
    }

    updateAccountOptions(ctx, state.edition, state.account);
    syncNavDropdown('track-dd', state.track || 'ide');
  }

  function updateAccountOptions(ctx, edition, currentAcc) {
    const { renderNavDropdown, syncNavDropdown, stripEmoji } = window.QM.utils;
    const accList = (ctx.accounts && ctx.accounts[edition]) || [];

    if (accList.length === 0) {
      renderNavDropdown('account-dd', []);
      syncNavDropdown('account-dd', null, '暂无账号目录');
      window.QM.state.state.account = null;
      return;
    }

    let defaultAcc = currentAcc;
    if (!defaultAcc || !accList.some(a => a.id === defaultAcc)) {
      const activeItem = accList.find(a => a.isActive);
      defaultAcc = activeItem ? activeItem.id : accList[0].id;
    }
    window.QM.state.state.account = defaultAcc;

    renderNavDropdown('account-dd', accList.map(a => ({
      value: a.id,
      label: stripEmoji(a.name) || a.id,
      iconName: 'user',
      title: stripEmoji(a.name) || a.id
    })));
    syncNavDropdown('account-dd', defaultAcc);
  }

  function populateGalaxySelect(galaxies, currentVal = 'all') {
    const { renderNavDropdown, syncNavDropdown, stripEmoji } = window.QM.utils;
    if (!galaxies) return;

    const totalAllCount = galaxies.reduce((acc, g) => acc + (g.count || 0), 0);
    const items = [{
      value: 'all',
      label: '宏观全宇宙',
      iconName: 'orbit',
      title: `全部 ${galaxies.length} 个星系 · 共 ${totalAllCount} 篇切片`,
      badge: `${galaxies.length} · ${totalAllCount}`
    }];

    const globalGroup = galaxies.filter(p => p.scope === 'global');
    const projectGroup = galaxies.filter(p => p.scope !== 'global');

    if (globalGroup.length > 0) {
      items.push({ group: '全局智库星系 (Global)' });
      globalGroup.forEach(g => {
        const cleanName = stripEmoji(g.name) || g.id;
        items.push({
          value: g.id,
          label: cleanName,
          iconName: 'globe',
          badge: `${g.count || 0}`,
          title: g.workspacePath ? `源码工程: ${g.workspacePath}` : `物理目录: ${g.realPath || cleanName}`
        });
      });
    }

    if (projectGroup.length > 0) {
      items.push({ group: '本地工程星系 (Project)' });
      projectGroup.forEach(g => {
        const cleanName = stripEmoji(g.name) || g.id;
        items.push({
          value: g.id,
          label: cleanName,
          iconName: 'folder',
          badge: `${g.count || 0}`,
          title: g.workspacePath ? `源码工程: ${g.workspacePath}` : `物理目录: ${g.realPath || cleanName}`
        });
      });
    }

    renderNavDropdown('galaxy-dd', items);
    syncNavDropdown('galaxy-dd', currentVal);
  }

  function updateScopeBadge(scope, projId) {
    const isGlobal = scope === 'global';
    const isAll = !projId || projId === 'all';
    const drawerScopeSub = document.getElementById('drawer-scope-sub');
    if (drawerScopeSub) {
      drawerScopeSub.innerText = isAll
        ? '作用范围：宏观全宇宙 (Multi-Galaxy)'
        : `作用范围：${isGlobal ? '全局星系' : '工程星系'} (${projId})`;
    }
  }

  let serverContextCache = null;

  async function connectServer() {
    const { api, state: stateCenter, utils, cards, topology } = window.QM;
    const state = stateCenter.state;

    const sStatus = await api.checkStatus();

    if (sStatus && sStatus.ok) {
      state.isServerMode = true;

      const ctx = await api.getContext();
      if (ctx && ctx.ok) {
        serverContextCache = ctx;
        state.edition = ctx.defaultEdition || 'cn';
        state.account = (ctx.defaultAccounts && ctx.defaultAccounts[state.edition]) || null;
        populateEditionAndAccountSelect(ctx);
      }

      await loadUniverseData('all');
    } else {
      state.isServerMode = false;
      if (utils?.showToast) {
        utils.showToast('提示：当前为离线模式，双击 start.bat 可启动本地服务实现免软链接物理直读直写', 'warn');
      }
      if (cards?.renderUI) cards.renderUI();
      if (topology?.buildGalaxyGraph) topology.buildGalaxyGraph();
      if (topology?.fitGalaxyView) topology.fitGalaxyView();
    }
  }

  async function loadUniverseData(preferredFocus = 'all') {
    const { api, state: stateCenter, cards, topology, drawer, utils, sidebar } = window.QM;
    const s = stateCenter.state;

    if (!s.isServerMode) return;

    try {
      const res = await api.getAllMemories({
        edition: s.edition,
        account: s.account,
        track: s.track
      });

      if (res && res.galaxies) {
        s.galaxies = res.galaxies;
        s.availableProjects = res.galaxies;

        const allMemories = [];
        const totalGroupCounts = { spec: 0, project: 0, experience: 0, task: 0 };

        res.galaxies.forEach(g => {
          (g.memories || []).forEach(m => {
            allMemories.push(m);
            const gid = m.officialGroup?.id || 'experience';
            totalGroupCounts[gid] = (totalGroupCounts[gid] || 0) + 1;
          });
        });

        s.memories = allMemories;
        s.groupCounts = totalGroupCounts;
        s.currentDirName = '宏观全宇宙';

        populateGalaxySelect(res.galaxies, preferredFocus);
        updateScopeBadge('all', preferredFocus);

        if (topology?.clearCelestialStore) topology.clearCelestialStore();
        if (topology?.buildGalaxyGraph) topology.buildGalaxyGraph();

        if (drawer?.closeDrawer) drawer.closeDrawer();
        if (cards?.clearSelection) cards.clearSelection();
        if (cards?.resetVisibleLimit) cards.resetVisibleLimit();
        if (stateCenter?.setDirty) stateCenter.setDirty(false);
        if (cards?.renderUI) cards.renderUI();
        if (sidebar?.renderUI) sidebar.renderUI();

        if (preferredFocus === 'all') {
          s.activeGalaxyId = null;
          s.currentProject = 'all';
          if (topology?.fitGalaxyView) topology.fitGalaxyView();
        } else {
          if (topology?.focusOnGalaxy) topology.focusOnGalaxy(preferredFocus);
        }

        if (utils?.showToast) {
          const trackNote = s.track === 'agent' ? 'Agent 任务库' : (s.track === 'all' ? '全量透视' : 'IDE 官方记忆');
          utils.showToast(`宏观全宇宙已载入 [${trackNote}]：共 ${res.galaxies.length} 个星系，${allMemories.length} 篇切片`);
        }
      }
    } catch (err) {
      console.error('载入全宇宙多星系数据异常:', err);
      if (utils?.showToast) {
        utils.showToast(`载入宏观宇宙异常: ${err.message}`, 'error');
      }
    }
  }

  function switchGalaxy(targetKey) {
    const { state: stateCenter, topology, sidebar, cards, drawer, utils } = window.QM;
    const s = stateCenter.state;

    // 切换星系时重置局部子目录/标签过滤与分页多选状态，并关闭已打开的详情抽屉
    s.activeCategory = 'all';
    s.activeTag = null;
    if (drawer?.closeDrawer) drawer.closeDrawer();
    if (cards?.clearSelection) cards.clearSelection();
    if (cards?.resetVisibleLimit) cards.resetVisibleLimit();

    if (targetKey === 'all') {
      s.activeGalaxyId = null;
      s.currentProject = 'all';
      updateScopeBadge('all', 'all');
      if (topology?.focusOnGalaxy) topology.focusOnGalaxy('all');
      if (sidebar?.render) sidebar.render();
      if (cards?.renderUI) cards.renderUI();
      if (utils?.showToast) {
        utils.showToast('摄像机已拉远至宏观全宇宙视野');
      }
    } else {
      s.activeGalaxyId = targetKey;
      s.currentProject = targetKey;
      const targetGalaxy = (s.galaxies || []).find(g => g.id === targetKey);
      updateScopeBadge(targetGalaxy?.scope || 'project', targetKey);
      if (topology?.focusOnGalaxy) topology.focusOnGalaxy(targetKey);
      if (sidebar?.render) sidebar.render();
      if (cards?.renderUI) cards.renderUI();
      if (utils?.showToast && targetGalaxy) {
        const cleanName = utils.stripEmoji(targetGalaxy.rawName || targetGalaxy.name);
        utils.showToast(`镜头已穿梭聚焦至星系：【${cleanName}】(${targetGalaxy.count || 0} 篇切片)`);
      }
    }
  }

  async function saveAllToDisk() {
    const { api, state: stateCenter, utils } = window.QM;
    const s = stateCenter.state;

    if (s.appMode !== 'pro') {
      if (utils?.showToast) {
        utils.showToast('当前处于默认模式。请先在顶部导航栏切换至「专业模式」后再同步落盘！', 'warn');
      }
      return;
    }

    if (s.isServerMode) {
      const dirtyItems = s.memories.filter(m => m.dirty);
      if (dirtyItems.length === 0) {
        if (stateCenter?.setDirty) stateCenter.setDirty(false);
        if (utils?.showToast) utils.showToast('本轮无待落盘的修改');
        return;
      }

      const projMap = new Map();
      dirtyItems.forEach(m => {
        const pId = m.projectId || s.currentProject;
        if (!projMap.has(pId)) projMap.set(pId, []);
        projMap.get(pId).push(m);
      });

      let totalWritten = 0;
      let totalUnchanged = 0;

      try {
        for (const [projId, items] of projMap.entries()) {
          const res = await api.saveMemories(projId, items);
          if (res && res.ok) {
            totalWritten += (res.written || 0);
            totalUnchanged += (res.unchanged || 0);
          }
        }

        dirtyItems.forEach(m => { delete m.dirty; });
        if (stateCenter?.setDirty) stateCenter.setDirty(false);

        if (utils?.showToast) {
          const unchangedNote = totalUnchanged > 0 ? `，${totalUnchanged} 篇无差异保持原样` : '';
          utils.showToast(`已成功原子落盘 ${totalWritten} 篇切片至对应星系${unchangedNote}，索引已同步！`, 'success');
        }
      } catch (err) {
        if (utils?.showToast) {
          utils.showToast(`落盘失败: ${err.message}`, 'error');
        }
      }
    } else {
      if (utils?.showToast) {
        utils.showToast('离线模式无法直接写入磁盘，请运行 start.bat 开启本地微服务！');
      }
    }
  }

  function bindUIEvents() {
    const { state: stateCenter, cards, topology, drawer, api, utils } = window.QM;

    utils.setupNavDropdown('edition-dd', async newEdition => {
      if (newEdition === stateCenter.state.edition) return;
      stateCenter.state.edition = newEdition;
      if (serverContextCache) {
        updateAccountOptions(serverContextCache, newEdition, null);
      }
      await loadUniverseData('all');
      utils.showToast(`已切换至版本：${newEdition === 'cn' ? '国内版 (Qoder CN)' : '国际版 (Qoder Global)'}`);
    });

    utils.setupNavDropdown('account-dd', async newAcc => {
      if (!newAcc || newAcc === stateCenter.state.account) return;
      stateCenter.state.account = newAcc;
      await loadUniverseData('all');
      utils.showToast(`已切换至账号：${newAcc}`);
    });

    utils.setupNavDropdown('track-dd', async newTrack => {
      if (newTrack === stateCenter.state.track) return;
      stateCenter.state.track = newTrack;
      await loadUniverseData('all');
    });

    utils.setupNavDropdown('mode-dd', async newMode => {
      if (stateCenter.state.appMode === newMode) return;
      stateCenter.setAppMode(newMode);
      if (cards?.renderUI) cards.renderUI();
      if (newMode === 'default') {
        await loadUniverseData('all');
        utils.showToast('已切换至【默认模式】：仅显示 IDE 官方记忆');
      } else {
        utils.showToast('已切换至【专业模式】：已解锁全量功能与编辑修改');
      }
    });

    const viewSwitch = document.getElementById('view-toggle-switch');
    if (viewSwitch) {
      viewSwitch.addEventListener('click', e => {
        const btn = e.target.closest('.view-switch-btn');
        if (!btn) return;
        const targetMode = btn.dataset.view;
        if (targetMode && targetMode !== stateCenter.state.viewMode) {
          stateCenter.setViewMode(targetMode);
          if (targetMode === 'galaxy' && topology?.resizeCanvas) topology.resizeCanvas();
        }
      });
    }

    const btnEffects = document.getElementById('btn-effects-toggle');
    if (btnEffects) {
      btnEffects.addEventListener('click', () => {
        stateCenter.setEffectsMode(!stateCenter.state.enableEffects);
      });
    }

    const menuToggleEffects = document.getElementById('menu-toggle-effects');
    if (menuToggleEffects) {
      menuToggleEffects.addEventListener('click', () => {
        const moreMenu = document.getElementById('more-menu');
        if (moreMenu) moreMenu.classList.remove('show');
        stateCenter.setEffectsMode(!stateCenter.state.enableEffects);
      });
    }

    utils.setupNavDropdown('galaxy-dd', targetKey => switchGalaxy(targetKey));

    const btnRescan = document.getElementById('btn-rescan-projects');
    if (btnRescan) {
      btnRescan.addEventListener('click', async () => {
        btnRescan.classList.add('is-spinning');
        await loadUniverseData(stateCenter.state.activeGalaxyId || 'all');
        setTimeout(() => btnRescan.classList.remove('is-spinning'), 560);
      });
    }

    const btnOpenFolder = document.getElementById('btn-open-folder');
    if (btnOpenFolder) {
      btnOpenFolder.addEventListener('click', async () => {
        const s = stateCenter.state;
        const targetProj = s.activeGalaxyId || (s.galaxies && s.galaxies[0] ? s.galaxies[0].id : s.currentProject);
        try {
          const res = await api.openFolder(targetProj, 'memory');
          if (res && res.ok && utils?.showToast) {
            utils.showToast(`已在系统资源管理器打开目录：${res.opened}`);
          }
        } catch (err) {
          if (utils?.showToast) {
            utils.showToast(`打开目录失败: ${err.message}`, 'error');
          }
        }
      });
    }

    const searchBox = document.getElementById('search-box');
    const searchWrap = document.getElementById('cmd-search-wrap');
    const searchKbd = document.getElementById('search-kbd');
    if (searchKbd && /Mac|iPhone|iPad/i.test(navigator.platform || '')) {
      searchKbd.textContent = 'Cmd K';
    }

    if (searchBox) {
      searchBox.addEventListener('input', e => {
        const val = e.target.value.trim();
        searchWrap?.classList.toggle('has-value', val.length > 0);
        stateCenter.state.searchQuery = val;
        if (cards?.renderUI) cards.renderUI();
        if (topology?.requestRender) topology.requestRender();
      });
      searchBox.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          if (searchBox.value) {
            searchBox.value = '';
            searchWrap?.classList.remove('has-value');
            stateCenter.state.searchQuery = '';
            if (cards?.renderUI) cards.renderUI();
            if (topology?.requestRender) topology.requestRender();
          } else {
            searchBox.blur();
          }
        }
      });
    }

    utils.setupNavDropdown('sort-dd', newSort => {
      stateCenter.state.sortBy = newSort;
      if (cards?.renderUI) cards.renderUI();
    });

    const newCardBtn = document.getElementById('new-card-btn');
    if (newCardBtn) {
      newCardBtn.addEventListener('click', () => {
        if (drawer?.openNewCardDrawer) drawer.openNewCardDrawer();
      });
    }

    const saveAllBtn = document.getElementById('save-all-btn');
    if (saveAllBtn) saveAllBtn.addEventListener('click', () => saveAllToDisk());

    const closeDrawerBtn = document.getElementById('close-drawer');
    const cancelDrawerBtn = document.getElementById('drawer-cancel-btn');
    const saveDrawerBtn = document.getElementById('drawer-save-btn');
    if (closeDrawerBtn) {
      closeDrawerBtn.addEventListener('click', () => {
        drawer?.closeDrawer?.();
        topology?.deselectFocus?.();
      });
    }
    if (cancelDrawerBtn) {
      cancelDrawerBtn.addEventListener('click', () => {
        drawer?.closeDrawer?.();
        topology?.deselectFocus?.();
      });
    }
    if (saveDrawerBtn) {
      saveDrawerBtn.addEventListener('click', () => {
        drawer?.saveCurrentDrawer?.();
      });
    }

    const moreMenuBtn = document.getElementById('more-menu-btn');
    const moreMenu = document.getElementById('more-menu');
    const moreDropdown = document.getElementById('more-dropdown');
    if (moreMenuBtn && moreMenu) {
      moreMenuBtn.addEventListener('click', e => {
        e.stopPropagation();
        const willShow = !moreMenu.classList.contains('show');
        if (willShow) {
          document.querySelectorAll('.nav-dd-menu').forEach(m => m.classList.add('nav-dd-closed-fast'));
        }
        moreMenu.classList.toggle('show');
      });
      window.addEventListener('click', e => {
        if (!e.target.closest('#more-dropdown')) moreMenu.classList.remove('show');
      });
      if (moreDropdown) {
        moreDropdown.addEventListener('mouseleave', () => {
          moreMenu.classList.remove('show');
        });
        moreDropdown.addEventListener('mouseenter', () => {
          document.querySelectorAll('.nav-dd-menu').forEach(m => m.classList.add('nav-dd-closed-fast'));
        });
      }
    }

    const viewIndexBtn = document.getElementById('view-index-btn');
    const indexModal = document.getElementById('index-modal');
    if (viewIndexBtn && indexModal) {
      viewIndexBtn.addEventListener('click', () => {
        if (moreMenu) moreMenu.classList.remove('show');
        const preview = document.getElementById('index-content-preview');
        if (preview && stateCenter?.generateMemoryIndex) {
          preview.value = stateCenter.generateMemoryIndex();
        }
        indexModal.classList.remove('hidden');
      });
    }

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchBox?.focus();
        searchBox?.select();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveAllToDisk();
      } else if (e.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        drawer?.closeDrawer?.();
        if (indexModal) indexModal.classList.add('hidden');
        topology?.deselectFocus?.();
      }
    });
  }

  function refreshGalaxyDropdown() {
    const s = window.QM.state.state;
    populateGalaxySelect(s.galaxies, s.activeGalaxyId || 'all');
  }

  return {
    initApp,
    loadUniverseData,
    switchGalaxy,
    saveAllToDisk,
    refreshGalaxyDropdown
  };
})();

window.QM_APP = window.QM.app;

window.addEventListener('DOMContentLoaded', () => {
  window.QM.app.initApp();
});
