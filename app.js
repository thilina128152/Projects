(function () {
  const STORAGE_KEY = 'apple_today_tasks_v1';
  const AI_LOG_KEY = 'apple_today_ai_logs_v1';
  const THEME_KEY = 'apple_today_theme_v1';
  const RING_CIRC = 226.19;
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  let tasks = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  let aiLogs = JSON.parse(localStorage.getItem(AI_LOG_KEY) || '[]');
  let selectedTool = 'ChatGPT';
  let filter = 'all';
  let selectedPriority = 'low';
  let historyOpen = false;
  let askOpen = false;
  let searchQuery = '';

  const $ = sel => document.querySelector(sel);
  const list = $('#list');
  const taskInput = $('#taskInput');
  const addBtn = $('#addBtn');
  const timeInput = $('#timeInput');

  function toDateStr(d) {
    const y = d.getFullYear(), m = (d.getMonth() + 1).toString().padStart(2, '0'), day = d.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  let todayStr = toDateStr(new Date());

  // ---- Theme ----
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('#themeToggle').textContent = t === 'dark' ? '☀️' : '🌙';
    localStorage.setItem(THEME_KEY, t);
  }
  const savedTheme = localStorage.getItem(THEME_KEY) ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);
  $('#themeToggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // ---- Date header ----
  function updateDateHeader() {
    const now = new Date();
    $('#dateLabel').textContent = `${dayNames[now.getDay()]}, ${monthNames[now.getMonth()]} ${now.getDate()}`;
    const hour = now.getHours();
    $('#greeting').textContent = hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
  }
  updateDateHeader();

  // check for midnight rollover so "today" always stays accurate
  setInterval(() => {
    const cur = toDateStr(new Date());
    if (cur !== todayStr) {
      todayStr = cur;
      updateDateHeader();
      render();
      renderAiLogs();
      if (historyOpen) renderHistory();
    }
  }, 30000);

  // ---- AI tool chips ----
  document.querySelectorAll('.tool-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.tool-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedTool = chip.dataset.tool;
    });
  });

  const aiNoteInput = $('#aiNoteInput');
  const aiLogBtn = $('#aiLogBtn');
  aiNoteInput.addEventListener('input', () => { aiLogBtn.disabled = !aiNoteInput.value.trim(); });
  aiNoteInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !aiLogBtn.disabled) addAiLog(); });
  aiLogBtn.addEventListener('click', addAiLog);

  function addAiLog() {
    const note = aiNoteInput.value.trim();
    if (!note) return;
    aiLogs.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      tool: selectedTool,
      note,
      date: todayStr,
      createdAt: Date.now()
    });
    aiNoteInput.value = '';
    aiLogBtn.disabled = true;
    saveAiLogs(); renderAiLogs();
  }

  function removeAiLog(id) {
    aiLogs = aiLogs.filter(l => l.id !== id);
    saveAiLogs(); renderAiLogs();
  }

  function toolColor(tool) {
    return { ChatGPT: '#10A37F', Gemini: '#4285F4', Claude: '#D97757', Other: '#8A8A8E' }[tool] || '#8A8A8E';
  }

  function renderAiLogs() {
    const holder = $('#aiLogList');
    const todays = aiLogs.filter(l => (l.date || todayStr) === todayStr);
    holder.innerHTML = '';
    if (todays.length === 0) {
      holder.innerHTML = `<div style="font-size:13px;color:var(--text-tertiary);padding:2px 2px;">Nothing logged yet today</div>`;
      return;
    }
    todays.forEach((l, i) => {
      const el = document.createElement('div');
      el.className = 'ai-log-entry';
      el.style.animationDelay = (i * 30) + 'ms';
      el.innerHTML = `
        <span class="tool-dot" style="background:${toolColor(l.tool)}"></span>
        <span class="tool-name">${escapeHtml(l.tool)}</span>
        <span class="note-text">${escapeHtml(l.note)}</span>
        <button class="log-del" aria-label="Delete log">✕</button>
      `;
      el.querySelector('.log-del').addEventListener('click', () => removeAiLog(l.id));
      holder.appendChild(el);
    });
  }
  document.querySelectorAll('.chip[data-priority]').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip[data-priority]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedPriority = chip.dataset.priority;
    });
  });

  // ---- Filter tabs ----
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      filter = tab.dataset.filter;
      render();
    });
  });

  // ---- Add task ----
  taskInput.addEventListener('input', () => { addBtn.disabled = !taskInput.value.trim(); });
  taskInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
  addBtn.addEventListener('click', addTask);

  function addTask() {
    const text = taskInput.value.trim();
    if (!text) return;
    tasks.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text,
      done: false,
      priority: selectedPriority,
      time: timeInput.value || null,
      date: todayStr,
      createdAt: Date.now()
    });
    taskInput.value = '';
    timeInput.value = '';
    addBtn.disabled = true;
    save(); render();
  }

  let savePulseTimer = null;
  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    localStorage.setItem(STORAGE_KEY + '_savedAt', Date.now().toString());
    pulseSaved();
  }
  function saveAiLogs() {
    localStorage.setItem(AI_LOG_KEY, JSON.stringify(aiLogs));
    pulseSaved();
  }
  function pulseSaved() {
    const el = $('#savePulse');
    el.classList.add('show');
    clearTimeout(savePulseTimer);
    savePulseTimer = setTimeout(() => el.classList.remove('show'), 1100);
  }

  function getTodayTasks() {
    return tasks.filter(t => (t.date || todayStr) === todayStr);
  }

  function toggleDone(id) {
    const t = tasks.find(t => t.id === id);
    if (!t) return;
    t.done = !t.done;
    save();
    render();
    if (historyOpen) renderHistory();
    if (t.done && (t.date || todayStr) === todayStr) {
      const todays = getTodayTasks();
      const allDone = todays.length > 0 && todays.every(x => x.done);
      if (allDone) burstConfetti();
    }
  }

  let pendingDelete = null; // { task, index }
  let undoTimer = null;

  function removeTask(id) {
    const el = document.querySelector(`[data-id="${id}"]`);
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return;
    const finish = () => {
      pendingDelete = { task: tasks[idx], index: idx };
      tasks = tasks.filter(t => t.id !== id);
      save(); render();
      if (historyOpen) renderHistory();
      showUndoToast(`"${truncate(pendingDelete.task.text)}" deleted`);
    };
    if (el) {
      el.classList.add('removing');
      setTimeout(finish, 320);
    } else {
      finish();
    }
  }

  function truncate(str, n = 28) { return str.length > n ? str.slice(0, n - 1) + '…' : str; }

  function showUndoToast(msg) {
    clearTimeout(undoTimer);
    $('#toastMsg').textContent = msg;
    $('#undoToast').classList.add('show');
    undoTimer = setTimeout(() => {
      $('#undoToast').classList.remove('show');
      pendingDelete = null;
    }, 5000);
  }

  $('#toastUndoBtn').addEventListener('click', () => {
    if (!pendingDelete) return;
    clearTimeout(undoTimer);
    tasks.splice(Math.min(pendingDelete.index, tasks.length), 0, pendingDelete.task);
    pendingDelete = null;
    save(); render();
    if (historyOpen) renderHistory();
    $('#undoToast').classList.remove('show');
  });

  function checkIcon() {
    return `<svg viewBox="0 0 24 24" fill="none"><path d="M4 12.5L9.5 18L20 6" stroke="white" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function formatTime(t) {
    if (!t) return null;
    const [h, m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function createTaskEl(t, index) {
    const div = document.createElement('div');
    div.className = 'task' + (t.done ? ' done' : '');
    div.style.animationDelay = (index * 35) + 'ms';
    div.dataset.id = t.id;
    const timeBadge = t.time ? `<span class="badge time">🕐 ${formatTime(t.time)}</span>` : '';
    const prioLabel = t.priority.charAt(0).toUpperCase() + t.priority.slice(1);
    div.innerHTML = `
      <div class="checkbox" role="checkbox" aria-checked="${t.done}">${checkIcon()}</div>
      <div class="task-body">
        <div class="task-title" spellcheck="false">${escapeHtml(t.text)}</div>
        <div class="task-meta">
          <span class="badge ${t.priority}"><span class="dot" style="background:currentColor"></span>${prioLabel}</span>
          ${timeBadge}
        </div>
      </div>
      <div class="task-actions">
        <button class="edit-btn" aria-label="Edit task">✎</button>
        <button class="del-btn" aria-label="Delete task">✕</button>
      </div>
    `;
    const titleEl = div.querySelector('.task-title');
    div.querySelector('.checkbox').addEventListener('click', () => toggleDone(t.id));
    div.querySelector('.del-btn').addEventListener('click', (e) => { e.stopPropagation(); removeTask(t.id); });
    div.querySelector('.edit-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      startEdit(t.id, titleEl);
    });
    titleEl.addEventListener('dblclick', () => startEdit(t.id, titleEl));
    return div;
  }

  function startEdit(id, titleEl) {
    if (titleEl.getAttribute('contenteditable') === 'true') return;
    titleEl.setAttribute('contenteditable', 'true');
    titleEl.focus();
    document.execCommand && placeCursorAtEnd(titleEl);
    const finish = (commit) => {
      titleEl.removeAttribute('contenteditable');
      titleEl.removeEventListener('blur', onBlur);
      titleEl.removeEventListener('keydown', onKeydown);
      if (commit) {
        const newText = titleEl.textContent.trim();
        const t = tasks.find(x => x.id === id);
        if (t && newText) {
          t.text = newText;
          save();
        } else {
          render(); if (historyOpen) renderHistory();
        }
      }
    };
    const onBlur = () => finish(true);
    const onKeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); titleEl.textContent = tasks.find(x => x.id === id).text; titleEl.blur(); }
    };
    titleEl.addEventListener('blur', onBlur);
    titleEl.addEventListener('keydown', onKeydown);
  }

  function placeCursorAtEnd(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function render() {
    const todayTasks = getTodayTasks();
    let visible = todayTasks;
    if (filter === 'active') visible = todayTasks.filter(t => !t.done);
    if (filter === 'done') visible = todayTasks.filter(t => t.done);
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      visible = visible.filter(t => t.text.toLowerCase().includes(q));
    }

    list.innerHTML = '';
    if (visible.length === 0) {
      if (searchQuery) {
        list.innerHTML = `<div class="no-results">No tasks match "${escapeHtml(searchQuery)}"</div>`;
      } else {
        const emptyMsgs = {
          all: ['📝', 'No tasks yet', 'Add something above to get your day started'],
          active: ['🎉', 'All caught up', 'No active tasks — nice work'],
          done: ['⬜', 'Nothing done yet', 'Complete a task to see it here']
        };
        const [icon, title, sub] = emptyMsgs[filter];
        list.innerHTML = `<div class="empty"><div class="empty-icon">${icon}</div><div class="empty-title">${title}</div><div class="empty-sub">${sub}</div></div>`;
      }
    } else {
      visible.forEach((t, i) => list.appendChild(createTaskEl(t, i)));
    }
    updateHero(todayTasks);
  }

  $('#searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    $('#searchClear').style.display = searchQuery ? 'flex' : 'none';
    render();
  });
  $('#searchClear').addEventListener('click', () => {
    searchQuery = '';
    $('#searchInput').value = '';
    $('#searchClear').style.display = 'none';
    render();
  });

  function updateHero(todayTasks) {
    const total = todayTasks.length;
    const done = todayTasks.filter(t => t.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    const offset = RING_CIRC - (RING_CIRC * pct / 100);
    $('#ringFg').style.strokeDashoffset = offset;
    $('#ringPct').textContent = pct + '%';
    $('#ringFg').style.stroke = pct === 100 ? 'var(--green)' : 'var(--accent)';

    const big = $('#heroBig'), small = $('#heroSmall');
    if (total === 0) {
      big.textContent = 'No tasks yet';
      small.textContent = 'Add something to get started';
    } else if (pct === 100) {
      big.textContent = 'All done! 🎉';
      small.textContent = `You completed all ${total} task${total > 1 ? 's' : ''} today`;
    } else {
      big.textContent = `${done} of ${total} complete`;
      small.textContent = `${total - done} task${total - done > 1 ? 's' : ''} remaining today`;
    }
  }

  function burstConfetti() {
    const colors = ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#007AFF', '#AF52DE'];
    const wrap = document.createElement('div');
    wrap.className = 'confetti';
    const cx = window.innerWidth / 2, cy = 160;
    for (let i = 0; i < 40; i++) {
      const s = document.createElement('span');
      const angle = Math.random() * Math.PI * 2;
      const dist = 120 + Math.random() * 180;
      const x = Math.cos(angle) * dist, y = Math.sin(angle) * dist - 60;
      s.style.setProperty('--end', `translate(${x}px, ${y}px)`);
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      s.style.background = colors[Math.floor(Math.random() * colors.length)];
      s.style.animationDelay = (Math.random() * 120) + 'ms';
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 1200);
  }

  // ---------- History ----------
  function dayLabel(dateStr) {
    if (dateStr === todayStr) return 'Today';
    const yest = new Date(); yest.setDate(yest.getDate() - 1);
    if (dateStr === toDateStr(yest)) return 'Yesterday';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const sameYear = y === new Date().getFullYear();
    return dayNames[dt.getDay()] + ', ' + monthNames[dt.getMonth()] + ' ' + dt.getDate() + (sameYear ? '' : ', ' + y);
  }

  function computeStreak() {
    const doneDates = new Set(tasks.filter(t => t.done).map(t => t.date || todayStr));
    let streak = 0;
    let cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    if (!doneDates.has(toDateStr(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (doneDates.has(toDateStr(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function renderHistory() {
    const body = $('#sheetBody');
    body.innerHTML = '';

    const pastTasks = tasks.filter(t => (t.date || todayStr) !== todayStr);
    const pastAiLogs = aiLogs.filter(l => (l.date || todayStr) !== todayStr);
    const streak = computeStreak();
    const allTimeDone = tasks.filter(t => t.done).length;
    const activeDays = new Set(tasks.map(t => t.date || todayStr)).size;

    const stats = document.createElement('div');
    stats.className = 'stats-row';
    stats.innerHTML = `
      <div class="stat-card"><div class="stat-num">${streak}🔥</div><div class="stat-label">Day Streak</div></div>
      <div class="stat-card"><div class="stat-num">${allTimeDone}</div><div class="stat-label">Completed</div></div>
      <div class="stat-card"><div class="stat-num">${activeDays}</div><div class="stat-label">Days Tracked</div></div>
    `;
    body.appendChild(stats);

    if (pastTasks.length === 0 && pastAiLogs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.innerHTML = `<div class="empty-icon">🗂️</div><div class="empty-title">No history yet</div><div class="empty-sub">Tasks from past days will show up here once today ends</div>`;
      body.appendChild(empty);
      return;
    }

    // group by date, preserving array order (newest first overall since we unshift)
    const groups = {};
    const order = [];
    pastTasks.forEach(t => {
      const key = t.date || todayStr;
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(t);
    });
    aiLogs.filter(l => (l.date || todayStr) !== todayStr).forEach(l => {
      const key = l.date || todayStr;
      if (!groups[key]) { groups[key] = []; order.push(key); }
    });
    order.sort((a, b) => a < b ? 1 : -1); // descending, most recent day first

    order.forEach(dateKey => {
      const dayTasks = groups[dateKey];
      const doneCount = dayTasks.filter(t => t.done).length;
      const full = doneCount === dayTasks.length && dayTasks.length > 0;

      const groupEl = document.createElement('div');
      groupEl.className = 'day-group';
      const header = document.createElement('div');
      header.className = 'day-header';
      header.innerHTML = `
        <div class="day-title">${dayLabel(dateKey)}</div>
        ${dayTasks.length ? `<div class="day-badge${full ? ' full' : ''}">${doneCount}/${dayTasks.length} done</div>` : ''}
      `;
      groupEl.appendChild(header);

      const dayList = document.createElement('div');
      dayList.className = 'list';
      dayTasks.forEach((t, i) => dayList.appendChild(createTaskEl(t, i)));
      groupEl.appendChild(dayList);

      const dayAiLogs = aiLogs.filter(l => (l.date || todayStr) === dateKey);
      if (dayAiLogs.length) {
        const aiHeader = document.createElement('div');
        aiHeader.style.cssText = 'font-size:12.5px;font-weight:700;color:var(--text-secondary);margin:12px 0 8px;';
        aiHeader.textContent = `🤖 AI tools used`;
        groupEl.appendChild(aiHeader);
        const aiList = document.createElement('div');
        aiList.className = 'ai-log-list';
        dayAiLogs.forEach(l => {
          const el = document.createElement('div');
          el.className = 'ai-log-entry';
          el.innerHTML = `
            <span class="tool-dot" style="background:${toolColor(l.tool)}"></span>
            <span class="tool-name">${escapeHtml(l.tool)}</span>
            <span class="note-text">${escapeHtml(l.note)}</span>
          `;
          aiList.appendChild(el);
        });
        groupEl.appendChild(aiList);
      }

      body.appendChild(groupEl);
    });

    const clearBtn = document.createElement('button');
    clearBtn.className = 'clear-history-btn';
    clearBtn.textContent = 'Clear History';
    clearBtn.addEventListener('click', () => {
      if (confirm('Delete all past-day tasks and AI logs? This cannot be undone.')) {
        tasks = tasks.filter(t => (t.date || todayStr) === todayStr);
        aiLogs = aiLogs.filter(l => (l.date || todayStr) === todayStr);
        save(); saveAiLogs(); render(); renderHistory();
      }
    });
    body.appendChild(clearBtn);
  }

  function openHistory() {
    historyOpen = true;
    renderHistory();
    $('#sheetBackdrop').classList.add('open');
    $('#historySheet').classList.add('open');
  }
  function closeHistory() {
    historyOpen = false;
    $('#sheetBackdrop').classList.remove('open');
    $('#historySheet').classList.remove('open');
  }
  $('#historyToggle').addEventListener('click', openHistory);
  $('#sheetClose').addEventListener('click', closeHistory);
  $('#sheetBackdrop').addEventListener('click', closeHistory);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && historyOpen) closeHistory();
    if (e.key === 'Escape' && askOpen) closeAsk();
  });

  // ---------- Ask about your day (local analysis engine) ----------
  function openAsk() {
    askOpen = true;
    $('#askBackdrop').classList.add('open');
    $('#askSheet').classList.add('open');
    setTimeout(() => $('#askInput').focus(), 300);
  }
  function closeAsk() {
    askOpen = false;
    $('#askBackdrop').classList.remove('open');
    $('#askSheet').classList.remove('open');
  }
  $('#askToggle').addEventListener('click', openAsk);
  $('#askSheetClose').addEventListener('click', closeAsk);
  $('#askBackdrop').addEventListener('click', closeAsk);

  $('#askInput').addEventListener('input', () => {
    $('#askSend').disabled = !$('#askInput').value.trim();
  });
  $('#askInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('#askSend').disabled) runAsk(); });
  $('#askSend').addEventListener('click', runAsk);
  document.querySelectorAll('.sugg-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      $('#askInput').value = chip.dataset.q;
      $('#askSend').disabled = false;
      runAsk();
    });
  });

  function runAsk() {
    const q = $('#askInput').value.trim();
    if (!q) return;
    $('#askInput').value = '';
    $('#askSend').disabled = true;

    const holder = document.createElement('div');
    holder.className = 'ask-response';
    holder.innerHTML = `<div class="ask-q">${escapeHtml(q)}</div><div class="ask-thinking"><span></span><span></span><span></span></div>`;
    $('#askResponses').prepend(holder);

    // Simulate a brief "thinking" beat so it feels considered, not instant/canned
    setTimeout(() => {
      const answer = analyzeQuery(q);
      holder.innerHTML = `<div class="ask-q">${escapeHtml(q)}</div><div class="ask-a">${answer}</div>`;
    }, 550 + Math.random() * 350);
  }

  function fmtTimeStr(t) { return formatTime(t); }

  function minutesNow() { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
  function minutesOf(timeStr) { const [h, m] = timeStr.split(':').map(Number); return h * 60 + m; }

  function last7DaysStats() {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      days.push(toDateStr(d));
    }
    const inRange = tasks.filter(t => days.includes(t.date || todayStr));
    const done = inRange.filter(t => t.done).length;
    const activeDaySet = new Set(inRange.map(t => t.date || todayStr));
    return { total: inRange.length, done, activeDays: activeDaySet.size };
  }

  function analyzeQuery(query) {
    const q = query.toLowerCase();
    const today = getTodayTasks();
    const total = today.length;
    const done = today.filter(t => t.done).length;
    const remaining = today.filter(t => !t.done);
    const high = remaining.filter(t => t.priority === 'high');
    const medium = remaining.filter(t => t.priority === 'medium');
    const low = remaining.filter(t => t.priority === 'low');
    const streak = computeStreak();

    // --- "what AI tools did I use / ai usage" ---
    if (/\bai\b|chatgpt|gemini|claude(?!\s+\d)/.test(q) && !/priorit/.test(q)) {
      const todaysLogs = aiLogs.filter(l => (l.date || todayStr) === todayStr);
      if (/week|this week/.test(q)) {
        const days = []; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); days.push(toDateStr(d)); }
        const weekLogs = aiLogs.filter(l => days.includes(l.date || todayStr));
        if (weekLogs.length === 0) return `No AI tool usage logged this week yet. Tap into the "AI tools used today" card to start tracking — I'll spot patterns once there's data.`;
        const counts = {};
        weekLogs.forEach(l => counts[l.tool] = (counts[l.tool] || 0) + 1);
        const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        const top = ranked[0];
        let line = `This week you logged <b>${weekLogs.length}</b> AI tool use${weekLogs.length !== 1 ? 's' : ''}: ${ranked.map(([t, c]) => `${t} (${c})`).join(', ')}.`;
        line += ` <b>${top[0]}</b> is your most-used tool.`;
        if (ranked.length >= 2) line += ` If ${ranked[1][0]} and ${top[0]} are handling similar kinds of tasks, you might not need both — worth checking which one actually saves you more time.`;
        return line;
      }
      if (todaysLogs.length === 0) return `Nothing logged for AI tool usage today yet. Add an entry in the "AI tools used today" card and I can start spotting patterns and suggesting which tool fits which kind of task.`;
      const counts = {};
      todaysLogs.forEach(l => counts[l.tool] = (counts[l.tool] || 0) + 1);
      const summary = Object.entries(counts).map(([t, c]) => `${t} ×${c}`).join(', ');
      let line = `Today you logged <b>${todaysLogs.length}</b> AI tool use${todaysLogs.length !== 1 ? 's' : ''}: ${summary}.`;
      const recent = todaysLogs.slice(0, 3).map(l => `• ${l.tool}: ${escapeHtml(l.note)}`).join('\n');
      return `${line}\n\n${recent}`;
    }

    // --- "how am I doing this week" ---
    if (/week|weekly|how am i doing|overall|progress/.test(q)) {
      const wk = last7DaysStats();
      const rate = wk.total ? Math.round((wk.done / wk.total) * 100) : 0;
      let line = `Over the last 7 days you added <b>${wk.total}</b> task${wk.total !== 1 ? 's' : ''} across <b>${wk.activeDays}</b> day${wk.activeDays !== 1 ? 's' : ''}, and finished <b>${wk.done}</b> of them — a <b>${rate}%</b> completion rate.`;
      if (streak >= 2) line += ` You're on a <b>${streak}-day streak</b> 🔥, keep it going.`;
      else if (rate >= 70) line += ` That's a solid pace — nice work.`;
      else if (wk.total > 0 && rate < 40) line += ` A good chunk is piling up unfinished — might be worth trimming what you add, or breaking big items into smaller ones.`;
      return line;
    }

    // --- "overdue" ---
    if (/overdue|late|missed|behind/.test(q)) {
      const nowMin = minutesNow();
      const overdue = remaining.filter(t => t.time && minutesOf(t.time) < nowMin);
      if (overdue.length === 0) {
        return remaining.length === 0
          ? `Nothing overdue — actually, you've got nothing left today at all. 🎉`
          : `Nothing overdue. You have <b>${remaining.length}</b> task${remaining.length !== 1 ? 's' : ''} left, none with a passed time.`;
      }
      const list = overdue.slice(0, 4).map(t => `• ${escapeHtml(t.text)} (was due ${fmtTimeStr(t.time)})`).join('\n');
      return `You're overdue on <b>${overdue.length}</b> task${overdue.length !== 1 ? 's' : ''}:\n${list}${overdue.length > 4 ? '\n…and more' : ''}\n\nWorth tackling these first or moving them to tomorrow.`;
    }

    // --- "what should I do first / priority" ---
    if (/first|priorit|next|start with|focus/.test(q)) {
      if (remaining.length === 0) return total === 0 ? `You haven't added anything for today yet — add a task and I can help you prioritize it.` : `You've already finished everything for today. Nothing left to prioritize. 🎉`;
      const timed = remaining.filter(t => t.time).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
      const pick = high[0] || (timed[0]) || remaining[0];
      let why = high.length ? `it's marked <b>high priority</b>` : (pick.time ? `it's scheduled earliest, at ${fmtTimeStr(pick.time)}` : `it's been on your list the longest`);
      let line = `Start with <b>"${escapeHtml(pick.text)}"</b> — ${why}.`;
      if (high.length > 1) line += ` You've also got ${high.length - 1} more high-priority task${high.length - 1 !== 1 ? 's' : ''} waiting after that.`;
      return line;
    }

    // --- default: "what do I have today" / general summary ---
    if (total === 0) {
      return `Nothing on your list for today yet. Add a task above and I'll help you plan it out.`;
    }
    let parts = [];
    parts.push(`You have <b>${total}</b> task${total !== 1 ? 's' : ''} today — <b>${done}</b> done, <b>${remaining.length}</b> left.`);
    if (remaining.length) {
      const bits = [];
      if (high.length) bits.push(`${high.length} high`);
      if (medium.length) bits.push(`${medium.length} medium`);
      if (low.length) bits.push(`${low.length} low priority`);
      if (bits.length) parts.push(`That's ${bits.join(', ')}.`);
      const timed = remaining.filter(t => t.time).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
      if (timed[0]) parts.push(`Next up: <b>"${escapeHtml(timed[0].text)}"</b> at ${fmtTimeStr(timed[0].time)}.`);
      else if (high[0]) parts.push(`I'd start with <b>"${escapeHtml(high[0].text)}"</b> since it's high priority.`);
    } else {
      parts.push(`You're all caught up. 🎉`);
    }
    if (streak >= 2) parts.push(`You're on a ${streak}-day streak 🔥`);
    return parts.join(' ');
  }

  // ---------- Backup: export / import ----------
  $('#exportBtn').addEventListener('click', () => {
    const payload = { app: 'apple-today-tasks', version: 1, exportedAt: new Date().toISOString(), tasks };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = todayStr;
    a.href = url;
    a.download = `today-tasks-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const incoming = Array.isArray(data) ? data : data.tasks;
        if (!Array.isArray(incoming)) throw new Error('bad format');
        const validated = incoming.filter(t => t && typeof t.text === 'string').map(t => ({
          id: t.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
          text: t.text,
          done: !!t.done,
          priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'low',
          time: t.time || null,
          date: t.date || todayStr,
          createdAt: t.createdAt || Date.now()
        }));
        if (confirm(`Import ${validated.length} task(s)? They will be merged with your current tasks.`)) {
          const existingIds = new Set(tasks.map(t => t.id));
          const merged = validated.filter(t => !existingIds.has(t.id));
          tasks = [...merged, ...tasks];
          save(); render();
          if (historyOpen) renderHistory();
        }
      } catch (err) {
        alert('This file doesn\u2019t look like a valid backup.');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  });

  render();
  renderAiLogs();
})();
//This is the change 1