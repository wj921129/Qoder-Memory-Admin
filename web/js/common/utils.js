/**
 * Qoder Memory Topology Console - 公共通用工具库 (Utils)
 * 职责：XSS 安全转义、线性 SVG 图标注入、Emoji 清洗、光标探照灯、原生 <dialog> 确认框、悬浮下拉控制
 */
window.QM = window.QM || {};

window.QM.utils = (function() {
  /**
   * HTML 实体安全转义，防止 XSS
   */
  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * 清洗来自后端目录或元数据中的原生 Emoji 字符，保持 UI 零 Emoji 纯净视觉
   */
  function stripEmoji(str) {
    if (!str) return '';
    return String(str)
      .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]+/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /**
   * 格式化毫秒时间戳为本地 YYYY-MM-DD[ HH:mm]
   */
  function formatTimestamp(ms, withTime = false) {
    if (!ms || !Number.isFinite(Number(ms))) return '';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return withTime ? `${datePart} ${pad(d.getHours())}:${pad(d.getMinutes())}` : datePart;
  }

  /**
   * 生成风格统一、stroke-width: 1.5 的矢量线性 SVG 图标引用
   */
  function icon(name, extraClass = '') {
    const safeName = escapeHtml(name || 'orbit');
    const cls = extraClass ? `qm-icon ${escapeHtml(extraClass)}` : 'qm-icon';
    return `<svg class="${cls}" aria-hidden="true"><use href="#ico-${safeName}"></use></svg>`;
  }

  /**
   * 极简 Markdown 转换器：标题 / 有序无序列表 / 代码块 / 引用 / 段落 + 粗体、行内代码、链式关系
   * @param {string} md 原始 Markdown
   * @param {number} [maxChars] 可选：仅渲染前 N 字符（卡片摘要用），按行边界截断
   */
  function renderMarkdown(md, maxChars) {
    if (!md) return '';
    let src = String(md).replace(/\r\n/g, '\n');
    if (maxChars && src.length > maxChars) {
      const cut = src.lastIndexOf('\n', maxChars);
      src = src.slice(0, cut > 0 ? cut : maxChars) + '\n…';
    }
    // 行内语法：先转义再生成标签，杜绝原始 HTML 注入；保留 🔗 契约以通过自检
    const inline = (s) => escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[\[([^\]]+)\]\]/g, '<span class="md-chain">🔗 [[$1]]</span>');
    const out = [];
    let listTag = null;
    let inCode = false;
    const closeList = () => { if (listTag) { out.push(`</${listTag}>`); listTag = null; } };
    src.split('\n').forEach(line => {
      if (/^\s*```/.test(line)) {
        closeList();
        out.push(inCode ? '</code></pre>' : '<pre><code>');
        inCode = !inCode;
        return;
      }
      if (inCode) { out.push(escapeHtml(line)); return; }
      const head = line.match(/^(#{1,6})\s+(.*)$/);
      if (head) {
        closeList();
        const lv = Math.min(head[1].length + 2, 6);
        out.push(`<h${lv}>${inline(head[2])}</h${lv}>`);
        return;
      }
      const item = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (item) {
        const tag = /^\s*\d/.test(line) ? 'ol' : 'ul';
        if (listTag !== tag) { closeList(); out.push(`<${tag}>`); listTag = tag; }
        out.push(`<li>${inline(item[1])}</li>`);
        return;
      }
      const quote = line.match(/^>\s?(.*)$/);
      if (quote) { closeList(); out.push(`<blockquote>${inline(quote[1])}</blockquote>`); return; }
      closeList();
      if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    });
    if (inCode) out.push('</code></pre>');
    closeList();
    return out.join('');
  }

  /**
   * 全局光标追踪探照灯 (Spotlight Hover)：通过事件委托更新悬浮元素局部径向高光坐标
   */
  let isSpotlightInitialized = false;
  function initSpotlightTracking() {
    if (isSpotlightInitialized) return;
    isSpotlightInitialized = true;

    let rafPending = false;
    let lastEvent = null;

    document.addEventListener('pointermove', (e) => {
      lastEvent = e;
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const ev = lastEvent;
        if (!ev || !ev.target || typeof ev.target.closest !== 'function') return;
        const target = ev.target.closest('.spotlight-surface');
        if (!target) return;
        const rect = target.getBoundingClientRect();
        target.style.setProperty('--spot-x', `${(ev.clientX - rect.left).toFixed(1)}px`);
        target.style.setProperty('--spot-y', `${(ev.clientY - rect.top).toFixed(1)}px`);
      });
    }, { passive: true });
  }

  /**
   * 全局气泡通知 (Toast)，支持 info / success / warn / error 类型化视觉
   */
  function showToast(msg, type = 'info') {
    const t = document.getElementById('toast');
    if (!t) return;
    t.innerText = stripEmoji(msg);
    t.dataset.type = type === 'warning' ? 'warn' : type;
    t.style.display = 'flex';
    t.classList.remove('out');
    clearTimeout(t._timer);
    clearTimeout(t._hideTimer);
    t._timer = setTimeout(() => {
      t.classList.add('out');
      t._hideTimer = setTimeout(() => {
        t.style.display = 'none';
        t.classList.remove('out');
      }, 240);
    }, 2400);
  }

  /**
   * 原生 <dialog> 毛玻璃确认弹窗 (替代手写遮罩，自动接管顶层与 Esc)
   */
  function confirmDialog({ title = '操作确认', message = '', iconName = 'alert-triangle', confirmText = '确认', cancelText = '取消', danger = true } = {}) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'confirm-dialog';
      dialog.setAttribute('closedby', 'any');
      dialog.setAttribute('aria-labelledby', 'qm-confirm-title');
      dialog.dataset.danger = danger ? 'true' : 'false';

      const resolvedIcon = (iconName && /^[a-z0-9-]+$/i.test(iconName))
        ? iconName
        : (danger ? 'alert-triangle' : 'info');

      dialog.innerHTML = `
        <div class="confirm-inner">
          <div class="confirm-head">
            <div class="confirm-icon">${icon(resolvedIcon, 'qm-icon-lg')}</div>
            <div class="confirm-body">
              <h1 id="qm-confirm-title" class="confirm-title">${escapeHtml(title)}</h1>
              <p class="confirm-desc">${escapeHtml(message)}</p>
            </div>
          </div>
          <form method="dialog" class="modal-btn-row">
            <button type="submit" value="cancel" class="btn btn-subtle spotlight-surface" autofocus>${escapeHtml(cancelText)}</button>
            <button type="submit" value="ok" class="btn spotlight-surface${danger ? ' btn-danger' : ''}">${escapeHtml(confirmText)}</button>
          </form>
        </div>
      `;

      // 降级兜底：不支持 closedBy 的浏览器通过指针位置判定点击外部
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
        dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialog.close('cancel'); });
      }

      dialog.addEventListener('close', () => {
        const confirmed = dialog.returnValue === 'ok';
        dialog.returnValue = '';
        dialog.remove();
        resolve(confirmed);
      });

      document.body.appendChild(dialog);
      dialog.showModal();
    });
  }

  /**
   * 渲染头部悬浮下拉的选项菜单
   * items 元素：{ value, label, iconName?, title?, badge? } 或 { group: '分组标题' }
   */
  function renderNavDropdown(id, items = []) {
    const menu = document.querySelector(`#${id} .nav-dd-menu`);
    if (!menu) return;
    menu.innerHTML = items.map(it => {
      if (it.group) return `<div class="nav-dd-group">${escapeHtml(stripEmoji(it.group))}</div>`;
      const cleanLabel = stripEmoji(it.label);
      const titleAttr = it.title ? ` title="${escapeHtml(stripEmoji(it.title))}"` : '';
      const badgeHtml = it.badge ? `<span class="nav-dd-count">${escapeHtml(stripEmoji(it.badge))}</span>` : '';
      const iconHtml = it.iconName ? icon(it.iconName, 'qm-icon-sm') : '';
      return `<button type="button" class="nav-dd-item spotlight-surface" data-value="${escapeHtml(it.value)}" data-label="${escapeHtml(cleanLabel)}" data-icon="${escapeHtml(it.iconName || '')}"${titleAttr}>${iconHtml}<span class="nav-dd-item-text">${escapeHtml(cleanLabel)}</span>${badgeHtml}</button>`;
    }).join('');
  }

  /**
   * 同步头部悬浮下拉的当前选中项与触发键展示文本/图标
   */
  function syncNavDropdown(id, value, labelText) {
    const dd = document.getElementById(id);
    if (!dd) return;
    let matchedLabel = '';
    let matchedIcon = '';
    dd.querySelectorAll('.nav-dd-item').forEach(item => {
      const isMatch = item.dataset.value === String(value);
      item.classList.toggle('active', isMatch);
      if (isMatch) {
        matchedLabel = item.dataset.label || item.textContent.trim();
        matchedIcon = item.dataset.icon || '';
      }
    });
    const labelEl = dd.querySelector('.nav-dd-label');
    if (labelEl) {
      labelEl.textContent = stripEmoji((labelText !== undefined) ? labelText : (matchedLabel || value || ''));
    }
    const iconSlot = dd.querySelector('.nav-dd-icon');
    if (iconSlot && matchedIcon) {
      iconSlot.innerHTML = icon(matchedIcon, 'qm-icon-sm');
    }
  }

  function closeOtherNavDropdowns(activeDd) {
    document.querySelectorAll('.nav-dd').forEach(other => {
      if (other !== activeDd) {
        const otherMenu = other.querySelector('.nav-dd-menu');
        if (otherMenu) otherMenu.classList.add('nav-dd-closed-fast');
        if (other.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      }
    });
    const moreMenu = document.getElementById('more-menu');
    if (moreMenu) moreMenu.classList.remove('show');
  }

  /**
   * 绑定头部悬浮下拉交互
   */
  function setupNavDropdown(id, onSelect) {
    const dd = document.getElementById(id);
    if (!dd) return;
    const menu = dd.querySelector('.nav-dd-menu');
    if (!menu) return;

    menu.addEventListener('click', e => {
      const item = e.target.closest('.nav-dd-item');
      if (!item || !menu.contains(item)) return;
      syncNavDropdown(id, item.dataset.value);
      if (onSelect) onSelect(item.dataset.value);
      menu.classList.add('nav-dd-closed-fast');
      setTimeout(() => menu.classList.remove('nav-dd-closed-fast'), 100);
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    });

    dd.addEventListener('mouseenter', () => {
      menu.classList.remove('nav-dd-closed-fast');
      closeOtherNavDropdowns(dd);
    });

    dd.addEventListener('mouseleave', () => {
      document.querySelectorAll('.nav-dd-menu.nav-dd-closed-fast').forEach(m => {
        m.classList.remove('nav-dd-closed-fast');
      });
      if (dd.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    });
  }

  return {
    escapeHtml,
    stripEmoji,
    formatTimestamp,
    icon,
    renderMarkdown,
    initSpotlightTracking,
    showToast,
    confirmDialog,
    renderNavDropdown,
    syncNavDropdown,
    setupNavDropdown
  };
})();

if (window.QM_CONSTANTS) {
  Object.assign(window.QM_CONSTANTS, window.QM.utils);
}
window.QM_UTILS = window.QM.utils;
