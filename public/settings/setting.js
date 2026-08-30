document.addEventListener('DOMContentLoaded', function () {
  const currentUser = readUser();
  if (!currentUser || !currentUser.email) {
    window.location.href = '/?login=1&next=' + encodeURIComponent('/settings/');
    return;
  }

  const SECTIONS = ['account', 'notifications', 'privacy', 'appearance'];
  const NOTIF_KEYS = [
    'accountActivity',
    'moodReminders',
    'contentUpdates',
    'communityMessages',
    'browserNotifications',
    'soundEffects',
  ];
  const PRIVACY_KEYS = [
    'onlineStatus',
    'lastSeen',
    'activityFeed',
    'analytics',
    'personalization',
    'cookies',
  ];

  const els = {
    avatar: document.getElementById('settings-avatar'),
    name: document.getElementById('settings-name'),
    email: document.getElementById('settings-email'),
    quizStatus: document.getElementById('quiz-status'),
    fullname: document.getElementById('fullname'),
    emailInput: document.getElementById('email'),
    bio: document.getElementById('bio'),
    passwordSection: document.getElementById('password-section'),
    passwordLocked: document.getElementById('password-locked'),
    deletePasswordGroup: document.getElementById('delete-password-group'),
    toastRoot: document.getElementById('toast-root'),
  };

  let hasLocalPassword = false;
  let canUseFirebasePassword = false;

  fillFromLocal(currentUser);
  showSection(sectionFromHash());
  loadFromServer(currentUser.email);
  wireEvents();

  function readUser() {
    try {
      return JSON.parse(localStorage.getItem('currentUser'));
    } catch {
      return null;
    }
  }

  function readPrefs() {
    try {
      return JSON.parse(localStorage.getItem('userPreferences')) || {};
    } catch {
      return {};
    }
  }

  function writePrefs(next) {
    localStorage.setItem('userPreferences', JSON.stringify(next));
  }

  function initials(name) {
    return String(name || 'User')
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'U';
  }

  function fillFromLocal(user) {
    const prefs = readPrefs();
    setProfile(user.name, user.email, prefs.bio || user.bio || '', !!user.quizCompleted);
    applyNotificationPrefs(prefs.notifications || {}, prefs.notificationFrequency || 'daily');
    applyPrivacyPrefs(prefs.privacy || {
      profileVisibility: prefs.profileVisibility || 'community',
      onlineStatus: prefs.activityStatus !== false,
      analytics: prefs.dataUsage !== false,
    });
    applyAppearancePrefs(prefs.appearance || {
      theme: localStorage.getItem('userTheme') || 'light',
      fontSize: localStorage.getItem('userFontSize') || 'medium',
    });
  }

  function setProfile(name, email, bio, quizCompleted) {
    const safeName = name || 'User';
    els.avatar.textContent = initials(safeName);
    els.name.textContent = safeName;
    els.email.textContent = email || '';
    els.fullname.value = name || '';
    els.emailInput.value = email || '';
    els.bio.value = bio || '';
    els.quizStatus.textContent = quizCompleted ? 'Check-in complete' : 'Check-in pending';
    els.quizStatus.classList.toggle('done', !!quizCompleted);
  }

  function setPasswordAvailability() {
    const firebaseReady = window.MindfulAuth && typeof MindfulAuth.canChangePassword === 'function';
    canUseFirebasePassword = firebaseReady ? MindfulAuth.canChangePassword() : false;
    const canChange = hasLocalPassword || canUseFirebasePassword;
    els.passwordSection.classList.toggle('hidden', !canChange);
    els.passwordLocked.classList.toggle('hidden', canChange);
    els.deletePasswordGroup.classList.toggle('hidden', !canChange);
  }

  async function loadFromServer(email) {
    try {
      const res = await fetch('/api/settings/' + encodeURIComponent(email));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status !== 404) toast(data.error || 'Could not load saved settings.', 'error');
        setPasswordAvailability();
        return;
      }

      hasLocalPassword = !!data.hasPassword;
      const prefs = data.preferences || {};
      const merged = Object.assign(readPrefs(), prefs, {
        bio: data.bio,
        notifications: prefs.notifications || {},
        privacy: prefs.privacy || {},
        appearance: prefs.appearance || {},
      });
      writePrefs(merged);

      const user = readUser() || {};
      user.name = data.name || user.name;
      user.email = data.email || user.email;
      user.bio = data.bio || '';
      user.quizCompleted = data.quizCompleted;
      localStorage.setItem('currentUser', JSON.stringify(user));

      setProfile(data.name, data.email, data.bio, data.quizCompleted);
      applyNotificationPrefs(prefs.notifications || {}, prefs.notificationFrequency || 'daily');
      applyPrivacyPrefs(prefs.privacy || {
        profileVisibility: prefs.profileVisibility || 'community',
        onlineStatus: prefs.activityStatus !== false,
        lastSeen: true,
        activityFeed: false,
        analytics: prefs.dataUsage !== false,
        personalization: true,
        cookies: true,
      });
      applyAppearancePrefs(prefs.appearance || merged.appearance || {});
    } catch {
      toast('Showing locally saved settings. The server could not be reached.', 'error');
    } finally {
      setPasswordAvailability();
    }
  }

  function applyNotificationPrefs(notifications, frequency) {
    const defaults = {
      accountActivity: true,
      moodReminders: true,
      contentUpdates: true,
      communityMessages: false,
      browserNotifications: false,
      soundEffects: false,
    };
    NOTIF_KEYS.forEach((key) => {
      const input = document.getElementById('notif-' + key);
      if (!input) return;
      input.checked = Object.prototype.hasOwnProperty.call(notifications, key)
        ? !!notifications[key]
        : defaults[key];
    });
    document.querySelectorAll('[data-frequency]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.frequency === (frequency || 'daily'));
    });
  }

  function applyPrivacyPrefs(privacy) {
    const select = document.getElementById('profileVisibility');
    if (select) select.value = privacy.profileVisibility || 'community';
    PRIVACY_KEYS.forEach((key) => {
      const input = document.getElementById('privacy-' + key);
      if (!input) return;
      if (Object.prototype.hasOwnProperty.call(privacy, key)) {
        input.checked = !!privacy[key];
      }
    });
  }

  function collectAppearance() {
    return {
      theme: document.querySelector('.theme-option.active')?.dataset.theme || 'light',
      fontSize: document.querySelector('.font-option.active')?.dataset.size || 'medium',
      highContrast: document.getElementById('appear-highContrast').checked,
      reduceAnimations: document.getElementById('appear-reduceAnimations').checked,
      largerFocus: document.getElementById('appear-largerFocus').checked,
      colorBlindMode: document.getElementById('appear-colorBlindMode').checked,
    };
  }

  function applyAppearancePrefs(appearance) {
    const theme = appearance.theme || 'light';
    const fontSize = appearance.fontSize || 'medium';
    document.querySelectorAll('.theme-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });
    document.querySelectorAll('.font-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.size === fontSize);
    });
    document.getElementById('appear-highContrast').checked = !!appearance.highContrast;
    document.getElementById('appear-reduceAnimations').checked = !!appearance.reduceAnimations;
    document.getElementById('appear-largerFocus').checked = !!appearance.largerFocus;
    document.getElementById('appear-colorBlindMode').checked = !!appearance.colorBlindMode;
    persistAppearance(Object.assign({ theme, fontSize }, appearance), false);
  }

  function persistAppearance(appearance, saveLocalOnly) {
    const prefs = readPrefs();
    prefs.appearance = appearance;
    writePrefs(prefs);
    localStorage.setItem('userTheme', appearance.theme);
    localStorage.setItem('userFontSize', appearance.fontSize);

    const resolved =
      appearance.theme === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : appearance.theme;
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-font-size', appearance.fontSize);
    document.documentElement.setAttribute('data-high-contrast', appearance.highContrast ? 'true' : 'false');
    document.documentElement.setAttribute('data-reduce-motion', appearance.reduceAnimations ? 'true' : 'false');
    document.documentElement.setAttribute('data-larger-focus', appearance.largerFocus ? 'true' : 'false');
    document.documentElement.setAttribute('data-color-blind', appearance.colorBlindMode ? 'true' : 'false');
    const sizes = { small: '15px', medium: '16px', large: '18px' };
    document.documentElement.style.fontSize = sizes[appearance.fontSize] || sizes.medium;
    return saveLocalOnly;
  }

  function sectionFromHash() {
    const hash = (location.hash || '#account').replace('#', '');
    return SECTIONS.includes(hash) ? hash : 'account';
  }

  function showSection(id) {
    const sectionId = SECTIONS.includes(id) ? id : 'account';
    document.querySelectorAll('.settings-section').forEach((section) => {
      section.classList.toggle('active', section.id === sectionId);
    });
    document.querySelectorAll('.menu-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.section === sectionId);
    });
    if (location.hash.replace('#', '') !== sectionId) {
      history.replaceState(null, '', '#' + sectionId);
    }
  }

  function toast(message, type) {
    const node = document.createElement('div');
    node.className = 'toast ' + (type === 'error' ? 'error' : 'success');
    node.textContent = message;
    els.toastRoot.appendChild(node);
    setTimeout(() => node.remove(), 5000);
  }

  async function readApiError(res) {
    const data = await res.json().catch(() => ({}));
    return data.error || 'Something went wrong.';
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.hidden = false;
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.hidden = true;
  }

  function wireEvents() {
    document.querySelectorAll('.menu-item').forEach((item) => {
      item.addEventListener('click', () => showSection(item.dataset.section));
    });
    window.addEventListener('hashchange', () => showSection(sectionFromHash()));

    document.getElementById('account-form').addEventListener('submit', saveProfile);
    document.getElementById('password-form').addEventListener('submit', savePassword);
    document.getElementById('save-notifications-btn').addEventListener('click', saveNotifications);
    document.getElementById('save-privacy-btn').addEventListener('click', savePrivacy);
    document.getElementById('save-appearance-btn').addEventListener('click', saveAppearance);

    document.querySelectorAll('[data-frequency]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-frequency]').forEach((other) => other.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    document.querySelectorAll('.theme-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.theme-option').forEach((other) => other.classList.remove('active'));
        btn.classList.add('active');
        persistAppearance(collectAppearance(), true);
      });
    });

    document.querySelectorAll('.font-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.font-option').forEach((other) => other.classList.remove('active'));
        btn.classList.add('active');
        persistAppearance(collectAppearance(), true);
      });
    });

    ['appear-highContrast', 'appear-reduceAnimations', 'appear-largerFocus', 'appear-colorBlindMode'].forEach((id) => {
      document.getElementById(id).addEventListener('change', () => persistAppearance(collectAppearance(), true));
    });

    document.getElementById('logout-btn').addEventListener('click', () => openModal('logout-modal'));
    document.getElementById('cancel-logout').addEventListener('click', () => closeModal('logout-modal'));
    document.getElementById('confirm-logout').addEventListener('click', doLogout);
    document.getElementById('delete-account-btn').addEventListener('click', () => openModal('delete-modal'));
    document.getElementById('delete-form').addEventListener('submit', deleteAccount);

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close')));
    });

    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (event) => {
        if (event.target === modal) modal.hidden = true;
      });
    });
  }

  async function saveProfile(event) {
    event.preventDefault();
    const name = els.fullname.value.trim();
    const bio = els.bio.value.trim();
    const email = currentUser.email;
    if (!name) {
      toast('Full name is required.', 'error');
      return;
    }

    const user = readUser() || currentUser;
    user.name = name;
    user.bio = bio;
    localStorage.setItem('currentUser', JSON.stringify(user));
    const prefs = readPrefs();
    prefs.bio = bio;
    writePrefs(prefs);
    setProfile(name, email, bio, user.quizCompleted);

    const btn = document.getElementById('save-profile-btn');
    btn.disabled = true;
    try {
      const res = await fetch('/api/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, bio }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      toast('Profile saved.');
    } catch {
      toast('Could not reach the server. Profile was kept on this device only.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;

    if (!currentPassword || !newPassword || !confirmPassword) {
      toast('All password fields are required.', 'error');
      return;
    }
    if (newPassword.length < 6) {
      toast('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('New passwords do not match.', 'error');
      return;
    }

    try {
      if (canUseFirebasePassword && window.MindfulAuth && MindfulAuth.changePassword) {
        await MindfulAuth.changePassword(currentPassword, newPassword);
        if (hasLocalPassword) {
          await fetch('/api/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: currentUser.email, currentPassword, newPassword }),
          });
        }
        document.getElementById('password-form').reset();
        toast('Password updated.');
        return;
      }

      const res = await fetch('/api/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, currentPassword, newPassword }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      document.getElementById('password-form').reset();
      toast('Password updated.');
    } catch (err) {
      const message = (window.MindfulAuth && MindfulAuth.friendlyError(err)) || err.message || 'Could not update password.';
      toast(message, 'error');
    }
  }

  async function saveNotifications() {
    const notifications = {};
    NOTIF_KEYS.forEach((key) => {
      notifications[key] = document.getElementById('notif-' + key).checked;
    });
    const frequency = document.querySelector('[data-frequency].selected')?.dataset.frequency || 'daily';
    const prefs = readPrefs();
    prefs.notifications = notifications;
    prefs.notificationFrequency = frequency;
    writePrefs(prefs);

    try {
      const res = await fetch('/api/preferences/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: currentUser.email,
          notifications,
          frequency,
          notificationFrequency: frequency,
        }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      toast('Notification preferences saved.');
    } catch {
      toast('Saved on this device only. The server could not be reached.', 'error');
    }
  }

  async function savePrivacy() {
    const privacy = { profileVisibility: document.getElementById('profileVisibility').value };
    PRIVACY_KEYS.forEach((key) => {
      privacy[key] = document.getElementById('privacy-' + key).checked;
    });
    const prefs = readPrefs();
    prefs.privacy = privacy;
    prefs.profileVisibility = privacy.profileVisibility;
    prefs.activityStatus = privacy.onlineStatus;
    prefs.dataUsage = privacy.analytics;
    writePrefs(prefs);

    try {
      const res = await fetch('/api/preferences/privacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, privacy }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      toast('Privacy settings saved.');
    } catch {
      toast('Saved on this device only. The server could not be reached.', 'error');
    }
  }

  async function saveAppearance() {
    const appearance = collectAppearance();
    persistAppearance(appearance, true);
    try {
      const res = await fetch('/api/preferences/appearance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, appearance }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      toast('Appearance saved.');
    } catch {
      toast('Saved on this device only. The server could not be reached.', 'error');
    }
  }

  function doLogout() {
    localStorage.removeItem('currentUser');
    sessionStorage.removeItem('quizPromptDismissed');
    sessionStorage.removeItem('loginNext');
    const finish = () => {
      window.location.href = '/';
    };
    if (window.MindfulAuth && typeof MindfulAuth.logout === 'function') {
      MindfulAuth.logout().finally(finish);
      return;
    }
    finish();
  }

  async function deleteAccount(event) {
    event.preventDefault();
    const confirmText = document.getElementById('delete-confirm').value.trim();
    const password = document.getElementById('delete-password').value;
    if (confirmText !== 'DELETE') {
      toast('Type DELETE to confirm.', 'error');
      return;
    }

    try {
      const res = await fetch('/api/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: currentUser.email,
          password,
          confirm: confirmText,
        }),
      });
      if (!res.ok) {
        toast(await readApiError(res), 'error');
        return;
      }
      if (window.MindfulAuth && typeof MindfulAuth.deleteCurrentUser === 'function') {
        try {
          await MindfulAuth.deleteCurrentUser(password);
        } catch (err) {
          console.warn('Firebase account delete skipped:', err.message);
        }
      }
      localStorage.removeItem('currentUser');
      localStorage.removeItem('userPreferences');
      window.location.href = '/';
    } catch {
      toast('Could not delete the account right now.', 'error');
    }
  }

  const waitForAuth = setInterval(() => {
    if (window.MindfulAuth) {
      clearInterval(waitForAuth);
      setPasswordAvailability();
    }
  }, 250);
  setTimeout(() => clearInterval(waitForAuth), 4000);
});
