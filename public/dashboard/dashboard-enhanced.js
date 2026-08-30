/**
 * Dashboard Enhanced Module
 * Handles: Charts, Task Persistence, Onboarding, Gamification, Smart Recommendations
 */

// Chart.js CDN will be loaded in HTML; this module uses window.Chart

const DashboardEnhanced = {
  user: null,
  moodChart: null,
  progressChart: null,
  streakData: { xp: 0, streak: 0 },
  tasksData: [],
  days: 7,
  snapshot: null,

  // Initialize the enhanced dashboard
  async init() {
    console.log('[Dashboard] Initializing enhanced dashboard...');

    this.user = JSON.parse(localStorage.getItem('currentUser'));
    if (!this.user) {
      console.warn('[Dashboard] No user found, redirecting...');
      window.location.href = '/';
      return;
    }

    this.wireRangeButtons();
    await this.refresh(this.days);
    this.showOnboarding();
    this.wireTaskUI();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.refresh();
    });

    console.log('[Dashboard] Enhanced dashboard initialized');
  },

  wireRangeButtons() {
    document.querySelectorAll('.chart-range [data-days]').forEach((button) => {
      button.addEventListener('click', () => {
        document.querySelectorAll('.chart-range [data-days]').forEach((el) => el.classList.remove('active'));
        button.classList.add('active');
        this.refresh(Number(button.dataset.days));
      });
    });
  },

  async fetchSnapshot(days) {
    const res = await fetch(`/api/dashboard/${encodeURIComponent(this.user.email)}?days=${days}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Could not load dashboard');
    }
    this.snapshot = await res.json();
    this.streakData.xp = this.snapshot.stats.xp;
    this.streakData.streak = this.snapshot.stats.streak;
    localStorage.setItem('userXP', JSON.stringify({ total: this.snapshot.stats.xp }));
    return this.snapshot;
  },

  async refresh(days) {
    this.days = days || this.days || 7;
    try {
      await this.fetchSnapshot(this.days);
    } catch (err) {
      console.error('[Dashboard] Live data unavailable', err);
      this.snapshot = this.snapshot || {
        days: this.days,
        moodSeries: [],
        stats: { xp: 0, streak: 0, avgMood: null, moodLogged: 0, moodDays: this.days, tasksCompleted: 0, tasksCreated: 0, todayCompleted: 0, todayTasks: 0, journalCount: 0, weekProgress: 0 },
        activity: { moodLogs: 0, tasksDone: 0, journalEntries: 0 },
        recommendations: [],
        empty: { mood: true, tasks: true, journal: true, activity: true },
        user: this.user,
      };
    }

    this.updateXPDisplay();
    this.checkBadges();
    this.renderMoodChart();
    this.renderProgressChart();
    this.renderProgressCard();
    this.renderMoodBars();
    this.loadSmartRecommendations();
  },

  // ============ GAMIFICATION ============
  async initializeGamification() {
    await this.refresh();
  },

  // User XP helpers (persisted in localStorage under 'userXP')
  getUserXP() {
    try {
      const raw = localStorage.getItem('userXP');
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Number(parsed.total) || 0;
    } catch (e) {
      console.error('[Gamification] getUserXP error', e);
      return 0;
    }
  },

  setUserXP(total) {
    try {
      const payload = { total: Number(total) };
      localStorage.setItem('userXP', JSON.stringify(payload));
      this.streakData.xp = Number(total);
      // notify dashboard UI
      this.updateXPDisplay();
      // update progress chart if exists
      if (this.progressChart) {
        try {
          this.progressChart.data.datasets[0].data[1] = this.streakData.xp;
          this.progressChart.update();
        } catch (e) {}
      }
    } catch (e) {
      console.error('[Gamification] setUserXP error', e);
    }
  },

  addXP(amount, reason) {
    try {
      const current = this.getUserXP();
      const next = Number(current) + Number(amount || 0);
      this.setUserXP(next);
      this.pulseXP();
      this.showXPToast(amount, reason);
    } catch (e) {
      console.error('[Gamification] addXP error', e);
    }
  },

  calculateLevel(totalXP) {
    // Simple level calc: level 1 starts at 0, each level requires +100 XP.
    const xp = Number(totalXP) || 0;
    const level = Math.floor(xp / 100) + 1;
    const xpThisLevel = xp - (level - 1) * 100;
    const xpForNext = 100;
    const pct = Math.min(100, Math.floor((xpThisLevel / xpForNext) * 100));
    return { level, xpThisLevel, xpForNext, pct };
  },

  updateXPDisplay() {
    const xpEl = document.getElementById('user-xp');
    const streakEl = document.getElementById('user-streak');
    if (xpEl) xpEl.textContent = `${this.streakData.xp} XP`;
    if (streakEl) streakEl.textContent = `${this.streakData.streak} 🔥`;

    // Update XP progress bar (if present)
    const xpProgressFill = document.getElementById('xp-progress-fill');
    const xpProgressText = document.getElementById('xp-progress-text');
    if (xpProgressFill && xpProgressText) {
      const lvl = this.calculateLevel(this.streakData.xp);
      xpProgressFill.style.width = `${lvl.pct}%`;
      xpProgressText.textContent = `Level ${lvl.level} — ${lvl.xpThisLevel}/${lvl.xpForNext} XP`;
    }
  },

  showXPToast(amount, reason) {
    try {
      const toast = document.createElement('div');
      toast.className = 'xp-toast';
      toast.style.position = 'fixed';
      toast.style.right = '18px';
      toast.style.bottom = '18px';
      toast.style.background = 'linear-gradient(90deg, #189ab4, #75e6da)';
      toast.style.color = 'white';
      toast.style.padding = '10px 14px';
      toast.style.borderRadius = '10px';
      toast.style.boxShadow = '0 8px 24px rgba(0,0,0,0.15)';
      toast.style.zIndex = 2000;
      toast.textContent = `+${amount} XP` + (reason ? ` — ${reason}` : '');
      document.body.appendChild(toast);
      setTimeout(() => { toast.style.opacity = '0'; toast.remove(); }, 2500);
    } catch (e) { }
  },

  pulseXP() {
    const xpEl = document.getElementById('user-xp');
    if (!xpEl) return;
    xpEl.classList.add('xp-pulse');
    setTimeout(() => xpEl.classList.remove('xp-pulse'), 800);
  },

  checkBadges() {
    const badges = [];
    if (this.streakData.streak >= 5) badges.push({ name: 'Week Warrior', icon: '⚔️' });
    if (this.streakData.xp >= 100) badges.push({ name: 'Century', icon: '🎯' });
    if (this.streakData.xp >= 250) badges.push({ name: 'Master', icon: '👑' });

    const badgesEl = document.getElementById('user-badges');
    if (badgesEl && badges.length > 0) {
      badgesEl.innerHTML = badges.map(b => `<span class="badge" title="${b.name}">${b.icon}</span>`).join('');
      badgesEl.style.display = 'inline-flex';
    }
  },

  // ============ CHARTS ============
  toggleEmpty(id, show) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('visible', !!show);
  },

  renderMoodChart() {
    const canvas = document.getElementById('moodTrendChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const series = (this.snapshot && this.snapshot.moodSeries) || [];
    const empty = !series.some((point) => point.value != null);
    this.toggleEmpty('mood-chart-empty', empty);

    const title = document.getElementById('mood-chart-title');
    if (title) title.textContent = `📊 Mood Trend (Last ${this.days} Days)`;

    if (this.moodChart) {
      this.moodChart.destroy();
      this.moodChart = null;
    }

    this.moodChart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: series.map((point) => point.shortLabel),
        datasets: [
          {
            label: 'Mood Level',
            data: series.map((point) => point.value),
            borderColor: '#189ab4',
            backgroundColor: 'rgba(24, 154, 180, 0.1)',
            tension: 0.35,
            fill: true,
            spanGaps: true,
            pointRadius: 5,
            pointBackgroundColor: '#189ab4',
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        onClick: (_event, elements) => {
          if (elements.length) window.location.href = '/mood/';
        },
        plugins: {
          legend: { display: true, position: 'top' },
          tooltip: {
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            callbacks: {
              title: (items) => {
                const point = series[items[0].dataIndex];
                return point ? point.label : '';
              },
              label: (ctx) => {
                const point = series[ctx.dataIndex];
                if (!point || point.value == null) return 'No log';
                const extra = point.moodLabel ? ` · ${point.moodLabel}` : '';
                return `Mood: ${point.value}/10${extra}`;
              },
            },
          },
        },
        scales: {
          y: {
            min: 0,
            max: 10,
            ticks: { stepSize: 2 },
            title: { display: true, text: 'Mood Level' },
          },
          x: {
            title: { display: true, text: 'Date' },
          },
        },
      },
    });
  },

  renderProgressChart() {
    const canvas = document.getElementById('progressChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const activity = (this.snapshot && this.snapshot.activity) || { moodLogs: 0, tasksDone: 0, journalEntries: 0 };
    const empty = !activity.moodLogs && !activity.tasksDone && !activity.journalEntries;
    this.toggleEmpty('progress-chart-empty', empty);

    if (this.progressChart) {
      this.progressChart.destroy();
      this.progressChart = null;
    }

    this.progressChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: ['Mood logs', 'Tasks completed', 'Journal entries'],
        datasets: [
          {
            data: [activity.moodLogs, activity.tasksDone, activity.journalEntries],
            backgroundColor: ['#75e6da', '#189ab4', '#05445e'],
            borderColor: '#fff',
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom' },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.label}: ${ctx.parsed}`,
            },
          },
        },
      },
    });
  },

  renderProgressCard() {
    const stats = (this.snapshot && this.snapshot.stats) || {};
    const fill = document.getElementById('plan-progress-fill');
    const pct = document.getElementById('plan-progress-pct');
    const label = document.getElementById('plan-progress-label');
    const copy = document.getElementById('plan-progress-copy');

    const progress = Number(stats.weekProgress) || 0;
    if (fill) fill.style.width = `${progress}%`;
    if (pct) pct.textContent = `${progress}% of days logged`;
    if (label) label.textContent = `Last ${this.days} days`;
    if (copy) {
      const avg = stats.avgMood == null ? 'no average yet' : `avg mood ${stats.avgMood}/10`;
      copy.textContent = `${stats.moodLogged || 0} mood log(s), ${stats.tasksCompleted || 0} task(s) done, ${stats.journalCount || 0} journal note(s) — ${avg}.`;
    }
  },

  renderMoodBars() {
    const host = document.getElementById('mood-week-bars');
    if (!host) return;
    const series = ((this.snapshot && this.snapshot.moodSeries) || []).slice(-7);
    const subtitle = document.getElementById('mood-card-subtitle');
    const copy = document.getElementById('mood-week-copy');
    if (subtitle) subtitle.textContent = 'Last 7 days';

    if (!series.length) {
      host.innerHTML = '<p style="color:#666;">No mood data yet.</p>';
      if (copy) copy.textContent = 'Log a mood to see this week at a glance.';
      return;
    }

    host.innerHTML = series.map((point) => {
      const height = point.value == null ? 8 : Math.max(12, point.value * 10);
      const opacity = point.value == null ? 0.25 : 1;
      const title = point.value == null ? 'No log' : `${point.value}/10`;
      return `<div class="mood-day" title="${title}">
        <div class="mood-bar" style="height:${height}px;opacity:${opacity};"></div>
        <span class="mood-label">${point.weekday}</span>
      </div>`;
    }).join('');

    const logged = series.filter((point) => point.value != null).length;
    if (copy) copy.textContent = logged ? `${logged} of the last 7 days logged.` : 'Keep tracking daily!';
  },

  // ============ TASK PERSISTENCE ============
  wireTaskUI() {
    console.log('[Tasks] Wiring task UI to backend...');

    const taskList = document.getElementById('task-list');
    const taskCheckboxes = taskList ? taskList.querySelectorAll('.task-checkbox') : [];

    taskCheckboxes.forEach((checkbox, idx) => {
      checkbox.addEventListener('click', () => {
        const taskItem = checkbox.closest('.task-item');
        const taskText = taskItem.querySelector('.task-text')?.textContent || `Task ${idx + 1}`;
        const isCompleted = checkbox.classList.contains('completed');

        this.saveTask(taskText, !isCompleted);
      });
    });

    // Wire "Add Task" button
    const addTaskBtn = document.querySelector('.task-add-btn');
    const taskNameInput = document.getElementById('custom-task-name');
    const taskTimeInput = document.getElementById('custom-task-time');

    if (addTaskBtn) {
      addTaskBtn.addEventListener('click', async () => {
        const taskName = taskNameInput.value.trim();
        const taskTime = taskTimeInput.value || 'Anytime';

        if (!taskName) {
          alert('Please enter a task name');
          return;
        }

        await this.addTask(taskName, taskTime);
        taskNameInput.value = '';
        taskTimeInput.value = '';
      });
    }
  },

  async addTask(taskName, taskTime) {
    console.log('[Tasks] Adding task:', taskName);

    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: this.user.email,
          task: taskName,
          time: taskTime,
          date: new Date().toISOString().split('T')[0],
          completed: false,
        }),
      });

      if (res.ok) {
        console.log('[Tasks] Task added successfully');
        // Reload tasks and update UI
        await this.refresh();
        alert('Task added! Great job 🎉');
      } else {
        alert('Failed to add task');
      }
    } catch (err) {
      console.error('[Tasks] Error adding task:', err);
      alert('Error saving task');
    }
  },

  async saveTask(taskName, completed) {
    console.log('[Tasks] Saving task:', taskName, 'completed:', completed);

    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: this.user.email,
          task: taskName,
          time: 'Tracked',
          date: new Date().toISOString().split('T')[0],
          completed,
        }),
      });

      if (res.ok) {
        console.log('[Tasks] Task saved successfully');
        // Re-fetch gamification data
        await this.refresh();
      }
    } catch (err) {
      console.error('[Tasks] Error saving task:', err);
    }
  },

  // ============ ONBOARDING ============
  showOnboarding() {
    console.log('[Onboarding] Checking if onboarding needed...');

    const hasSeenOnboarding = localStorage.getItem(`onboarding_seen_${this.user.email}`);
    if (hasSeenOnboarding) {
      console.log('[Onboarding] User has seen onboarding, skipping');
      return;
    }

    console.log('[Onboarding] Showing first-time tour...');
    this.launchIntroTour();
    localStorage.setItem(`onboarding_seen_${this.user.email}`, 'true');
  },

  launchIntroTour() {
    const steps = [
      {
        element: '.greeting',
        title: '👋 Welcome to Your Dashboard!',
        description: 'This is your personalized mental health dashboard. Track your mood, complete tasks, and practice mindfulness.',
      },
      {
        element: '.charts-section',
        title: '📊 View Your Progress',
        description: 'See your mood trends and progress at a glance. Charts update as you log data and complete tasks.',
      },
      {
        element: '.dashboard-card:nth-child(1)',
        title: '📈 Your Progress Card',
        description: 'Monitor your treatment plan progress. Complete activities to reach your goals.',
      },
      {
        element: '.dashboard-card:nth-child(3)',
        title: '✅ Daily Tasks',
        description: 'Create and complete daily tasks. Each completed task earns you XP and builds your streak!',
      },
      {
        element: '.dashboard-card:nth-child(4)',
        title: '🌬️ Mindful Breathing',
        description: 'Take a moment to breathe. Guided breathing exercises help reduce anxiety and improve focus.',
      },
    ];

    let currentStep = 0;
    let currentTooltip = null;
    let overlay = null;

    const createOverlay = () => {
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'onboarding-overlay';
        overlay.addEventListener('click', () => closeTourHandler());
        document.body.appendChild(overlay);
      }
      return overlay;
    };

    const showStep = () => {
      // Remove previous tooltip
      if (currentTooltip) {
        currentTooltip.remove();
        currentTooltip = null;
      }

      // Remove previous highlight
      document.querySelectorAll('.onboarding-highlight').forEach(el => {
        el.classList.remove('onboarding-highlight');
      });

      // Check if tour is complete
      if (currentStep >= steps.length) {
        closeTourHandler();
        return;
      }

      const step = steps[currentStep];
      const element = document.querySelector(step.element);

      if (!element) {
        currentStep++;
        showStep();
        return;
      }

      // Create overlay
      createOverlay();

      // Scroll element into view
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });

      // Highlight element
      element.classList.add('onboarding-highlight');

      // Create tooltip
      const tooltip = document.createElement('div');
      tooltip.className = 'onboarding-tooltip';
      tooltip.innerHTML = `
        <div class="tooltip-header">${step.title}</div>
        <div class="tooltip-body">${step.description}</div>
        <div class="tooltip-footer">
          ${currentStep > 0 ? '<button class="tooltip-btn" id="prevBtn">← Back</button>' : '<button class="tooltip-btn" style="visibility:hidden;"></button>'}
          <span class="tooltip-progress">${currentStep + 1}/${steps.length}</span>
          <button class="tooltip-btn" id="nextBtn">${currentStep < steps.length - 1 ? 'Next →' : 'Finish ✓'}</button>
        </div>
      `;

      document.body.appendChild(tooltip);
      currentTooltip = tooltip;

      // Position tooltip near element
      setTimeout(() => {
        const rect = element.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();
        
        let top = rect.bottom + 20;
        let left = rect.left + (rect.width - tooltipRect.width) / 2;

        // Adjust for viewport boundaries
        if (left < 10) left = 10;
        if (left + tooltipRect.width > window.innerWidth - 10) {
          left = window.innerWidth - tooltipRect.width - 10;
        }
        if (top + tooltipRect.height > window.innerHeight) {
          top = rect.top - tooltipRect.height - 20;
        }

        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';
      }, 50);

      // Attach button listeners
      const nextBtn = tooltip.querySelector('#nextBtn');
      const prevBtn = tooltip.querySelector('#prevBtn');

      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          currentStep++;
          showStep();
        });
      }

      if (prevBtn) {
        prevBtn.addEventListener('click', () => {
          currentStep = Math.max(0, currentStep - 1);
          showStep();
        });
      }
    };

    const closeTourHandler = () => {
      if (currentTooltip) currentTooltip.remove();
      if (overlay) overlay.remove();
      document.querySelectorAll('.onboarding-highlight').forEach(el => {
        el.classList.remove('onboarding-highlight');
      });
      currentTooltip = null;
      overlay = null;
    };

    // Expose methods globally
    window.DashboardEnhanced.nextTourStep = () => {
      currentStep++;
      showStep();
    };

    window.DashboardEnhanced.prevTourStep = () => {
      currentStep = Math.max(0, currentStep - 1);
      showStep();
    };

    window.DashboardEnhanced.closeTour = closeTourHandler;

    showStep();
  },

  // ============ SMART RECOMMENDATIONS ============
  loadSmartRecommendations() {
    const recEl = document.getElementById('smart-recommendations');
    const listEl = document.getElementById('recommended-resources');
    const subtitle = document.getElementById('resources-subtitle');
    const fromServer = (this.snapshot && this.snapshot.recommendations) || [];
    const user = (this.snapshot && this.snapshot.user) || this.user || {};
    const level = user.level;
    const recs = fromServer.length
      ? fromServer
      : (user.quizCompleted ? this.getRecommendations(level || 'Mild') : []);

    if (recEl) {
      if (!recs.length) {
        recEl.innerHTML = `
          <div style="padding: 1rem; background: #fff; border-radius: 8px; border: 1px solid rgba(24,154,180,0.15);">
            <h4 style="margin-top: 0;">Today's Recommendation</h4>
            <p>Complete the optional check-in to personalize this, or log a mood to start your trend.</p>
            <a href="/quiz/" style="font-weight:600;color:#189ab4;">Start check-in</a>
          </div>`;
      } else {
        recEl.innerHTML = `
          <div style="padding: 1rem; background: linear-gradient(135deg, #189ab4, #75e6da); border-radius: 8px; color: white;">
            <h4 style="margin-top: 0;">Today's Recommendation</h4>
            <p>${recs[0]}</p>
            <button onclick="window.location.href='/resources/'" style="background: white; color: #05445e; border: none; padding: 0.5rem 1rem; border-radius: 4px; cursor: pointer; font-weight: 600;">
              Learn More →
            </button>
          </div>`;
      }
    }

    if (subtitle) {
      subtitle.textContent = level
        ? `Based on your ${level} screening snapshot`
        : 'Articles and tools when you need them';
    }

    if (listEl) {
      if (!recs.length) {
        listEl.innerHTML = `
          <div class="resource-item">
            <div class="resource-icon"><i class="fas fa-book-open"></i></div>
            <div class="resource-info">
              <a href="/resources/"><div class="resource-title">Browse mental health resources</div></a>
              <div class="resource-type">Helplines, tools, and guides</div>
            </div>
          </div>`;
        return;
      }
      listEl.innerHTML = recs.map((text) => `
        <div class="resource-item">
          <div class="resource-icon"><i class="fas fa-heart"></i></div>
          <div class="resource-info">
            <div class="resource-title">${text}</div>
            <div class="resource-type">${level ? `${level} · from your check-in` : 'Suggested for you'}</div>
          </div>
        </div>`).join('');
    }
  },

  getRecommendations(level) {
    const recommendations = {
      Minimal: [
        'Keep up your healthy habits! Practice a 10-minute mindfulness session.',
        'Maintain social connections by scheduling a call with a friend.',
        'Try a new hobby or activity you enjoy.',
      ],
      Mild: [
        'Start your day with a 5-minute meditation using our Mindful Breathing tool.',
        'Take a 15-minute walk outside to boost your mood.',
        'Write down 3 things you\'re grateful for today.',
      ],
      Moderate: [
        'Consider scheduling a session with a mental health professional.',
        'Use CBT techniques: identify and challenge one negative thought today.',
        'Join a support group or connect with others who understand.',
      ],
      'Moderately Severe': [
        'Reach out to a mental health professional if you haven\'t already.',
        'Focus on small wins: complete one task today, no matter how small.',
        'Practice self-compassion: treat yourself as you would a good friend.',
      ],
      Severe: [
        'Please seek immediate professional help. Crisis hotlines are available 24/7.',
        'Reach out to a trusted friend or family member today.',
        'Focus on safety and basic self-care: eat, sleep, and stay hydrated.',
      ],
    };

    return recommendations[level] || recommendations.Mild;
  },
};

// Initialize on document ready
document.addEventListener('DOMContentLoaded', () => {
  // Expose globally so other scripts (tasks.js) can trigger updates
  window.DashboardEnhanced = DashboardEnhanced;
  DashboardEnhanced.init();
});
