(() => {
  if (window.__ResumeAutoFillInjected) return;
  window.__ResumeAutoFillInjected = true;

  const STATE = {
    open: false,
    lastHoverEl: null,
    lastHoverTime: 0,
    // 更稳的目标选择
    hoverCandidateEl: null,
    hoverCandidateSince: 0,
    stableHoverEl: null,
    lastActiveEl: null,
    lastActiveTime: 0,
    lockedTarget: null,
    data: [],
  };

  const DWELL_MS = 220; // 悬停阈值，避免路过其它输入框时误替换目标

  const root = document.createElement('div');
  root.id = 'resumeautofill-root';
  root.style.all = 'initial';
  root.style.zIndex = '2147483647';
  root.style.position = 'fixed';
  root.style.top = '0';
  root.style.right = '0';
  root.style.width = '0';
  root.style.height = '0';
  root.style.pointerEvents = 'none';

  const shadow = root.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; }
    .panel { position: fixed; top: 0; right: 0; height: 100vh; width: 320px; background: #fff; color: #222; 
      font-family: -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans SC','Microsoft YaHei',Arial,sans-serif;
      border-left: 1px solid rgba(0,0,0,.08); box-shadow: -2px 0 12px rgba(0,0,0,.12);
      transform: translateX(100%); transition: transform .22s ease; pointer-events: auto; }
    .panel.open { transform: translateX(0); }
    header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #f7f7f8; border-bottom: 1px solid #eee; position: sticky; top: 0; z-index: 2; }
    header .title { font-weight: 700; font-size: 14px; }
    header input[type=search] { flex: 1; padding: 6px 10px; font-size: 12px; border: 1px solid #ddd; border-radius: 6px; outline: none; background: #fff; }
    header .close { border: none; background: transparent; cursor: pointer; font-size: 18px; padding: 4px 6px; line-height: 1; }
    .scroll { height: calc(100vh - 44px); overflow: auto; padding: 10px 12px; }
    .cat { margin-bottom: 10px; }
    .cat h4 { margin: 10px 0 6px; font-size: 12px; color: #666; font-weight: 700; }
    .items { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; }
    .chip { display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 6px; background: #f0f2f5; border: 1px solid #e3e5e8; color: #333; padding: 6px 8px; border-radius: 10px; font-size: 12px; cursor: pointer; user-select: none; transition: background .15s,border-color .15s,transform .05s; }
    .chip:hover { background: #e7f1ff; border-color: #b8d4ff; }
    .chip:active { transform: translateY(1px); }
    .chip .label { font-weight: 600; }
    .muted { color: #999; }
    .toast { position: fixed; right: 340px; top: 14px; background: rgba(0,0,0,.82); color: #fff; padding: 8px 12px; border-radius: 8px; font-size: 12px; opacity: 0; transform: translateY(-8px); transition: opacity .2s, transform .2s; pointer-events: none; }
    header .iconbtn { border: none; background: #1677ff; color: #fff; cursor: pointer; padding: 6px 8px; border-radius: 6px; font-size: 12px; }
    header .iconbtn:hover { filter: brightness(0.95); }
    .resizer { position: absolute; left: 0; top: 0; width: 6px; height: 100%; cursor: ew-resize; background: transparent; }
    .resizer:hover { background: rgba(22,119,255,.1); }
    .toast.show { opacity: 1; transform: translateY(0); }
  `;

  const panel = document.createElement('div');
  panel.className = 'panel';

  const header = document.createElement('header');
  const title = document.createElement('div');
  title.className = 'title';
  title.textContent = '简历助手';
  const addBtn = document.createElement('button');
  addBtn.className = 'iconbtn';
  addBtn.textContent = '新增';
  addBtn.title = '新增信息并在新页面编辑';
  const llmBtn = document.createElement('button');
  llmBtn.className = 'iconbtn';
  llmBtn.textContent = '模型填入';
  llmBtn.title = '使用模型智能识别并填入';
  const ruleBtn = document.createElement('button');
  ruleBtn.className = 'iconbtn';
  ruleBtn.textContent = '规则填入';
  ruleBtn.title = '使用规则引擎填入匹配字段';
  const modelBtn = document.createElement('button');
  modelBtn.className = 'iconbtn';
  modelBtn.textContent = '设置模型';
  modelBtn.title = '配置 LLM 模型与 API';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'close';
  closeBtn.textContent = '×';
  closeBtn.title = '关闭面板';
  header.append(title, llmBtn, ruleBtn, modelBtn, addBtn, closeBtn);

  const scroll = document.createElement('div');
  scroll.className = 'scroll';

  const toast = document.createElement('div');
  toast.className = 'toast';

  const resizer = document.createElement('div');
  resizer.className = 'resizer';
  panel.append(resizer, header, scroll);
  shadow.append(style, panel, toast);
  document.documentElement.appendChild(root);

  // 宽度记忆与拖拽调整
  let panelWidth = 360;
  function applyWidth(w) {
    const minW = 280, maxW = 800;
    w = Math.max(minW, Math.min(maxW, Math.round(w)));
    panelWidth = w;
    panel.style.width = panelWidth + 'px';
    toast.style.right = (panelWidth + 20) + 'px';
  }
  async function loadSidebarWidth() {
    try {
      const { sidebarWidth } = await chrome.storage.local.get('sidebarWidth');
      applyWidth(typeof sidebarWidth === 'number' ? sidebarWidth : panelWidth);
    } catch { applyWidth(panelWidth); }
  }
  loadSidebarWidth();
  (function initResize() {
    let startX = 0, startW = 0, moving = false;
    function onMove(e) {
      if (!moving) return;
      const curX = (e.clientX !== undefined && e.clientX !== null)
        ? e.clientX
        : (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
      const dx = startX - curX;
      applyWidth(startW + dx);
    }
    function onUp() {
      if (!moving) return;
      moving = false;
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('touchmove', onMove, true);
      window.removeEventListener('touchend', onUp, true);
      chrome.storage.local.set({ sidebarWidth: panelWidth }).catch(() => {});
    }
    resizer.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      moving = true; startX = e.clientX; startW = panel.getBoundingClientRect().width;
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
    });
    resizer.addEventListener('touchstart', (e) => {
      const t = e.touches?.[0];
      if (!t) return; e.preventDefault(); e.stopPropagation();
      moving = true; startX = t.clientX; startW = panel.getBoundingClientRect().width;
      window.addEventListener('touchmove', onMove, true);
      window.addEventListener('touchend', onUp, true);
    }, { passive: false });
  })();

  function setOpen(on) {
    STATE.open = !!on;
    panel.classList.toggle('open', STATE.open);
    root.style.pointerEvents = STATE.open ? 'auto' : 'none';
    if (STATE.open && STATE.data.length === 0) {
      loadData();
    }
  }

  function excerpt(v, n = 24) {
    if (!v) return '';
    const s = String(v).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  // 将文本复制到剪贴板，返回 Promise<boolean>
  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(String(text)).then(() => true).catch(() => false);
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text);
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Promise.resolve(ok);
    } catch {
      return Promise.resolve(false);
    }
  }

  async function loadData() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_RESUME_DATA' });
      STATE.data = Array.isArray(res?.resumeData) ? res.resumeData : [];
      render();
    } catch (e) {
      console.warn('简历助手: 读取数据失败', e);
      STATE.data = [];
      render();
    }
  }

  function render(filter = '') {
    scroll.innerHTML = '';
    const q = filter.trim().toLowerCase();
    if (!STATE.data || STATE.data.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = '暂无数据，请在扩展“选项”中配置。';
      scroll.appendChild(empty);
      return;
    }
    STATE.data.forEach(cat => {
      const section = document.createElement('div');
      section.className = 'cat';
      const h4 = document.createElement('h4');
      h4.textContent = cat.name || cat.id || '未命名分类';
      const itemsWrap = document.createElement('div');
      itemsWrap.className = 'items';

      (cat.items || []).forEach(item => {
        const label = String(item.label ?? item.id ?? '').trim();
        const val = String(item.value ?? '').trim();
        if (q && !(label.toLowerCase().includes(q) || val.toLowerCase().includes(q))) return;
        const chip = document.createElement('div');
        chip.className = 'chip';
        const labelEl = document.createElement('span');
        labelEl.className = 'label';
        labelEl.textContent = label || '未命名';
        const preview = document.createElement('span');
        preview.className = 'muted';
        preview.textContent = excerpt(val);
        chip.append(labelEl, preview);
        // 在按下瞬间锁定目标，避免 click 期间焦点切换导致误填
        chip.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          STATE.lockedTarget = getTargetElement() || STATE.stableHoverEl || STATE.lastHoverEl || null;
        });
        chip.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            fillIntoFocusedOrHovered(val);
          } finally {
            // 填充完成后解除锁定
            STATE.lockedTarget = null;
          }
        });
        // 右键复制内容到剪贴板
        chip.addEventListener('contextmenu', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const ok = await copyTextToClipboard(val);
          showToast(ok ? ('已复制：' + excerpt(val)) : '复制失败');
        });
        itemsWrap.appendChild(chip);
      });

      section.append(h4, itemsWrap);
      scroll.appendChild(section);
    });
  }

  function isFillable(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.closest('#resumeautofill-root')) return false; // our panel
    const tag = el.tagName?.toLowerCase();
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      return ['text','email','tel','number','url','search','date','datetime-local','time','month','password'].includes(t) || t === '' || t === 'radio' || t === 'checkbox';
    }
    if (tag === 'textarea' || tag === 'select') return true;
    if ((el.getAttribute && el.getAttribute('contenteditable')) === '' || el.getAttribute('contenteditable') === 'true') return true;
    return false;
  }

  function trackHoverTarget(ev) {
    const path = ev.composedPath?.() || [];
    // 忽略在面板内的悬停
    if (path.includes(shadow)) return;
    let el = ev.target;
    if (!(el instanceof Element)) return;
    // 包裹元素 -> 最近的可填充控件
    const closestCtl = el.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"]');
    if (closestCtl && isFillable(closestCtl)) el = closestCtl;
    if (isFillable(el)) {
      STATE.lastHoverEl = el;
      STATE.lastHoverTime = Date.now();
      // 候选 + 稳定悬停判定
      if (STATE.hoverCandidateEl !== el) {
        STATE.hoverCandidateEl = el;
        STATE.hoverCandidateSince = Date.now();
      } else if (Date.now() - STATE.hoverCandidateSince >= DWELL_MS) {
        STATE.stableHoverEl = el;
      }
      return;
    }
    // 如果 hover 在 label 上，尝试关联到控件
    const forId = el.getAttribute?.('for');
    if (forId) {
      const ctl = document.getElementById(forId);
      if (isFillable(ctl)) {
        STATE.lastHoverEl = ctl;
        STATE.lastHoverTime = Date.now();
        if (STATE.hoverCandidateEl !== ctl) {
          STATE.hoverCandidateEl = ctl;
          STATE.hoverCandidateSince = Date.now();
        } else if (Date.now() - STATE.hoverCandidateSince >= DWELL_MS) {
          STATE.stableHoverEl = ctl;
        }
      }
    }
  }

  function getTargetElement() {
    // 1) 若已锁定（在 chip mousedown 时锁定），优先使用
    if (STATE.lockedTarget && document.contains(STATE.lockedTarget) && isFillable(STATE.lockedTarget)) return STATE.lockedTarget;
    // 2) 当前活动元素（不在面板内）
    const ae = document.activeElement;
    if (isFillable(ae)) return ae;
    // 3) 最近聚焦过的元素（短期记忆）
    if (STATE.lastActiveEl && document.contains(STATE.lastActiveEl) && Date.now() - STATE.lastActiveTime < 3000) return STATE.lastActiveEl;
    // 4) 稳定悬停的元素（经过 dwell 判定）
    if (STATE.stableHoverEl && document.contains(STATE.stableHoverEl)) return STATE.stableHoverEl;
    // 5) 最后一次悬停到的可填充元素
    if (STATE.lastHoverEl && document.contains(STATE.lastHoverEl)) return STATE.lastHoverEl;
    return null;
  }

  // 对 LLM 返回的填充值做安全与合理性过滤，避免将“姓名”等值错误复用到所有字段
  function getCanonicalKeyForField(field) {
    const k = classifyFieldMeta(field);
    return k || null;
  }

  function optionMatch(field, value) {
    if (!field || field.tag !== 'select' || !Array.isArray(field.options)) return { matched: false };
    const v = String(value || '');
    // 精确匹配 value 或 text
    for (const opt of field.options) {
      if (opt.value === v || String(opt.text || '') === v) return { matched: true, value: opt.value || opt.text };
    }
    // 大小写无关或包含匹配
    const vn = v.toLowerCase();
    for (const opt of field.options) {
      const tv = (opt.value || '').toLowerCase();
      const tt = (String(opt.text || '')).toLowerCase();
      if (tv === vn || tt === vn || tt.includes(vn)) return { matched: true, value: opt.value || opt.text };
    }
    return { matched: false };
  }

  function plausibleForKey(key, value, field) {
    if (!value && value !== 0) return false;
    const v = String(value).trim();
    if (!v) return false;
    const t = (field?.type || field?.tag || '').toLowerCase();
    // 类型约束
    if (t === 'email') {
      return /.+@.+\..+/.test(v);
    }
    if (t === 'url') {
      return /^https?:\/\/.+/.test(v) || /\.[a-z]{2,}$/i.test(v);
    }
    if (t === 'month') {
      return /^\d{4}[-./]\d{1,2}$/.test(v);
    }
    if (t === 'date') {
      return /^\d{4}[-./]\d{1,2}([-./]\d{1,2})?$/.test(v);
    }
    // 语义约束
    switch (key) {
      case 'phone': return /^1[3-9]\d{9}$/.test(v);
      case 'email': return /.+@.+\..+/.test(v);
      case 'gender': return /^(男|女|male|female)$/i.test(v);
      case 'id_card': return /^(\d{15}|\d{17}[\dXx])$/.test(v);
      case 'postal_code': return /^\d{6}$/.test(v);
      case 'gpa': return /^(?:[0-4](?:\.\d{1,2})?)(?:\/[0-4](?:\.\d{1,2})?)?$/.test(v);
      case 'degree': return /(大专|本科|硕士|博士|associate|bachelor|master|phd|doctor)/i.test(v);
      default:
        return true; // 其它字段放宽
    }
  }

  function refineLLMFills(fields, fills, resumeIndex) {
    const safe = [];
    if (!Array.isArray(fills)) return safe;
    const nameVal = String(resumeIndex?.name || '');
    const valueCount = new Map();
    const keyCount = new Map();
    const seenIndex = new Set();
    for (const it of fills) {
      const idx = typeof it?.index === 'number' ? it.index : -1;
      let val = it && (it.value != null) ? String(it.value) : '';
      if (idx < 0 || idx >= fields.length) continue;
      if (seenIndex.has(idx)) continue; // 每个 index 仅接受一次
      const field = fields[idx];
      // 只允许填入原本空的字段
      if (!field.isEmpty) continue;
      const guess = getCanonicalKeyForField(field);
      const key = (it && typeof it.key === 'string' && CANONICALS.includes(it.key)) ? it.key : guess;
      if (!key) continue;
      // 严格限制姓名仅填入姓名字段
      if (key === 'name' && !isStrictNameFieldMeta(field)) continue;
      // 仅当 resumeIndex 中有该 key 的非空值时才允许填入；否则跳过
      const resumeVal = resumeIndex && resumeIndex[key] != null ? String(resumeIndex[key]).trim() : '';
      if (!resumeVal) continue;
      val = resumeVal;

      // 禁止将姓名复用到非姓名字段（包括无法识别语义的字段）使用归一化比较
      if (nameVal && key !== 'name' && (equalsNormalized(val, nameVal) || containsNormalized(val, nameVal) || containsNormalized(nameVal, val))) continue;

      // select 使用选项匹配（基于 resume 值优先）
      if (field.tag === 'select') {
        const m = optionMatch(field, val);
        if (!m.matched) continue;
        val = String(m.value || val);
      }
      // 类型/语义合理性
      if (!plausibleForKey(key, val, field)) continue;

      // 限制同一 key 的过度复用（默认每个 key 仅使用一次，以免大面积重复）
      const kc = (keyCount.get(key) || 0) + 1;
      if (kc > 1) continue;
      keyCount.set(key, kc);

      // 限制相同值的过度复用，尤其是姓名
      const c = (valueCount.get(val) || 0) + 1;
      if (equalsNormalized(val, nameVal) && c > 1) continue;
      valueCount.set(val, c);

      safe.push({ index: idx, value: val });
      seenIndex.add(idx);
    }
    return safe;
  }

  // ===== 新分区版本 =====
  function refineLLMFillsSections(llmSections, metaSections, resumeIndex) {
    const safe = [];
    if (!Array.isArray(llmSections)) return safe;
    // 构造全局 index -> fieldMeta 映射
    const fieldMap = new Map();
    metaSections.forEach(sec => {
      (sec.fields || []).forEach(f => fieldMap.set(f.index, f));
    });
    const nameVal = String(resumeIndex?.name || '');
    const valueCount = new Map();
    const keyCount = new Map();
    const seenIndex = new Set();

    const addSafe = (idx, val) => {
      safe.push({ index: idx, value: val });
      seenIndex.add(idx);
    };

    for (const sec of llmSections) {
      if (!Array.isArray(sec?.fills)) continue;
      for (const it of sec.fills) {
        const idx = typeof it?.index === 'number' ? it.index : -1;
        if (idx < 0 || seenIndex.has(idx)) continue;
        const field = fieldMap.get(idx);
        if (!field || !field.isEmpty) continue;
        let key = typeof it?.key === 'string' ? it.key : (field.keyGuess || '');
        if (!key) continue;
        const resumeVal = resumeIndex && resumeIndex[key] != null ? String(resumeIndex[key]).trim() : '';
        if (!resumeVal) continue;
        let val = resumeVal;
        // select options
        if (field.tag === 'select') {
          const m = optionMatch(field, val);
          if (!m.matched) continue;
          val = String(m.value || val);
        }
        // 类型/语义合理
        if (!plausibleForKey(key, val, field)) continue;
        // 姓名限制
        if (key === 'name' && !isStrictNameFieldMeta(field)) continue;
        // name reuse
        if (nameVal && key !== 'name' && (equalsNormalized(val, nameVal) || containsNormalized(val, nameVal) || containsNormalized(nameVal, val))) continue;
        // duplication limits
        const kc = (keyCount.get(key) || 0) + 1;
        if (kc > 1) continue;
        keyCount.set(key, kc);
        const vc = (valueCount.get(val) || 0) + 1;
        if (equalsNormalized(val, nameVal) && vc > 1) continue;
        valueCount.set(val, vc);
        addSafe(idx, val);
      }
    }
    return safe;
  }

  function setNativeValue(el, val) {
    try {
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      setter ? setter.call(el, val) : (el.value = val);
    } catch { el.value = val; }
  }

  function triggerInputEvents(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // 在输入型控件中将文本插入到光标处（若无法获取光标，则追加到末尾），不覆盖原内容
  function insertTextIntoInputOrTextarea(el, text) {
    const val = String(el.value || '');
    // 计算插入位置：优先 selectionEnd，其次 selectionStart，否则末尾
    let pos = (typeof el.selectionEnd === 'number') ? el.selectionEnd
            : (typeof el.selectionStart === 'number') ? el.selectionStart
            : val.length;
    // 若有选区则不替换，直接在选区末尾插入
    const before = val.slice(0, pos);
    const after = val.slice(pos);
    // 简单空格分隔策略：前一字符非空白且要插入文本不以空白/标点开头时，前置空格
    const needSpace = before && !/\s$/.test(before) && text && !/^\s|^[,.;:，。；：、]/.test(text);
    const insert = (needSpace ? ' ' : '') + String(text);
    const next = before + insert + after;
    el.focus({ preventScroll: true });
    setNativeValue(el, next);
    try {
      if (typeof el.setSelectionRange === 'function') {
        const caret = (before + insert).length;
        el.setSelectionRange(caret, caret);
      }
    } catch {}
    triggerInputEvents(el);
  }

  // 在 contenteditable 中插入文本至光标处，不覆盖原内容
  function insertTextIntoContentEditable(el, text) {
    el.focus({ preventScroll: true });
    const sel = window.getSelection();
    try {
      if (sel && sel.rangeCount > 0) {
        let range = sel.getRangeAt(0);
        if (!el.contains(range.commonAncestorContainer)) {
          range = document.createRange();
          range.selectNodeContents(el);
          range.collapse(false); // 末尾
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          // 不替换选区，折叠到选区末尾
          range = range.cloneRange();
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        // 插入文本
        const ok = document.execCommand('insertText', false, String(text));
        if (!ok) {
          // 退化：直接插入文本节点
          const tn = document.createTextNode(String(text));
          const r = sel.getRangeAt(0);
          r.insertNode(tn);
          // 将光标移到插入文本之后
          r.setStartAfter(tn); r.setEndAfter(tn);
          sel.removeAllRanges(); sel.addRange(r);
        }
      } else {
        // 无选区：直接追加
        el.appendChild(document.createTextNode(String(text)));
      }
    } catch {
      // 兜底
      el.textContent = (el.textContent || '') + String(text);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fillIntoFocusedOrHovered(value) {
    const el = getTargetElement();
    if (!el) {
      showToast('请先将鼠标移动到需要填写的输入框');
      return;
    }
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      // === date & month input ===
      if (t === 'date' || t === 'month') {
        const iso = parseDateString(value);
        if (!iso) return false;
        const finalVal = t === 'month' ? iso.slice(0, 7) : (iso.length === 7 ? iso + '-01' : iso);
        el.focus({ preventScroll: true });
        setNativeValue(el, finalVal);
        triggerInputEvents(el);
        return true;
      }
      if (t === 'radio') {
        el.checked = true;
        triggerInputEvents(el);
        showToast('已勾选单选项');
        return;
      }
      if (t === 'checkbox') {
        el.checked = !el.checked;
        triggerInputEvents(el);
        showToast(el.checked ? '已勾选复选框' : '已取消复选');
        return;
      }
      // 手动点“气泡”时，覆盖原内容：直接填入
      const ok = fillElement(el, String(value));
      showToast(ok ? ('已填入：' + excerpt(value)) : '无法填入该输入框');
      return;
    }
    if (tag === 'textarea') {
      // 手动点“气泡”时，覆盖原内容：直接填入
      const ok = fillElement(el, String(value));
      showToast(ok ? ('已填入：' + excerpt(value)) : '无法填入该文本框');
      return;
    }
    if (tag === 'select') {
      const ok = fillElement(el, String(value));
      const txt = el.selectedOptions?.[0]?.text || value;
      showToast(ok ? ('已选择：' + excerpt(txt)) : '未找到匹配选项');
      return;
    }
    if (el.getAttribute && (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '')) {
      // 手动点“气泡”时，覆盖原内容：直接填入
      const ok = fillElement(el, String(value));
      showToast(ok ? ('已填入：' + excerpt(value)) : '无法填入该富文本区域');
      return;
    }
    showToast('无法填入该类型控件');
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('show'), 1500);
  }

  // 按钮进度动画（... 循环）
  function startButtonDots(btn, baseText = '填入中') {
    if (!btn || btn._loading) return;
    btn._loading = true;
    btn.disabled = true;
    btn._origText = btn.textContent;
    let dots = 0;
    btn.textContent = baseText + '.';
    btn._timer = setInterval(() => {
      dots = (dots % 3) + 1;
      btn.textContent = baseText + '.'.repeat(dots);
    }, 500);
  }

  function stopButtonDots(btn) {
    if (!btn) return;
    if (btn._timer) { clearInterval(btn._timer); btn._timer = null; }
    btn.disabled = false;
    if (btn._origText != null) {
      btn.textContent = btn._origText;
      btn._origText = null;
    }
    btn._loading = false;
  }

  // ========== 一键识别填入 ==========
  function normalize(s) {
    if (!s) return '';
    return String(s).toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
  }
  function equalsNormalized(a, b) {
    return normalize(a) === normalize(b);
  }
  function containsNormalized(hay, needle) {
    const h = normalize(hay);
    const n = normalize(needle);
    if (!h || !n) return false;
    return h.includes(n);
  }

  // 尝试将各种常见日期格式解析为 ISO 格式 (YYYY-MM-DD 或 YYYY-MM)
  function parseDateString(s) {
    if (!s) return null;
    const str = String(s).trim();
    // 2023-05-10 或 2023/05/10 或 2023.05.10
    let m = str.match(/^(\d{4})[\-/.年](\d{1,2})[\-/.月](\d{1,2})/);
    if (m) {
      const y = m[1]; const mo = m[2].padStart(2,'0'); const d = m[3].padStart(2,'0');
      return `${y}-${mo}-${d}`;
    }
    // 2023-05 或 2023/5 或 202305
    m = str.match(/^(\d{4})[\-/.年]?(\d{1,2})[月]?$/);
    if (m) {
      const y = m[1]; const mo = m[2].padStart(2,'0');
      return `${y}-${mo}`;
    }
    // 纯 8 位数字 20230510
    m = str.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    // 纯 6 位数字 202305
    m = str.match(/^(\d{4})(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}`;
    return null;
  }
  
  // 判断看起来像占位/默认文案（例如：请选择、请输入、Please select）
  function looksLikePlaceholderText(s) {
    const n = normalize(s);
    if (!n) return false;
    const candidates = [
      '请选择','請選擇','请选择一项','请选择城市','请输入','請輸入',
      'pleaseselect','pleasechoose','pleaseinput','select','choose',
      '--','n/a','na','notapplicable'
    ];
    return candidates.some(x => n === normalize(x) || n.startsWith(normalize(x)));
  }
  const SYNONYMS = {
    // =================================================================
    // I. 个人基本信息 (Personal Information)
    // =================================================================

    name: [
      '姓名', '名字', '您的姓名', '真实姓名', '个人姓名', '求职人', '联系人', '本人姓名', '全名',
      'name', 'full name', 'yourname'
    ],

    phone: [
      '手机', '手机号', '手机号码', '联系电话', '电话', '电话号码', '个人电话', '移动电话', '联系方式', '本人手机', '本人电话', '手提电话', '紧急联系电话',
      'phone', 'mobile', 'tel', 'phonenumber'
    ],

    email: [
      '邮箱', '电子邮箱', '个人邮箱', '常用邮箱', '联系邮箱', '邮件地址', '电子信箱', '电邮',
      'email', 'e-mail', 'mail'
    ],

    gender: [
      '性别', '男女',
      'gender', 'sex',
      // 注意：'男', '女' 通常是值，但为兼容特殊模板也一并列出
      '男', '女'
    ],

    birth: [
      '出生年月', '出生日期', '生日', '出生', '生日日期', '公历生日', '阳历生日', '出生年份',
      'birth', 'birthday', 'date of birth', 'DOB'
    ],
    
    photo: [
      '照片', '头像', '证件照', '个人照片', '免冠照', '半身照', '一寸照', '个人头像',
      'photo', 'avatar', 'picture'
    ],

    political_status: [
      '政治面貌', '面貌', '政治背景', '政治身份',
      'political status', 'political affiliation'
    ],

    nationality: [
      '国籍', '国家', '所属国籍',
      'nationality', 'country'
    ],

    ethnicity: [
      '民族', '所属民族',
      'ethnicity'
    ],

    hometown: [
      '籍贯', '户籍', '户口所在地', '户籍地', '生源地', '家庭籍贯',
      'hometown', 'place of origin'
    ],

    current_city: [
      '现居城市', '所在城市', '居住城市', '城市', '现居', '所在地', '目前所在地', '常住地址', '居住地', '现居住地', '当前城市',
      'current city', 'city', 'location'
    ],

    address: [
      '通讯地址', '联系地址', '地址', '住址', '详细地址', '家庭住址', '邮寄地址', '现住址', '收件地址',
      'address', 'mailing address'
    ],
    
    postal_code: [
      '邮编', '邮政编码',
      'postal code', 'zip code'
    ],

    id_card: [
      '身份证', '身份证号', '身份证号码', '证件号码', '证件号', '公民身份证号码',
      'id card', 'id number'
    ],

    marital_status: [
      '婚姻状况', '婚否', '婚姻情况',
      'marital status'
    ],

    // =================================================================
    // II. 教育背景 (Education Experience)
    // =================================================================

    school: [
      '学校', '毕业院校', '院校', '就读院校', '学校名称', '教育机构', '所在学校', '院校名称',
      'school', 'university', 'college', 'institution'
    ],

    college_department: [
      '学院', '院系', '系', '就读学院', '所属学院', '学部', '系别',
      'college', 'faculty', 'department'
    ],

    major: [
      '专业', '就读专业', '所学专业', '专业名称', '主修专业',
      'major', 'field of study'
    ],

    degree: [
      '学历', '学位', '最高学历', '取得学位', '教育程度', '学历水平',
      'degree', 'education', 'education level'
    ],

    gpa: [
      'GPA', '绩点', '平均分', '学分绩点', '平均成绩', '成绩', '综合成绩', '专业成绩', 'gpa',
      'grade point average'
    ],
    
    education_duration: [ // 在校时间段的标题
      '在校时间', '教育时间', '就读时间', '起止时间',
      'duration', 'date'
    ],

    start_date: [ // 开始时间
      '开始时间', '入学时间', '起始时间', '入学年份', '自',
      'from', 'start date'
    ],
    
    end_date: [ // 结束时间
      '结束时间', '毕业时间', '终止时间', '毕业年份', '至', '至今',
      'to', 'end date', 'present'
    ],

    research_direction: [
      '研究方向', '研究领域', '论文方向', '课题方向', '主要研究方向',
      'research direction', 'research area'
    ],

    courses: [
      '主修课程', '核心课程', '相关课程', '课程', '专业课程', '主要课程',
      'courses', 'coursework'
    ],
    
    education_type: [
      '学历类型', '学习形式', '培养方式', '教育类型', // (例如：全日制, 非全日制)
      'education type', 'study mode'
    ],

    // =================================================================
    // III. 工作与实习经历 (Work & Internship Experience)
    // =================================================================

    company_name: [
      '公司', '公司名称', '实习单位', '单位名称', '就职公司', '雇主', '工作单位', '企业名称', '所在公司',
      'company', 'employer', 'organization'
    ],

    department: [
      '部门', '所在部门', '实习部门', '团队', '所属团队', '所属部门', '业务部门', '组',
      'department', 'team'
    ],

    job_title: [
      '岗位', '职位', '实习岗位', '担任职位', '职务', '岗位名称', '职位名称', '任职岗位', '担任职务',
      'position', 'job title', 'role'
    ],
    
    job_description: [
      '工作内容', '工作描述', '职责描述', '主要职责', '岗位职责', '工作职责', '实习内容', '描述', '业绩', '工作业绩', '主要工作', '职责与业绩',
      'description', 'responsibilities', 'duties'
    ],
    
    work_duration: [ // 工作时间段的标题
      '工作时间', '实习时间', '在职时间', '项目时间', '起止日期',
      'duration', 'date'
    ],
    
    work_type: [
      '工作性质', '实习类型', '工作类型', '职位类型', // (例如: 全职, 实习, 兼职)
      'work type', 'employment type'
    ],

    industry: [
      '行业', '所属行业', '公司行业', '领域',
      'industry', 'sector'
    ],

    // =================================================================
    // IV. 项目经历 (Project Experience)
    // =================================================================

    project_name: [
      '项目', '项目名称', '项目经历', '经手项目',
      'project', 'project name'
    ],

    project_role: [
      '项目角色', '我的角色', '担任角色', '我的职责', '项目职责', '角色', '在项目中担任',
      'project role', 'my role'
    ],

    project_description: [
      '项目描述', '项目介绍', '项目内容', '项目概述', '项目详情', '项目成果', '项目业绩',
      'project description', 'description'
    ],
    
    project_link: [
      '项目链接', '项目地址', '作品链接', '在线演示', '项目网址', '作品展示', 'GitHub', 'github',
      'project link', 'demo', 'url', 'repository'
    ],
    
    // =================================================================
    // V. 求职意向 (Job Intention)
    // =================================================================
    
    target_city: [
      '期望城市', '意向城市', '工作地点', '意向地点', '期望地点', '期望工作地', '求职地点',
      'target city', 'preferred city', 'desired location'
    ],
    
    target_position: [
      '期望职位', '意向岗位', '求职岗位', '意向职位', '目标岗位', '求职意向', '意向行业', '意向职能',
      'target position', 'desired job', 'objective'
    ],
    
    target_salary: [
      '期望薪资', '薪资要求', '期望月薪', '薪酬期望', '薪资范围', '薪酬范围', '月薪要求',
      'expected salary', 'desired salary'
    ],

    availability: [
      '到岗时间', '可到岗时间', '入职时间', '最快到岗', '报道时间',
      'availability', 'available from'
    ],

    // =================================================================
    // VI. 技能、奖项与其他 (Skills, Awards & Others)
    // =================================================================

    skills: [
      '专业技能', '技能', '技能证书', '掌握技能', '技能清单', '个人技能', '技能/语言', '技能特长', '计算机技能',
      'skills', 'professional skills'
    ],

    awards: [
      '荣誉奖项', '奖项', '所获荣誉', '获奖情况', '获得奖项', '奖学金', '所获奖项', '荣誉证书',
      'awards', 'honors', 'scholarships'
    ],

    languages: [
      '语言能力', '语言', '外语能力', '语言水平', '外语',
      'languages', 'language skills'
    ],

    certificates: [
      '证书', '资格证书', '专业证书', '获得证书', '所获证书',
      'certificates', 'certifications'
    ],

    self_assessment: [
      '自我评价', '个人评价', '评价', '个人总结', '自我介绍', '个人简介', '职业概述', '关于我',
      'summary', 'self-assessment', 'profile'
    ],
    
    hobbies: [
      '兴趣爱好', '爱好', '个人爱好', '特长爱好',
      'hobbies', 'interests'
    ]
  };
  const CANONICALS = Object.keys(SYNONYMS);

  function classifyLabel(text) {
    const n = normalize(text);
    if (!n) return null;
    for (const key of CANONICALS) {
      const words = SYNONYMS[key].slice().sort((a, b) => normalize(b).length - normalize(a).length);
      for (const w of words) {
        if (n.includes(normalize(w))) return key;
      }
    }
    return null;
  }

  function buildResumeIndex(data) {
    // 返回 { canonicalKey: { '': defaultValue, personal: v1, work: v2, ... } }
    const idx = {}; // key -> {cat: value}
    (data || []).forEach(cat => {
      const catId = String(cat.id || '').trim() || 'unknown';
      (cat.items || []).forEach(it => {
        const label = String(it.label ?? it.id ?? '');
        const key = classifyLabel(label) || classifyLabel(it.id || '');
        const val = String(it.value ?? '').trim();
        if (!key || !val) return;
        if (!idx[key]) idx[key] = {};
        // 优先使用同类为空时填充默认
        if (idx[key][catId] == null) idx[key][catId] = val;
        // 通用备用值
        if (idx[key][''] == null) idx[key][''] = val;
      });
    });
    return idx;
  }

  // ===== 新增：按大类分组的简历数据结构 =====
  function buildResumeStructured(data) {
    const grouped = {};
    (data || []).forEach(cat => {
      const catId = String(cat.id || '').trim() || 'unknown';
      if (!grouped[catId]) grouped[catId] = [];
      const entry = {};
      (cat.items || []).forEach(it => {
        const key = classifyLabel(String(it.label ?? it.id ?? '')) || classifyLabel(it.id || '');
        if (key) entry[key] = String(it.value ?? '').trim();
      });
      grouped[catId].push(entry);
    });
    return grouped; // e.g. { work: [ { company_name: '...', position: '...' } ], personal: [ { name: '...' } ] }
  }

  // ===== 新增：获取字段所在的分区信息（一级信息类型） =====
  function findSectionInfo(el) {
    let container = null;
    let titleText = '';
    let depth = 0;
    let node = el.parentElement;
    while (node && depth < 4) {
      if (/^(section|fieldset|article|div)$/i.test(node.tagName)) {
        container = node;
        const heading = node.querySelector('legend,h1,h2,h3,h4,h5,h6');
        if (heading && heading.textContent && heading.textContent.trim().length) {
          titleText = heading.textContent.trim();
          break;
        }
      }
      depth++; node = node.parentElement;
    }
    if (!container) container = document.body;
    // 生成/复用分区 id
    const idAttr = '__rafSectionId';
    let id = container.dataset[idAttr];
    if (!id) {
      id = 'S' + Math.random().toString(36).slice(2, 9);
      container.dataset[idAttr] = id;
    }
    const category = titleText ? detectCategoryFromElement(container) : detectCategoryFromElement(el);
    return { id, title: titleText, category };
  }

  // ===== 新增：收集分区化的字段信息供 LLM 使用 =====
  function collectLLMSections() {
    const nodes = Array.from(document.querySelectorAll('input,textarea,select,[contenteditable=""],[contenteditable="true"]'))
      .filter(el => isFillable(el) && isVisible(el));
    const sectionMap = new Map();
    nodes.forEach((el, index) => {
      const sec = findSectionInfo(el);
      let section = sectionMap.get(sec.id);
      if (!section) {
        section = { id: sec.id, title: sec.title, category: sec.category, fieldIndices: [], fields: [] };
        sectionMap.set(sec.id, section);
      }
      section.fieldIndices.push(index);
      const keyGuess = classifyElement(el);
      const keyCandidates = [];
      const hint = fieldHint(el);
      for (const key of CANONICALS) {
        if (containsNormalized(hint, key)) keyCandidates.push(key);
      }
      const fieldMeta = {
        index,
        tag: el.tagName.toLowerCase(),
        type: el.tagName.toLowerCase() === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : el.tagName.toLowerCase(),
        labels: getDirectLabels(el),
        placeholder: el.getAttribute?.('placeholder') || '',
        name: el.getAttribute?.('name') || '',
        id: el.getAttribute?.('id') || '',
        ariaLabel: el.getAttribute?.('aria-label') || '',
        keyGuess,
        keyCandidates,
        hint,
        isEmpty: isEmptyField(el),
      };
      if (el.tagName.toLowerCase() === 'select') {
        fieldMeta.options = Array.from(el.options || []).slice(0, 30).map(o => ({ value: String(o.value || ''), text: String(o.text || '') }));
      }
      section.fields.push(fieldMeta);
    });
    return { nodes, sections: Array.from(sectionMap.values()) };
  }

  function getDirectLabels(el) {
    const list = [];
    try { if (el.labels) for (const lb of el.labels) list.push(lb.innerText || lb.textContent || ''); } catch {}
    const id = el.getAttribute?.('id');
    if (id) {
      document.querySelectorAll(`label[for="${CSS.escape(id)}"]`).forEach(lb => list.push(lb.innerText || lb.textContent || ''));
    }
    const labelledby = el.getAttribute?.('aria-labelledby');
    if (labelledby) {
      labelledby.split(/\s+/).forEach(lid => {
        const node = document.getElementById(lid);
        if (node) list.push((node.innerText || node.textContent || '').trim());
      });
    }
    return list;
  }

  function matchKeyByTextStrict(text) {
    const n = normalize(text);
    if (!n) return null;
    for (const key of CANONICALS) {
      for (const syn of SYNONYMS[key]) {
        if (n === normalize(syn)) return key;
      }
    }
    return null;
  }

  function detectCategoryFromElement(el) {
    const ctxTexts = [];
    // 直接 label + placeholder + aria
    getDirectLabels(el).forEach(t => ctxTexts.push(t));
    const aria = el.getAttribute?.('aria-label') || '';
    if (aria) ctxTexts.push(aria);
    const placeholder = el.getAttribute?.('placeholder') || '';
    if (placeholder) ctxTexts.push(placeholder);
    // 向上找最近的标题 / legend / h1-h6
    let p = el.parentElement;
    let depth = 0;
    while (p && depth < 4) {
      const tag = p.tagName.toLowerCase();
      if (/^(section|fieldset|legend|h[1-6])$/.test(tag)) {
        ctxTexts.push(p.innerText || p.textContent || '');
      }
      depth++; p = p.parentElement;
    }
    const ctx = ctxTexts.join(' ').toLowerCase();
    const has = (arr) => arr.some(w => ctx.includes(w));
    if (has(['项目', 'project'])) return 'project';
    if (has(['工作', '实习', '岗位', '职位', '公司', '雇主', 'responsibility', 'employment'])) return 'work';
    if (has(['教育', '学校', '学院', '院校', '专业', 'degree', 'gpa', 'university', 'college'])) return 'education';
    if (has(['个人', 'basic', '联系方式', '电话', '邮箱', '年龄', '性别', 'address'])) return 'personal';
    return 'unknown';
  }

  function matchKeyByAttrName(n) {
    if (!n) return null;
    if (/(phone|mobile|tel|phonenumber)/.test(n)) return 'phone';
    if (/(email|mail)/.test(n)) return 'email';
    // 仅当属性名等于这些词才认为是姓名，避免把姓名用于电话/邮箱/学校/公司等
    if (/^(fullname|realname|truename|name|yourname)$/.test(n)) return 'name';
    if (/(gender|sex)$/.test(n)) return 'gender';
    if (/(idcard|idnumber|idno|id)$/.test(n)) return 'id_card';
    if (/(school|university|college|institution)/.test(n)) return 'school';
    if (/(major|fieldofstudy)/.test(n)) return 'major';
    if (/(degree|educationlevel|edu)/.test(n)) return 'degree';
    if (/(company|employer|organization)/.test(n)) return 'company_name';
    if (/(city|location)/.test(n)) return 'current_city';
    if (/gpa/.test(n)) return 'gpa';
    return null;
  }

  function classifyElement(el) {
    // 仅返回 canonical key
    return classifyElementWithCat(el).key;
  }

  function classifyElementWithCat(el) {
    const result = { key: null, cat: detectCategoryFromElement(el) };
    // 1) 显式 label（最可信）
    for (const t of getDirectLabels(el)) {
      const k = matchKeyByTextStrict(t);
      if (k) { result.key = k; return result; }
    }
    // 2) aria-label / placeholder（严格匹配）
    const aria = el.getAttribute?.('aria-label') || '';
    let k = matchKeyByTextStrict(aria);
    if (k) { result.key = k; return result; }
    const placeholder = el.getAttribute?.('placeholder') || '';
    k = matchKeyByTextStrict(placeholder);
    if (k) { result.key = k; return result; }
    // 3) name / id 属性
    const nameAttr = normalize(el.getAttribute?.('name') || '');
    k = matchKeyByAttrName(nameAttr);
    if (k) { result.key = k; return result; }
    const idAttr = normalize(el.getAttribute?.('id') || '');
    k = matchKeyByAttrName(idAttr);
    if (k) { result.key = k; return result; }
    // 4) 兜底
    result.key = classifyLabel(fieldHint(el));
    return result;
  }

  function isStrictNameElement(el) {
    // 仅当明确是姓名字段才返回 true
    // 1) 显式 label/aria/placeholder 严格匹配
    for (const t of getDirectLabels(el)) { if (matchKeyByTextStrict(t) === 'name') return true; }
    const aria = el.getAttribute?.('aria-label') || '';
    if (matchKeyByTextStrict(aria) === 'name') return true;
    const placeholder = el.getAttribute?.('placeholder') || '';
    if (matchKeyByTextStrict(placeholder) === 'name') return true;
    // 2) name/id 属性严格匹配
    const nameAttr = normalize(el.getAttribute?.('name') || '');
    if (/^(fullname|realname|truename|name|yourname)$/.test(nameAttr)) return true;
    const idAttr = normalize(el.getAttribute?.('id') || '');
    if (/^(fullname|realname|truename|name|yourname)$/.test(idAttr)) return true;
    return false;
  }

  function classifyFieldMeta(field) {
    // 与 classifyElement 相同逻辑，但基于 collectLLMFields 的元数据
    const seq = [];
    if (Array.isArray(field.labels)) seq.push(...field.labels);
    const aria = field.ariaLabel || '';
    const placeholder = field.placeholder || '';
    const nameAttr = field.name || '';
    const idAttr = field.id || '';
    // 1) 显式 label
    for (const t of seq) {
      const k = matchKeyByTextStrict(t);
      if (k) return k;
    }
    // 2) aria/placeholder
    let k = matchKeyByTextStrict(aria);
    if (k) return k;
    k = matchKeyByTextStrict(placeholder);
    if (k) return k;
    // 3) name/id
    k = matchKeyByAttrName(normalize(nameAttr));
    if (k) return k;
    k = matchKeyByAttrName(normalize(idAttr));
    if (k) return k;
    // 4) 兜底
    return classifyLabel(field.hint || '');
  }

  function isStrictNameFieldMeta(field) {
    // 与 isStrictNameElement 类似，但基于字段元信息
    const seq = Array.isArray(field.labels) ? field.labels : [];
    for (const t of seq) { if (matchKeyByTextStrict(t) === 'name') return true; }
    if (matchKeyByTextStrict(field.ariaLabel || '') === 'name') return true;
    if (matchKeyByTextStrict(field.placeholder || '') === 'name') return true;
    if (/^(fullname|realname|truename|name|yourname)$/.test(normalize(field.name || ''))) return true;
    if (/^(fullname|realname|truename|name|yourname)$/.test(normalize(field.id || ''))) return true;
    return false;
  }

  function getAssociatedLabels(el) {
    const list = [];
    // 1) 原生关联的 label
    try { if (el.labels) for (const lb of el.labels) list.push(lb.innerText || lb.textContent || ''); } catch {}
    const id = el.getAttribute?.('id');
    if (id) {
      document.querySelectorAll(`label[for="${CSS.escape(id)}"]`).forEach(lb => list.push(lb.innerText || lb.textContent || ''));
    }
    // 2) aria-labelledby 关联的文本
    const labelledby = el.getAttribute?.('aria-labelledby');
    if (labelledby) {
      labelledby.split(/\s+/).forEach(lid => {
        const node = document.getElementById(lid);
        if (node) list.push((node.innerText || node.textContent || '').trim());
      });
    }
    // 3) 逐级向上查找，收集可能的标签文本（常见 UI 框架: antd/el-form 等）
    let a = el.parentElement;
    let depth = 0;
    while (a && depth < 4) {
      // a 内部显式 label 或 class 含 label 的元素
      try {
        a.querySelectorAll('label,[class*="label"], [class*="Label"]').forEach(node => {
          const t = (node.innerText || node.textContent || '').trim();
          if (t && t.length <= 16) list.push(t);
        });
      } catch {}
      // a 的前一个兄弟节点文本
      const ps = a.previousElementSibling;
      if (ps) {
        const t = (ps.innerText || ps.textContent || '').trim();
        if (t && t.length <= 16) list.push(t);
      }
      a = a.parentElement;
      depth++;
    }
    // 4) 同层容器内的邻近短文本（兜底）
    const p = el.closest('div,li,td,th,section,article,form');
    if (p) {
      const txt = (p.querySelector('label')?.innerText || p.firstChild?.textContent || '').trim();
      if (txt && txt.length <= 16) list.push(txt);
      const prev = el.previousElementSibling;
      if (prev) {
        const t3 = (prev.innerText || prev.textContent || '').trim();
        if (t3 && t3.length <= 16) list.push(t3);
      }
    }
    return list;
  }

  function fieldHint(el) {
    const parts = [];
    const attrs = ['placeholder','aria-label','name','id','title','data-label','data-field','data-name','formcontrolname','ng-reflect-name','x-model','v-model'];
    for (const k of attrs) {
      const v = el.getAttribute?.(k);
      if (v) parts.push(v);
    }
    parts.push(...getAssociatedLabels(el));
    return parts.filter(Boolean).join('|');
  }

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  }

  function isEmptyField(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      if (['password','hidden','submit','button','file','image','reset','color','range','time'].includes(t)) return false;
      const val = (el.value || '').trim();
      if (val === '') return true;
      if (looksLikePlaceholderText(val)) return true;
      return false;
    }
    if (tag === 'textarea') {
      const val = (el.value || '').trim();
      if (val === '') return true;
      if (looksLikePlaceholderText(val)) return true;
      return false;
    }
    if (tag === 'select') {
      const v = el.value;
      const txt = (el.selectedOptions?.[0]?.text || '').trim();
      if (!v || v === '') return true;
      if (looksLikePlaceholderText(txt) || looksLikePlaceholderText(v)) return true;
      return false;
    }
    if ((el.getAttribute && (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === ''))) {
      const val = (el.textContent || '').trim();
      if (val === '') return true;
      if (looksLikePlaceholderText(val)) return true;
      return false;
    }
    return false;
  }

  function fillElement(el, value) {
    if (value == null) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'checkbox') {
        const n = normalize(String(value));
        const truthy = ['yes','true','1','y','on','是','有'];
        const falsy = ['no','false','0','n','off','否','无'];
        const shouldCheck = truthy.some(x=>n===normalize(x));
        const shouldUncheck = falsy.some(x=>n===normalize(x));
        if (shouldCheck || shouldUncheck) {
          el.checked = shouldCheck;
          triggerInputEvents(el);
          return true;
        }
        // 无法判断
        return false;
      }
      if (t === 'radio') {
        const nameAttr = el.getAttribute('name');
        const radios = nameAttr ? document.querySelectorAll(`input[type="radio"][name="${CSS.escape(nameAttr)}"]`) : [el];
        const targetNorm = normalize(String(value));
        for (const r of radios) {
          const rv = normalize(r.value || '');
          if (rv && rv === targetNorm) { r.checked = true; triggerInputEvents(r); return true; }
          const labs = getAssociatedLabels(r) || [];
          if (labs.some(lb=>normalize(lb)===targetNorm)) { r.checked = true; triggerInputEvents(r); return true; }
        }
        return false;
      }
      el.focus({ preventScroll: true });
      setNativeValue(el, String(value));
      triggerInputEvents(el);
      return true;
    }
    if (tag === 'textarea') {
      el.focus({ preventScroll: true });
      setNativeValue(el, String(value));
      triggerInputEvents(el);
      return true;
    }
    if (tag === 'select') {
      const v = String(value).trim();
      let matched = false;
      for (const opt of el.options) {
        if (opt.value === v || opt.text.trim() === v) { opt.selected = true; matched = true; break; }
      }
      if (!matched) {
        for (const opt of el.options) {
          if (opt.text.toLowerCase().includes(v.toLowerCase())) { opt.selected = true; matched = true; break; }
        }
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return matched;
    }
    if (el.getAttribute && (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '')) {
      el.focus({ preventScroll: true });
      try {
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, String(value));
      } catch {
        el.textContent = String(value);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  async function autoFillAll(silent = false) {
    if (!document.hasFocus()) { if (!silent) showToast('请在当前页面激活的标签页中操作'); return 0; }
    if (!STATE.open) setOpen(true);
    if (!STATE.data || STATE.data.length === 0) await loadData();
    const index = buildResumeIndex(STATE.data);
    const fields = Array.from(document.querySelectorAll('input,textarea,select,[contenteditable=""],[contenteditable="true"]'))
      .filter(el => isFillable(el) && isVisible(el));
    let filled = 0;
    for (const el of fields) {
      if (!isEmptyField(el)) continue;
      const { key, cat } = classifyElementWithCat(el);
      if (!key) continue;
      if (key === 'name' && !isStrictNameElement(el)) continue; // 姓名仅严格匹配时填入
      const valObj = index[key];
      if (!valObj) continue;
      let value = null;
      if (cat && valObj[cat] != null) value = valObj[cat];
      else if (valObj[''] != null) value = valObj[''];
      else value = Object.values(valObj)[0];
      if (value == null) continue;
      if (fillElement(el, value)) filled++;
    }
    if (!silent) showToast(filled > 0 ? `已自动填入 ${filled} 项` : '未找到可填入的字段');
    return filled;
  }

  // 基于 LLM 的一键填入
  function collectLLMFields() {
    const nodes = Array.from(document.querySelectorAll('input,textarea,select,[contenteditable=""],[contenteditable="true"]'))
      .filter(el => isFillable(el) && isVisible(el));
    const fields = [];
    nodes.forEach((el, i) => {
      const tag = el.tagName.toLowerCase();
      const type = tag === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : tag;
      const labels = getAssociatedLabels(el) || [];
      const placeholder = (el.getAttribute && el.getAttribute('placeholder')) || '';
      const nameAttr = (el.getAttribute && el.getAttribute('name')) || '';
      const idAttr = (el.getAttribute && el.getAttribute('id')) || '';
      const ariaLabel = (el.getAttribute && (el.getAttribute('aria-label') || '')) || '';
      const hint = fieldHint(el);
      const isEmpty = isEmptyField(el);
      const guess = classifyElement(el) || '';
      let options = [];
      if (tag === 'select') {
        options = Array.from(el.options || []).map(o => ({ value: String(o.value || ''), text: String(o.text || '') }));
      }
      fields.push({ index: i, tag, type, labels, placeholder, name: nameAttr, id: idAttr, ariaLabel, hint, isEmpty, options, guess });
    });
    return { nodes, fields };
  }

  async function getModelConfig() {
    try {
      const { modelConfig } = await chrome.storage.local.get('modelConfig');
      return modelConfig || null;
    } catch {
      return null;
    }
  }

  // ===== V1 Prompt (legacy) =====
  function buildLLMPrompt(fields, resumeData) {
    const resumeIndex = buildResumeIndex(resumeData);
    const allowedKeys = Object.keys(resumeIndex); // 仅传有值的键，减少 token
    const emptyFields = (fields || []).filter(f => f.isEmpty);
    // 仅保留必要信息，减少 token；options/hint 不传，由本地 refine 校验
    const compactFields = emptyFields.map(f => ({
      index: f.index,
      tag: f.tag,
      type: f.type,
      labels: f.labels,
      placeholder: f.placeholder,
      name: f.name,
      id: f.id,
      ariaLabel: f.ariaLabel,
      guess: f.guess
    }));
    const sys = [
      '你是表单自动填写助手。',
      '任务：仅为 isEmpty=true 的字段，从 resume_index 中选择合适值；不能编造或修改内容。',
      '约束：',
      '1) 只使用 resume_index 中存在且非空的键；没有则跳过。',
      '2) 只有当字段明确是姓名时才允许使用 name（禁止把姓名用于电话/邮箱/学校/公司等）。',
      '3) 不为不同语义复用相同值（除非页面存在重复字段）。',
      '4) 输出严格 JSON，不要解释或 Markdown。',
      '输出: {"fills":[{"index":number,"key":string,"value":string}]}，key 必须在 allowed_keys 中。'
    ].join('\n');
    return [
      '系统说明:\n' + sys,
      'allowed_keys:\n' + JSON.stringify(allowedKeys),
      '页面字段(JSON)：\n' + JSON.stringify(compactFields),
      '简历索引(JSON canonical->value)：\n' + JSON.stringify(resumeIndex),
      '请只返回 JSON，格式: {"fills":[{"index":number,"key":string,"value":string}]}'
    ].join('\n\n');
  }

  // ===== V2 Prompt：分区+候选条目 =====
  function buildLLMPromptSections(sections, resumeData) {
    const resumeStruct = buildResumeStructured(resumeData);
    const allowedKeys = Object.keys(buildResumeIndex(resumeData));
    const compactSecs = sections.map(sec => {
      const candidates = (resumeStruct[sec.category] || resumeStruct['unknown'] || []).slice(0, 3);
      return {
        id: sec.id,
        title: sec.title,
        category: sec.category,
        fields: sec.fields.filter(f => f.isEmpty).map(({ index, tag, type, labels, placeholder, keyGuess, keyCandidates, options }) => ({ index, tag, type, labels, placeholder, keyGuess, keyCandidates, options })),
        candidates
      };
    });
    const sys = [
      '你是表单自动填写助手。',
      '任务：针对每个 section，仅为 isEmpty 的字段，从该 section 的 candidates 中选择最合适的值；禁止编造。',
      '规则：',
      '1) key 只能使用字段的 keyCandidates 中出现的键；若 keyCandidates 为空则使用 keyGuess；否则跳过。',
      '2) 不可为不同语义字段复用同一值（除页面重复）。',
      '3) options 字段必须填 options 中存在的值。',
      '4) 输出严格 JSON，不要解释。',
      '返回格式：{"sections":[{"id":"Sxxx","fills":[{"index":0,"key":"company_name","value":"阿里巴巴"}]}]}'
    ].join('\n');
    return [
      sys,
      'allowed_keys:\n' + JSON.stringify(allowedKeys),
      'sections:\n' + JSON.stringify(compactSecs)
    ].join('\n\n');
  }

  async function callLLMGenerate(prompt) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'LLM_GENERATE', prompt });
      if (!res || !res.ok) throw new Error(res?.error || '调用失败');
      return String(res.text || '');
    } catch (e) {
      throw e;
    }
  }

  function tryParseJSONFromText(txt) {
    if (!txt) return null;
    // 去除可能的代码块或多余文本
    const cleaned = txt.replace(/^```[a-z]*\n|```$/gi, '').trim();
    try { return JSON.parse(cleaned); } catch {}
    // 尝试提取第一个到最后一个大括号之间的 JSON（兼容前后有解释性文本）
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const slice = cleaned.slice(start, end + 1);
      try { return JSON.parse(slice); } catch {}
    }
    return null;
  }

  async function autoFillLLM() {
    if (!document.hasFocus()) { showToast('请在当前页面激活的标签页中操作'); return; }
    if (!STATE.open) setOpen(true);
    if (!STATE.data || STATE.data.length === 0) await loadData();

    const cfg = await getModelConfig();
    if (!cfg || !cfg.endpoint || !cfg.apiKey) {
      showToast('未配置模型，请点击“设置模型”或使用“规则填入”');
      return;
    }

    // 使用新分区抽取逻辑
    const { nodes, sections } = collectLLMSections();
    if (!sections.length) { showToast('未找到可识别的字段'); return; }

    const prompt = buildLLMPromptSections(sections, STATE.data);
    let txt = '';
    try {
      txt = await callLLMGenerate(prompt);
    } catch (e) {
      console.warn('LLM 调用失败', e);
      showToast('模型调用失败，可尝试“规则填入”');
      return;
    }
    const obj = tryParseJSONFromText(txt);
    if (!obj || !Array.isArray(obj.sections)) {
      showToast('模型响应异常，可尝试“规则填入”');
      return;
    }
        const resumeIdx = buildResumeIndex(STATE.data);
    const refined = refineLLMFillsSections(obj.sections, sections, resumeIdx);
    let filled = 0;
    refined.forEach(f => {
      const node = nodes[f.index];
      if (!node) return;
      if (fillElement(node, String(f.value || ''))) filled++;
    });
    showToast(filled > 0 ? `模型已填入 ${filled} 项` : '模型返回结果未能填入');
    showToast(filled > 0 ? `已自动填入 ${filled} 项（模型）` : '模型未匹配到可填入的字段');
  }

  // 事件绑定
  document.addEventListener('mouseover', trackHoverTarget, true);
  document.addEventListener('focusin', (e) => {
    if (isFillable(e.target)) {
      STATE.lastHoverEl = e.target;
      STATE.lastHoverTime = Date.now();
      STATE.stableHoverEl = e.target; // 聚焦即认为稳定目标
      STATE.lastActiveEl = e.target;
      STATE.lastActiveTime = Date.now();
    }
  }, true);

  modelBtn.addEventListener('click', () => {
    try {
      chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS', hash: '#model' });
    } catch {}
  });
  closeBtn.addEventListener('click', () => {
    setOpen(false);
    try { chrome.runtime.sendMessage({ type: 'SET_SIDEBAR_STATE', open: false }); } catch {}
  });
  addBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_EDITOR' });
  });
  llmBtn.addEventListener('click', async () => {
    if (llmBtn._loading) return;
    startButtonDots(llmBtn, '模型填入中');
    try {
      await autoFillLLM();
    } finally {
      stopButtonDots(llmBtn);
    }
  });
  ruleBtn.addEventListener('click', async () => {
    if (ruleBtn._loading) return;
    startButtonDots(ruleBtn, '规则填入中');
    try {
      await autoFillAll(false);
    } finally {
      stopButtonDots(ruleBtn);
    }
  });

  // 监听存储变化：数据更新或宽度更新时同步到侧边栏
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.resumeData) {
          const v = changes.resumeData.newValue;
          STATE.data = Array.isArray(v) ? v : [];
          render();
        }
        if (changes.sidebarWidth) {
          const w = changes.sidebarWidth.newValue;
          if (typeof w === 'number') applyWidth(w);
        }
      }
    });
  } catch {}

  // 扩展消息
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    // 仅在当前获得焦点的 frame 中响应，避免多 frame 打开多个面板造成误操作
    if (msg.type === 'APPLY_SIDEBAR_STATE') {
      if (!document.hasFocus()) return;
      setOpen(!!msg.open);
      return;
    }
    if (msg.type === 'TOGGLE_SIDEBAR') {
      if (!document.hasFocus()) return;
      const next = !STATE.open;
      setOpen(next);
      try { chrome.runtime.sendMessage({ type: 'SET_SIDEBAR_STATE', open: next }); } catch {}
      return;
    }
  });

  // 从后台恢复当前 Tab 的侧边栏可见状态（仅在当前获得焦点的 frame 应用）
  (async function restoreSidebarOpen() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_SIDEBAR_STATE' });
      if (res && res.open) {
        if (document.hasFocus()) {
          setOpen(true);
        } else {
          const onFocus = () => { setOpen(true); window.removeEventListener('focus', onFocus, true); };
          window.addEventListener('focus', onFocus, true);
        }
      }
    } catch {}
  })();

  // 初始：若后台标记为打开则恢复，否则不展示，等待点击图标
})();
