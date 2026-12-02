/**
 * Qoder Memory Topology Console - 抽屉编辑控制器与 CRUD 交互 (Drawer Module)
 * 职责：保留完整表单编辑与元数据折叠仓、Markdown 预览、原子删除闭环
 */
window.QM = window.QM || {};

window.QM.drawer = (function() {
  const drawerEl = () => document.getElementById('editor-drawer');
  let currentActiveItemId = null;
  let isEventsBound = false;

  function setDrawerInputsDisabled(disabled) {
    const fieldIds = [
      'edit-name', 'edit-filename', 'edit-type', 'edit-category-select', 'edit-category-custom',
      'edit-source', 'edit-chain-target', 'edit-description', 'edit-keywords', 'edit-body'
    ];
    fieldIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = disabled;
    });
  }

  function setMetaSectionCollapsed(collapsed) {
    const metaSec = document.getElementById('drawer-meta-section');
    const metaToggle = document.getElementById('drawer-meta-toggle');
    const toggleText = document.getElementById('meta-toggle-text');
    if (!metaSec) return;

    metaSec.classList.toggle('is-collapsed', collapsed);
    if (metaToggle) metaToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (toggleText) toggleText.innerText = collapsed ? '展开' : '收起';
  }

  function updateMetaSummary(item) {
    const pill = document.getElementById('meta-summary-pill');
    if (!pill) return;
    const cat = item.category || 'common';
    const type = item.type || 'project';
    const kwCount = (item.keywords || []).length;
    pill.innerText = `${cat} · ${type}${kwCount > 0 ? ` · ${kwCount} 标签` : ''}`;
    pill.title = `分类: ${cat} | 类型: ${type} | 关键词: ${kwCount} 个`;
  }

  function bindDrawerStaticEvents() {
    if (isEventsBound) return;
    isEventsBound = true;

    const metaToggle = document.getElementById('drawer-meta-toggle');
    if (metaToggle) {
      metaToggle.addEventListener('click', () => {
        const metaSec = document.getElementById('drawer-meta-section');
        if (metaSec) {
          setMetaSectionCollapsed(!metaSec.classList.contains('is-collapsed'));
        }
      });
    }

    const btnCopy = document.getElementById('btn-copy-drawer-content');
    if (btnCopy) {
      btnCopy.addEventListener('click', () => {
        const bodyInput = document.getElementById('edit-body');
        const text = (bodyInput && bodyInput.value) || '';
        if (!text.trim()) {
          window.QM.utils?.showToast('正文内容为空', 'warn');
          return;
        }
        navigator.clipboard.writeText(text).then(() => {
          window.QM.utils?.showToast('已成功复制正文 Markdown 到剪贴板！', 'success');
        }).catch(() => {
          window.QM.utils?.showToast('复制失败，请手动选择复制', 'error');
        });
      });
    }

    const btnDelete = document.getElementById('drawer-delete-btn');
    if (btnDelete) {
      btnDelete.addEventListener('click', () => {
        if (currentActiveItemId) {
          deleteCard(currentActiveItemId);
        }
      });
    }

    window.QM.state?.on?.('app-mode-changed', () => {
      if (!drawerEl()?.classList.contains('open')) return;
      if (currentActiveItemId) {
        openDrawer(currentActiveItemId);
      }
    });
  }

  function setDrawerOpen(isOpen) {
    const drawer = drawerEl();
    if (drawer) {
      drawer.classList.toggle('open', isOpen);
    }
    document.body.classList.toggle('has-drawer-open', isOpen);
  }

  function openDrawer(id) {
    bindDrawerStaticEvents();
    const { memories, currentProject, currentProjectScope } = window.QM.state.state;
    const { stripEmoji, icon } = window.QM.utils;
    const item = memories.find(m => m.id === id);
    if (!item) return;

    currentActiveItemId = id;
    const drawer = drawerEl();
    const titleEl = document.getElementById('drawer-title');
    const scopeSubEl = document.getElementById('drawer-scope-sub');
    const noticeEl = document.getElementById('drawer-readonly-notice');
    const saveBtn = document.getElementById('drawer-save-btn');
    const cancelBtn = document.getElementById('drawer-cancel-btn');
    const deleteBtn = document.getElementById('drawer-delete-btn');

    if (scopeSubEl) {
      const cleanProj = stripEmoji(item.projectName || item.projectId || currentProject);
      scopeSubEl.innerText = (item.projectScope === 'global' || currentProjectScope === 'global')
        ? '作用范围：全局 (Global Scope)'
        : `作用范围：当前工程 (${cleanProj})`;
    }

    if (deleteBtn) {
      deleteBtn.style.display = 'inline-flex';
      deleteBtn.innerHTML = `${icon('trash', 'qm-icon-sm')}<span>删除此记忆</span>`;
    }

    const isPro = window.QM.state.state.appMode === 'pro';

    if (isPro) {
      if (titleEl) titleEl.innerText = '编辑记忆卡片';
      if (noticeEl) noticeEl.style.display = 'none';
      if (saveBtn) saveBtn.style.display = 'inline-flex';
      if (cancelBtn) cancelBtn.innerText = '取消';
      if (drawer) drawer.classList.remove('is-readonly');
      setDrawerInputsDisabled(false);
    } else {
      if (titleEl) titleEl.innerText = '查阅记忆切片';
      if (noticeEl) noticeEl.style.display = 'none';
      if (saveBtn) saveBtn.style.display = 'none';
      if (cancelBtn) cancelBtn.innerText = '关闭';
      if (drawer) drawer.classList.add('is-readonly');
      setDrawerInputsDisabled(true);
    }

    document.getElementById('edit-id').value = item.id;
    document.getElementById('edit-name').value = item.name || '';
    document.getElementById('edit-description').value = item.description || '';
    document.getElementById('edit-body').value = item.body || '';

    const previewEl = document.getElementById('drawer-body-preview');
    if (previewEl) {
      const renderFn = window.QM.utils?.renderMarkdown || (t => t);
      previewEl.innerHTML = renderFn(item.body || '*(暂无正文内容)*');
    }

    document.getElementById('edit-filename').value = item.filename || '';

    const typeSelect = document.getElementById('edit-type');
    if (typeSelect) typeSelect.value = item.type || 'project';

    const catSelect = document.getElementById('edit-category-select');
    const customInput = document.getElementById('edit-category-custom');
    if (catSelect && customInput) {
      if (Array.from(catSelect.options).some(o => o.value === item.category)) {
        catSelect.value = item.category;
        customInput.style.display = 'none';
      } else {
        catSelect.value = 'custom';
        customInput.style.display = 'block';
        customInput.value = item.category || '';
      }
    }

    document.getElementById('edit-source').value = item.source || 'auto';
    document.getElementById('edit-keywords').value = (item.keywords || []).join(', ');

    const chainSelect = document.getElementById('edit-chain-target');
    if (chainSelect) {
      chainSelect.innerHTML = '<option value="">-- 选择要建立链式关联的目标记忆 --</option>';
      memories.forEach(other => {
        if (other.id !== item.id) {
          const isChained = (item.chains || []).includes(other.id);
          chainSelect.add(new Option((isChained ? '[已链向] ' : '链向：') + other.name, other.id, false, isChained));
        }
      });
    }

    updateMetaSummary(item);
    setMetaSectionCollapsed(true);

    setDrawerOpen(true);
  }

  function closeDrawer() {
    currentActiveItemId = null;
    setDrawerOpen(false);
  }

  function openDomainDrawer(node) {
    bindDrawerStaticEvents();
    currentActiveItemId = null;
    const { memories } = window.QM.state.state;
    const { icon, stripEmoji } = window.QM.utils;
    const cat = node.categoryKey;
    const catMemories = memories.filter(m => m.category === cat);
    const drawer = drawerEl();
    const titleEl = document.getElementById('drawer-title');
    const noticeEl = document.getElementById('drawer-readonly-notice');
    const saveBtn = document.getElementById('drawer-save-btn');
    const cancelBtn = document.getElementById('drawer-cancel-btn');
    const deleteBtn = document.getElementById('drawer-delete-btn');
    const cleanNodeName = stripEmoji(node.name);

    if (deleteBtn) deleteBtn.style.display = 'none';

    if (titleEl) titleEl.innerText = `主题认知域 [${cleanNodeName}]`;
    if (noticeEl) {
      noticeEl.style.display = 'flex';
      noticeEl.innerHTML = `${icon('layers', 'qm-icon-sm')}<span><strong>主题认知域查阅</strong>：当前展示该认知域基本信息及其下属 ${catMemories.length} 篇知识切片。</span>`;
    }
    if (saveBtn) saveBtn.style.display = 'none';
    if (cancelBtn) cancelBtn.innerText = '关闭';
    if (drawer) drawer.classList.add('is-readonly');
    setDrawerInputsDisabled(true);

    document.getElementById('edit-id').value = node.id;
    document.getElementById('edit-name').value = `主题认知域: ${cleanNodeName}`;
    document.getElementById('edit-filename').value = `${cat}/ (认知域目录)`;

    const catSelect = document.getElementById('edit-category-select');
    const customInput = document.getElementById('edit-category-custom');
    if (catSelect && customInput) {
      if (Array.from(catSelect.options).some(o => o.value === cat)) {
        catSelect.value = cat;
        customInput.style.display = 'none';
      } else {
        catSelect.value = 'custom';
        customInput.style.display = 'block';
        customInput.value = cat;
      }
    }

    document.getElementById('edit-source').value = 'domain';
    document.getElementById('edit-description').value = `本认知域汇聚 ${catMemories.length} 篇核心知识切片，构成此方向的标准引力约束场。`;

    const allKeywords = Array.from(new Set(catMemories.flatMap(m => m.keywords || [])));
    document.getElementById('edit-keywords').value = allKeywords.join(', ');

    const chainSelect = document.getElementById('edit-chain-target');
    if (chainSelect) {
      chainSelect.innerHTML = `<option value="">-- 当前认知域包含 ${catMemories.length} 篇记忆 --</option>`;
      catMemories.forEach(m => chainSelect.add(new Option(m.name, m.id)));
    }

    const bodyText = `# 主题认知域：${cleanNodeName} (${cat})

- **汇聚记忆切片**：共 ${catMemories.length} 篇
- **高频语义关键词**：${allKeywords.join('、') || '暂无'}

## 包含的切片列表
${catMemories.map((m, i) => `${i + 1}. **${m.name}** (\`${m.filename}\`)\n   - 场景: ${m.description || '无指定场景'}`).join('\n') || '暂无切片'}
`;
    document.getElementById('edit-body').value = bodyText;

    const previewEl = document.getElementById('drawer-body-preview');
    if (previewEl) {
      const renderFn = window.QM.utils?.renderMarkdown || (t => t);
      previewEl.innerHTML = renderFn(bodyText);
    }

    updateMetaSummary({ category: cat, type: 'domain', keywords: allKeywords });
    setMetaSectionCollapsed(true);

    setDrawerOpen(true);
  }

  function openCoreDrawer(node) {
    bindDrawerStaticEvents();
    currentActiveItemId = null;
    const { memories, currentProject } = window.QM.state.state;
    const { icon, stripEmoji } = window.QM.utils;
    const effectiveProject = node.galaxyId || currentProject;
    const scopedMemories = memories.filter(m => (m.projectId || m.galaxyId) === node.galaxyId);
    const galaxyMemories = scopedMemories.length > 0 ? scopedMemories : memories;
    const scopedName = stripEmoji(node.name || node.galaxyId || effectiveProject);
    const drawer = drawerEl();
    const titleEl = document.getElementById('drawer-title');
    const noticeEl = document.getElementById('drawer-readonly-notice');
    const saveBtn = document.getElementById('drawer-save-btn');
    const cancelBtn = document.getElementById('drawer-cancel-btn');
    const deleteBtn = document.getElementById('drawer-delete-btn');

    if (deleteBtn) deleteBtn.style.display = 'none';

    if (titleEl) titleEl.innerText = `项目意图枢纽 [${scopedName}]`;
    if (noticeEl) {
      noticeEl.style.display = 'flex';
      noticeEl.innerHTML = `${icon('orbit', 'qm-icon-sm')}<span><strong>全局意图枢纽</strong>：当前项目的核心语义源，承载全域认知引力中心。</span>`;
    }
    if (saveBtn) saveBtn.style.display = 'none';
    if (cancelBtn) cancelBtn.innerText = '关闭';
    if (drawer) drawer.classList.add('is-readonly');
    setDrawerInputsDisabled(true);

    const categoriesFound = new Set(galaxyMemories.map(m => m.category).filter(Boolean));
    const allKeywords = Array.from(new Set(galaxyMemories.flatMap(m => m.keywords || [])));

    document.getElementById('edit-id').value = 'core-root';
    document.getElementById('edit-name').value = `全局意图枢纽: ${scopedName}`;
    document.getElementById('edit-filename').value = 'MEMORY.md (根意图索引)';

    const catSelect = document.getElementById('edit-category-select');
    const customInput = document.getElementById('edit-category-custom');
    if (catSelect && customInput) {
      catSelect.value = 'project_introduction';
      customInput.style.display = 'none';
    }

    document.getElementById('edit-source').value = 'core';
    document.getElementById('edit-description').value = `星系名称: ${scopedName}，当前累计 ${galaxyMemories.length} 篇记忆切片，分布于 ${categoriesFound.size} 个主题认知域中。`;
    document.getElementById('edit-keywords').value = allKeywords.slice(0, 15).join(', ');

    const chainSelect = document.getElementById('edit-chain-target');
    if (chainSelect) {
      chainSelect.innerHTML = `<option value="">-- 当前星系共 ${galaxyMemories.length} 篇知识切片 --</option>`;
    }

    const bodyText = `# 项目认知枢纽：${scopedName}

- **星系标识**：\`${effectiveProject}\`
- **记忆库规模**：共 ${galaxyMemories.length} 篇记忆切片
- **认知域覆盖**：共 ${categoriesFound.size} 个一级分类
- **总高频标签**：共 ${allKeywords.length} 个语义关键词

## 认知引力体系
此节点为整座认知星系的中心恒星，所有主题认知域行星及记忆切片卫星均受其意图引力牵引。`;
    document.getElementById('edit-body').value = bodyText;

    const previewEl = document.getElementById('drawer-body-preview');
    if (previewEl) {
      const renderFn = window.QM.utils?.renderMarkdown || (t => t);
      previewEl.innerHTML = renderFn(bodyText);
    }

    updateMetaSummary({ category: 'core', type: 'anchor', keywords: allKeywords });
    setMetaSectionCollapsed(true);

    setDrawerOpen(true);
  }

  function openNewCardDrawer() {
    bindDrawerStaticEvents();
    currentActiveItemId = null;
    const { appMode, memories, currentProject, currentProjectScope } = window.QM.state.state;
    if (appMode !== 'pro') {
      window.QM.utils?.showToast('当前处于默认模式。请先在顶部导航栏切换至「专业模式」后再新建记忆！', 'warn');
      return;
    }

    const drawer = drawerEl();
    const titleEl = document.getElementById('drawer-title');
    const noticeEl = document.getElementById('drawer-readonly-notice');
    const saveBtn = document.getElementById('drawer-save-btn');
    const cancelBtn = document.getElementById('drawer-cancel-btn');
    const deleteBtn = document.getElementById('drawer-delete-btn');

    if (deleteBtn) deleteBtn.style.display = 'none';

    if (titleEl) titleEl.innerText = '新建记忆卡片';
    if (noticeEl) noticeEl.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'inline-flex';
    if (cancelBtn) cancelBtn.innerText = '取消';
    if (drawer) drawer.classList.remove('is-readonly');
    setDrawerInputsDisabled(false);

    const isGlobal = currentProjectScope === 'global';
    const scopeSubEl = document.getElementById('drawer-scope-sub');
    if (scopeSubEl) {
      scopeSubEl.innerText = isGlobal
        ? '作用范围：全局 (Global Scope)'
        : `作用范围：当前工程 (${currentProject})`;
    }

    document.getElementById('edit-id').value = '';
    document.getElementById('edit-name').value = '';
    document.getElementById('edit-filename').value = '';
    const typeSelect = document.getElementById('edit-type');
    if (typeSelect) typeSelect.value = isGlobal ? 'user' : 'project';
    document.getElementById('edit-category-select').value = isGlobal ? 'user_behavior' : 'common_pitfalls_experience';
    document.getElementById('edit-category-custom').style.display = 'none';
    document.getElementById('edit-source').value = 'manual';
    document.getElementById('edit-description').value = '';
    document.getElementById('edit-keywords').value = '';
    document.getElementById('edit-body').value = '';

    const previewEl = document.getElementById('drawer-body-preview');
    if (previewEl) previewEl.innerHTML = '';

    const chainSelect = document.getElementById('edit-chain-target');
    if (chainSelect) {
      chainSelect.innerHTML = '<option value="">-- 选择要建立链式关联的目标记忆 --</option>';
      memories.forEach(other => {
        chainSelect.add(new Option('链向：' + other.name, other.id));
      });
    }

    updateMetaSummary({ category: isGlobal ? 'user_behavior' : 'common_pitfalls_experience', type: isGlobal ? 'user' : 'project', keywords: [] });
    setMetaSectionCollapsed(false);

    setDrawerOpen(true);
    document.getElementById('edit-name').focus();
  }

  function retargetDiskPath(item, newFilename) {
    if (!item.diskPath) return;
    const sep = item.diskPath.includes('\\') ? '\\' : '/';
    const dir = item.diskPath.slice(0, item.diskPath.lastIndexOf(sep) + 1);
    item.diskPath = dir + newFilename;
  }

  function saveCurrentDrawer() {
    const state = window.QM.state.state;
    if (state.appMode !== 'pro') {
      window.QM.utils?.showToast('当前处于默认模式，无法保存修改！', 'warn');
      return;
    }

    const id = document.getElementById('edit-id').value;
    const name = document.getElementById('edit-name').value.trim();
    if (!name) return window.QM.utils?.showToast ? window.QM.utils.showToast('请输入记忆标题', 'warn') : alert('请输入记忆标题');

    let filename = document.getElementById('edit-filename').value.trim();
    if (!filename) {
      filename = name.toLowerCase().replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '-').replace(/-+/g, '-') + '.md';
    }
    if (!filename.endsWith('.md')) filename += '.md';

    const typeEl = document.getElementById('edit-type');
    let type = (typeEl && typeEl.value) || 'project';

    let category = document.getElementById('edit-category-select').value;
    if (category === 'custom') {
      category = document.getElementById('edit-category-custom').value.trim() || 'common';
    }

    const source = document.getElementById('edit-source').value;
    const description = document.getElementById('edit-description').value.trim();
    const keywordsRaw = document.getElementById('edit-keywords').value;
    const keywords = keywordsRaw.split(/[,，]/).map(k => k.trim()).filter(Boolean);
    const body = document.getElementById('edit-body').value.trim();
    const selectedChain = document.getElementById('edit-chain-target').value;

    if (id) {
      const item = state.memories.find(m => m.id === id);
      if (item) {
        if (item.storeType === 'ide' && category !== item.category) {
          window.QM.utils?.showToast('IDE 记忆库的分类等同物理子目录，本轮不支持在此改类，已保留原分类', 'warn');
          category = item.category;
        }
        if (item.storeType === 'ide' && item.rawFormat === 'ide' && type !== item.type) {
          window.QM.utils?.showToast('该切片的认知域由目录名决定，官方无 type 字段，已保留原分类推导', 'warn');
          type = item.type;
        }

        if (item.filename !== filename) retargetDiskPath(item, filename);

        item.name = name;
        item.filename = filename;
        item.type = type;
        item.category = category;
        item.source = source;
        item.description = description;
        item.keywords = keywords;
        item.body = body;
        if (selectedChain && !(item.chains || []).includes(selectedChain)) {
          item.chains = item.chains || [];
          item.chains.push(selectedChain);
        }
        item.mtimeMs = Date.now();
        item.dirty = true;
      }
      window.QM.utils?.showToast('记忆切片已更新，Ctrl + S 落盘', 'success');
    } else {
      const targetProjId = state.activeGalaxyId || (state.galaxies && state.galaxies[0] ? state.galaxies[0].id : state.currentProject);
      const targetGalaxy = (state.galaxies || []).find(g => g.id === targetProjId);
      const now = Date.now();
      const newId = `${targetProjId}__mem-` + now;
      const newItem = {
        id: newId,
        projectId: targetProjId,
        projectName: targetGalaxy ? (targetGalaxy.rawName || targetGalaxy.name) : targetProjId,
        galaxyId: targetProjId,
        name,
        filename,
        type,
        category,
        source,
        description,
        keywords,
        chains: selectedChain ? [selectedChain] : [],
        body,
        mtimeMs: now,
        createdMs: now,
        dirty: true
      };
      state.memories.unshift(newItem);
      if (targetGalaxy && Array.isArray(targetGalaxy.memories)) {
        targetGalaxy.memories.unshift(newItem);
        targetGalaxy.count = targetGalaxy.memories.length;
      }
      window.QM.utils?.showToast('记忆切片已成功创建！', 'success');
    }

    closeDrawer();
    window.QM.state.setDirty(true);
    window.QM.cards?.renderUI();
    window.QM.topology?.buildGalaxyGraph?.();
  }

  function applyLocalDeletions(deletedIdSet) {
    const state = window.QM.state.state;
    state.memories = (state.memories || []).filter(m => !deletedIdSet.has(m.id));
    (state.galaxies || []).forEach(g => {
      if (Array.isArray(g.memories)) {
        g.memories = g.memories.filter(m => !deletedIdSet.has(m.id));
        g.count = g.memories.length;
        g.name = `${g.rawName || g.id} [${g.count}篇]`;
      }
    });
    if (window.QM.app?.refreshGalaxyDropdown) {
      window.QM.app.refreshGalaxyDropdown();
    }
    closeDrawer();
    if (window.QM.topology?.hideCelestialCard) {
      window.QM.topology.hideCelestialCard();
    }
    window.QM.cards?.renderUI();
    if (window.QM.topology?.buildGalaxyGraph) {
      window.QM.topology.buildGalaxyGraph();
    }
  }

  async function deleteCard(id) {
    const { isServerMode, currentProject, memories } = window.QM.state.state;
    const { stripEmoji } = window.QM.utils;
    const item = memories.find(m => m.id === id);
    if (!item) return;

    const targetProjName = stripEmoji(item.projectName || item.projectId || currentProject);
    const confirmed = await window.QM.utils.confirmDialog({
      title: '删除记忆切片',
      message: `确定彻底删除“${item.name}”吗？\n文件：${item.filename} [所属工程: ${targetProjName}]\n\n此操作将从物理磁盘中彻底删除该 Markdown 文件并自动更新 MEMORY.md 索引，不可撤回！`,
      iconName: 'trash',
      confirmText: '彻底删除'
    });
    if (!confirmed) return;

    const deletedSet = new Set([id]);

    if (isServerMode && window.QM.api) {
      try {
        const targetProj = item.projectId || currentProject;
        await window.QM.api.deleteMemory(targetProj, id, item.filename);
        window.QM.state.setDirty(false);
        applyLocalDeletions(deletedSet);
        window.QM.utils?.showToast(`已从磁盘彻底删除 ${item.filename} 并刷新索引！`, 'success');
        return;
      } catch (err) {
        console.error('[Delete] 服务端删除失败:', err.message);
        window.QM.utils?.showToast(`删除失败: ${err.message}`, 'error');
        return;
      }
    }

    window.QM.state.setDirty(true);
    applyLocalDeletions(deletedSet);
    window.QM.utils?.showToast('已删除记忆条目 (离线态)', 'success');
  }

  async function batchDeleteCards(ids = []) {
    const { isServerMode, currentProject, memories } = window.QM.state.state;
    const idSet = new Set(ids);
    const targets = (memories || []).filter(m => idSet.has(m.id));
    if (targets.length === 0) return;

    const previewNames = targets.slice(0, 5).map((m, i) => `${i + 1}. ${m.name} (${m.filename})`).join('\n');
    const moreHint = targets.length > 5 ? `\n... 等共 ${targets.length} 篇记忆切片` : '';

    const confirmed = await window.QM.utils.confirmDialog({
      title: `批量删除记忆切片 (${targets.length} 篇)`,
      message: `确定彻底删除以下 ${targets.length} 篇记忆切片吗？\n\n${previewNames}${moreHint}\n\n此操作将从物理磁盘中彻底删除对应 Markdown 文件并自动更新 MEMORY.md 索引，不可撤回！`,
      iconName: 'trash',
      confirmText: `彻底删除 (${targets.length} 篇)`
    });
    if (!confirmed) return;

    const targetIdSet = new Set(targets.map(m => m.id));

    if (isServerMode && window.QM.api?.deleteMemories) {
      try {
        const payload = targets.map(m => ({
          project: m.projectId || currentProject,
          id: m.id,
          filename: m.filename,
          diskPath: m.diskPath
        }));
        await window.QM.api.deleteMemories(payload);
        window.QM.state.setDirty(false);
        window.QM.cards?.clearSelection?.();
        applyLocalDeletions(targetIdSet);
        window.QM.utils?.showToast(`已批量删除 ${targets.length} 篇记忆切片并刷新索引！`, 'success');
        return;
      } catch (err) {
        console.error('[Batch Delete] 服务端批量删除失败:', err.message);
        window.QM.utils?.showToast(`批量删除失败: ${err.message}`, 'error');
        return;
      }
    }

    window.QM.state.setDirty(true);
    window.QM.cards?.clearSelection?.();
    applyLocalDeletions(targetIdSet);
    window.QM.utils?.showToast(`已批量删除 ${targets.length} 条记忆条目 (离线态)`, 'success');
  }

  return {
    openDrawer,
    openDomainDrawer,
    openCoreDrawer,
    closeDrawer,
    openNewCardDrawer,
    saveCurrentDrawer,
    deleteCard,
    batchDeleteCards
  };
})();

window.QM_DRAWER = window.QM.drawer;
