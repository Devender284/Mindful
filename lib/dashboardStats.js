function localDateKey(value) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDays(base, offset) {
  const date = new Date(base);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date;
}

function moodByDay(entries) {
  const map = new Map();
  (entries || []).forEach((entry) => {
    const key = localDateKey(entry.date);
    if (!key) return;
    map.set(key, {
      date: key,
      value: Number(entry.value),
      label: entry.label || '',
      emoji: entry.emoji || '',
      notes: entry.notes || '',
    });
  });
  return map;
}

function buildMoodSeries(entries, days) {
  const byDay = moodByDay(entries);
  const series = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = shiftDays(today, -i);
    const key = localDateKey(date);
    const hit = byDay.get(key);
    series.push({
      date: key,
      label: date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      shortLabel: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      weekday: date.toLocaleDateString('en-US', { weekday: 'short' }),
      value: hit && Number.isFinite(hit.value) ? hit.value : null,
      emoji: hit ? hit.emoji : '',
      moodLabel: hit ? hit.label : '',
    });
  }
  return series;
}

function consecutiveStreak(dateKeys) {
  const unique = [...new Set(dateKeys.filter(Boolean))].sort();
  if (!unique.length) return 0;

  const todayKey = localDateKey(new Date());
  const yesterdayKey = localDateKey(shiftDays(new Date(), -1));
  let cursor = unique.includes(todayKey) ? todayKey : unique.includes(yesterdayKey) ? yesterdayKey : null;
  if (!cursor) return 0;

  const set = new Set(unique);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = localDateKey(shiftDays(new Date(cursor + 'T12:00:00'), -1));
  }
  return streak;
}

function inLastDays(date, days) {
  const start = shiftDays(new Date(), -(days - 1));
  start.setHours(0, 0, 0, 0);
  const value = new Date(date);
  return value >= start;
}

function buildDashboard(user, days = 7) {
  const safeDays = [7, 14, 30].includes(Number(days)) ? Number(days) : 7;
  const moodEntries = user.moodEntries || [];
  const diaryEntries = user.diaryEntries || [];
  const dailyTasks = user.dailyTasks || [];
  const todayKey = localDateKey(new Date());

  const moodSeries = buildMoodSeries(moodEntries, safeDays);
  const moodLogged = moodSeries.filter((point) => point.value != null).length;
  const moodValues = moodSeries.map((point) => point.value).filter((value) => value != null);
  const avgMood = moodValues.length
    ? Math.round((moodValues.reduce((sum, value) => sum + value, 0) / moodValues.length) * 10) / 10
    : null;

  const tasksInRange = dailyTasks.filter((task) => inLastDays(task.date, safeDays));
  const tasksCompleted = tasksInRange.filter((task) => task.completed).length;
  const todayTasks = dailyTasks.filter((task) => localDateKey(task.date) === todayKey);
  const todayCompleted = todayTasks.filter((task) => task.completed).length;
  const allCompleted = dailyTasks.filter((task) => task.completed).length;
  const xp = allCompleted * 10;
  const streak = consecutiveStreak(moodEntries.map((entry) => localDateKey(entry.date)));

  const journalsInRange = diaryEntries.filter((entry) => inLastDays(entry.date, safeDays)).length;
  const weekGoal = safeDays;
  const weekProgress = Math.min(100, Math.round((moodLogged / weekGoal) * 100));

  const report = user.report || null;
  const quizCompleted = !!(user.quizCompleted || (report && report.quizScore != null));

  return {
    days: safeDays,
    user: {
      name: user.name || 'User',
      email: user.email,
      quizCompleted,
      quizScore: user.quizScore || (report && report.quizScore) || 0,
      level: report && report.level ? report.level : null,
    },
    moodSeries,
    stats: {
      xp,
      streak,
      avgMood,
      moodLogged,
      moodDays: safeDays,
      tasksCompleted,
      tasksCreated: tasksInRange.length,
      todayTasks: todayTasks.length,
      todayCompleted,
      journalCount: journalsInRange,
      journalTotal: diaryEntries.length,
      weekProgress,
    },
    activity: {
      moodLogs: moodLogged,
      tasksDone: tasksCompleted,
      journalEntries: journalsInRange,
    },
    recommendations: quizCompleted && report && Array.isArray(report.recommendations)
      ? report.recommendations.slice(0, 4)
      : [],
    empty: {
      mood: moodLogged === 0,
      tasks: tasksInRange.length === 0,
      journal: journalsInRange === 0,
      activity: moodLogged === 0 && tasksCompleted === 0 && journalsInRange === 0,
    },
  };
}

module.exports = {
  localDateKey,
  buildDashboard,
};
