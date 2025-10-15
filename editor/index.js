'use strict';

(function() {
  const els = {
    importFile: document.getElementById('importFile'),
    exportBtn: document.getElementById('exportBtn'),
    saveBtn: document.getElementById('saveBtn'),
    addCatBtn: document.getElementById('addCatBtn'),
    renameCatBtn: document.getElementById('renameCatBtn'),
    delCatBtn: document.getElementById('delCatBtn'),
    catList: document.getElementById('catList'),
    catTitle: document.getElementById('catTitle'),
    addItemBtn: document.getElementById('addItemBtn'),
    itemForm: document.getElementById('itemForm'),
    itemLabel: document.getElementById('itemLabel'),
    itemValue: document.getElementById('itemValue'),
    confirmItemBtn: document.getElementById('confirmItemBtn'),
    cancelItemBtn: document.getElementById('cancelItemBtn'),
    itemTbody: document.getElementById('itemTbody'),
    itemRowTpl: document.getElementById('itemRowTpl'),
  };

  const STATE = {
    data: [],
    activeCatId: null,
    editingIndex: null, // null 添加；数字 编辑
  };

  function uid(prefix = 'id') {
    return prefix + '_' + Math.random().toString(36).slice(2, 8) + '_' + Date.now().toString(36);
  }
  function excerpt(v, n = 60) {
    if (v == null) return '';
    const s = String(v).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  // 拖拽排序辅助
  let dragCatIndex = null;
  let catDragActive = false;
  let dragItemIndex = null;
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function reorderInPlace(arr, from, to) {
    if (!Array.isArray(arr)) return;
    if (from === to || from < 0 || to < 0 || from >= arr.length || to > arr.length) return;
    const [m] = arr.splice(from, 1);
    arr.splice(to, 0, m);
  }

  async function loadData() {
    try {
      const { resumeData } = await chrome.storage.local.get('resumeData');
      STATE.data = Array.isArray(resumeData) ? resumeData : [];
      if (!STATE.activeCatId && STATE.data[0]) STATE.activeCatId = STATE.data[0].id || null;
      renderCats();
      renderItems();
    } catch (e) {
      console.error('读取数据失败', e);
      STATE.data = [];
      renderCats();
      renderItems();
    }
  }

  async function saveData() {
    try {
      await chrome.storage.local.set({ resumeData: STATE.data });
      toast('已保存');
    } catch (e) {
      alert('保存失败: ' + e);
    }
  }

  function toast(msg) {
    // 简单的原生提示
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.position = 'fixed';
    t.style.right = '16px';
    t.style.bottom = '16px';
    t.style.background = 'rgba(0,0,0,.82)';
    t.style.color = '#fff';
    t.style.padding = '8px 12px';
    t.style.borderRadius = '8px';
    t.style.fontSize = '12px';
    t.style.zIndex = '9999';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1400);
  }

  function getActiveCat() {
    return STATE.data.find(c => c.id === STATE.activeCatId) || null;
  }

  function setActiveCat(id) {
    STATE.activeCatId = id;
    STATE.editingIndex = null;
    renderCats();
    renderItems();
  }

  function renderCats() {
    els.catList.innerHTML = '';
    (STATE.data || []).forEach((cat, idx) => {
      const li = document.createElement('li');
      li.textContent = cat.name || cat.id || '未命名分类';
      li.dataset.id = cat.id;
      li.draggable = true;
      if (cat.id === STATE.activeCatId) li.classList.add('active');
      li.addEventListener('click', (e) => {
        if (catDragActive) { e.preventDefault(); return; }
        setActiveCat(cat.id);
      });
      li.addEventListener('dragstart', (e) => {
        dragCatIndex = idx;
        catDragActive = true;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', cat.id);
        li.classList.add('dragging');
      });
      li.addEventListener('dragend', () => {
        li.classList.remove('dragging');
        dragCatIndex = null;
        setTimeout(() => { catDragActive = false; }, 0);
      });
      li.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      });
      li.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (dragCatIndex == null) return;
        const rect = li.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        let to = idx + (before ? 0 : 1);
        const from = dragCatIndex;
        if (to > from) to--; // 调整因移除后的索引偏移
        to = clamp(to, 0, STATE.data.length);
        if (from === to) return;
        reorderInPlace(STATE.data, from, to);
        // 保持当前选中分类不变
        renderCats();
        renderItems();
        await chrome.storage.local.set({ resumeData: STATE.data });
        toast('已保存');
        setTimeout(() => { catDragActive = false; }, 0);
      });
      els.catList.appendChild(li);
    });
  }

  function renderItems() {
    const cat = getActiveCat();
    els.catTitle.textContent = cat ? (cat.name || '未命名分类') : '未选择分类';
    els.itemTbody.innerHTML = '';
    if (!cat) return;
    (cat.items || []).forEach((it, idx) => {
      const tr = els.itemRowTpl.content.firstElementChild.cloneNode(true);
      tr.draggable = true;
      tr.dataset.index = String(idx);
      tr.querySelector('.item-label').textContent = String(it.label ?? it.id ?? '') || '(未命名)';
      tr.querySelector('.item-value').textContent = excerpt(it.value ?? '');
      const actions = tr.querySelector('.item-actions');
      actions.querySelector('[data-act="edit"]').addEventListener('click', () => startEditItem(idx));
      actions.querySelector('[data-act="del"]').addEventListener('click', () => deleteItem(idx));
      tr.addEventListener('dragstart', (e) => {
        dragItemIndex = idx;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', it.id || 'item');
        tr.classList.add('dragging');
      });
      tr.addEventListener('dragend', () => {
        tr.classList.remove('dragging');
        dragItemIndex = null;
      });
      tr.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      });
      tr.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (dragItemIndex == null) return;
        const rect = tr.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        let to = idx + (before ? 0 : 1);
        const from = dragItemIndex;
        if (to > from) to--; // 移除后的索引偏移
        to = clamp(to, 0, cat.items.length);
        if (from === to) return;
        reorderInPlace(cat.items, from, to);
        renderItems();
        await chrome.storage.local.set({ resumeData: STATE.data });
        toast('已保存');
      });
      els.itemTbody.appendChild(tr);
    });
  }

  function startAddItem() {
    STATE.editingIndex = null;
    els.itemLabel.value = '';
    els.itemValue.value = '';
    els.itemForm.classList.remove('hidden');
    els.itemLabel.focus();
  }

  function startEditItem(index) {
    const cat = getActiveCat();
    if (!cat) return;
    const it = cat.items[index];
    STATE.editingIndex = index;
    els.itemLabel.value = String(it.label ?? it.id ?? '');
    els.itemValue.value = String(it.value ?? '');
    els.itemForm.classList.remove('hidden');
    els.itemLabel.focus();
  }

  function cancelEditItem() {
    STATE.editingIndex = null;
    els.itemForm.classList.add('hidden');
  }

  function confirmItem() {
    const label = els.itemLabel.value.trim();
    const value = els.itemValue.value;
    if (!label) { alert('请填写名称'); return; }
    const cat = getActiveCat();
    if (!cat) return;
    if (!Array.isArray(cat.items)) cat.items = [];
    if (STATE.editingIndex == null) {
      cat.items.push({ id: uid('item'), label, value });
    } else {
      const it = cat.items[STATE.editingIndex];
      it.label = label; it.value = value;
    }
    STATE.editingIndex = null;
    els.itemForm.classList.add('hidden');
    renderItems();
  }

  function addCat() {
    const name = prompt('分类名称：', '新分类');
    if (!name) return;
    const id = uid('cat');
    STATE.data.push({ id, name, items: [] });
    setActiveCat(id);
  }

  function renameCat() {
    const cat = getActiveCat();
    if (!cat) { alert('请先选择分类'); return; }
    const name = prompt('重命名分类：', cat.name || '');
    if (!name) return;
    cat.name = name;
    renderCats();
    renderItems();
  }

  function deleteCat() {
    const cat = getActiveCat();
    if (!cat) { alert('请先选择分类'); return; }
    if (!confirm('确定删除该分类及其所有条目？')) return;
    const idx = STATE.data.findIndex(c => c.id === cat.id);
    if (idx >= 0) STATE.data.splice(idx, 1);
    STATE.activeCatId = STATE.data[0]?.id || null;
    renderCats();
    renderItems();
  }

  function deleteItem(index) {
    const cat = getActiveCat();
    if (!cat) return;
    if (!confirm('确定删除该条目？')) return;
    cat.items.splice(index, 1);
    renderItems();
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(STATE.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'resume_data.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(reader.result);
        if (!Array.isArray(obj)) throw new Error('JSON 须为数组（分类列表）');
        STATE.data = obj.map(cat => ({
          id: String(cat.id || uid('cat')),
          name: String(cat.name || '未命名分类'),
          items: Array.isArray(cat.items) ? cat.items.map(it => ({
            id: String(it.id || uid('item')),
            label: String(it.label || ''),
            value: String(it.value || ''),
          })) : []
        }));
        STATE.activeCatId = STATE.data[0]?.id || null;
        renderCats();
        renderItems();
        toast('已导入，记得保存');
      } catch (e) {
        alert('导入失败：' + e);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  // 绑定事件
  els.addItemBtn.addEventListener('click', startAddItem);
  els.confirmItemBtn.addEventListener('click', confirmItem);
  els.cancelItemBtn.addEventListener('click', cancelEditItem);

  els.addCatBtn.addEventListener('click', addCat);
  els.renameCatBtn.addEventListener('click', renameCat);
  els.delCatBtn.addEventListener('click', deleteCat);

  els.exportBtn.addEventListener('click', exportJSON);
  els.importFile.addEventListener('change', () => importJSON(els.importFile.files[0]));
  els.saveBtn.addEventListener('click', saveData);

  // 初始化
  loadData();
})();
