(function () {
  const PROTECTED_PREFIXES = [
    '/dashboard',
    '/quiz',
    '/report',
    '/mood',
    '/diary',
    '/chatbot',
    '/settings',
    '/tasks',
    '/game',
    '/analysis',
  ];

  function currentPath() {
    let path = location.pathname.replace(/\/index\.html$/i, '/');
    if (path.length > 1 && !path.endsWith('/')) {
      const last = path.split('/').pop();
      if (last && !last.includes('.')) path += '/';
    }
    return path;
  }

  function getUser() {
    try {
      const raw = localStorage.getItem('currentUser');
      if (!raw) return null;
      const user = JSON.parse(raw);
      if (!user || !user.email) return null;
      if (user.email === 'demo@local' && !location.search.includes('demo=true')) {
        localStorage.removeItem('currentUser');
        return null;
      }
      return user;
    } catch {
      return null;
    }
  }

  function isProtected(path) {
    return PROTECTED_PREFIXES.some(
      (prefix) => path === prefix || path === `${prefix}/` || path.startsWith(`${prefix}/`)
    );
  }

  function loginHref(nextPath) {
    const next = nextPath && nextPath !== '/' ? nextPath : '';
    return next ? `/?login=1&next=${encodeURIComponent(next)}` : '/?login=1';
  }

  function applySavedAppearance() {
    try {
      const prefs = JSON.parse(localStorage.getItem('userPreferences') || '{}');
      const appearance = prefs.appearance || {};
      const theme = appearance.theme || localStorage.getItem('userTheme') || 'light';
      const fontSize = appearance.fontSize || localStorage.getItem('userFontSize') || 'medium';
      const resolvedTheme =
        theme === 'system'
          ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
          : theme;

      document.documentElement.setAttribute('data-theme', resolvedTheme);
      document.documentElement.setAttribute('data-font-size', fontSize);
      document.documentElement.setAttribute('data-high-contrast', appearance.highContrast ? 'true' : 'false');
      document.documentElement.setAttribute('data-reduce-motion', appearance.reduceAnimations ? 'true' : 'false');
      document.documentElement.setAttribute('data-larger-focus', appearance.largerFocus ? 'true' : 'false');
      document.documentElement.setAttribute('data-color-blind', appearance.colorBlindMode ? 'true' : 'false');

      const sizes = { small: '15px', medium: '16px', large: '18px' };
      document.documentElement.style.fontSize = sizes[fontSize] || sizes.medium;
    } catch {
      /* keep defaults */
    }
  }

  applySavedAppearance();

  const path = currentPath();
  const user = getUser();

  if (isProtected(path) && !user) {
    sessionStorage.setItem('loginNext', path);
    location.replace(loginHref(path));
    return;
  }

  function isActive(href) {
    if (href === '/') return path === '/' || path === '';
    return path === href || path.startsWith(href);
  }

  function logout(event) {
    if (event) event.preventDefault();
    localStorage.removeItem('currentUser');
    sessionStorage.removeItem('quizPromptDismissed');
    sessionStorage.removeItem('loginNext');

    const finish = () => {
      if (currentPath() === '/' || currentPath() === '') {
        location.reload();
        return;
      }
      location.href = '/';
    };

    if (window.MindfulAuth && typeof MindfulAuth.logout === 'function') {
      MindfulAuth.logout().finally(finish);
      return;
    }
    finish();
  }

  function initialsFor(person) {
    const name = (person && person.name) || 'User';
    return name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'U';
  }

  function wireAudioButton(button) {
    const audio = document.getElementById('bgAudio');
    if (!audio || !button) return;

    const savedTime = localStorage.getItem('audioTime');
    const shouldPlay = localStorage.getItem('audioIsPlaying') === 'true';
    if (savedTime) audio.currentTime = parseFloat(savedTime) || 0;

    let isPlaying = shouldPlay;
    if (shouldPlay) {
      audio.play().catch(() => {});
      button.textContent = '⏸️';
    }

    setInterval(() => {
      localStorage.setItem('audioTime', String(audio.currentTime || 0));
    }, 1000);

    button.addEventListener('click', () => {
      if (!isPlaying) {
        audio.play().catch(() => {});
        button.textContent = '⏸️';
        isPlaying = true;
        localStorage.setItem('audioIsPlaying', 'true');
      } else {
        audio.pause();
        button.textContent = '🔊';
        isPlaying = false;
        localStorage.setItem('audioIsPlaying', 'false');
      }
    });
  }

  function renderHeader() {
    let mount = document.getElementById('site-header');
    if (!mount) {
      mount = document.createElement('header');
      mount.id = 'site-header';
      document.body.insertBefore(mount, document.body.firstChild);
    } else if (mount.parentElement !== document.body) {
      document.body.insertBefore(mount, document.body.firstChild);
    }
    mount.classList.add('site-header');

    const loggedIn = !!getUser();
    const links = [
      { href: '/', label: 'Home' },
      { href: '/articles/', label: 'Articles' },
      { href: '/resources/', label: 'Resources' },
      { href: '/about/', label: 'About' },
      { href: '/services/', label: 'Services' },
      { href: '/community/', label: 'Community' },
    ];

    if (loggedIn) {
      links.push({ href: '/dashboard/', label: 'Dashboard' });
      links.push({ href: '/settings/', label: 'Settings' });
    }

    const items = links
      .map((link) => {
        const active = isActive(link.href) ? ' active' : '';
        return `<li><a href="${link.href}" class="nav-pill${active}">${link.label}</a></li>`;
      })
      .join('');

    const authItem = loggedIn
      ? '<li><a href="/" class="nav-pill nav-cta" data-logout="true">Logout</a></li>'
      : `<li><a href="${loginHref(path)}" class="nav-pill nav-cta" data-login="true">Login</a></li>`;

    const person = getUser();
    const showDashboardStats = loggedIn && path.startsWith('/dashboard');
    const extras = loggedIn
      ? `<div class="header-actions">
          ${showDashboardStats ? `<div class="user-stats">
            <div class="stat-item"><i class="fas fa-star" style="color:#ffc107;"></i> <span id="user-xp">0 XP</span></div>
            <div class="stat-item"><span id="user-streak">0 🔥</span></div>
            <div id="user-badges" style="display:flex;gap:0.5rem;"></div>
          </div>` : ''}
          <div class="user-avatar" id="user-avatar">${initialsFor(person)}</div>
        </div>`
      : '';

    const audioSlot = document.getElementById('bgAudio')
      ? '<button type="button" id="audio-btn" class="audio-btn" aria-label="Toggle background audio">🔊</button>'
      : '';

    mount.innerHTML = `
      <div class="site-header-inner">
        <a href="/" class="logo">
          <img src="https://i.ibb.co/ksr38h61/Mindful-Logo.png" alt="Mindful AI Logo" class="logo-img">
          <span class="logo-text">Mindful AI</span>
        </a>
        <button type="button" class="menu-toggle" id="menuToggle" aria-label="Toggle navigation">
          <span></span><span></span><span></span>
        </button>
        <nav>
          <ul class="nav-list" id="navList">${items}${authItem}</ul>
        </nav>
        ${audioSlot}
        ${extras}
      </div>
    `;

    const loginLink = mount.querySelector('[data-login]');
    loginLink?.addEventListener('click', (event) => {
      const onHome = path === '/' || path === '';
      const modal = document.getElementById('auth-container');
      if (onHome && modal) {
        event.preventDefault();
        modal.classList.add('active');
      }
    });

    const toggle = mount.querySelector('#menuToggle');
    const list = mount.querySelector('#navList');
    toggle?.addEventListener('click', () => {
      toggle.classList.toggle('active');
      list?.classList.toggle('active');
    });

    wireAudioButton(mount.querySelector('#audio-btn'));
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-logout]')) logout(event);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderHeader);
  } else {
    renderHeader();
  }

  if (!document.querySelector('script[src="/assets/js/firebase-client.js"]')) {
    const authScript = document.createElement('script');
    authScript.src = '/assets/js/firebase-client.js';
    document.head.appendChild(authScript);
  }
})();
