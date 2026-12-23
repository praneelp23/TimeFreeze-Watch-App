/* =========================================================
   TimeFreeze Watch — Interactive Logic & Web Audio Engine
   ========================================================= */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    tasks: 'timefreeze_tasks_v1',
    stats: 'timefreeze_stats_v1',
    muted: 'timefreeze_muted_v1',
    history: 'timefreeze_history_v1',
  };

  const TIMER_CIRCUMFERENCE = 2 * Math.PI * 96; // r = 96

  // ---------- DOM References ----------
  const clockTimeEl = document.getElementById('clockTime');
  const clockPeriodEl = document.getElementById('clockPeriod');
  const clockDateEl = document.getElementById('clockDate');
  const watchModeChipEl = document.getElementById('watchModeChip');
  const watchTicksEl = document.getElementById('watchTicks');
  const frozenDurationEl = document.getElementById('frozenDurationDisplay');

  const statusTextEl = document.getElementById('statusText');
  const soundToggleBtn = document.getElementById('soundToggleBtn');
  const soundLabelEl = document.getElementById('soundLabel');

  const freezeToggleBtn = document.getElementById('freezeToggleBtn');
  const freezeBtnLabelEl = document.getElementById('freezeBtnLabel');
  const freezeHintEl = document.getElementById('freezeHint');

  const timerDisplayEl = document.getElementById('timerDisplay');
  const timerStateTextEl = document.getElementById('timerStateText');
  const timerModeBadgeEl = document.getElementById('timerModeBadge');
  const timerProgressCircle = document.getElementById('timerProgressCircle');
  const timerStartBtn = document.getElementById('timerStartBtn');
  const timerPauseBtn = document.getElementById('timerPauseBtn');
  const timerResetBtn = document.getElementById('timerResetBtn');
  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));

  const taskForm = document.getElementById('taskForm');
  const taskInput = document.getElementById('taskInput');
  const taskListEl = document.getElementById('taskList');
  const taskEmptyStateEl = document.getElementById('taskEmptyState');
  const taskCountBadgeEl = document.getElementById('taskCountBadge');

  const statFreezeSessionsEl = document.getElementById('statFreezeSessions');
  const statTotalFrozenTimeEl = document.getElementById('statTotalFrozenTime');
  const statFocusSessionsEl = document.getElementById('statFocusSessions');
  const statCompletedTasksEl = document.getElementById('statCompletedTasks');

  const historyToggleBtn = document.getElementById('historyToggleBtn');
  const historyCountBadgeEl = document.getElementById('historyCountBadge');
  const historyBackdropEl = document.getElementById('historyBackdrop');
  const historyPanelEl = document.getElementById('historyPanel');
  const historyCloseBtn = document.getElementById('historyCloseBtn');
  const historySummaryTextEl = document.getElementById('historySummaryText');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const historyConfirmBoxEl = document.getElementById('historyConfirmBox');
  const cancelClearHistoryBtn = document.getElementById('cancelClearHistoryBtn');
  const confirmClearHistoryBtn = document.getElementById('confirmClearHistoryBtn');
  const historyListEl = document.getElementById('historyList');
  const historyEmptyStateEl = document.getElementById('historyEmptyState');

  const toastContainer = document.getElementById('toastContainer');

  // ---------- Application State ----------
  let isFrozen = false;
  let freezeStartedAt = null;
  let freezeCounterInterval = null;

  let timerDurationSec = 1500; // Default 25 min
  let timerRemainingSec = 1500;
  let timerInterval = null;
  let isTimerRunning = false;

  let isMuted = loadJSON(STORAGE_KEYS.muted, false) === true;

  let tasks = loadTasks();
  let stats = loadStats();
  let history = loadHistory();

  // ---------- Safe LocalStorage Helpers ----------
  function loadJSON(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota or privacy mode errors
    }
  }

  function loadTasks() {
    const saved = loadJSON(STORAGE_KEYS.tasks, []);
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((t) => t && typeof t.text === 'string' && t.id !== undefined)
      .map((t) => ({
        id: String(t.id),
        text: t.text.trim(),
        completed: Boolean(t.completed),
      }));
  }

  function loadStats() {
    const defaults = {
      freezeSessions: 0,
      totalFrozenSeconds: 0,
      completedFocusSessions: 0,
      completedTasks: 0,
    };
    const saved = loadJSON(STORAGE_KEYS.stats, defaults);
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      freezeSessions: Math.max(0, Number(saved.freezeSessions) || 0),
      totalFrozenSeconds: Math.max(0, Number(saved.totalFrozenSeconds) || 0),
      completedFocusSessions: Math.max(0, Number(saved.completedFocusSessions) || 0),
      completedTasks: Math.max(0, Number(saved.completedTasks) || 0),
    };
  }

  function saveStats() {
    saveJSON(STORAGE_KEYS.stats, stats);
    renderStats();
  }

  function saveTasks() {
    saveJSON(STORAGE_KEYS.tasks, tasks);
  }

  function loadHistory() {
    const saved = loadJSON(STORAGE_KEYS.history, []);
    if (!Array.isArray(saved)) return [];
    const allowedTypes = new Set(['freeze', 'focus', 'task']);
    return saved
      .filter(
        (entry) =>
          entry &&
          entry.id !== undefined &&
          allowedTypes.has(entry.type) &&
          typeof entry.title === 'string' &&
          Number.isFinite(Number(entry.timestamp))
      )
      .map((entry) => ({
        id: String(entry.id),
        type: entry.type,
        title: entry.title.trim(),
        detail: typeof entry.detail === 'string' ? entry.detail.trim() : '',
        durationSeconds:
          entry.durationSeconds !== null &&
          entry.durationSeconds !== undefined &&
          Number.isFinite(Number(entry.durationSeconds))
            ? Math.max(0, Number(entry.durationSeconds))
            : null,
        timestamp: Number(entry.timestamp),
      }))
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  function saveHistory() {
    saveJSON(STORAGE_KEYS.history, history);
    renderHistory();
  }

  function recordActivity({ type, title, detail = '', durationSeconds = null }) {
    history.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      title,
      detail,
      durationSeconds: durationSeconds === null ? null : Math.max(0, Math.round(durationSeconds)),
      timestamp: Date.now(),
    });
    history.sort((a, b) => b.timestamp - a.timestamp);
    saveHistory();
  }

  // ---------- Web Audio API Sound Synthesizer ----------
  let audioCtx = null;

  function getAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.08, delay = 0 }) {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playFreezeSound() {
    // Crystalline descending time-lock effect
    playTone({ freqStart: 920, freqEnd: 260, duration: 0.45, type: 'triangle', gainPeak: 0.09, delay: 0 });
    playTone({ freqStart: 1380, freqEnd: 520, duration: 0.35, type: 'sine', gainPeak: 0.055, delay: 0.04 });
    playTone({ freqStart: 220, freqEnd: 110, duration: 0.5, type: 'sine', gainPeak: 0.07, delay: 0.1 });
  }

  function playResumeSound() {
    // Ascending futuristic power-up chime
    playTone({ freqStart: 280, freqEnd: 620, duration: 0.28, type: 'triangle', gainPeak: 0.08, delay: 0 });
    playTone({ freqStart: 560, freqEnd: 1120, duration: 0.32, type: 'sine', gainPeak: 0.07, delay: 0.09 });
  }

  function playTimerCompleteSound() {
    // Harmonious triple futuristic completion chord
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      playTone({
        freqStart: freq,
        freqEnd: freq,
        duration: 0.42,
        type: 'sine',
        gainPeak: 0.085,
        delay: idx * 0.12,
      });
    });
  }

  function playTaskTickSound() {
    playTone({ freqStart: 580, freqEnd: 880, duration: 0.12, type: 'sine', gainPeak: 0.04, delay: 0 });
  }

  function updateSoundUI() {
    soundToggleBtn.classList.toggle('is-muted', isMuted);
    soundToggleBtn.setAttribute('aria-pressed', String(isMuted));
    soundToggleBtn.setAttribute('aria-label', isMuted ? 'Unmute sound effects' : 'Mute sound effects');
    soundLabelEl.textContent = isMuted ? 'Muted' : 'Sound On';
  }

  soundToggleBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    saveJSON(STORAGE_KEYS.muted, isMuted);
    updateSoundUI();
    if (!isMuted) {
      playTaskTickSound();
    }
  });

  // ---------- Toast Notification Helper ----------
  function showToast(title, message, variant = 'cyan') {
    const toast = document.createElement('div');
    toast.className = `toast${variant === 'purple' ? ' toast-purple' : ''}`;

    const content = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.textContent = title;

    const msgEl = document.createElement('div');
    msgEl.className = 'toast-msg';
    msgEl.textContent = message;

    content.appendChild(titleEl);
    content.appendChild(msgEl);
    toast.appendChild(content);
    toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('toast-out');
      window.setTimeout(() => toast.remove(), 300);
    }, 4200);
  }

  // ---------- Formatting Helpers ----------
  function pad2(num) {
    return String(num).padStart(2, '0');
  }

  function formatMMSS(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
    }
    return `${pad2(mins)}:${pad2(secs)}`;
  }

  function formatReadableDuration(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) return `${hrs}h ${pad2(mins)}m ${pad2(secs)}s`;
    if (mins > 0) return `${mins}m ${pad2(secs)}s`;
    return `${secs}s`;
  }

  // ---------- Build Circular Watch Tick Markings ----------
  function buildWatchTicks() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const cx = 150;
    const cy = 150;

    for (let i = 0; i < 60; i += 1) {
      const isMajor = i % 5 === 0;
      const angleRad = ((i * 6) - 90) * (Math.PI / 180);
      const outerR = 141;
      const innerR = isMajor ? 127 : 134;

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', (cx + innerR * Math.cos(angleRad)).toFixed(2));
      line.setAttribute('y1', (cy + innerR * Math.sin(angleRad)).toFixed(2));
      line.setAttribute('x2', (cx + outerR * Math.cos(angleRad)).toFixed(2));
      line.setAttribute('y2', (cy + outerR * Math.sin(angleRad)).toFixed(2));
      line.setAttribute('stroke', isMajor ? 'rgba(0, 229, 255, 0.85)' : 'rgba(148, 163, 184, 0.35)');
      line.setAttribute('stroke-width', isMajor ? '2.4' : '1.2');
      line.setAttribute('stroke-linecap', 'round');
      watchTicksEl.appendChild(line);
    }
  }

  // ---------- 1. Live Digital Clock ----------
  function updateClock() {
    if (isFrozen) return;
    const now = new Date(freezeStartedAt ?? Date.now());
    watchTicksEl.querySelectorAll('line').forEach((line, i) => {
      line.classList.toggle('elapsed', i <= now.getSeconds());
      line.classList.toggle('current', i === now.getSeconds());
    });
    let hours = now.getHours();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();
    const period = hours >= 12 ? 'PM' : 'AM';

    hours = hours % 12;
    if (hours === 0) hours = 12;

    clockTimeEl.textContent = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
    clockPeriodEl.textContent = period;
    clockDateEl.textContent = now.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  // ---------- 2. Freeze & Resume Time ----------
  function updateFrozenCounter() {
    if (!isFrozen || freezeStartedAt === null) return;
    const elapsedSec = Math.floor((Date.now() - freezeStartedAt) / 1000);
    frozenDurationEl.textContent = formatMMSS(elapsedSec);
  }

  function toggleFreezeTime(savedStart = null) {
    if (!isFrozen) {
      // Freeze the displayed clock at this exact moment
      freezeStartedAt = savedStart ?? Date.now();
      saveJSON('tf.freeze', freezeStartedAt);
      updateClock();
      isFrozen = true;
      frozenDurationEl.textContent = '00:00';

      document.body.classList.add('is-frozen');
      freezeToggleBtn.setAttribute('aria-pressed', 'true');
      freezeBtnLabelEl.textContent = 'Resume Time';
      freezeHintEl.textContent = 'Time is paused — click Resume to sync & save';
      watchModeChipEl.textContent = 'FROZEN';
      statusTextEl.textContent = 'TIME FROZEN';

      freezeCounterInterval = window.setInterval(updateFrozenCounter, 250);
      updateFrozenCounter();
      if (savedStart) return;
      playFreezeSound();
      showToast('TIME FROZEN', 'The watch is paused. Your focus timer runs independently.');
    } else {
      // Calculate frozen duration and save stats
      const elapsedSec = Math.max(0, Math.round((Date.now() - freezeStartedAt) / 1000));
      isFrozen = false;
      freezeStartedAt = null;
      saveJSON('tf.freeze', null);
      if (freezeCounterInterval) {
        clearInterval(freezeCounterInterval);
        freezeCounterInterval = null;
      }

      document.body.classList.remove('is-frozen');
      freezeToggleBtn.setAttribute('aria-pressed', 'false');
      freezeBtnLabelEl.textContent = 'Freeze Time';
      freezeHintEl.textContent = 'Pause the clock to lock in deep focus';
      watchModeChipEl.textContent = 'LIVE';
      statusTextEl.textContent = 'SYSTEM ACTIVE';

      // Sync clock immediately with real time
      updateClock();

      // Update & persist stats
      stats.freezeSessions += 1;
      stats.totalFrozenSeconds += elapsedSec;
      saveStats();

      recordActivity({
        type: 'freeze',
        title: 'Freeze Session',
        detail: 'Time locked for deep focus',
        durationSeconds: elapsedSec,
      });

      playResumeSound();
      showToast(
        'TIME RESUMED',
        `Synchronized with real time. Saved ${formatReadableDuration(elapsedSec)} frozen.`
      );
    }
  }

  freezeToggleBtn.addEventListener('click', () => toggleFreezeTime());

  // ---------- 3. Focus Timer ----------
  function renderTimer() {
    timerStateTextEl.classList.toggle("done", timerStateTextEl.textContent === "COMPLETE");
    timerDisplayEl.textContent = pad2(Math.floor(timerRemainingSec / 60)) + ":" + pad2(timerRemainingSec % 60);
    document.title = isTimerRunning ? timerDisplayEl.textContent + ' · Focus' : 'TimeFreeze Watch';
    timerStartBtn.textContent = timerStateTextEl.textContent === 'PAUSED' ? 'Resume' : 'Start';
    presetBtns.forEach(btn => {
      btn.disabled = isTimerRunning;
      btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
    });
    const ratio = timerDurationSec > 0 ? timerRemainingSec / timerDurationSec : 0;
    const offset = TIMER_CIRCUMFERENCE * (1 - ratio);
    timerProgressCircle.style.strokeDasharray = String(TIMER_CIRCUMFERENCE);
    timerProgressCircle.style.strokeDashoffset = String(offset);
  }

  function stopTimerInterval() {
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    isTimerRunning = false;
  }

  let deadline = 0;
  let remainingMs = timerDurationSec * 1000;
  const customBtn = document.getElementById('customBtn');
  const dialog = document.getElementById('durationDialog');
  const minutes = document.getElementById('minutes');

  function saveTimer() {
    saveJSON('tf.timer', {
      seconds: timerDurationSec, remainingMs, deadline,
      state: timerStateTextEl.textContent
    });
  }

  function restoreSession() {
    const freeze = loadJSON('tf.freeze', null);
    if (Number.isFinite(freeze) && freeze > 0 && freeze <= Date.now()) toggleFreezeTime(freeze);
    const saved = loadJSON('tf.timer', null);
    if (!saved || !Number.isInteger(saved.seconds) || saved.seconds < 1 ||
        saved.seconds > 5400 || !Number.isFinite(saved.remainingMs)) return;
    const btn = presetBtns.find(b => Number(b.dataset.seconds) === saved.seconds) || customBtn;
    setTimerPreset(saved.seconds, btn.dataset.label || saved.seconds / 60 + ' MIN', btn);
    if (saved.state === 'FOCUSING' && Number.isFinite(saved.deadline)) {
      startTimer(saved.deadline);
    } else if (['PAUSED', 'COMPLETE'].includes(saved.state)) {
      remainingMs = saved.remainingMs;
      timerRemainingSec = Math.ceil(remainingMs / 1000);
      timerStateTextEl.textContent = saved.state;
      saveTimer();
      renderTimer();
    }
  }

  document.getElementById('cancelDuration').onclick = () => dialog.close();
  document.getElementById('durationForm').onsubmit = event => {
    event.preventDefault();
    const value = minutes.valueAsNumber;
    setTimerPreset(value * 60, value + ' MIN', customBtn);
    dialog.close();
  };

  function setTimerPreset(seconds, label, activeBtn) {
    stopTimerInterval();
    timerDurationSec = seconds;
    timerRemainingSec = seconds;
    remainingMs = seconds * 1000;
    deadline = 0;
    timerModeBadgeEl.textContent = label;
    timerStateTextEl.textContent = 'READY';
    timerStartBtn.disabled = false;
    timerPauseBtn.disabled = true;

    presetBtns.forEach((btn) => btn.classList.toggle('active', btn === activeBtn));
    saveTimer();
    renderTimer();
  }

  function startTimer(restoredDeadline) {
    if (isTimerRunning) return;
    if (timerRemainingSec <= 0) {
      timerRemainingSec = timerDurationSec;
    }
    if (!restoredDeadline && !isMuted) getAudioContext();
    if (remainingMs <= 0) remainingMs = timerDurationSec * 1000;
    isTimerRunning = true;
    timerStateTextEl.textContent = 'FOCUSING';
    timerStartBtn.disabled = true;
    timerPauseBtn.disabled = false;

    deadline = restoredDeadline ?? Date.now() + remainingMs;
    saveTimer();
    timerInterval = window.setInterval(tickTimer, 200);
    tickTimer();
  }

  function tickTimer() {
      remainingMs = Math.max(0, deadline - Date.now());
      const remaining = Math.ceil(remainingMs / 1000);
      timerRemainingSec = remaining;
      renderTimer();

      if (remaining <= 0) {
        stopTimerInterval();
        timerStateTextEl.textContent = "COMPLETE";
        timerStartBtn.disabled = false;
        timerPauseBtn.disabled = true;

        saveTimer();
        renderTimer();
        stats.completedFocusSessions += 1;
        saveStats();

        recordActivity({
          type: 'focus',
          title: 'Focus Timer',
          detail: `${timerModeBadgeEl.textContent} session completed`,
          durationSeconds: timerDurationSec,
        });

        playTimerCompleteSound();
        showToast(
          'FOCUS COMPLETE',
          `Awesome work! You completed a ${timerModeBadgeEl.textContent} session.`,
          'purple'
        );
      }
  }

  function pauseTimer() {
    if (!isTimerRunning) return;
    tickTimer();
    if (!isTimerRunning) return;
    stopTimerInterval();
    timerStateTextEl.textContent = 'PAUSED';
    saveTimer();
    renderTimer();
    timerStartBtn.disabled = false;
    timerPauseBtn.disabled = true;
  }

  function resetTimer() {
    stopTimerInterval();
    timerRemainingSec = timerDurationSec;
    remainingMs = timerDurationSec * 1000;
    deadline = 0;
    timerStateTextEl.textContent = 'READY';
    timerStartBtn.disabled = false;
    timerPauseBtn.disabled = true;
    saveTimer();
    renderTimer();
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn === customBtn) {
        // The 10-second demo has no whole-minute equivalent.
        minutes.value = timerDurationSec % 60 === 0 ? timerDurationSec / 60 : minutes.defaultValue;
        dialog.showModal();
        return;
      }
      const secs = Number(btn.dataset.seconds);
      const label = btn.dataset.label || formatMMSS(secs);
      if (!Number.isFinite(secs) || secs <= 0) return;
      setTimerPreset(secs, label, btn);
    });
  });

  timerStartBtn.addEventListener('click', () => startTimer());
  timerPauseBtn.addEventListener('click', pauseTimer);
  timerResetBtn.addEventListener('click', resetTimer);

  // ---------- 4. Task Manager ----------
  function renderTasks() {
    taskListEl.innerHTML = '';

    const completedCount = tasks.filter((t) => t.completed).length;
    const progress = document.getElementById('taskProgress');
    progress.max = tasks.length || 1;
    progress.value = completedCount;
    taskCountBadgeEl.textContent = `${completedCount} / ${tasks.length} DONE`;

    if (tasks.length === 0) {
      taskEmptyStateEl.classList.remove('hidden');
      return;
    }

    taskEmptyStateEl.classList.add('hidden');

    tasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = `task-item${task.completed ? ' completed' : ''}`;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'task-checkbox';
      checkbox.checked = task.completed;
      checkbox.setAttribute('aria-label', `Mark "${task.text}" as ${task.completed ? 'incomplete' : 'completed'}`);
      checkbox.addEventListener('change', () => toggleTask(task.id));

      const span = document.createElement('span');
      span.className = 'task-text';
      span.textContent = task.text;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'task-delete';
      deleteBtn.setAttribute('aria-label', `Delete "${task.text}"`);
      deleteBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
          <path d="M10 11v6"></path>
          <path d="M14 11v6"></path>
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
        </svg>
      `;
      deleteBtn.addEventListener('click', () => deleteTask(task.id));

      li.appendChild(checkbox);
      li.appendChild(span);
      li.appendChild(deleteBtn);
      taskListEl.appendChild(li);
    });
  }

  document.querySelectorAll('#suggestions button').forEach(btn => {
    btn.onclick = () => addTask(btn.textContent);
  });

  const taskError = document.getElementById('taskError');
  function clearError() {
    taskError.hidden = true;
    taskInput.removeAttribute('aria-invalid');
  }
  taskInput.addEventListener('input', clearError);
  function addTask(text) {
    clearError();
    const trimmed = text.trim();
    if (!trimmed) return;
    tasks.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: trimmed,
      completed: false,
    });
    saveTasks();
    renderTasks();
  }

  function toggleTask(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    task.completed = !task.completed;

    if (task.completed) {
      stats.completedTasks += 1;
      recordActivity({
        type: 'task',
        title: 'Task Completed',
        detail: task.text,
        durationSeconds: null,
      });
      playTaskTickSound();
    } else {
      stats.completedTasks = Math.max(0, stats.completedTasks - 1);
    }

    saveTasks();
    saveStats();
    renderTasks();
  }

  function deleteTask(id) {
    tasks = tasks.filter((t) => t.id !== id);
    saveTasks();
    renderTasks();
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = taskInput.value;
    if (!value.trim()) {
      taskError.hidden = false;
      taskInput.setAttribute('aria-invalid','true');
      taskInput.focus();
      return;
    }
    addTask(value);
    taskInput.value = '';
    taskInput.focus();
  });

  // ---------- 5. Statistics Rendering ----------
  function renderStats() {
    statFreezeSessionsEl.textContent = String(stats.freezeSessions);
    statTotalFrozenTimeEl.textContent = formatReadableDuration(stats.totalFrozenSeconds);
    statFocusSessionsEl.textContent = String(stats.completedFocusSessions);
    statCompletedTasksEl.textContent = String(stats.completedTasks);
  }

  // ---------- 6. Activity History Panel ----------
  function getHistoryIconMarkup(type) {
    if (type === 'freeze') {
      return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="12" y1="2" x2="12" y2="22"></line>
          <line x1="2" y1="12" x2="22" y2="12"></line>
          <path d="M16 4l-4 4-4-4"></path>
          <path d="M8 20l4-4 4 4"></path>
        </svg>
      `;
    }
    if (type === 'focus') {
      return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="13" r="8"></circle>
          <path d="M12 9v4l2.5 2.5"></path>
          <path d="M9 2h6"></path>
        </svg>
      `;
    }
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `;
  }

  function formatActivityDateTime(timestamp) {
    const dateObj = new Date(timestamp);
    return {
      date: dateObj.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      time: dateObj.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }

  function renderHistory() {
    const count = history.length;
    historySummaryTextEl.textContent = `${count} recorded ${count === 1 ? 'activity' : 'activities'}`;

    historyCountBadgeEl.textContent = count > 99 ? '99+' : String(count);
    historyCountBadgeEl.classList.toggle('hidden', count === 0);
    clearHistoryBtn.disabled = count === 0;

    if (count === 0) {
      historyConfirmBoxEl.classList.add('hidden');
      historyListEl.innerHTML = '';
      historyEmptyStateEl.classList.remove('hidden');
      return;
    }

    historyEmptyStateEl.classList.add('hidden');
    historyListEl.innerHTML = '';

    const sortedHistory = [...history].sort((a, b) => b.timestamp - a.timestamp);
    sortedHistory.forEach((entry) => {
      const li = document.createElement('li');
      li.className = `history-item type-${entry.type}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'history-item-icon';
      iconWrap.innerHTML = getHistoryIconMarkup(entry.type);

      const body = document.createElement('div');
      body.className = 'history-item-body';

      const topRow = document.createElement('div');
      topRow.className = 'history-item-top';

      const typeEl = document.createElement('span');
      typeEl.className = 'history-item-type';
      typeEl.textContent = entry.title;
      topRow.appendChild(typeEl);

      if (entry.durationSeconds !== null) {
        const durEl = document.createElement('span');
        durEl.className = 'history-item-duration';
        durEl.textContent = formatReadableDuration(entry.durationSeconds);
        topRow.appendChild(durEl);
      }

      body.appendChild(topRow);

      if (entry.detail) {
        const detailEl = document.createElement('p');
        detailEl.className = 'history-item-detail';
        detailEl.textContent = entry.detail;
        body.appendChild(detailEl);
      }

      const { date, time } = formatActivityDateTime(entry.timestamp);
      const metaRow = document.createElement('div');
      metaRow.className = 'history-item-meta';

      const dateEl = document.createElement('span');
      dateEl.textContent = date;

      const dotEl = document.createElement('span');
      dotEl.className = 'history-meta-dot';
      dotEl.textContent = '•';

      const timeEl = document.createElement('span');
      timeEl.textContent = time;

      metaRow.appendChild(dateEl);
      metaRow.appendChild(dotEl);
      metaRow.appendChild(timeEl);
      body.appendChild(metaRow);

      li.appendChild(iconWrap);
      li.appendChild(body);
      historyListEl.appendChild(li);
    });
  }

  const shell = document.querySelector('.app-shell');
  historyPanelEl.inert = true;
  function openHistoryPanel() {
    shell.inert = true;
    historyPanelEl.inert = false;
    historyConfirmBoxEl.classList.add('hidden');
    historyPanelEl.classList.add('is-open');
    historyBackdropEl.classList.add('is-open');
    historyPanelEl.setAttribute('aria-hidden', 'false');
    historyBackdropEl.setAttribute('aria-hidden', 'false');
    historyToggleBtn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('history-open');
    historyCloseBtn.focus();
  }

  function closeHistoryPanel() {
    shell.inert = false;
    historyToggleBtn.focus();
    historyPanelEl.inert = true;
    historyConfirmBoxEl.classList.add('hidden');
    historyPanelEl.classList.remove('is-open');
    historyBackdropEl.classList.remove('is-open');
    historyPanelEl.setAttribute('aria-hidden', 'true');
    historyBackdropEl.setAttribute('aria-hidden', 'true');
    historyToggleBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('history-open');
  }

  historyToggleBtn.addEventListener('click', () => {
    if (historyPanelEl.classList.contains('is-open')) {
      closeHistoryPanel();
    } else {
      openHistoryPanel();
    }
  });

  historyCloseBtn.addEventListener('click', closeHistoryPanel);
  historyBackdropEl.addEventListener('click', closeHistoryPanel);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && historyPanelEl.classList.contains('is-open')) {
      closeHistoryPanel();
    }
  });

  clearHistoryBtn.addEventListener('click', () => {
    if (history.length === 0) return;
    historyConfirmBoxEl.classList.remove('hidden');
  });

  cancelClearHistoryBtn.addEventListener('click', () => {
    historyConfirmBoxEl.classList.add('hidden');
  });

  confirmClearHistoryBtn.addEventListener('click', () => {
    history = [];
    saveHistory();
    historyConfirmBoxEl.classList.add('hidden');
    showToast('HISTORY CLEARED', 'All recorded activity logs have been removed.');
  });

  // ---------- Initialize Application ----------
  function init() {
    buildWatchTicks();
    restoreSession();
    updateSoundUI();
    updateClock();
    renderTimer();
    renderTasks();
    renderStats();
    renderHistory();

    window.setInterval(updateClock, 1000);
  }

  const home = document.getElementById('welcome');
  const stage = document.querySelector('.watch-stage');
  const watch = document.getElementById('watchAssembly');
  const launch = document.getElementById('launch');
  const boot = document.getElementById('boot');
  function route() {
    const dashboard = location.hash === '#studio';
    if (historyPanelEl.classList.contains('is-open')) closeHistoryPanel();
    home.hidden = dashboard;
    shell.hidden = !dashboard;
    launch.hidden = false;
    boot.hidden = true;
    (dashboard ? stage : document.getElementById('showcase')).prepend(watch);
    window.scrollTo(0,0);
  }
  launch.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    launch.hidden = true;
    boot.hidden = false;
    setTimeout(() => { location.hash = 'studio'; }, 450);
  });
  window.addEventListener('hashchange', route);
  init();
  route();
})();
