/* Flank 官网 · 屏幕边缘便签栏的可操作复刻
 *
 * 几何、配色、动效常量均取自软件源码：
 *   src/features/dock/layout.ts            尺寸与 hover 位移
 *   src/features/dock/DockView.vue         rail / 控制按钮 / 收起启动器
 *   src/features/dock/DockPanelView.vue    便签面板 / 钉住窗口 / 编辑器
 *   src/features/notes/sortable.ts         拖拽排序参数
 *   src/services/noteColorService.ts       便签纸色
 *
 * 预览页的增删改查全部落在内存数组里，不写数据库。
 */
(() => {
  const gsap = window.gsap;
  const Sortable = window.Sortable;
  const clamp = (min, max, value) => Math.min(max, Math.max(min, value));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- 下载入口 ---------------- */

  const RELEASE_PAGE = 'https://github.com/qbbmnnnnnn/flank/releases/latest';
  const downloadUrls = { windows: RELEASE_PAGE, mac: RELEASE_PAGE };
  const downloadLinks = [...document.querySelectorAll('[data-download]')];
  const metaLabels = {
    windows: 'Windows 10 22H2 / Windows 11 · x64',
    mac: 'macOS 15 或更高 · Apple Silicon'
  };

  function applyDownloadUrls() {
    downloadLinks.forEach((link) => {
      const platform = link.dataset.platform;
      if (platform && downloadUrls[platform]) link.href = downloadUrls[platform];
    });
    Object.entries(metaLabels).forEach(([platform, text]) => {
      const node = document.querySelector(`[data-download-meta="${platform}"]`);
      if (node) node.textContent = text;
    });
  }

  async function loadLatestRelease() {
    try {
      const response = await fetch('https://api.github.com/repos/qbbmnnnnnn/flank/releases/latest');
      if (!response.ok) return;
      const release = await response.json();
      const assets = release.assets ?? [];
      const pick = (pattern) => assets.find((asset) => pattern.test(asset.name));
      const windows = pick(/\.(msi|exe)$/i);
      const mac = pick(/\.(dmg|pkg)$/i);
      if (windows) downloadUrls.windows = windows.browser_download_url;
      if (mac) downloadUrls.mac = mac.browser_download_url;
      applyDownloadUrls();
    } catch {
      /* 离线或限流时保留 releases/latest 兜底链接 */
    }
  }

  applyDownloadUrls();
  loadLatestRelease();

  /* ---------------- 便签纸色（noteColorService.ts） ---------------- */

  const PAPER = {
    lemon: 'hsl(48 100% 74%)',
    peach: 'hsl(12 100% 83%)',
    rose: 'hsl(339 75% 84%)',
    lilac: 'hsl(262 100% 88%)',
    sky: 'hsl(210 100% 84%)',
    mint: 'hsl(160 54% 78%)'
  };
  const PAPER_INK = '#2f2a2b';
  const PAPER_INK_SOFT = 'rgba(47, 42, 43, 0.7)';
  const COLOR_IDS = Object.keys(PAPER);

  /* ---------------- 初始便签（仅内存） ---------------- */

  const SEED = [
    { title: '今日灵感', color: 'lemon', body: '让工具像家具一样安静，像朋友一样及时。\n\n- 调整首页留白\n- 试试侧边吸附\n- 周五前完成原型' },
    { title: '产品待办', color: 'peach', body: '## 高优先级\n\n- [ ] 纵向 Dock 动效\n- [ ] 便签快速唤起\n- [x] 本地自动保存' },
    { title: '阅读清单', color: 'mint', body: '> 少一点窗口切换，多一点心无旁骛。\n\n- 《设计中的设计》\n- 《写给大家看的设计书》' }
  ];

  let uid = 0;
  const nextId = () => `note-${++uid}`;
  const clone = (note) => ({ id: nextId(), title: note.title, color: note.color, body: note.body });

  /* ---------------- Markdown 预览（DockPanelView.vue 同款结构） ---------------- */

  const esc = (text) => text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
  const inline = (text) => esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');

  function renderBody(body) {
    const lines = String(body ?? '').split('\n');
    let html = '';
    lines.forEach((raw, index) => {
      const line = raw.trimEnd();
      if (!line.trim()) { html += '<p>&nbsp;</p>'; return; }
      const heading = /^(#{1,3})\s+(.*)$/.exec(line);
      if (heading) { html += `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`; return; }
      const task = /^\s*(?:☐|☑|-\s*\[( |x|X)\])\s?(.*)$/.exec(line);
      if (task) {
        const done = line.trim().startsWith('☑') || (task[1] && task[1].toLowerCase() === 'x');
        html += `<div class="preview-task${done ? ' done' : ''}" data-line="${index}"><button type="button" aria-label="${done ? '标记未完成' : '标记完成'}"></button><span>${inline(task[2])}</span></div>`;
        return;
      }
      const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (bullet) { html += `<div class="preview-list"><i></i><span>${inline(bullet[1])}</span></div>`; return; }
      const quote = /^>\s?(.*)$/.exec(line);
      if (quote) { html += `<blockquote>${inline(quote[1])}</blockquote>`; return; }
      html += `<p>${inline(line)}</p>`;
    });
    return html;
  }

  function toggleTaskLine(body, index) {
    const lines = String(body).split('\n');
    const line = lines[index];
    if (line === undefined) return body;
    if (/^\s*☐/.test(line)) lines[index] = line.replace('☐', '☑');
    else if (/^\s*☑/.test(line)) lines[index] = line.replace('☑', '☐');
    else lines[index] = line.replace(/^(\s*-\s*\[)( |x|X)(\])/, (all, open, mark, close) => `${open}${mark.toLowerCase() === 'x' ? ' ' : 'x'}${close}`);
    return lines.join('\n');
  }

  function derivedTitle(body) {
    const line = String(body ?? '').split('\n').find((value) => value.trim()) ?? '';
    return line.replace(/^\s*(?:#{1,6}|[-*>]|☐|☑)\s*/, '').replace(/[*_`~]/g, '').slice(0, 28);
  }

  function displayTitle(title) {
    const chars = Array.from(title || '未命名');
    return chars.length > 5 ? `${chars.slice(0, 5).join('')}…` : (title || '未命名');
  }

  /* ---------------- 图标（与软件一致） ---------------- */

  const ICON = {
    collapse: '<svg viewBox="0 0 24 24"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>'
  };

  /* ---------------- Dock 复刻 ---------------- */

  const NOTE_HEIGHT = 126;
  const NOTE_GAP = 2;
  const NOTE_MARGIN_TOP = -16;
  const LIST_PADDING = 28;
  const PEEK_SCALE = 1;
  const COLLAPSED_DRAG_THRESHOLD = 4;

  function createDock(scene) {
    if (!gsap) scene.classList.add('no-gsap');

    const notes = SEED.map(clone);
    const side = { value: 'right' };
    const collapsed = { value: false };
    let dockTransitioning = false;
    let expandRequested = false;

    const panelState = { mode: 'closed', noteId: null, isNew: false, draft: null, save: 'idle' };
    let actionNoteId = null;
    let peekNoteId = null;
    const hoverTimers = new Map();
    const quickSetters = new Map();
    let controlsVisible = false;
    let controlsHideTimer = null;
    let controlsTimeline = null;
    let railMoveFrame = null;
    let pendingRailMove = null;
    let sorting = false;
    let dragEndedAt = 0;
    let sortable = null;
    let dragState = null;
    let pinDrag = null;
    let pinCascade = 0;
    let topZ = 35;
    let activePinnedId = null;
    const pinnedWindows = new Map(); // id -> { node, mode, draft, save }

    let requestSeq = 0;
    let panelMotion = [];
    let saveTimer = null;

    const inward = () => (side.value === 'left' ? 1 : -1);
    const isPinned = (id) => pinnedWindows.has(id);

    /* ---- DOM ---- */

    const rail = document.createElement('aside');
    rail.className = 'dock-rail';
    rail.setAttribute('aria-label', '便签栏');
    rail.innerHTML = `
      <div class="rail-controls rail-controls-top">
        <button class="adaptive-control" data-control="collapse" type="button" aria-label="收起便签栏" title="收起便签栏">${ICON.collapse}</button>
      </div>
      <div class="note-list-shell"><div class="note-list"></div></div>
      <div class="rail-controls"><span class="separator"></span>
        <button class="adaptive-control" data-control="add" type="button" aria-label="新建便签" title="新建便签">${ICON.plus}</button>
      </div>`;

    const noteList = rail.querySelector('.note-list');
    const addButton = rail.querySelector('[data-control="add"]');
    const collapseButton = rail.querySelector('[data-control="collapse"]');

    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'collapsed-launcher';
    launcher.setAttribute('aria-label', '展开便签栏');
    launcher.innerHTML = '<img src="assets/noty-logo.png" alt="" draggable="false" />';

    const panelHost = document.createElement('div');
    panelHost.className = 'dock-panel-window';

    const pinnedLayer = document.createElement('div');
    pinnedLayer.className = 'pinned-layer';

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');

    scene.append(rail, panelHost, pinnedLayer, launcher, toast);

    /* ---- Toast ---- */

    let toastTimer = null;
    function showToast(text) {
      toast.textContent = text;
      toast.classList.add('is-visible');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
    }

    /* ---- 尺寸：list-target 与 dockLayout() 同一算法 ---- */

    function listTarget() {
      const count = Math.max(1, notes.length);
      const step = NOTE_HEIGHT + NOTE_GAP + NOTE_MARGIN_TOP;
      return LIST_PADDING + NOTE_HEIGHT + (count - 1) * step;
    }

    function applyMetrics() {
      const target = `${listTarget()}px`;
      scene.style.setProperty('--list-target', target);
      rail.style.setProperty('--list-target', target);
    }

    /* ---- GSAP 动画辅助 ---- */

    function runMotion(animation) {
      return new Promise((resolve) => {
        const entry = { animation, finish: resolve };
        panelMotion.push(entry);
        animation.eventCallback('onComplete', () => {
          panelMotion = panelMotion.filter((item) => item !== entry);
          resolve();
        });
      });
    }

    function stopPanelMotion() {
      for (const entry of panelMotion) {
        entry.animation.progress(1);
        entry.finish();
      }
      panelMotion = [];
      const panel = panelHost.querySelector('.note-panel');
      if (gsap && panel) gsap.killTweensOf(panel);
    }

    function animateVisibility(target, vars) {
      if (!gsap || reduceMotion) {
        if (gsap) gsap.set(target, { ...vars, duration: 0, onComplete: undefined });
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        gsap.to(target, { ...vars, overwrite: 'auto', onComplete: resolve });
      });
    }

    /* ---- quickTo（DockView.vue L274-288） ---- */

    function setupQuickSetters() {
      if (!gsap || sorting) return;
      const tabs = [...noteList.querySelectorAll('.note-tab')];
      const live = new Set(tabs);
      for (const el of [...quickSetters.keys()]) {
        if (!live.has(el)) quickSetters.delete(el);
      }
      for (const item of tabs) {
        if (quickSetters.has(item)) continue;
        const duration = reduceMotion ? 0 : 0.34;
        quickSetters.set(item, {
          x: gsap.quickTo(item, 'x', { duration, ease: 'power3.out' }),
          scaleX: gsap.quickTo(item, 'scaleX', { duration, ease: 'power3.out' }),
          scaleY: gsap.quickTo(item, 'scaleY', { duration, ease: 'power3.out' })
        });
      }
    }

    function restTabTransform(id) {
      const direction = inward();
      if (id && isPinned(id)) return { x: 24 * PEEK_SCALE * direction, scale: 1.08 };
      if (id && id === panelState.noteId) return { x: 20 * PEEK_SCALE * direction, scale: 1 };
      return { x: 0, scale: 1 };
    }

    function applyRestTransforms() {
      if (sorting) return;
      noteList.querySelectorAll('.note-tab').forEach((tab) => {
        const id = tab.dataset.id;
        const rest = restTabTransform(id);
        const setter = quickSetters.get(tab);
        if (setter) {
          setter.scaleX(rest.scale);
          setter.scaleY(rest.scale);
          setter.x(rest.x);
        } else {
          tab.style.transform = `translateX(${rest.x}px) scale(${rest.scale})`;
        }
      });
    }

    function syncTabClasses() {
      noteList.querySelectorAll('.note-tab').forEach((tab) => {
        const id = tab.dataset.id;
        tab.classList.toggle('active', panelState.noteId === id);
        tab.classList.toggle('pinned', isPinned(id));
        tab.classList.toggle('actions', actionNoteId === id);
      });
    }

    /* ---- 磁吸距离缩放（DockView.vue L706-745） ---- */

    function flushRailMove() {
      railMoveFrame = null;
      const move = pendingRailMove;
      pendingRailMove = null;
      if (!move || sorting) return;
      const direction = inward();
      const hovered = move.hovered;
      const tabs = [...noteList.querySelectorAll('.note-tab')];
      let nearest = null;
      let nearestDistance = Number.POSITIVE_INFINITY;

      for (const tab of tabs) {
        const id = tab.dataset.id;
        const pinned = Boolean(id && isPinned(id));
        const rect = tab.getBoundingClientRect();
        const distance = Math.abs(move.clientY - (rect.top + rect.height / 2));
        const influence = clamp(0, 1, 1 - distance / (132 * PEEK_SCALE));
        const baseScale = 1 + influence * 0.14;
        const scale = pinned ? Math.max(1.08, baseScale) : baseScale;
        let x = influence * 24 * PEEK_SCALE * direction;
        if (id === panelState.noteId) x += 20 * PEEK_SCALE * direction;
        else if (pinned) {
          const pinnedPull = (24 + influence * 10) * PEEK_SCALE * direction;
          x = direction > 0 ? Math.max(x, pinnedPull) : Math.min(x, pinnedPull);
        }
        if (tab === hovered && id) {
          x = influence * 4 * PEEK_SCALE * direction;
          x += (actionNoteId === id ? 42 : 20) * PEEK_SCALE * direction;
        }
        const setter = quickSetters.get(tab);
        if (setter) {
          setter.scaleX(scale);
          setter.scaleY(scale);
          setter.x(x);
        } else {
          tab.style.transform = `translateX(${x}px) scale(${scale})`;
        }
        if (distance < nearestDistance) {
          nearest = tab;
          nearestDistance = distance;
        }
      }
      tabs.forEach((tab) => tab.classList.toggle('nearest', tab === nearest && nearestDistance < 58 * PEEK_SCALE));
    }

    function queueRailMove(clientY, hovered) {
      if (sorting) return;
      showControls();
      pendingRailMove = { clientY, hovered };
      if (railMoveFrame !== null) return;
      railMoveFrame = window.requestAnimationFrame(flushRailMove);
    }

    function resetRail() {
      actionNoteId = null;
      peekNoteId = null;
      syncTabClasses();
      noteList.querySelectorAll('.note-tab').forEach((tab) => {
        tab.classList.remove('nearest');
      });
      applyRestTransforms();
    }

    /* ---- 控制按钮入/退场（DockView.vue L792-852） ---- */

    function buildControlsTimeline() {
      if (!gsap) return;
      const controls = rail.querySelector('.rail-controls:not(.rail-controls-top)');
      const collapse = rail.querySelector('.rail-controls-top');
      const collapseAction = collapse?.querySelector(':scope > button');
      const actions = [...(controls?.querySelectorAll(':scope > button') ?? [])];
      controlsTimeline?.kill();
      gsap.killTweensOf([collapse, collapseAction, controls, ...actions].filter(Boolean));
      const duration = reduceMotion ? 0 : 0.42;
      const startAt = reduceMotion ? 0 : 0.08;
      controlsTimeline = gsap.timeline({ paused: true, defaults: { overwrite: 'auto' } })
        .fromTo([collapse, controls].filter(Boolean), { autoAlpha: 0, x: 18 * -inward() }, { autoAlpha: 1, x: 0, duration: duration * 0.55, ease: 'power2.out' }, 0)
        .fromTo(actions, { autoAlpha: 0, y: -30, scale: 0.76 }, { autoAlpha: 1, y: 0, scale: 1, duration, stagger: reduceMotion ? 0 : 0.12, ease: 'back.out(1.9)' }, startAt);
      if (collapseAction) {
        controlsTimeline.fromTo(collapseAction, { autoAlpha: 0, y: 30, scale: 0.76 }, { autoAlpha: 1, y: 0, scale: 1, duration, ease: 'back.out(1.9)' }, startAt);
      }
    }

    function showControls() {
      window.clearTimeout(controlsHideTimer);
      if (controlsVisible) return;
      controlsVisible = true;
      rail.classList.add('controls-visible');
      if (gsap) {
        if (!controlsTimeline) buildControlsTimeline();
        controlsTimeline?.play();
      }
    }

    function hideControls(force = false) {
      window.clearTimeout(controlsHideTimer);
      controlsVisible = false;
      rail.classList.remove('controls-visible');
      if (!gsap) return;
      if (force || reduceMotion) {
        controlsTimeline?.kill();
        controlsTimeline = null;
        const controls = rail.querySelector('.rail-controls:not(.rail-controls-top)');
        const collapse = rail.querySelector('.rail-controls-top');
        const collapseAction = collapse?.querySelector(':scope > button');
        const actions = [...(controls?.querySelectorAll(':scope > button') ?? [])];
        gsap.set([collapse, collapseAction, controls, ...actions].filter(Boolean), { autoAlpha: 0 });
        return;
      }
      controlsTimeline?.reverse();
    }

    /* ---- 便签纸边渲染与绑定 ---- */

    const tiltFor = (index) => [-1.8, 0.9, -1.1, 1.25, -1.35][index] ?? -1;

    function findTab(id) {
      return noteList.querySelector(`.note-tab[data-id="${id}"]`);
    }

    function beginHover(id) {
      if (sorting) return;
      window.clearTimeout(hoverTimers.get(id));
      peekNoteId = id;
      const tab = findTab(id);
      if (tab) {
        const targetX = (isPinned(id) ? 24 : 20) * PEEK_SCALE * inward();
        const setter = quickSetters.get(tab);
        if (setter) setter.x(targetX);
      }
      const timer = window.setTimeout(() => {
        if (peekNoteId !== id) return;
        actionNoteId = id;
        syncTabClasses();
        const current = findTab(id);
        const setter = current && quickSetters.get(current);
        if (setter) setter.x(42 * PEEK_SCALE * inward());
      }, 1000);
      hoverTimers.set(id, timer);
    }

    function endHover(id) {
      window.clearTimeout(hoverTimers.get(id));
      if (sorting) return;
      if (peekNoteId === id) peekNoteId = null;
      if (actionNoteId === id) actionNoteId = null;
      syncTabClasses();
      const tab = findTab(id);
      if (tab) {
        const rest = restTabTransform(id);
        const setter = quickSetters.get(tab);
        if (setter) {
          setter.scaleX(rest.scale);
          setter.scaleY(rest.scale);
          setter.x(rest.x);
        } else {
          tab.style.transform = `translateX(${rest.x}px) scale(${rest.scale})`;
        }
      }
    }

    function renderTabs() {
      applyMetrics();
      hoverTimers.forEach((timer) => window.clearTimeout(timer));
      hoverTimers.clear();
      quickSetters.clear();
      noteList.innerHTML = notes.map((note, index) => `
        <div class="note-tab${panelState.noteId === note.id ? ' active' : ''}${isPinned(note.id) ? ' pinned' : ''}${actionNoteId === note.id ? ' actions' : ''}"
             data-id="${note.id}" role="button" tabindex="0" draggable="false"
             aria-label="打开${esc(note.title || '未命名')}"
             style="--tilt:${tiltFor(index)}deg;--paper:${PAPER[note.color] ?? PAPER.lemon}">
          <span class="paper">
            <span class="title">${esc(displayTitle(note.title))}</span>
            <span class="quick-actions">
              <button type="button" data-act="archive" title="归档" aria-label="归档">${ICON.archive}</button>
              <button type="button" data-act="delete" title="删除" aria-label="删除">${ICON.trash}</button>
            </span>
          </span>
        </div>`).join('');
      bindTabs();
      setupQuickSetters();
      applyRestTransforms();
      refreshSortable();
    }

    function bindTabs() {
      noteList.querySelectorAll('.note-tab').forEach((tab) => {
        const id = tab.dataset.id;
        tab.addEventListener('pointerenter', () => beginHover(id));
        tab.addEventListener('pointerleave', () => endHover(id));
        tab.addEventListener('click', (event) => {
          if (event.target.closest('.quick-actions')) return;
          if (sorting || Date.now() - dragEndedAt < 160) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          openNote(id);
        });
        tab.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          openNote(id);
        });
        tab.querySelectorAll('.quick-actions button').forEach((button) => {
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            removeNote(id, button.dataset.act);
          });
        });
      });
    }

    rail.addEventListener('pointermove', (event) => {
      const hovered = event.target.closest('.note-tab');
      queueRailMove(event.clientY, hovered);
    });

    rail.addEventListener('pointerleave', () => {
      if (railMoveFrame !== null) window.cancelAnimationFrame(railMoveFrame);
      railMoveFrame = null;
      pendingRailMove = null;
      resetRail();
      window.clearTimeout(controlsHideTimer);
      controlsHideTimer = window.setTimeout(() => hideControls(), 1200);
    });

    noteList.addEventListener('pointerenter', showControls);

    /* ---- 临时增删改查（不落库） ---- */

    function removeNote(id, act) {
      const index = notes.findIndex((note) => note.id === id);
      if (index < 0) return;
      const [removed] = notes.splice(index, 1);
      if (panelState.noteId === id) void closePanel(true);
      if (isPinned(id)) void unpinNote(id, true);
      if (actionNoteId === id) actionNoteId = null;
      if (peekNoteId === id) peekNoteId = null;
      renderTabs();
      showToast(act === 'archive' ? `“${removed.title || '未命名'}”已归档` : `“${removed.title || '未命名'}”已移到最近删除`);
    }

    async function createNote() {
      if (collapsed.value) await expandDock();
      if (panelState.mode === 'edit' && panelState.isNew) {
        await closePanel();
        return;
      }
      const seq = ++requestSeq;
      stopPanelMotion();
      if (panelState.mode === 'edit') commitPanelDraft(false);
      const wasOpen = panelState.mode !== 'closed';
      if (wasOpen) {
        await animateOutCurrent();
        if (seq !== requestSeq) return;
      }
      const color = COLOR_IDS[Math.floor(Math.random() * COLOR_IDS.length)];
      const note = { id: nextId(), title: '', color, body: '' };
      notes.unshift(note);
      panelState.mode = 'edit';
      panelState.noteId = note.id;
      panelState.isNew = true;
      panelState.draft = { title: '', body: '', color };
      panelState.save = 'idle';
      addButton.classList.add('selected');
      renderTabs();
      renderPanel();
      const panel = panelHost.querySelector('.note-panel');
      if (panel) playPanelEntrance(panel);
      panelHost.querySelector('.editor-title')?.focus();
      showToast('已新建便签');
    }

    /* ---- 便签面板：入场 / 切换 / 退场（DockPanelView.vue L233-306） ---- */

    function activeNote() {
      return notes.find((note) => note.id === panelState.noteId) ?? null;
    }

    function playPanelEntrance(panel) {
      if (!gsap || reduceMotion) return;
      gsap.set(panel, { clearProps: 'transform,opacity,visibility' });
      const direction = inward();
      const offscreenX = -(panel.offsetWidth + 128) * direction;
      gsap.set(panel, {
        x: offscreenX,
        rotation: -9 * direction,
        opacity: 0,
        transformOrigin: side.value === 'left' ? 'left 42%' : 'right 42%'
      });
      const entrance = gsap.timeline({ defaults: { overwrite: 'auto' } })
        .to(panel, { opacity: 1, x: 12 * direction, rotation: 2.2 * direction, duration: 0.56, ease: 'power3.out' })
        .to(panel, { x: 0, rotation: 0, duration: 0.3, ease: 'back.out(1.7)', clearProps: 'transform,opacity,visibility' });
      void runMotion(entrance);
    }

    async function animateOutCurrent() {
      const panel = panelHost.querySelector('.note-panel');
      if (!gsap || !panel || reduceMotion) return;
      const direction = inward();
      const offscreenX = -(panel.offsetWidth + 128) * direction;
      const exit = gsap.timeline({ defaults: { overwrite: 'auto' } })
        .to(panel, { x: 10 * direction, rotation: -1.5 * direction, duration: 0.1, ease: 'power1.out' })
        .to(panel, { x: offscreenX, rotation: 8 * direction, autoAlpha: 0, duration: 0.28, ease: 'power3.in' });
      await runMotion(exit);
    }

    async function playPanelExit() {
      const panel = panelHost.querySelector('.note-panel');
      if (!gsap || !panel || reduceMotion) return;
      const exit = gsap.to(panel, { autoAlpha: 0, x: 42 * -inward(), rotation: 2.5 * -inward(), duration: 0.2, ease: 'power2.in' });
      await runMotion(exit);
    }

    function previewMarkup(note, pinned = false) {
      return `
        <article class="note-panel preview${pinned ? ' pinned' : ''}">
          <header class="panel-header"${pinned ? ' title="拖动顶部栏移动便签"' : ''}>
            <h1>${esc(note.title || '未命名')}</h1>
            <div class="panel-actions">
              <button class="pin-button${pinned ? ' pinned' : ''}" data-action="${pinned ? 'unpin' : 'pin'}" type="button" aria-pressed="${pinned}" aria-label="${pinned ? '取消钉住' : '钉在桌面'}" title="${pinned ? '取消钉住' : '钉在桌面'}"><span class="pin-label">${pinned ? '取消置顶' : '置顶'}</span></button>
              <button data-action="edit" type="button" aria-label="编辑便签" title="编辑">${ICON.edit}</button>
            </div>
          </header>
          <div class="preview-body">${renderBody(note.body)}</div>
        </article>`;
    }

    function editorMarkup(draft, isNewFlag, saveStatus, pinned = false) {
      const swatches = COLOR_IDS.map((id) => `<button type="button" data-color="${id}" class="${id === draft.color ? 'is-active' : ''}" style="--swatch:${PAPER[id]}" aria-label="${id}"></button>`).join('');
      const stateText = saveStatus === 'saving' ? '自动保存中…' : saveStatus === 'saved' ? '已自动保存' : '自动保存';
      return `
        <article class="note-panel edit${pinned ? ' pinned' : ''}">
          <header class="editor-header"${pinned ? ' title="拖动顶部栏移动便签"' : ''}>
            <div><b>${isNewFlag ? '新便签' : '编辑便签'}</b><span class="save-state ${saveStatus}"><i></i>${stateText}</span></div>
            <div class="editor-header-actions">
              <div class="dock-color-picker">${swatches}</div>
              <button class="pin-button${pinned ? ' pinned' : ''}" data-action="${pinned ? 'unpin' : 'pin'}" type="button" aria-pressed="${pinned}" aria-label="${pinned ? '取消钉住' : '钉在桌面'}" title="${pinned ? '取消钉住' : '钉在桌面'}"><span class="pin-label">${pinned ? '取消置顶' : '置顶'}</span></button>
              <button class="header-icon-button" data-action="finish-edit" type="button" aria-label="完成编辑" title="完成编辑">${ICON.check}</button>
            </div>
          </header>
          <input class="editor-title" maxlength="28" placeholder="标题" value="${esc(draft.title)}" />
          <div class="editor-body-shell"><textarea class="editor-body" placeholder="写下此刻的想法…">${esc(draft.body)}</textarea></div>
          <footer class="format-bar">
            <button type="button" data-format="task" title="插入任务">☑</button><i></i>
            <button type="button" data-format="heading" title="标题">H</button>
            <button type="button" data-format="bold" title="粗体"><b>B</b></button>
            <button type="button" data-format="list" title="切换列表">•</button>
          </footer>
        </article>`;
    }

    function renderPanel() {
      const note = activeNote();
      if (panelState.mode === 'closed' || !note) {
        panelHost.innerHTML = '';
        panelHost.classList.remove('open');
        addButton.classList.remove('selected');
        return;
      }
      const paper = PAPER[panelState.draft?.color ?? note.color] ?? PAPER.lemon;
      const isEdit = panelState.mode === 'edit';
      addButton.classList.toggle('selected', isEdit && panelState.isNew);
      panelHost.classList.add('open', 'edge-staged');
      panelHost.innerHTML = `<button class="panel-dismiss-layer" type="button" aria-label="关闭便签"></button>${isEdit ? editorMarkup(panelState.draft, panelState.isNew, panelState.save, false) : previewMarkup(note, false)}`;
      panelHost.style.setProperty('--paper', paper);
      panelHost.style.setProperty('--paper-ink', PAPER_INK);
      panelHost.style.setProperty('--paper-ink-soft', PAPER_INK_SOFT);
      bindPanel();
    }

    function popAfterEdit(panel) {
      if (!gsap || !panel || reduceMotion) return;
      const pop = gsap.fromTo(panel, { autoAlpha: 0.7, scale: 0.96 }, { autoAlpha: 1, scale: 1, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity,visibility' });
      void runMotion(pop);
    }

    function bindSurfaceInteractions(container, state, { onPin, onUnpin, onFinishEdit, onSwitchEdit, onContentChange }) {
      const panel = container.querySelector('.note-panel');
      if (!panel) return;

      panel.querySelector('[data-action="pin"]')?.addEventListener('click', onPin);
      panel.querySelector('[data-action="unpin"]')?.addEventListener('click', onUnpin);
      panel.querySelector('[data-action="edit"]')?.addEventListener('click', onSwitchEdit);
      panel.querySelector('[data-action="finish-edit"]')?.addEventListener('click', onFinishEdit);

      panel.querySelector('.preview-body')?.addEventListener('click', (event) => {
        const task = event.target.closest('.preview-task');
        const note = notes.find((item) => item.id === state.noteId);
        if (!task || !note) return;
        note.body = toggleTaskLine(note.body, Number(task.dataset.line));
        onContentChange(false);
      });

      const title = panel.querySelector('.editor-title');
      const body = panel.querySelector('.editor-body');
      const markSaving = () => {
        state.save = 'saving';
        const label = panel.querySelector('.save-state');
        if (label) { label.className = 'save-state saving'; label.innerHTML = '<i></i>自动保存中…'; }
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          state.save = 'saved';
          const node = panel.querySelector('.save-state');
          if (node) { node.className = 'save-state saved'; node.innerHTML = '<i></i>已自动保存'; }
        }, 500);
      };

      title?.addEventListener('input', () => {
        state.draft.title = title.value;
        markSaving();
      });
      body?.addEventListener('input', () => {
        state.draft.body = body.value;
        markSaving();
      });
      title?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          body?.focus();
        }
      });

      panel.querySelectorAll('.dock-color-picker button').forEach((swatch) => {
        swatch.addEventListener('click', () => {
          state.draft.color = swatch.dataset.color;
          panel.querySelectorAll('.dock-color-picker button').forEach((item) => item.classList.toggle('is-active', item === swatch));
          container.style.setProperty('--paper', PAPER[swatch.dataset.color]);
          markSaving();
        });
      });

      panel.querySelectorAll('[data-format]').forEach((button) => {
        button.addEventListener('click', () => {
          if (!body) return;
          const { selectionStart: start, selectionEnd: end, value } = body;
          const picked = value.slice(start, end);
          const wrap = {
            task: (t) => `- [ ] ${t || '待办'}`,
            heading: (t) => `## ${t || '标题'}`,
            bold: (t) => `**${t || '粗体'}**`,
            list: (t) => `- ${t || '列表项'}`
          }[button.dataset.format];
          const next = value.slice(0, start) + wrap(picked) + value.slice(end);
          body.value = next;
          state.draft.body = next;
          body.focus();
          markSaving();
        });
      });
    }

    function bindPanel() {
      panelHost.querySelector('.panel-dismiss-layer')?.addEventListener('click', () => void closePanel());
      bindSurfaceInteractions(panelHost, panelState, {
        onPin: () => void pinNote(panelState.noteId),
        onUnpin: () => {},
        onSwitchEdit: () => {
          const note = activeNote();
          if (!note) return;
          panelState.mode = 'edit';
          panelState.isNew = false;
          panelState.draft = { title: note.title, body: note.body, color: note.color };
          panelState.save = 'idle';
          renderPanel();
          panelHost.querySelector('.editor-body')?.focus();
        },
        onFinishEdit: () => {
          commitPanelDraft(true);
        },
        onContentChange: () => renderPanel()
      });
    }

    function commitPanelDraft(rerender = true) {
      const note = activeNote();
      if (!note || !panelState.draft) return;
      const body = panelState.draft.body;
      note.title = panelState.draft.title.trim() || derivedTitle(body) || '未命名便签';
      note.body = body;
      note.color = panelState.draft.color;
      panelState.mode = 'preview';
      panelState.isNew = false;
      renderTabs();
      if (rerender) {
        renderPanel();
        popAfterEdit(panelHost.querySelector('.note-panel'));
      }
    }

    async function openNote(id) {
      if (collapsed.value) await expandDock();
      const note = notes.find((item) => item.id === id);
      if (!note) return;

      if (isPinned(id)) {
        if (panelState.mode !== 'closed') await closePanel();
        const entry = pinnedWindows.get(id);
        const wasActive = activePinnedId === id;
        activePinnedId = id;
        entry.node.style.zIndex = String(++topZ);
        if (wasActive) {
          if (entry.mode === 'preview') enterPinnedEdit(id);
          else finishPinnedEdit(id);
        }
        return;
      }

      activePinnedId = null;

      if (panelState.mode !== 'closed' && panelState.noteId === id) {
        if (panelState.mode === 'preview') {
          panelState.mode = 'edit';
          panelState.isNew = false;
          panelState.draft = { title: note.title, body: note.body, color: note.color };
          panelState.save = 'idle';
          renderPanel();
          panelHost.querySelector('.editor-body')?.focus();
        } else {
          commitPanelDraft(true);
        }
        return;
      }

      const seq = ++requestSeq;
      stopPanelMotion();
      if (panelState.mode === 'edit') commitPanelDraft(false);
      const isSwitch = panelState.mode !== 'closed' && panelState.noteId !== id;
      if (isSwitch) {
        await animateOutCurrent();
        if (seq !== requestSeq) return;
      }

      panelState.mode = 'preview';
      panelState.noteId = id;
      panelState.isNew = false;
      panelState.draft = null;
      actionNoteId = null;
      syncTabClasses();
      applyRestTransforms();
      renderPanel();
      const panel = panelHost.querySelector('.note-panel');
      if (panel) playPanelEntrance(panel);
    }

    async function closePanel(immediate = false) {
      if (panelState.mode === 'closed') return;
      const seq = ++requestSeq;
      stopPanelMotion();
      if (panelState.mode === 'edit') commitPanelDraft(false);
      if (!immediate) {
        await playPanelExit();
        if (seq !== requestSeq) return;
      }
      panelState.mode = 'closed';
      panelState.noteId = null;
      panelState.isNew = false;
      panelState.draft = null;
      addButton.classList.remove('selected');
      panelHost.innerHTML = '';
      panelHost.classList.remove('open');
      resetRail();
    }

    /* ---- 钉住窗口（DockPanelView.vue L327-476） ---- */

    function renderPinnedWindow(id) {
      const entry = pinnedWindows.get(id);
      const note = notes.find((item) => item.id === id);
      if (!entry || !note) return;
      const isEdit = entry.mode === 'edit';
      entry.node.classList.toggle('edit', isEdit);
      const paper = PAPER[entry.draft?.color ?? note.color] ?? PAPER.lemon;
      entry.node.style.setProperty('--paper', paper);
      entry.node.style.setProperty('--paper-ink', PAPER_INK);
      entry.node.style.setProperty('--paper-ink-soft', PAPER_INK_SOFT);
      entry.node.innerHTML = isEdit
        ? editorMarkup(entry.draft, false, entry.save, true)
        : previewMarkup(note, true);
      bindSurfaceInteractions(entry.node, {
        noteId: id,
        get draft() { return entry.draft; },
        get save() { return entry.save; },
        set save(val) { entry.save = val; }
      }, {
        onPin: () => {},
        onUnpin: () => void unpinNote(id),
        onSwitchEdit: () => enterPinnedEdit(id),
        onFinishEdit: () => finishPinnedEdit(id),
        onContentChange: () => renderPinnedWindow(id)
      });
      bindPinDrag(entry.node, id);
    }

    function enterPinnedEdit(id) {
      const entry = pinnedWindows.get(id);
      const note = notes.find((item) => item.id === id);
      if (!entry || !note) return;
      entry.mode = 'edit';
      entry.draft = { title: note.title, body: note.body, color: note.color };
      entry.save = 'idle';
      renderPinnedWindow(id);
      entry.node.querySelector('.editor-body')?.focus();
    }

    function finishPinnedEdit(id) {
      const entry = pinnedWindows.get(id);
      const note = notes.find((item) => item.id === id);
      if (!entry || !note || !entry.draft) return;
      note.title = entry.draft.title.trim() || derivedTitle(entry.draft.body) || '未命名便签';
      note.body = entry.draft.body;
      note.color = entry.draft.color;
      entry.mode = 'preview';
      entry.draft = null;
      renderTabs();
      renderPinnedWindow(id);
      popAfterEdit(entry.node.querySelector('.note-panel'));
    }

    async function pinNote(id) {
      const note = notes.find((item) => item.id === id);
      if (!note || isPinned(id)) return;
      const startMode = panelState.mode === 'edit' ? 'edit' : 'preview';
      if (panelState.mode === 'edit') commitPanelDraft(false);

      const node = document.createElement('div');
      node.className = 'pinned-window';
      node.style.zIndex = String(++topZ);
      const rect = scene.getBoundingClientRect();
      const offset = (pinCascade++ % 6) * 24;
      const maxLeft = Math.max(16, rect.width - 380 - 130);
      const left = side.value === 'left'
        ? clamp(120, maxLeft, 124 + offset)
        : clamp(16, maxLeft, maxLeft - offset);
      node.style.left = `${left}px`;
      node.style.top = `${clamp(56, Math.max(56, rect.height - 490 - 24), 92 + offset)}px`;

      const entry = {
        node,
        mode: startMode,
        draft: startMode === 'edit' ? { title: note.title, body: note.body, color: note.color } : null,
        save: 'idle'
      };
      pinnedWindows.set(id, entry);
      activePinnedId = id;
      pinnedLayer.append(node);
      renderPinnedWindow(id);

      await closePanel(true);
      renderTabs();
      showToast(`“${note.title || '未命名'}”已钉在桌面`);
    }

    async function unpinNote(id, immediate = false) {
      const entry = pinnedWindows.get(id);
      if (!entry) return;
      if (entry.mode === 'edit') finishPinnedEdit(id);
      if (!immediate && gsap && !reduceMotion) {
        const panel = entry.node.querySelector('.note-panel');
        if (panel) {
          await animateVisibility(panel, {
            autoAlpha: 0,
            scale: 0.9,
            x: 18 * -inward(),
            rotation: 2.2 * -inward(),
            duration: 0.22,
            ease: 'power2.in'
          });
        }
      }
      pinnedWindows.delete(id);
      if (activePinnedId === id) activePinnedId = null;
      entry.node.remove();
      renderTabs();
      resetRail();
      showToast('已取消钉住');
    }

    function bindPinDrag(node, id) {
      const header = node.querySelector('.panel-header, .editor-header');
      if (!header) return;
      header.addEventListener('pointerdown', (event) => {
        activePinnedId = id;
        node.style.zIndex = String(++topZ);
        if (event.button !== 0 || event.target.closest('button, input, textarea, a, .panel-actions, .editor-header-actions, .dock-color-picker')) return;
        const rect = scene.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        pinDrag = { id: event.pointerId, node, startX: event.clientX, startY: event.clientY, left: box.left - rect.left, top: box.top - rect.top, rect, box };
        header.setPointerCapture(event.pointerId);
        node.classList.add('is-dragging');
      });
      header.addEventListener('pointermove', (event) => {
        if (!pinDrag || pinDrag.node !== node || event.pointerId !== pinDrag.id) return;
        const left = clamp(8, pinDrag.rect.width - pinDrag.box.width - 8, pinDrag.left + event.clientX - pinDrag.startX);
        const top = clamp(44, pinDrag.rect.height - pinDrag.box.height - 8, pinDrag.top + event.clientY - pinDrag.startY);
        node.style.left = `${left}px`;
        node.style.top = `${top}px`;
      });
      const end = (event) => {
        if (!pinDrag || pinDrag.node !== node || event.pointerId !== pinDrag.id) return;
        pinDrag = null;
        node.classList.remove('is-dragging');
        if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId);
      };
      header.addEventListener('pointerup', end);
      header.addEventListener('pointercancel', end);
    }

    /* ---- 收起与展开（DockView.vue L1060-1216） ---- */

    function launcherHome() {
      const rect = scene.getBoundingClientRect();
      const button = collapseButton.getBoundingClientRect();
      const x = side.value === 'left' ? 0 : rect.width - 40;
      const y = button.width ? button.top - rect.top + button.height / 2 - 20 : rect.height / 2 - 20;
      return { x, y: clamp(8, rect.height - 48, y) };
    }

    function placeLauncher(x, y) {
      const rect = scene.getBoundingClientRect();
      const left = clamp(0, rect.width - 40, x);
      const top = clamp(8, rect.height - 48, y);
      launcher.style.left = `${left}px`;
      launcher.style.top = `${top}px`;
      launcher.dataset.x = String(left);
      launcher.dataset.y = String(top);
      return { left, top };
    }

    async function collapseDock() {
      if (collapsed.value || dockTransitioning) return;
      dockTransitioning = true;
      try {
        await closePanel();
        hideControls(true);
        const home = launcherHome();

        const hidePinned = [...pinnedWindows.values()].map(async (entry) => {
          if (entry.mode === 'edit') finishPinnedEdit([...pinnedWindows.entries()].find(([, v]) => v === entry)[0]);
          const panel = entry.node.querySelector('.note-panel');
          if (gsap && panel && !reduceMotion) {
            await animateVisibility(panel, { autoAlpha: 0, scale: 0.94, duration: 0.16, ease: 'power2.in' });
          }
          entry.node.classList.add('is-hidden');
        });

        await Promise.all([
          animateVisibility(rail, { autoAlpha: 0, x: 18 * -inward(), duration: 0.2, ease: 'power2.in' }),
          ...hidePinned
        ]);

        collapsed.value = true;
        scene.classList.add('is-collapsed');
        rail.setAttribute('aria-hidden', 'true');
        placeLauncher(home.x, home.y);
        launcher.setAttribute('aria-expanded', 'false');

        if (gsap && !reduceMotion) {
          gsap.set(launcher, { autoAlpha: 0, scale: 0.72 });
          await animateVisibility(launcher, { autoAlpha: 1, scale: 1, duration: 0.32, ease: 'back.out(1.8)' });
        } else {
          launcher.style.opacity = '1';
          launcher.style.visibility = 'visible';
        }
        showToast('已收起，只留一颗圆钮');
      } finally {
        dockTransitioning = false;
        if (expandRequested) {
          expandRequested = false;
          void expandDock();
        }
      }
    }

    async function expandDock() {
      if (!collapsed.value) return;
      if (dockTransitioning) {
        expandRequested = true;
        return;
      }
      dockTransitioning = true;
      try {
        if (gsap && !reduceMotion) {
          await animateVisibility(launcher, { autoAlpha: 0, scale: 0.78, duration: 0.16, ease: 'power2.in' });
        } else {
          launcher.style.opacity = '0';
          launcher.style.visibility = 'hidden';
        }
        const rect = scene.getBoundingClientRect();
        setSide(Number(launcher.dataset.x ?? rect.width) + 20 < rect.width / 2 ? 'left' : 'right');
        collapsed.value = false;
        scene.classList.remove('is-collapsed');
        rail.removeAttribute('aria-hidden');
        launcher.setAttribute('aria-expanded', 'true');

        if (gsap && !reduceMotion) {
          gsap.set(rail, { autoAlpha: 0, x: 22 * -inward() });
          await animateVisibility(rail, { autoAlpha: 1, x: 0, duration: 0.42, ease: 'back.out(1.35)' });
          gsap.set(rail, { clearProps: 'opacity,visibility,transform' });
        } else {
          rail.style.opacity = '';
          rail.style.visibility = '';
        }

        await Promise.all([...pinnedWindows.values()].map(async (entry) => {
          entry.node.classList.remove('is-hidden');
          const panel = entry.node.querySelector('.note-panel');
          if (gsap && panel && !reduceMotion) {
            await new Promise((resolve) => {
              gsap.fromTo(panel, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity,visibility', onComplete: resolve });
            });
          }
        }));
      } finally {
        dockTransitioning = false;
      }
    }

    function setSide(next) {
      if (side.value === next) return;
      side.value = next;
      scene.classList.toggle('dock-left', next === 'left');
      scene.classList.toggle('dock-right', next === 'right');
      controlsTimeline?.kill();
      controlsTimeline = null;
      resetRail();
    }

    /* ---- 圆钮拖拽换边（DockView.vue L1237-1296） ---- */

    launcher.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !collapsed.value) return;
      if (dockTransitioning) {
        expandRequested = true;
        return;
      }
      const rect = scene.getBoundingClientRect();
      dragState = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        baseX: Number(launcher.dataset.x ?? rect.width - 40),
        baseY: Number(launcher.dataset.y ?? rect.height / 2 - 20),
        moved: false
      };
      launcher.setPointerCapture(event.pointerId);
      launcher.classList.add('is-dragging');
    });

    launcher.addEventListener('pointermove', (event) => {
      if (!dragState || event.pointerId !== dragState.id) return;
      const dx = event.clientX - dragState.startX;
      const dy = event.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) < COLLAPSED_DRAG_THRESHOLD) return;
      dragState.moved = true;
      placeLauncher(dragState.baseX + dx, dragState.baseY + dy);
    });

    function endDrag(event, cancelled) {
      if (!dragState || event.pointerId !== dragState.id) return;
      const moved = dragState.moved;
      dragState = null;
      launcher.classList.remove('is-dragging');
      if (launcher.hasPointerCapture(event.pointerId)) launcher.releasePointerCapture(event.pointerId);
      if (cancelled) return;
      if (!moved) { void expandDock(); return; }
      const rect = scene.getBoundingClientRect();
      const x = Number(launcher.dataset.x ?? 0);
      const toLeft = x + 20 < rect.width / 2;
      setSide(toLeft ? 'left' : 'right');
      placeLauncher(toLeft ? 0 : rect.width - 40, Number(launcher.dataset.y ?? 0));
      scene.classList.remove('is-multiscreen');
      showToast(toLeft ? '已吸附到左侧屏幕边缘' : '已吸附到右侧屏幕边缘');
    }

    launcher.addEventListener('pointerup', (event) => endDrag(event, false));
    launcher.addEventListener('pointercancel', (event) => endDrag(event, true));
    launcher.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      void expandDock();
    });

    collapseButton.addEventListener('click', () => void collapseDock());
    addButton.addEventListener('click', () => void createNote());

    /* ---- 键盘 Escape 关闭面板 ---- */

    scene.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && panelState.mode !== 'closed') {
        void closePanel();
      }
    });

    /* ---- 拖拽排序（sortable.ts + DockView.vue L925-995） ---- */

    function refreshSortable() {
      if (!Sortable) return;
      const wanted = notes.length >= 2;
      if (sorting) return;
      if (wanted === Boolean(sortable)) return;
      sortable?.destroy();
      sortable = null;
      if (!wanted) return;
      sortable = Sortable.create(noteList, {
        draggable: '.note-tab',
        delay: 240,
        delayOnTouchOnly: false,
        touchStartThreshold: 4,
        fallbackTolerance: 4,
        forceFallback: true,
        fallbackOnBody: false,
        animation: reduceMotion ? 0 : 230,
        easing: 'cubic-bezier(.22,1,.36,1)',
        filter: 'button,a,input,textarea,select,[contenteditable="true"]',
        preventOnFilter: false,
        ghostClass: 'note-sort-ghost',
        chosenClass: 'note-sort-chosen',
        dragClass: 'note-sort-drag',
        onStart: () => {
          sorting = true;
          noteList.classList.add('sorting');
          actionNoteId = null;
          peekNoteId = null;
          hoverTimers.forEach((timer) => window.clearTimeout(timer));
          hoverTimers.clear();
          const tabs = noteList.querySelectorAll('.note-tab');
          if (gsap) {
            gsap.killTweensOf(tabs);
            gsap.set(tabs, { clearProps: 'transform' });
          }
          quickSetters.clear();
        },
        onEnd: (event) => {
          dragEndedAt = Date.now();
          sorting = false;
          noteList.classList.remove('sorting');
          if (event.oldIndex !== undefined && event.newIndex !== undefined && event.oldIndex !== event.newIndex) {
            const [moved] = notes.splice(event.oldIndex, 1);
            notes.splice(event.newIndex, 0, moved);
            renderTabs();
            showToast('顺序已更新');
          } else {
            setupQuickSetters();
            applyRestTransforms();
          }
        }
      });
    }

    /* ---- 初始化 & 入场动画（DockView.vue L1452-1467） ---- */

    renderTabs();
    renderPanel();

    if (gsap && !reduceMotion) {
      gsap.from(rail, { x: 80 * -inward(), autoAlpha: 0, duration: 0.8, delay: 0.18, ease: 'back.out(1.2)', clearProps: 'transform,opacity,visibility' });
      gsap.from('.note-tab', { x: 24 * -inward(), autoAlpha: 0, duration: 0.45, stagger: 0.045, delay: 0.38, ease: 'power3.out', clearProps: 'transform,opacity,visibility', onComplete: applyRestTransforms });
    }

    /* ---- 对外步骤条接口 ---- */

    return {
      magnify() {
        const tab = noteList.querySelectorAll('.note-tab')[1];
        if (!tab) return;
        const rect = tab.getBoundingClientRect();
        queueRailMove(rect.top + rect.height / 2, tab);
        window.setTimeout(() => {
          resetRail();
          hideControls();
        }, 1500);
      },
      revealActions() {
        const tab = noteList.querySelectorAll('.note-tab')[1];
        if (!tab) return;
        const id = tab.dataset.id;
        showControls();
        peekNoteId = id;
        actionNoteId = id;
        syncTabClasses();
        const rect = tab.getBoundingClientRect();
        queueRailMove(rect.top + rect.height / 2, tab);
      },
      openNote(index = 1) {
        const tab = noteList.querySelectorAll('.note-tab')[index];
        if (tab) void openNote(tab.dataset.id);
      },
      reorder() {
        const tabs = [...noteList.querySelectorAll('.note-tab')];
        if (tabs.length < 2) return;
        const first = tabs[0];
        const second = tabs[1];
        if (gsap && !reduceMotion) {
          gsap.to(first, { y: second.offsetTop - first.offsetTop, duration: 0.34, ease: 'power2.inOut' });
          gsap.to(second, {
            y: first.offsetTop - second.offsetTop,
            duration: 0.34,
            ease: 'power2.inOut',
            onComplete: () => {
              const [moved] = notes.splice(0, 1);
              notes.splice(1, 0, moved);
              renderTabs();
            }
          });
        } else {
          const [moved] = notes.splice(0, 1);
          notes.splice(1, 0, moved);
          renderTabs();
        }
      },
      collapse: () => void collapseDock(),
      expand: () => void expandDock(),
      pin(index = 1) {
        const tab = noteList.querySelectorAll('.note-tab')[index];
        if (!tab) return;
        const id = tab.dataset.id;
        void openNote(id);
        window.setTimeout(() => void pinNote(id), 620);
      },
      dragScreen() {
        void collapseDock();
        scene.classList.add('is-multiscreen');
        const rect = scene.getBoundingClientRect();
        window.setTimeout(() => {
          setSide('left');
          placeLauncher(0, clamp(8, rect.height - 48, rect.height * 0.36));
          window.setTimeout(() => showToast('已吸附到左侧屏幕边缘'), 460);
        }, 520);
      },
      async reset() {
        for (const id of [...pinnedWindows.keys()]) {
          await unpinNote(id, true);
        }
        if (collapsed.value) await expandDock();
        scene.classList.remove('is-multiscreen');
        setSide('right');
        await closePanel(true);
        hideControls(true);
        resetRail();
      }
    };
  }

  /* ---------------- 挂载 ---------------- */

  const scene = document.querySelector('[data-dock-mount]');
  const demo = scene ? createDock(scene) : null;

  /* ---------------- 步骤条 ---------------- */

  const stepList = document.querySelector('[data-steps]');
  if (stepList && demo) {
    const captions = {
      magnify: ['01 / 靠近', '把指针移向右侧便签，感受距离带来的变化。'],
      actions: ['02 / 停留', '停留片刻，归档与删除出现在纸边。'],
      panel: ['03 / 展开', '点击纸边展开内容；也可以试着勾选任务。'],
      reorder: ['04 / 排序', '按住纸边再上下拖动，让常用便签更顺手。'],
      collapse: ['05 / 收起', '整条便签栏收起，只留一颗贴边的圆钮。'],
      pin: ['06 / 钉住', '点面板上的「置顶」，这张便签就留在桌面上。'],
      drag: ['07 / 换屏', '拖住圆钮越过屏幕边界，松手即吸附到新边缘。']
    };
    const steps = [...stepList.querySelectorAll('.step')];
    let timer = null;
    const run = async (name) => {
      window.clearTimeout(timer);
      await demo.reset();
      document.querySelector('[data-demo-state]').textContent = captions[name][0];
      document.querySelector('[data-demo-caption]').textContent = captions[name][1];
      if (name === 'magnify') demo.magnify();
      if (name === 'actions') demo.revealActions();
      if (name === 'panel') timer = window.setTimeout(() => demo.openNote(1), 120);
      if (name === 'reorder') timer = window.setTimeout(() => demo.reorder(), 120);
      if (name === 'collapse') timer = window.setTimeout(() => demo.collapse(), 120);
      if (name === 'pin') demo.pin(1);
      if (name === 'drag') demo.dragScreen();
    };
    steps.forEach((step) => {
      step.querySelector('button').addEventListener('click', () => {
        steps.forEach((other) => {
          other.classList.toggle('is-active', other === step);
          other.querySelector('button').setAttribute('aria-pressed', String(other === step));
        });
        void run(step.dataset.demo);
      });
    });
    steps.forEach((step, i) => step.querySelector('button').setAttribute('aria-pressed', String(i === 0)));
  }

  /* ---------------- 滚动显现 ---------------- */

  const reveals = [...document.querySelectorAll('[data-reveal]')];
  if ('IntersectionObserver' in window && !reduceMotion) {
    reveals.forEach((node) => { node.style.opacity = '0'; node.style.transform = 'translateY(14px)'; });
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.style.transition = 'opacity .6s cubic-bezier(.22,1,.36,1), transform .6s cubic-bezier(.22,1,.36,1)';
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'none';
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.08 });
    reveals.forEach((node) => observer.observe(node));
  }

  /* ---------------- 顶栏阴影 ---------------- */

  const header = document.getElementById('siteHeader');
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
})();