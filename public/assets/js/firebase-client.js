(function (global) {
  const CDN_APP = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js';
  const CDN_AUTH = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js';

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (window.firebase && src.includes('firebase-app')) return resolve();
        if (window.firebase && window.firebase.auth && src.includes('firebase-auth')) return resolve();
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)));
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(script);
    });
  }

  function friendlyError(err) {
    const code = err && err.code;
    const map = {
      'auth/email-already-in-use': 'This email is already registered. Try logging in.',
      'auth/invalid-email': 'Please enter a valid email address.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/user-not-found': 'Invalid email or password.',
      'auth/wrong-password': 'Invalid email or password.',
      'auth/invalid-credential': 'Invalid email or password.',
      'auth/invalid-login-credentials': 'Invalid email or password.',
      'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
      'auth/network-request-failed': 'Network error. Check your connection.',
      'auth/unauthorized-domain': 'This site is not allowed in Firebase. Add the Render hostname under Authentication → Authorized domains.',
      'auth/operation-not-allowed': 'Email/password sign-in is not enabled in Firebase.',
    };
    return map[code] || err.message || 'Authentication failed.';
  }

  let initPromise = null;

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const res = await fetch('/api/firebase-config');
      const cfg = await res.json().catch(() => ({}));
      if (!res.ok || !cfg.apiKey) {
        throw new Error(cfg.error || 'Firebase web login is not configured.');
      }
      await loadScript(CDN_APP);
      await loadScript(CDN_AUTH);
      if (!window.firebase) throw new Error('Firebase SDK failed to load.');
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      return firebase.auth();
    })();
    try {
      return await initPromise;
    } catch (err) {
      initPromise = null;
      throw err;
    }
  }

  async function getToken() {
    const auth = await init();
    const user = auth.currentUser;
    if (!user) return null;
    return user.getIdToken();
  }

  async function syncProfile(extra) {
    const token = await getToken();
    if (!token) throw new Error('Not signed in to Firebase.');
    const res = await fetch('/api/auth/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(extra || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not save your profile.');
    return data.user;
  }

  async function registerWithMongo(profile) {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || 'Registration failed.');
    }
    return {
      name: profile.name,
      email: profile.email,
      quizCompleted: false,
      quizScore: 0,
      preferences: profile.preferences,
    };
  }

  async function register(profile) {
    try {
      const auth = await init();
      const credential = await auth.createUserWithEmailAndPassword(profile.email, profile.password);
      if (profile.name && credential.user) {
        await credential.user.updateProfile({ displayName: profile.name });
      }
      const { password, ...safeProfile } = profile;
      try {
        return await syncProfile(safeProfile);
      } catch (syncErr) {
        console.warn('Firebase profile sync skipped:', syncErr.message);
        return registerWithMongo(profile);
      }
    } catch (err) {
      if (err && err.message && /not configured/i.test(err.message)) {
        return registerWithMongo(profile);
      }
      throw err;
    }
  }

  async function loginWithMongo(email, password) {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || 'Invalid email or password.');
    }
    return result.user;
  }

  async function login(email, password) {
    try {
      const auth = await init();
      try {
        await auth.signInWithEmailAndPassword(email, password);
        try {
          return await syncProfile();
        } catch (syncErr) {
          console.warn('Firebase profile sync skipped:', syncErr.message);
          return await loginWithMongo(email, password);
        }
      } catch (err) {
        const fallbackCodes = [
          'auth/user-not-found',
          'auth/wrong-password',
          'auth/invalid-credential',
          'auth/invalid-login-credentials',
        ];
        if (!fallbackCodes.includes(err.code)) throw err;

        const mongoUser = await loginWithMongo(email, password);
        try {
          await auth.createUserWithEmailAndPassword(email, password);
          return await syncProfile({
            name: mongoUser.name,
            age: mongoUser.age,
            gender: mongoUser.gender,
            preferences: mongoUser.preferences,
          });
        } catch (createErr) {
          if (createErr.code === 'auth/email-already-in-use') return mongoUser;
          console.warn('Could not link Mongo account to Firebase:', createErr);
          return mongoUser;
        }
      }
    } catch (err) {
      if (err && err.message && /not configured/i.test(err.message)) {
        return loginWithMongo(email, password);
      }
      throw err;
    }
  }

  async function logout() {
    try {
      const auth = await init();
      await auth.signOut();
    } catch (err) {
      console.warn('Firebase sign-out skipped:', err.message);
    }
  }

  function currentUser() {
    try {
      return firebase.auth && firebase.auth().currentUser;
    } catch {
      return null;
    }
  }

  function signInProviders() {
    const user = currentUser();
    return ((user && user.providerData) || []).map((p) => p.providerId);
  }

  function canChangePassword() {
    return signInProviders().includes('password');
  }

  async function changePassword(currentPassword, newPassword) {
    const auth = await init();
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Not signed in.');
    const credential = firebase.auth.EmailAuthProvider.credential(user.email, currentPassword);
    await user.reauthenticateWithCredential(credential);
    await user.updatePassword(newPassword);
  }

  async function deleteCurrentUser(password) {
    const auth = await init();
    const user = auth.currentUser;
    if (!user) return;
    if (signInProviders().includes('password') && password && user.email) {
      const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
      await user.reauthenticateWithCredential(credential);
    }
    await user.delete();
  }

  global.MindfulAuth = {
    init,
    getToken,
    syncProfile,
    register,
    login,
    logout,
    changePassword,
    deleteCurrentUser,
    canChangePassword,
    signInProviders,
    friendlyError,
  };
})(window);
