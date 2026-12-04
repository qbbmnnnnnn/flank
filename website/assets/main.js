

(() => {
  'use strict';

  const gsap = window.gsap;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = gsap ? gsap.utils.clamp : (min, max, v) => Math.min(max, Math.max(min, v));
  const mapRange = gsap
    ? gsap.utils.mapRange
    : (a, b, c, d, v) => c + (d - c) * clamp(0, 1, (v - a) / (b - a));
  const esc = (v) =>
    String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- 顶栏 ---------------- */

  const header = document.getElementById('siteHeader');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  const SWATCHES = ['hsl(48 100% 74%)', 'hsl(12 100% 83%)', 'hsl(339 75% 84%)', 'hsl(262 100% 88%)', 'hsl(210 100% 84%)', 'hsl(160 54% 78%)'];
  const NOTES = [
    { title: '今日灵感', color: SWATCHES[1], body: '做一个能在下雨时用的散步地图。\n\n- 标出有屋檐的小路\n- 加上能坐一会儿的店' },
    { title: '今天要做', color: SWATCHES[0], body: '- [x] 整理会议记录\n- [ ] 写完方案\n- [ ] 发给同事' },
    { title: '阅读清单', color: SWATCHES[5], body: '周末想读的书\n\n- 设计中的设计\n- 看不见的城市' }
  ];
  const ICON = {
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    collapse: '<svg viewBox="0 0 24 24"><path d="m14 10 7-7m-7 1v6h6M10 14l-7 7m7-1v-6H4"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
    done: '<svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21h-4v-.09A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3v-4h.09A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3h4v.09A1.7 1.7 0 0 0 15.4 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.17.38.38.73.6 1 .28.34.67.54 1.1.6H21v4h-.09A1.7 1.7 0 0 0 19.4 15Z"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M16 9V3H8v6l-3 5h14l-3-5ZM12 14v7"/></svg>',
    task: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m7.5 12 3 3 6-7"/></svg>',
    list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>'
  };

  /* ---------------- Markdown ---------------- */

  function renderInline(value) {
    let out = esc(value);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    out = out.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    return out;
  }

  function renderMarkdown(body) {
    return String(body || '')
      .split('\n')
      .map((line, index) => {
        const task = line.match(/^\s*(☐|☑)\s?(.*)$/) || line.match(/^\s*-\s*\[([ xX])\]\s?(.*)$/);
        if (task) {
          const checked = task[1] === '☑' || /x/i.test(task[1]);
          return `<div class="preview-task${checked ? ' is-done' : ''}"><button class="preview-check${
            checked ? ' is-checked' : ''
          }" data-task-line="${index}" aria-label="${checked ? '标记为未完成' : '标记为完成'}"></button><span class="preview-task-copy">${renderInline(
            task[2] || ''
          )}</span></div>`;
        }
        const heading = line.match(/^(#{1,3})\s+(.*)$/);
        if (heading) return `<h${heading[1].length}>${renderInline(heading[2])}</h${heading[1].length}>`;
        const list = line.match(/^\s*[-*+]\s+(.*)$/);
        if (list)
          return `<div class="preview-list-item"><span class="preview-list-dot"></span><span>${renderInline(list[1])}</span></div>`;
        const quote = line.match(/^>\s?(.*)$/);
        if (quote) return `<blockquote>${renderInline(quote[1])}</blockquote>`;
        return `<div class="preview-paragraph">${renderInline(line)}</div>`;
      })
      .join('');
  }

  /* ---------------- 便签栏 ---------------- */

  function createDock(scene, noteCount, options = {}) {
    const mountDelay = options.mountDelay ?? 0.2;

    const rail = document.createElement('aside');
    rail.className = 'dock-rail';
    rail.setAttribute('aria-label', '便签栏');
    rail.innerHTML = `
      <div class="rail-controls rail-controls-top"><button class="adaptive-control" data-control="collapse" type="button" aria-label="收起便签栏">${ICON.collapse}</button></div>
      <div class="note-list-shell"><div class="note-list"></div></div>
      <div class="rail-controls rail-controls-bottom">
        <span class="separator" role="separator"></span>
        <button class="adaptive-control" data-control="add" type="button" aria-label="新建便签" title="新建便签">${ICON.plus}</button>

      </div>`;

    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'dock-launcher';
    launcher.setAttribute('aria-label', '展开便签栏');
    launcher.innerHTML = '<img src="assets/noty-logo.png" alt="" width="40" height="40" draggable="false">';
    launcher.hidden = true;

    const panel = document.createElement('article');
    panel.className = 'note-panel';
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = `
      <div class="panel-toolbar">
        <h3 class="panel-title"></h3>
        <button class="panel-close panel-pin" type="button" aria-label="钉住便签" title="钉住便签">${ICON.pin}</button>
        <button class="panel-close panel-edit" type="button" aria-label="编辑便签" title="编辑便签">${ICON.edit}</button>
      </div>
      <div class="panel-preview"><div class="panel-body"></div></div>
      <div class="panel-editor" hidden>
        <input class="panel-editor-title" aria-label="便签标题" placeholder="标题" maxlength="28">
        <textarea class="panel-editor-body" aria-label="便签内容" placeholder="写点什么…"></textarea>
      </div>`;
    panel.inert = true;

    const pinnedLayer = document.createElement('div');
    pinnedLayer.className = 'pinned-layer';
    pinnedLayer.setAttribute('role', 'group');
    pinnedLayer.setAttribute('aria-label', '已钉住的便签（网页演示）');
    const pinned = new Map();

    const backdrop = document.createElement('div');
    backdrop.className = 'create-backdrop';
    backdrop.innerHTML = `
      <section class="create-dialog" role="dialog" aria-modal="true" aria-label="新建便签">
        <header class="create-bar">
          <div class="create-label"><b>新便签</b><span class="autosave-status" data-state="idle">刷新后不保留</span></div>
          <div class="color-palette"></div>
          <button class="panel-close" type="button" aria-label="关闭">${ICON.close}</button>
        </header>
        <input class="create-title" maxlength="28" placeholder="标题" aria-label="便签标题" />
        <textarea class="create-body" placeholder="写点什么…" aria-label="便签内容"></textarea>
        <footer class="markdown-bar">
          <div class="format-tools">
            <button class="format-btn" type="button" data-format="task" title="勾选事项">${ICON.task}</button>
            <button class="format-btn" type="button" data-format="heading" title="标题">H</button>
            <button class="format-btn" type="button" data-format="list" title="列表">${ICON.list}</button>
          </div>
        </footer>
      </section>`;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    scene.append(rail, launcher, pinnedLayer, panel, backdrop, toast);

    const noteList = rail.querySelector('.note-list');
    const railControls = [...rail.querySelectorAll('.rail-controls')];
    const addButton = rail.querySelector('[data-control="add"]');

    const palette = backdrop.querySelector('.color-palette');
    const titleInput = backdrop.querySelector('.create-title');
    const bodyInput = backdrop.querySelector('.create-body');
    const autosave = backdrop.querySelector('.autosave-status');

    SWATCHES.forEach((color, index) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = `color-swatch${index === 0 ? ' is-selected' : ''}`;
      swatch.dataset.color = color;
      swatch.style.setProperty('--swatch', color);
      swatch.setAttribute('aria-label', `便签颜色 ${color}`);
      palette.appendChild(swatch);
    });

    const items = [];
    const quickSetters = new Map();
    const hoverTimers = new Map();
    let side = 'right';
    let activeNote = null;
    let actionNote = null;
    let peekNote = null;
    let controlsVisible = false;
    let panelOpen = false;
    let createOpen = false;
    let selectedColor = SWATCHES[0];
    let controlsTl = null;
    let panelTl = null;
    let controlsHideTimer = null;
    let autoTimer = null;
    let introPlayed = false;
    let userEngaged = false;
    let toastTimer = null;
    let autosaveTimer = null;
    let mounted = false;
    let sortable = null;
    let sorting = false;
    let dragEndedAt = 0;
    let reorderToggle = false;

    const inward = () => (side === 'left' ? 1 : -1);
    const peek = () => (Number.parseFloat(getComputedStyle(scene).getPropertyValue('--rail')) || 104) / 104;
    const tabOf = (note) => items.find((tab) => tab._note === note);

    /* 列表高度：与 dockLayout() 同一套算法 */
    const step = 126 + 2 - 16;
    scene.style.setProperty('--list-target', `${28 + 126 + (Math.max(1, noteCount) - 1) * step}px`);

    function setupQuickSetters() {
      quickSetters.clear();
      const tabs = [...noteList.querySelectorAll('.note-tab')];
      if (gsap) {
        const duration = reduceMotion ? 0 : 0.34;
        tabs.forEach((item) => {
          quickSetters.set(item, {
            x: gsap.quickTo(item, 'x', { duration, ease: 'power3.out' }),
            scaleX: gsap.quickTo(item, 'scaleX', { duration, ease: 'power3.out' }),
            scaleY: gsap.quickTo(item, 'scaleY', { duration, ease: 'power3.out' })
          });
        });
        return;
      }
      tabs.forEach((item) => {
        const s = { x: 0, sx: 1, sy: 1 };
        const apply = () => {
          item.style.transform = `translateX(${s.x}px) scale(${s.sx}, ${s.sy})`;
        };
        quickSetters.set(item, {
          x: (v) => { s.x = v; apply(); },
          scaleX: (v) => { s.sx = v; apply(); },
          scaleY: (v) => { s.sy = v; apply(); }
        });
      });
    }

    function displayTitle(title) {
      const chars = Array.from(title);
      return chars.length > 5 ? `${chars.slice(0, 5).join('')}…` : title;
    }

    function addNote(note, atTop = false) {
      const item = document.createElement('div');
      item.className = 'note-tab';
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      item.setAttribute('aria-label', `打开${note.title}`);
      item.innerHTML = `
        <span class="paper" style="--paper:${note.color}">
          <span class="title">${esc(displayTitle(note.title))}</span>
          <span class="quick-actions">
            <button type="button" data-action="archive" title="归档" aria-label="归档">${ICON.archive}</button>
            <button type="button" data-action="delete" title="删除" aria-label="删除">${ICON.trash}</button>
          </span>
        </span>`;
      item._note = note;
      if (atTop) noteList.prepend(item);
      else noteList.appendChild(item);
      items.splice(atTop ? 0 : items.length, 0, item);

      item.addEventListener('pointerenter', () => beginHover(note));
      item.addEventListener('pointerleave', () => endHover(note));
      item.addEventListener('click', (event) => {
        if (event.target.closest('.quick-actions')) return;
        // 排序刚结束时的 click 不当作打开，和项目里 160ms 的判定一致
        if (sorting || Date.now() - dragEndedAt < 160) return;
        stopAuto();
        openNote(note);
      });
      item.addEventListener('keydown', (event) => {
        if (event.target !== item || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        openNote(note);
      });
      item.querySelectorAll('.quick-actions button').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          showToast(button.dataset.action === 'archive' ? '网页仅预览归档入口' : '网页仅预览删除入口');
        });
      });
      setupQuickSetters();
      return item;
    }

    /* --- 距离驱动放大（对齐 onRailMove） --- */

    rail.addEventListener('pointermove', (event) => {
      if (sorting) return;
      showControls();
      const direction = inward();
      const k = peek();
      const hovered = event.target.closest('.note-tab');
      let nearest = null;
      let nearestDistance = Number.POSITIVE_INFINITY;

      items.forEach((item) => {
        const rect = item.getBoundingClientRect();
        const distance = Math.abs(event.clientY - (rect.top + rect.height / 2));
        const influence = clamp(0, 1, 1 - distance / (132 * k));
        const scale = 1 + influence * 0.14;
        let x = mapRange(0, 1, 0, 24 * k * direction, influence);
        if (item._note === activeNote) x += 20 * k * direction;
        if (pinned.has(item._note)) x += 24 * k * direction;
        if (item === hovered) {
          x = mapRange(0, 1, 0, 4 * k * direction, influence);
          x += (actionNote === item._note ? 42 : 20) * k * direction;
        }
        const setter = quickSetters.get(item);
        if (setter) {
          setter.scaleX(scale);
          setter.scaleY(scale);
          setter.x(x);
        }
        if (distance < nearestDistance) {
          nearest = item;
          nearestDistance = distance;
        }
      });
      items.forEach((item) =>
        item.classList.toggle('nearest', item === nearest && nearestDistance < 58 * k)
      );
    });

    rail.addEventListener('pointerleave', () => {
      resetRail();
      window.clearTimeout(controlsHideTimer);
      controlsHideTimer = window.setTimeout(() => hideControls(), 1200);
    });
    noteList.addEventListener('pointerenter', showControls);

    function resetRail() {
      actionNote = null;
      peekNote = null;
      items.forEach((item) => {
        item.classList.remove('nearest', 'actions');
        const setter = quickSetters.get(item);
        if (!setter) return;
        const fixed = pinned.has(item._note);
        setter.scaleX(fixed ? 1.08 : 1);
        setter.scaleY(fixed ? 1.08 : 1);
        setter.x((fixed ? 24 : item._note === activeNote ? 20 : 0) * peek() * inward());
      });
    }

    function beginHover(note) {
      window.clearTimeout(hoverTimers.get(note.title));
      stopAuto();
      markEngaged();
      peekNote = note;
      const item = tabOf(note);
      if (item) quickSetters.get(item)?.x(20 * peek() * inward());
      hoverTimers.set(
        note.title,
        window.setTimeout(() => {
          if (peekNote !== note) return;
          actionNote = note;
          const current = tabOf(note);
          if (current) {
            current.classList.add('actions');
            quickSetters.get(current)?.x(42 * peek() * inward());
          }
        }, 1000)
      );
    }

    function endHover(note) {
      window.clearTimeout(hoverTimers.get(note.title));
      if (peekNote === note) peekNote = null;
      if (actionNote === note) actionNote = null;
      const item = tabOf(note);
      if (item) {
        item.classList.remove('actions');
        quickSetters.get(item)?.x((pinned.has(note) ? 24 : note === activeNote ? 20 : 0) * peek() * inward());
      }
    }

    /* --- 控制按钮入场（对齐 buildControlsTimeline） --- */

    function buildControlsTimeline() {
      const actions = [...rail.querySelectorAll('.rail-controls button')];
      controlsTl?.kill();
      gsap.killTweensOf([...railControls, ...actions]);
      const duration = reduceMotion ? 0 : 0.42;
      controlsTl = gsap
        .timeline({ paused: true, defaults: { overwrite: 'auto' } })
        .fromTo(railControls, { autoAlpha: 0, x: 18 * -inward() }, { autoAlpha: 1, x: 0, duration: duration * 0.55, ease: 'power2.out' }, 0)
        .fromTo(
          actions,
          { autoAlpha: 0, y: -30, scale: 0.76 },
          { autoAlpha: 1, y: 0, scale: 1, duration, stagger: reduceMotion ? 0 : 0.12, ease: 'back.out(1.9)' },
          reduceMotion ? 0 : 0.08
        );
    }

    function showControls() {
      window.clearTimeout(controlsHideTimer);
      if (controlsVisible) return;
      controlsVisible = true;
      rail.classList.add('controls-visible');
      if (!gsap) return;
      if (!controlsTl) buildControlsTimeline();
      controlsTl.play();
    }

    function hideControls() {
      window.clearTimeout(controlsHideTimer);
      controlsVisible = false;
      rail.classList.remove('controls-visible');
      if (!gsap) return;
      controlsTl?.reverse();
    }

    /* --- 卡片入场 / 退场（对齐 playPanelEntrance / playPanelExit） --- */

    function playPanelEntrance() {
      if (!gsap) {
        panel.style.opacity = '1';
        panel.style.visibility = 'visible';
        panel.getAnimations().forEach((animation) => animation.cancel());
        if (!reduceMotion) {
          panel.animate([
            { opacity: 0, transform: `translateX(${-inward() * 90}px) rotate(${-inward() * 5}deg)` },
            { opacity: 1, transform: 'none' }
          ], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' });
        }
        return;
      }
      panelTl?.kill();
      gsap.killTweensOf(panel);
      if (reduceMotion) {
        gsap.set(panel, { clearProps: 'transform', autoAlpha: 1 });
        return;
      }
      const direction = inward();
      gsap.set(panel, {
        x: -(panel.offsetWidth + 128) * direction,
        rotation: -9 * direction,
        autoAlpha: 0,
        transformOrigin: side === 'left' ? 'left 42%' : 'right 42%'
      });
      panelTl = gsap
        .timeline({ defaults: { overwrite: 'auto' } })
        .set(panel, { autoAlpha: 1 })
        .to(panel, { x: 12 * direction, rotation: 2.2 * direction, duration: 0.56, ease: 'power3.out' })
        .to(panel, { x: 0, rotation: 0, duration: 0.3, ease: 'back.out(1.7)' });
    }

    function playPanelExit(immediate) {
      panelTl?.kill();
      gsap?.killTweensOf(panel);
      if (!gsap || reduceMotion || immediate) {
        panel.getAnimations().forEach((animation) => animation.cancel());
        panel.style.opacity = '0';
        panel.style.visibility = 'hidden';
        return;
      }
      gsap.to(panel, {
        autoAlpha: 0,
        x: 42 * -inward(),
        rotation: 2.5 * -inward(),
        duration: 0.2,
        ease: 'power2.in'
      });
    }

    function updatePanelState() {
      scene.classList.toggle('has-open-note', panelOpen || pinned.size > 0);
    }

    function fillPanel(card, note) {
      card.querySelector('.panel-title').textContent = note.title;
      card.querySelector('.panel-body').innerHTML = renderMarkdown(note.body);
      card.style.setProperty('--panel-paper', note.color);
    }

    function setEditing(card, note, editing, focus = false) {
      const editor = card.querySelector('.panel-editor');
      const preview = card.querySelector('.panel-preview');
      const edit = card.querySelector('.panel-edit');
      const title = editor.querySelector('input');
      const body = editor.querySelector('textarea');
      if (editing) {
        title.value = note.title;
        body.value = note.body;
      } else if (!editor.hidden) {
        note.title = title.value.trim() || note.title;
        note.body = body.value;
        const tab = tabOf(note);
        tab?.setAttribute('aria-label', `打开${note.title}`);
        if (tab) tab.querySelector('.title').textContent = displayTitle(note.title);
        fillPanel(card, note);
      }
      card.classList.toggle('is-editing', editing);
      editor.hidden = !editing;
      preview.hidden = editing;
      edit.innerHTML = editing ? ICON.done : ICON.edit;
      edit.setAttribute('aria-label', editing ? '完成编辑' : '编辑便签');
      edit.title = edit.getAttribute('aria-label');
      if (focus && editing) title.focus({ preventScroll: true });
    }

    function openNote(note, { automatic = false } = {}) {
      if (createOpen) return;
      if (!automatic) markEngaged();
      if (panelOpen && activeNote === note) {
        setEditing(panel, note, !panel.classList.contains('is-editing'), true);
        return;
      }
      const pinnedCard = pinned.get(note);
      if (pinnedCard) {
        closePanel();
        if (pinnedLayer.lastElementChild === pinnedCard && pinnedCard.contains(document.activeElement)) {
          setEditing(pinnedCard, note, !pinnedCard.classList.contains('is-editing'), true);
        } else {
          pinnedLayer.append(pinnedCard);
          pinnedCard.querySelector('.panel-pin').focus({ preventScroll: true });
        }
        return;
      }
      if (activeNote) setEditing(panel, activeNote, false);
      activeNote = note;
      items.forEach((item) => {
        const isActive = item._note === note;
        item.classList.toggle('active', isActive);
        quickSetters.get(item)?.x(isActive ? 20 * peek() * inward() : 0);
      });
      fillPanel(panel, note);
      panel.inert = false;
      panel.setAttribute('aria-hidden', 'false');
      panelOpen = true;
      updatePanelState();
      playPanelEntrance();
    }

    function closePanel(immediate = false) {
      if (!panelOpen) return;
      panelOpen = false;
      if (panel.contains(document.activeElement)) tabOf(activeNote)?.focus({ preventScroll: true });
      setEditing(panel, activeNote, false);
      panel.inert = true;
      panel.setAttribute('aria-hidden', 'true');
      activeNote = null;
      items.forEach((item) => item.classList.remove('active'));
      resetRail();
      updatePanelState();
      playPanelExit(immediate);
    }

    function toggleTask(checkbox, note) {
      if (!checkbox || !note) return;
      const index = Number(checkbox.dataset.taskLine);
      const lines = note.body.split('\n');
      const checked = checkbox.classList.toggle('is-checked');
      lines[index] = lines[index].replace(/^(\s*)(☐|☑|(-\s*)\[[ xX]\])/, (_, space, marker, dash) =>
        space + (dash ? `${dash}[${checked ? 'x' : ' '}]` : checked ? '☑' : '☐'));
      note.body = lines.join('\n');
      checkbox.closest('.preview-task').classList.toggle('is-done', checked);
      checkbox.setAttribute('aria-label', checked ? '标记为未完成' : '标记为完成');
    }

    function unpinNote(note) {
      const card = pinned.get(note);
      if (!card) return;
      if (card.contains(document.activeElement)) tabOf(note)?.focus({ preventScroll: true });
      setEditing(card, note, false);
      pinned.delete(note);
      tabOf(note)?.classList.remove('is-pinned');
      resetRail();
      updatePanelState();
      card.inert = true;
      if (reduceMotion) card.remove();
      else card.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-inward() * 42}px) rotate(${-inward() * 2.5}deg)` }],
        { duration: 220, easing: 'ease-in', fill: 'forwards' }).onfinish = () => card.remove();
    }

    function placeCard(card, x, y) {
      card.style.left = `${clamp(0, Math.max(0, scene.clientWidth - card.offsetWidth), x)}px`;
      card.style.top = `${clamp(0, Math.max(0, scene.clientHeight - card.offsetHeight), y)}px`;
    }

    function bindPinnedDrag(card) {
      const handle = card.querySelector('.panel-toolbar');
      let start;
      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || event.target.closest('button')) return;
        pinnedLayer.append(card);
        start = { id: event.pointerId, x: event.clientX - card.offsetLeft, y: event.clientY - card.offsetTop };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', (event) => {
        if (start?.id === event.pointerId) placeCard(card, event.clientX - start.x, event.clientY - start.y);
      });
      handle.addEventListener('lostpointercapture', () => { start = null; });
    }

    function pinNote(note, focus = false) {
      if (!note || pinned.has(note)) return;
      const wasOpen = activeNote === note && panelOpen;
      const editing = wasOpen && panel.classList.contains('is-editing');
      const x = panel.offsetLeft;
      const y = panel.offsetTop - panel.offsetHeight / 2;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      if (editing) setEditing(panel, note, false);
      const card = panel.cloneNode(true);
      card.className = 'note-panel pinned-note';
      card.removeAttribute('style');
      card.style.width = `min(${width}px, var(--paper-width))`;
      card.style.height = `min(${height}px, 90%)`;
      card.removeAttribute('aria-hidden');
      card.inert = false;
      fillPanel(card, note);
      const pin = card.querySelector('.panel-pin');
      pin.setAttribute('aria-label', `取消钉住：${note.title}`);
      pin.title = '取消钉住';
      pin.setAttribute('aria-pressed', 'true');
      pin.addEventListener('click', () => unpinNote(note));
      card.querySelector('.panel-edit').addEventListener('click', () => setEditing(card, note, !card.classList.contains('is-editing'), true));
      card.querySelector('.panel-body').addEventListener('click', (event) => toggleTask(event.target.closest('[data-task-line]'), note));
      pinnedLayer.append(card);
      placeCard(card, x, y);
      for (let step = 0; step < 12; step++) {
        const left = card.offsetLeft;
        const top = card.offsetTop;
        if (![...pinned.values()].some((other) => Math.abs(other.offsetLeft - left) < 16 && Math.abs(other.offsetTop - top) < 16)) break;
        placeCard(card, left + 24 * inward(), top + 24);
        if (card.offsetLeft === left && card.offsetTop === top) break;
      }
      pinned.set(note, card);
      tabOf(note)?.classList.add('is-pinned');
      if (wasOpen) closePanel(true);
      resetRail();
      setEditing(card, note, editing);
      bindPinnedDrag(card);
      updatePanelState();
      if (focus) pin.focus({ preventScroll: true });
    }

    panel.querySelector('.panel-edit').addEventListener('click', () => {
      if (activeNote) setEditing(panel, activeNote, !panel.classList.contains('is-editing'), true);
    });
    panel.querySelector('.panel-pin').addEventListener('click', () => pinNote(activeNote, true));
    panel.querySelector('.panel-body').addEventListener('click', (event) => toggleTask(event.target.closest('[data-task-line]'), activeNote));
    scene.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('.note-panel, .dock-rail, .create-backdrop')) closePanel();
    });

    /* --- 新建便签 --- */

    function setAutosave(state) {
      const labels = { idle: '刷新后不保留', saving: '记录中…', saved: '已记下' };
      autosave.dataset.state = state;
      autosave.textContent = labels[state];
    }

    function scheduleAutosave() {
      setAutosave('saving');
      window.clearTimeout(autosaveTimer);
      autosaveTimer = window.setTimeout(() => setAutosave('saved'), 700);
    }

    function openCreate() {
      stopAuto();
      markEngaged();
      closePanel();
      createOpen = true;
      titleInput.value = '';
      bodyInput.value = '';
      selectedColor = SWATCHES[Math.floor(Math.random() * SWATCHES.length)];
      palette.querySelectorAll('.color-swatch').forEach((s) => s.classList.toggle('is-selected', s.dataset.color === selectedColor));
      backdrop.querySelector('.create-dialog').style.setProperty('--create-paper', selectedColor);
      setAutosave('idle');
      backdrop.classList.add('is-open');
      addButton.classList.add('selected');
      if (gsap && !reduceMotion) {
        gsap.fromTo(
          backdrop.querySelector('.create-dialog'),
          { x: 34 * -inward(), autoAlpha: 0, scale: 0.9 },
          { x: 0, autoAlpha: 1, scale: 1, duration: 0.46, ease: 'back.out(1.22)' }
        );
      }
      window.setTimeout(() => titleInput.focus(), 180);
    }

    function closeCreate() {
      if (!createOpen) return;
      createOpen = false;
      window.clearTimeout(autosaveTimer);
      backdrop.classList.remove('is-open');
      addButton.classList.remove('selected');
    }

    function saveDraft() {
      const body = bodyInput.value.trim();
      const title = titleInput.value.trim() || body.split('\n').find((l) => l.trim()) || '未命名便签';
      if (!titleInput.value.trim() && !body) {
        closeCreate();
        return;
      }
      const note = { title: title.slice(0, 28), body, color: selectedColor };
      addNote(note, true);
      closeCreate();
      openNote(note);
      showToast(`“${note.title}”已保存`);
    }

    palette.addEventListener('click', (event) => {
      const swatch = event.target.closest('.color-swatch');
      if (!swatch) return;
      selectedColor = swatch.dataset.color;
      palette.querySelectorAll('.color-swatch').forEach((s) => s.classList.toggle('is-selected', s === swatch));
      backdrop.querySelector('.create-dialog').style.setProperty('--create-paper', selectedColor);
    });

    titleInput.addEventListener('input', scheduleAutosave);
    bodyInput.addEventListener('input', scheduleAutosave);
    backdrop.querySelector('.panel-close').addEventListener('click', saveDraft);
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) saveDraft();
    });
    backdrop.querySelectorAll('[data-format]').forEach((button) => {
      button.addEventListener('click', () => {
        const prefix = button.dataset.format === 'task' ? '- [ ] ' : button.dataset.format === 'heading' ? '## ' : '- ';
        const start = bodyInput.selectionStart;
        const value = bodyInput.value;
        const needsBreak = start > 0 && value[start - 1] !== '\n';
        const insert = `${needsBreak ? '\n' : ''}${prefix}`;
        bodyInput.value = value.slice(0, start) + insert + value.slice(bodyInput.selectionEnd);
        bodyInput.focus();
        bodyInput.selectionStart = bodyInput.selectionEnd = start + insert.length;
        scheduleAutosave();
      });
    });

    /* --- 控制按钮 --- */

    addButton.addEventListener('click', openCreate);

    let collapsed = false;
    let dualScreen = false;
    let screen = 1;
    let edge = 'right';
    let screenY;
    let drag;
    let skipLauncherClick = false;
    const monitors = [...scene.querySelectorAll('.screen-guide span')];
    const collapseControl = rail.querySelector('[data-control="collapse"]');
    collapseControl.addEventListener('click', () => {
      markEngaged();
      setCollapsed(true);
    });

    function applyScreen() {
      const bounds = scene.getBoundingClientRect();
      const rect = monitors[screen].getBoundingClientRect();
      const left = rect.left - bounds.left - scene.clientLeft;
      const right = rect.right - bounds.left - scene.clientLeft;
      const top = rect.top - bounds.top - scene.clientTop;
      const bottom = rect.bottom - bounds.top - scene.clientTop;
      scene.style.setProperty('--monitor-left', `${left}px`);
      scene.style.setProperty('--monitor-right', `${scene.clientWidth - right}px`);
      scene.style.setProperty('--monitor-center', `${(top + bottom) / 2}px`);
      scene.style.setProperty('--launcher-x', `${edge === 'left' ? left : right - launcher.offsetWidth}px`);
      scene.style.setProperty('--launcher-y', `${clamp(top, bottom - launcher.offsetHeight, screenY ?? (top + bottom - launcher.offsetHeight) / 2)}px`);
      scene.dataset.screen = String(screen);
      side = edge;
      scene.classList.toggle('dock-left', side === 'left');
      resetRail();
    }

    new ResizeObserver(() => {
      if (dualScreen && !drag) applyScreen();
      pinned.forEach((card) => placeCard(card, card.offsetLeft, card.offsetTop));
    }).observe(scene);

    function setCollapsed(next) {
      if (collapsed === next) return;
      if (next && !dualScreen) {
        launcher.style.top = `${collapseControl.offsetTop + rail.offsetTop - rail.offsetHeight / 2 + collapseControl.offsetHeight / 2}px`;
      }
      collapsed = next;
      if (next) closePanel();
      if (next && (rail.contains(document.activeElement) || pinnedLayer.contains(document.activeElement))) {
        launcher.hidden = false;
        launcher.focus({ preventScroll: true });
      }
      rail.inert = next;
      pinnedLayer.inert = next;
      scene.classList.toggle('is-collapsed', next);
      launcher.getAnimations().forEach((animation) => animation.cancel());
      launcher.inert = !next;
      launcher.hidden = !next && reduceMotion;
      options.onCollapse?.(next);
      if (reduceMotion) return;
      if (next) {
        launcher.animate([{ opacity: 0, scale: '.72' }, { opacity: 1, scale: '1' }], {
          delay: dualScreen ? 0 : 200, duration: 320, easing: 'cubic-bezier(.22,1.5,.36,1)', fill: 'backwards'
        });
      } else {
        launcher.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.78' }],
          { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = () => { launcher.hidden = true; };
      }
    }

    function snapLauncher(from) {
      const area = (rect) => Math.max(0, Math.min(from.right, rect.right) - Math.max(from.left, rect.left)) *
        Math.max(0, Math.min(from.bottom, rect.bottom) - Math.max(from.top, rect.top));
      const cx = (from.left + from.right) / 2;
      const cy = (from.top + from.bottom) / 2;
      const distance = (rect) => Math.hypot(cx - clamp(rect.left, rect.right, cx), cy - clamp(rect.top, rect.bottom, cy));
      const rects = monitors.map((monitor) => monitor.getBoundingClientRect());
      const scores = rects.map((rect) => area(rect) || -distance(rect));
      if (scores[0] !== scores[1]) screen = scores[0] > scores[1] ? 0 : 1;
      edge = cx <= (rects[screen].left + rects[screen].right) / 2 ? 'left' : 'right';
      screenY = from.top - scene.getBoundingClientRect().top - scene.clientTop;
      launcher.style.removeProperty('--drag-x');
      launcher.style.removeProperty('--drag-y');
      applyScreen();
      if (!reduceMotion) {
        const to = launcher.getBoundingClientRect();
        launcher.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], {
          duration: 250, easing: 'cubic-bezier(.22,1,.36,1)'
        });
      }
    }

    function leaveDualScreen() {
      if (!dualScreen) return;
      dualScreen = false;
      drag = null;
      launcher.getAnimations().forEach((animation) => animation.cancel());
      launcher.style.removeProperty('--drag-x');
      launcher.style.removeProperty('--drag-y');
      launcher.classList.remove('is-dragging');
      scene.classList.remove('is-dual-screen');
      launcher.setAttribute('aria-label', '展开便签栏');
      delete scene.dataset.screen;
    }

    launcher.addEventListener('pointerdown', (event) => {
      skipLauncherClick = false;
      if (!dualScreen || event.button !== 0 || !event.isPrimary) return;
      const { left, top } = launcher.getBoundingClientRect();
      launcher.getAnimations().forEach((animation) => animation.cancel());
      const bounds = scene.getBoundingClientRect();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        left: left - bounds.left - scene.clientLeft, top: top - bounds.top - scene.clientTop, moved: false };
      launcher.setPointerCapture(event.pointerId);
    });
    launcher.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
      drag.moved = true;
      launcher.classList.add('is-dragging');
      launcher.style.setProperty('--drag-x', `${clamp(0, scene.clientWidth - launcher.offsetWidth, drag.left + dx)}px`);
      launcher.style.setProperty('--drag-y', `${clamp(0, scene.clientHeight - launcher.offsetHeight, drag.top + dy)}px`);
    });
    function finishDrag(event) {
      if (drag?.id !== event.pointerId) return;
      const moved = drag.moved;
      drag = null;
      launcher.classList.remove('is-dragging');
      skipLauncherClick = moved;
      if (moved && event.type === 'pointerup') snapLauncher(launcher.getBoundingClientRect());
      else if (moved) {
        launcher.style.removeProperty('--drag-x');
        launcher.style.removeProperty('--drag-y');
      }
    }
    launcher.addEventListener('pointerup', finishDrag);
    launcher.addEventListener('pointercancel', finishDrag);
    launcher.addEventListener('lostpointercapture', finishDrag);
    launcher.addEventListener('click', (event) => {
      if (skipLauncherClick && event.detail) return;
      setCollapsed(false);
      items[0]?.focus({ preventScroll: true });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (createOpen) saveDraft();
      else if (panelOpen) closePanel();
    });

    /* --- Toast --- */

    function showToast(message) {
      toast.textContent = message;
      toast.classList.add('is-open');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('is-open'), 1800);
    }

    /* --- 自动演示 --- */

    function magnify(index) {
      const target = items[clamp(0, items.length - 1, index)];
      if (!target) return;
      const direction = inward();
      const k = peek();
      items.forEach((item, i) => {
        const distance = Math.abs(i - items.indexOf(target));
        const influence = clamp(0, 1, 1 - distance / 1.6);
        const setter = quickSetters.get(item);
        if (setter) {
          setter.scaleX(1 + influence * 0.14);
          setter.scaleY(1 + influence * 0.14);
          setter.x(item === target ? 20 * k * direction : 22 * k * direction * influence * 0.9);
        }
        item.classList.toggle('nearest', item === target);
      });
      showControls();
    }

    function exampleNote(index) {
      return items.find((item) => item._note.example === index)?._note;
    }

    function startAuto() {
      if (introPlayed || userEngaged || autoTimer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      autoTimer = window.setTimeout(() => {
        autoTimer = null;
        if (userEngaged || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const note = exampleNote(1);
        if (!note) return;
        introPlayed = true;
        magnify(items.indexOf(tabOf(note)));
        openNote(note, { automatic: true });
      }, 1100);
    }

    function stopAuto() {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }

    function markEngaged() {
      userEngaged = true;
      stopAuto();
    }

    scene.addEventListener('pointerdown', markEngaged);
    scene.addEventListener('focusin', markEngaged);

    scene.addEventListener('pointerleave', () => {
      if (!userEngaged) return;
      resetRail();
    });

    /* --- 拖拽排序（对齐 createNoteSortable 的参数） --- */

    function syncItemsFromDom() {
      items.length = 0;
      noteList.querySelectorAll('.note-tab').forEach((tab) => items.push(tab));
    }

    function setupSortable() {
      const Sortable = window.Sortable;
      if (!Sortable || sortable || items.length < 2) return;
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
        filter: "button,a,input,textarea,select,[contenteditable='true']",
        preventOnFilter: false,
        ghostClass: 'note-sort-ghost',
        chosenClass: 'note-sort-chosen',
        dragClass: 'note-sort-drag',
        onStart() {
          sorting = true;
          actionNote = null;
          peekNote = null;
          stopAuto();
          hoverTimers.forEach((timer) => window.clearTimeout(timer));
          const tabs = [...noteList.querySelectorAll('.note-tab')];
          if (gsap) {
            gsap.killTweensOf(tabs);
            gsap.set(tabs, { clearProps: 'transform' });
          } else {
            tabs.forEach((tab) => (tab.style.transform = ''));
          }
          quickSetters.clear();
          noteList.classList.add('sorting');
        },
        onEnd(event) {
          sorting = false;
          noteList.classList.remove('sorting');
          dragEndedAt = Date.now();
          syncItemsFromDom();
          setupQuickSetters();
          resetRail();
          if (event.oldIndex === undefined || event.newIndex === undefined) return;
          if (event.oldIndex !== event.newIndex) showToast('便签顺序已保存');
        },
        onCancel() {
          sorting = false;
          noteList.classList.remove('sorting');
          setupQuickSetters();
        }
      });
    }

    /** 步骤 04 的演示：用 FLIP 把一张便签移到新位置 */
    function reorderDemo() {
      if (items.length < 3) return;
      const from = reorderToggle ? 2 : 0;
      const to = reorderToggle ? 0 : 2;
      reorderToggle = !reorderToggle;

      const before = new Map();
      [...noteList.querySelectorAll('.note-tab')].forEach((tab) => before.set(tab, tab.getBoundingClientRect().top));

      const tabs = [...noteList.querySelectorAll('.note-tab')];
      const moved = tabs[from];
      const anchor = tabs[to];
      noteList.insertBefore(moved, from < to ? anchor.nextSibling : anchor);

      syncItemsFromDom();
      setupQuickSetters();
      moved.classList.add('note-sort-chosen');

      if (!reduceMotion) {
        items.forEach((tab) => {
          tab.getAnimations().filter((animation) => animation.id === 'note-reorder').forEach((animation) => animation.cancel());
          const delta = (before.get(tab) ?? 0) - tab.getBoundingClientRect().top;
          if (Math.abs(delta) < 1) return;
          tab.animate([{ translate: `0 ${delta}px` }, { translate: 'none' }], {
            id: 'note-reorder', duration: 230, easing: 'cubic-bezier(.22,1,.36,1)'
          });
        });
      }
      window.setTimeout(() => moved.classList.remove('note-sort-chosen'), 500);
    }

    /* --- 挂载动画（对齐 DockView 的 gsap.context / matchMedia） --- */

    function mount() {
      if (mounted) return;
      mounted = true;
      if (!gsap || reduceMotion) {
        showControls();
        return;
      }
      gsap
        .timeline()
        .fromTo(rail, { x: 80 }, { x: 0, duration: 0.8, delay: mountDelay, ease: 'back.out(1.2)' })
        .from(noteList.querySelectorAll('.note-tab'), { x: 24, autoAlpha: 0, duration: 0.45, stagger: 0.045, ease: 'power3.out' }, `-=0.42`)
        .from(rail.querySelectorAll('.rail-controls button'), { autoAlpha: 0, scale: 0.6, duration: 0.4, stagger: 0.1, ease: 'back.out(1.7)' }, '-=0.3')
        .add(() => showControls());
    }

    NOTES.slice(0, noteCount).forEach((note, example) => addNote({ ...note, example }));
    setupSortable();

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              mount();
              startAuto();
            } else {
              stopAuto();
              resetRail();
            }
          });
        },
        { threshold: 0.3 }
      );
      io.observe(scene);
    } else {
      mount();
      startAuto();
    }

    return {
      run(action) {
        markEngaged();
        resetRail();
        if (createOpen) saveDraft();
        if (action === 'screens') {
          if (dualScreen) {
            leaveDualScreen();
          } else {
            dualScreen = true;
            screen = side === 'left' ? 0 : 1;
            edge = side;
            screenY = undefined;
            scene.classList.add('is-dual-screen');
            applyScreen();
            setCollapsed(true);
            applyScreen();
          }
          return;
        }
        if (action === 'collapse') {
          setCollapsed(!collapsed);
          return;
        }
        setCollapsed(false);
        if (action === 'reorder' || action === 'pin') {
          closePanel();
          if (action === 'reorder') reorderDemo();
          else [1, 2].forEach((index) => pinNote(exampleNote(index)));
          return;
        }
        const note = [1, 0, 2].map(exampleNote).find((note) => note && !pinned.has(note)) || exampleNote(1);
        if (note) openNote(note);
      }
    };
  }

  const scene = document.querySelector('[data-dock-mount]');
  const controls = document.querySelector('[data-steps]');
  if (scene && controls) {
    const collapseButton = controls.querySelector('[data-demo="collapse"]');
    const demo = createDock(scene, NOTES.length, {
      onCollapse: (collapsed) => collapseButton.setAttribute('aria-pressed', String(collapsed))
    });
    controls.hidden = false;
    controls.addEventListener('click', (event) => {
      const button = event.target.closest('[data-demo]');
      if (button) demo.run(button.dataset.demo);
    });
    document.querySelector('a[href="#interactions"]').addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== '#interactions') history.pushState(null, '', '#interactions');
      scene.closest('figure').scrollIntoView();
      controls.querySelector('[data-demo="panel"]').focus({ preventScroll: true });
      demo.run('panel');
    });
  }
})();
