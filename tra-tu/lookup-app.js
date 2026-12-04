(() => {
  'use strict';
  const input = document.getElementById('q'), list = document.getElementById('list'), more = document.getElementById('more');
  const state = document.getElementById('state'), clear = document.getElementById('clear'), sourceState = document.getElementById('source-state');
  const groupPicker = document.getElementById('group-picker'), groupButtons = document.getElementById('group-buttons');
  const comparePanel = document.getElementById('compare-panel'), compareTitle = document.getElementById('compare-title');
  const compareStatus = document.getElementById('compare-status'), compareGrid = document.getElementById('compare-grid');
  const clearComparison = document.getElementById('clear-comparison');
  const retry = document.getElementById('retry-source'), checks = [...document.querySelectorAll('#fields input')];
  const modeButtons = [...document.querySelectorAll('.mode-btn')], themeButtons = [...document.querySelectorAll('.theme-btn')];
  let visible = checks.filter(c => c.checked).map(c => c.name), mode = 'exact', request = 0, composing = false, timer;
  let resultGroups = [], activeGroup = 'all', busy = false, sources = [], validationMessage = '';
  let selectedTerms = [], comparisonCatalog = new Map();
  const maxGroups = 10;
  const worker = new Worker('lookup-worker.js?v=4');
  const rows = JSON.parse(document.getElementById('data').textContent);
  worker.postMessage({ type: 'init', rows, hanViet: window.HSK5_HAN_VIET_DATA?.rows || [] });
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function parseQueries() {
    const seen = new Set();
    return input.value.split(/[,，]/u).map(value => value.trim()).filter(value => {
      const key = value.normalize('NFC').toLocaleLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    });
  }
  function getVisibleGroups() { return activeGroup === 'all' ? resultGroups : resultGroups.filter(group => group.id === activeGroup); }
  function updateState() {
    const total = resultGroups.reduce((sum, group) => sum + group.count, 0);
    const shown = resultGroups.length > 1 ? `${total.toLocaleString('vi-VN')} từ · ${resultGroups.length} nhóm` : `${total.toLocaleString('vi-VN')} kết quả`;
    state.textContent = busy && !total ? 'Đang tìm…' : `${mode === 'exact' ? 'Chính xác' : 'Thông minh'} · ${shown}`;
  }
  function renderGroupPicker() {
    groupPicker.hidden = resultGroups.length < 2 || !!validationMessage;
    groupButtons.replaceChildren();
    if (groupPicker.hidden) return;
    const addButton = (id, label) => {
      const button = el('button', 'group-btn', label);
      button.type = 'button'; button.dataset.group = id;
      button.setAttribute('aria-pressed', String(activeGroup === id));
      groupButtons.append(button);
    };
    const total = resultGroups.reduce((sum, group) => sum + group.count, 0);
    addButton('all', `Tất cả (${total})`);
    for (const group of resultGroups) addButton(group.id, `${group.query} (${group.count})`);
  }
  function comparisonKey(row) { return row[1]; }
  function comparisonCard(row) {
    const card = el('article', 'comparison-card'), top = el('div', 'comparison-top'), head = el('div', 'comparison-wordhead');
    if (visible.includes('hanzi')) head.append(el('span', 'comparison-hanzi', row[1]));
    if (visible.includes('pinyin')) head.append(el('span', 'pinyin', row[0]));
    if (head.childNodes.length) top.append(head);
    const remove = el('button', 'compare-remove', 'Bỏ chọn');
    remove.type = 'button'; remove.dataset.compareKey = comparisonKey(row);
    remove.setAttribute('aria-label', `Bỏ ${row[1]} khỏi so sánh`);
    top.append(remove); card.append(top);
    if (visible.includes('hv') && row[5]) { const line = el('div', 'posline hanviet'); line.append(el('span', 'pos-label', 'Hán–Việt'), el('span', 'pos-value', row[5])); card.append(line); }
    if (visible.includes('pos') && row[4]) { const line = el('div', 'posline'); line.append(el('span', 'pos-label', 'Từ loại'), el('span', 'pos-value', row[4])); card.append(line); }
    const body = el('div', 'meanings');
    for (const [field, label, value] of [['vi', 'VI', row[2]], ['en', 'EN', row[3]]]) {
      if (visible.includes(field) && value) { const line = el('div', 'definition ' + field); line.append(el('span', 'lang', label), el('span', 'meaning', value)); body.append(line); }
    }
    if (body.childNodes.length) card.append(body);
    return card;
  }
  function renderComparison() {
    comparePanel.hidden = selectedTerms.length === 0;
    compareTitle.textContent = `So sánh từ (${selectedTerms.length}/2)`;
    compareStatus.textContent = selectedTerms.length === 1 ? 'Chọn thêm một từ trong kết quả để đặt cạnh nhau.' : 'Hai từ được đặt cạnh nhau để đối chiếu.';
    compareGrid.replaceChildren();
    for (const term of selectedTerms) compareGrid.append(comparisonCard(term.row));
    if (selectedTerms.length === 1) compareGrid.append(el('div', 'compare-placeholder', 'Chọn thêm một từ'));
  }
  function makeCard(r, groupId) {
    const card = el('article', 'result'), head = el('div', 'wordhead');
    const key = comparisonKey(r);
    comparisonCatalog.set(key, r);
    card.dataset.source = r[6] < 0 ? 'legacy' : r[6] === 0 ? 'hanzivoice' : 'context';
    card.dataset.word = r[1];
    if (groupId !== undefined) card.dataset.group = groupId;
    if (visible.includes('hanzi')) head.append(el('span', 'hanzi', r[1]));
    if (visible.includes('pinyin')) head.append(el('span', 'pinyin', r[0]));
    if (head.childNodes.length) card.append(head);
    card.append(el('div', 'source-label', r[6] < 0 ? 'Kho trước · 7.126 mục' : sources[r[6]] || 'HanziVoice'));
    if (visible.includes('hv') && r[5]) { const row = el('div', 'posline hanviet'); row.append(el('span', 'pos-label', 'Hán–Việt'), el('span', 'pos-value', r[5])); card.append(row); }
    if (visible.includes('pos') && r[4]) { const row = el('div', 'posline'); row.append(el('span', 'pos-label', 'Từ loại'), el('span', 'pos-value', r[4])); card.append(row); }
    const body = el('div', 'meanings');
    for (const [field, label, value] of [['vi', 'VI', r[2]], ['en', 'EN', r[3]]]) {
      if (visible.includes(field) && value) { const d = el('div', 'definition ' + field); d.append(el('span', 'lang', label), el('span', 'meaning', value)); body.append(d); }
    }
    if (body.childNodes.length) card.append(body);
    const actions = el('div', 'result-actions');
    const selected = selectedTerms.some(term => term.key === key);
    const compare = el('button', 'compare-toggle', selected ? 'Đã chọn' : 'So sánh');
    compare.type = 'button'; compare.dataset.compareKey = key;
    compare.setAttribute('aria-pressed', String(selected));
    compare.setAttribute('aria-label', `${selected ? 'Bỏ chọn' : 'Chọn'} ${r[1]} để so sánh`);
    actions.append(compare); card.append(actions);
    return card;
  }
  function render() {
    comparisonCatalog = new Map();
    renderComparison();
    list.replaceChildren();
    list.classList.toggle('grouped', resultGroups.length > 1);
    if (!input.value.trim()) { list.append(el('div', 'blank', 'Gõ từ cần tra vào ô phía trên.')); more.hidden = true; return; }
    if (validationMessage) { list.append(el('div', 'blank', validationMessage)); more.hidden = true; return; }
    if (!busy && !resultGroups.some(group => group.count)) { list.append(el('div', 'blank', 'Không tìm thấy từ trong các nguồn đã nạp.')); more.hidden = true; return; }
    const visibleGroups = getVisibleGroups();
    const hasRows = visibleGroups.some(group => group.rows.length);
    if (!hasRows && busy) { list.append(el('div', 'blank', 'Đang tìm…')); more.hidden = true; return; }
    const frag = document.createDocumentFragment();
    for (const group of visibleGroups) {
      if (resultGroups.length === 1) {
        for (const row of group.rows) frag.append(makeCard(row, group.id));
        continue;
      }
      const section = el('section', 'result-group');
      const heading = el('h2', 'group-heading', `${group.query} · ${group.count} từ`);
      section.append(heading);
      const cards = el('div', 'group-results');
      for (const row of group.rows) cards.append(makeCard(row, group.id));
      if (!group.count) cards.append(el('div', 'group-empty', 'Không tìm thấy cụm này.'));
      section.append(cards); frag.append(section);
    }
    list.append(frag);
    more.hidden = !visibleGroups.some(group => group.rows.length < group.count);
    more.disabled = busy;
  }
  function search(immediate = false) {
    clearTimeout(timer);
    const query = input.value.trim();
    clear.hidden = !query;
    const id = ++request;
    validationMessage = '';
    const queries = parseQueries();
    if (queries.length > maxGroups) validationMessage = `Tra tối đa ${maxGroups} cụm mỗi lần để giữ tốc độ.`;
    resultGroups = validationMessage ? [] : queries.map((value, index) => ({ id: String(index), query: value, rows: [], count: 0 }));
    activeGroup = 'all'; busy = !!query && !validationMessage;
    list.setAttribute('aria-busy', String(busy));
    state.textContent = query ? (validationMessage || 'Đang tìm…') : 'Nhập từ để bắt đầu tra.';
    renderGroupPicker();
    render();
    if (queries.length && !validationMessage) timer = setTimeout(() => worker.postMessage({ type: 'search-batch', groups: resultGroups.map(({ id: groupId, query: value }) => ({ id: groupId, query: value })), mode, request: id }), immediate ? 0 : 100);
  }
  worker.onmessage = e => {
    const message = e.data;
    if (message.type === 'loading') { sourceState.textContent = 'Đang nạp HanziVoice mới. Kho trước vẫn có thể tra.'; retry.hidden = true; }
    if (message.type === 'load-error') { sourceState.textContent = 'Chưa nạp được HanziVoice mới. Đang dùng kho trước.'; retry.hidden = false; }
    if (message.type === 'ready') {
      sources = message.sources;
      sourceState.textContent = 'Ưu tiên HanziVoice · ' + message.count.toLocaleString('vi-VN') + ' mục. Kho trước được giữ để bổ sung.';
      document.getElementById('dictionary-count').textContent = message.count.toLocaleString('vi-VN') + ' mục mới';
      retry.hidden = true;
      if (!composing) search(true);
    }
    if (message.type === 'results-batch' && message.request === request) {
      const groups = new Map(message.groups.map(group => [group.id, group]));
      resultGroups = resultGroups.map(group => ({ ...group, ...(groups.get(group.id) || {}) }));
      busy = false;
      list.setAttribute('aria-busy', 'false');
      updateState(); renderGroupPicker();
      render();
    }
    if (message.type === 'more-batch' && message.request === request) {
      const groups = new Map(message.groups.map(group => [group.id, group]));
      resultGroups = resultGroups.map(group => {
        const moreGroup = groups.get(group.id);
        return moreGroup ? { ...group, rows: [...group.rows, ...moreGroup.rows] } : group;
      });
      busy = false; updateState(); renderGroupPicker();
      render();
    }
  };
  worker.onerror = () => { busy = false; state.textContent = 'Không mở được bộ tìm kiếm. Vui lòng tải lại trang.'; list.setAttribute('aria-busy', 'false'); render(); };
  retry.addEventListener('click', () => worker.postMessage({ type: 'retry' }));
  for (const button of modeButtons) button.addEventListener('click', () => {
    mode = button.dataset.mode;
    for (const b of modeButtons) b.setAttribute('aria-pressed', String(b === button));
    document.getElementById('mode-help').firstChild.textContent = mode === 'exact' ? 'Chính xác: gõ có dấu để phân biệt nghĩa (ngọc ≠ ngốc); gõ không dấu để tìm rộng hơn. Pinyin có dấu/số thanh sẽ khớp đúng thanh. ' : 'Thông minh: tìm cả cụm liên quan nhưng vẫn phân biệt dấu bạn đã gõ. Từ khớp chính xác đứng trước; cùng mức khớp ưu tiên HanziVoice mới. ';
    search(true);
  });
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.theme === document.documentElement.dataset.theme));
    button.addEventListener('click', () => {
      document.documentElement.dataset.theme = button.dataset.theme;
      for (const b of themeButtons) b.setAttribute('aria-pressed', String(b === button));
      try { localStorage.setItem('hsk5-7126-lookup-theme', button.dataset.theme); } catch (_) {}
    });
  }
  checks.forEach(c => c.addEventListener('change', () => { const picked = checks.filter(x => x.checked).map(x => x.name); if (!picked.length) { c.checked = true; return; } visible = picked; render(); }));
  groupButtons.addEventListener('click', event => {
    const button = event.target.closest('button[data-group]');
    if (!button) return;
    activeGroup = button.dataset.group;
    renderGroupPicker(); render();
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('button.compare-toggle');
    if (!button) return;
    const key = button.dataset.compareKey, selectedIndex = selectedTerms.findIndex(term => term.key === key);
    if (selectedIndex >= 0) selectedTerms.splice(selectedIndex, 1);
    else {
      const row = comparisonCatalog.get(key);
      if (!row) return;
      if (selectedTerms.length >= 2) {
        compareStatus.textContent = 'Đã chọn đủ 2 từ. Bỏ chọn một từ trước khi chọn từ khác.';
        return;
      }
      selectedTerms.push({ key, row });
    }
    render();
    if (selectedTerms.length === 2) comparePanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  compareGrid.addEventListener('click', event => {
    const button = event.target.closest('button.compare-remove');
    if (!button) return;
    selectedTerms = selectedTerms.filter(term => term.key !== button.dataset.compareKey);
    render();
  });
  clearComparison.addEventListener('click', () => { selectedTerms = []; render(); });
  input.addEventListener('compositionstart', () => { composing = true; clearTimeout(timer); request++; });
  input.addEventListener('compositionend', () => { composing = false; search(); });
  input.addEventListener('input', e => { if (!composing && !e.isComposing) search(); });
  clear.addEventListener('click', () => { input.value = ''; search(); input.focus(); });
  more.addEventListener('click', () => {
    if (busy) return;
    const groups = getVisibleGroups().filter(group => group.rows.length < group.count).map(group => ({ id: group.id, offset: group.rows.length }));
    if (!groups.length) return;
    busy = true; more.disabled = true;
    worker.postMessage({ type: 'more-batch', request, groups });
  });
  document.querySelectorAll('.example').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.term; search(true); input.focus(); }));
})();
