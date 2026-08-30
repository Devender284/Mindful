function skipQuizForLater() {
  sessionStorage.setItem('quizPromptDismissed', '1');
  window.location.href = '/dashboard/';
}

document.getElementById('skip-quiz')?.addEventListener('click', skipQuizForLater);

function updateQuizProgress() {
  const progress = document.getElementById('quiz-progress');
  if (!progress) return;
  const names = [...document.querySelectorAll('#quiz-form input[type="radio"]')].map((input) => input.name);
  const total = new Set(names).size;
  const answered = new Set(
    [...document.querySelectorAll('#quiz-form input[type="radio"]:checked')].map((input) => input.name)
  ).size;
  progress.textContent = `${answered} of ${total} answered`;
}

document.getElementById('quiz-form')?.addEventListener('change', updateQuizProgress);
updateQuizProgress();

document.getElementById('quiz-form')?.addEventListener('submit', async function (e) {
  e.preventDefault();

  const consent = document.getElementById('quiz-consent');
  if (consent && !consent.checked) {
    alert('Please confirm you understand this is a screening, not a diagnosis.');
    return;
  }

  const formData = new FormData(e.target);
  const responses = {};
  for (const [key, value] of formData.entries()) {
    if (key === 'consent') continue;
    responses[key] = value;
  }

  const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  if (!currentUser?.email) {
    alert('Please log in first.');
    window.location.href = '/';
    return;
  }

  try {
    const res = await fetch('/api/submit-quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: currentUser.email, responses }),
    });

    const result = await res.json();
    if (!res.ok) {
      alert(result.error || 'Could not submit check-in.');
      return;
    }

    if (!result.report) {
      alert('Could not generate a report. Please try again.');
      return;
    }

    currentUser.quizCompleted = true;
    currentUser.quizScore = result.report.quizScore;
    currentUser.quizMaxScore = result.report.maxScore;
    currentUser.quizLevel = result.report.level;
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    localStorage.setItem('latestReport', JSON.stringify(result.report));
    sessionStorage.removeItem('quizPromptDismissed');
    window.location.href = '/report/';
  } catch (err) {
    console.error('Quiz submission error:', err);
    alert('An error occurred while submitting the check-in.');
  }
});
