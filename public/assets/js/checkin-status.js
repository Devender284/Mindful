function getCheckInStatus(user) {
  if (!user || !user.quizCompleted) {
    return {
      done: false,
      label: 'Check-in not done',
      detail: 'Optional screening — not a diagnosis',
    };
  }

  const score = Number(user.quizScore) || 0;
  const maxScore = Number(user.quizMaxScore) || (user.report && user.report.maxScore) || 0;
  let label = 'Minimal symptoms';
  if (user.quizLevel) {
    const map = {
      Minimal: 'Minimal symptoms',
      Mild: 'Mild symptoms',
      Moderate: 'Moderate symptoms',
      'Moderately Severe': 'Moderately severe symptoms',
      Severe: 'Severe symptoms — seek support',
    };
    label = map[user.quizLevel] || `${user.quizLevel} symptoms`;
  } else if (maxScore) {
    const pct = score / maxScore;
    if (pct <= 10 / 60) label = 'Minimal symptoms';
    else if (pct <= 20 / 60) label = 'Mild symptoms';
    else if (pct <= 30 / 60) label = 'Moderate symptoms';
    else if (pct <= 40 / 60) label = 'Moderately severe symptoms';
    else label = 'Severe symptoms — seek support';
  } else if (score <= 10) label = 'Minimal symptoms';
  else if (score <= 20) label = 'Mild symptoms';
  else if (score <= 30) label = 'Moderate symptoms';
  else if (score <= 40) label = 'Moderately severe symptoms';
  else label = 'Severe symptoms — seek support';

  return { done: true, label, score };
}

function applyCheckInLabel(elementId, user) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const status = getCheckInStatus(user);
  el.textContent = status.label;
}
