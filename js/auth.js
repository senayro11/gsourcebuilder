// ============================================================
//  AUTH.JS — Authentication & Access Control Engine
// ============================================================

const Auth = (() => {
  const SESSION_KEY = 'ent_session';
  const TOKEN_KEY   = 'ent_gh_token';

  function setSession(user) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(user)); }
  function getSession() { const s = sessionStorage.getItem(SESSION_KEY); return s ? JSON.parse(s) : null; }
  function clearSession() { sessionStorage.removeItem(SESSION_KEY); }
  function saveToken(t) { localStorage.setItem(TOKEN_KEY, t); GITHUB_CONFIG.token = t; }
  function loadToken() { const t = localStorage.getItem(TOKEN_KEY); if (t) GITHUB_CONFIG.token = t; return t; }

  async function hashPassword(password) {
    const data = new TextEncoder().encode(password);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2,'0')).join('');
  }

  async function login(username, password) {
    try {
      const rows   = await DB.read('accountsDB');
      const hashed = await hashPassword(password);
      const user   = rows.find(r =>
        r.username === username &&
        r.password_hash === hashed &&
        r.status === 'active'
      );
      if (!user) return { success: false, message: 'Wrong username or password.' };
      const sessionUser = {
        username: user.username, full_name: user.full_name,
        role: user.role, assigned_system: user.assigned_system,
        system_roles: user.system_roles || '',
        email: user.email, employee_id: user.employee_id || '',
        login_time: new Date().toISOString()
      };
      setSession(sessionUser);
      return { success: true, user: sessionUser };
    } catch(e) {
      return { success: false, message: 'Could not read the database: ' + e.message };
    }
  }

  function logout() { clearSession(); window.location.href = _ROOT + 'index.html'; }

  // Guard — requiredSystem: null=dashboard, 'pos','inventory','attendance','budget','superadmin'
  function guard(requiredSystem) {
    const user = getSession();
    if (!user) { window.location.href = _ROOT + 'index.html'; return null; }
    if (requiredSystem === null) { refreshSessionFromServer(); return user; } // dashboard: just check login

    // Superadmin page
    if (requiredSystem === 'superadmin') {
      if (user.role !== 'superadmin') { window.location.href = _ROOT + 'dashboard.html'; return null; }
      refreshSessionFromServer();
      return user;
    }

    if (!canAccessSystem(user, requiredSystem)) {
      alert('You don\'t have access to this system.');
      window.location.href = _ROOT + 'dashboard.html';
      return null;
    }
    refreshSessionFromServer();
    return user;
  }

  // A logged-in session is just a point-in-time snapshot saved to
  // sessionStorage at login -- a role/access change made elsewhere (an
  // Access Request approved, a role edited in User Management, an
  // account deactivated) only reaches an ALREADY-open tab once its
  // session is refreshed. Until then it keeps acting on the stale
  // role/system_roles/assigned_system it logged in with, which is how
  // e.g. an account just approved for a new system with a lower role
  // there can still show that system's admin-only UI: roleForSystem()
  // falls back to the account's old flat `role` because its cached
  // system_roles string doesn't have that system's entry yet.
  // Fire-and-forget from guard() (never awaited, so it can't block or
  // delay the page); if the live account row disagrees with the cached
  // session, this updates it and reloads once so the rest of this page
  // load uses the corrected values. A deactivated/deleted account is
  // logged out outright instead.
  async function refreshSessionFromServer() {
    // Re-read from storage here (not a `user` object the caller may
    // already have mutated, e.g. a page's own `user.role =
    // Auth.roleForSystem(...)` right after guard() returns) so the
    // comparison below is always against what's ACTUALLY saved, never a
    // page-local, in-memory value -- otherwise every load would see a
    // false mismatch (the per-system resolved role vs. the flat DB
    // role) and reload forever.
    const session = getSession();
    if (!session) return;
    try {
      const { owner, repo, branch, token } = GITHUB_CONFIG;
      const url = `https://api.github.com/repos/${owner}/${repo}/contents/db/accountsDB.txt?ref=${branch}`;
      const res = await fetch(url, { headers: { 'Authorization': `token ${token}`, 'Accept': 'application/vnd.github.v3.raw' }, cache: 'no-store' });
      if (!res.ok) return;
      const lines = (await res.text()).trim().split('\n');
      if (lines.length < 2) return;
      const headers = lines[0].split('|');
      const row = lines.slice(1).filter(l => l.trim()).map(line => {
        const vals = line.split('|');
        const obj = {};
        headers.forEach((h, i) => { obj[h.trim()] = (vals[i] || '').trim(); });
        return obj;
      }).find(r => r.username === session.username);
      if (!row || row.status !== 'active') { clearSession(); window.location.href = _ROOT + 'index.html'; return; }
      const watched = ['role', 'assigned_system', 'system_roles', 'full_name'];
      if (watched.some(f => (row[f] || '') !== (session[f] || ''))) {
        setSession({ ...session, ...Object.fromEntries(watched.map(f => [f, row[f] || ''])) });
        window.location.reload();
      }
    } catch (e) { /* a failed background check must never break the page */ }
  }

  // assigned_system holds either a single system key, 'all' (superadmin/
  // multi-system), or a comma-separated list of system keys for an account
  // linked to more than one system (e.g. "attendance,preventive").
  function parseAssignedSystems(assignedSystemStr) {
    return String(assignedSystemStr || '').split(',').map(s => s.trim()).filter(Boolean);
  }

  // Literal membership check -- does NOT treat role==='superadmin' or
  // assigned_system==='all' as "everything". Use this (not canAccessSystem)
  // when you need to know which systems an account was actually assigned to.
  function hasAssignedSystem(user, system) {
    return parseAssignedSystems(user.assigned_system).includes(system);
  }

  function canAccessSystem(user, system) {
    if (!system) return true;
    if (user.role === 'superadmin') return true;
    if (system === 'superadmin') return user.role === 'superadmin';
    const systems = parseAssignedSystems(user.assigned_system);
    if (systems.includes('all')) return true;
    return systems.includes(system);
  }

  function hasPermission(user, system, action) {
    if (user.role === 'superadmin') return true;
    return (PERMISSIONS[system]?.[user.role] || []).includes(action);
  }

  // system_roles holds "system:role" pairs (e.g. "pm:user,preventive:staff")
  // for an account whose role differs per linked system -- set when a
  // system's own admin approves an access request and picks the role
  // THEY want that account to have in THEIR system, independent of
  // whatever role it already has elsewhere. Missing/empty for an account
  // that was never granted a different per-system role, which falls back
  // to its one flat `role` everywhere (old data keeps working as-is).
  function parseSystemRoles(systemRolesStr) {
    const out = {};
    String(systemRolesStr || '').split(',').map(s => s.trim()).filter(Boolean).forEach(pair => {
      const [sys, role] = pair.split(':').map(s => s.trim());
      if (sys && role) out[sys] = role;
    });
    return out;
  }
  function roleForSystem(user, system) {
    if (user.role === 'superadmin') return 'superadmin';
    const overrides = parseSystemRoles(user.system_roles);
    return overrides[system] || user.role;
  }

  // What systems appear in nav/dashboard for this user
  function getAccessibleSystems(user) {
    if (user.role === 'superadmin') return Object.keys(SYSTEMS);
    const systems = parseAssignedSystems(user.assigned_system);
    if (systems.includes('all')) return Object.keys(SYSTEMS);
    return systems.filter(s => SYSTEMS[s]);
  }

  // Returns redirect target after login based on role
  function getHomeUrl(user) {
    if (user.role === 'superadmin') return _ROOT + 'dashboard.html';
    const systems = parseAssignedSystems(user.assigned_system);
    const sys = systems.includes('all') ? null : systems[0];
    return _ROOT + (SYSTEMS[sys] ? SYSTEMS[sys].file : 'dashboard.html');
  }

  function applyUIPermissions(user, system) {
    document.querySelectorAll('[data-perm]').forEach(el => {
      if (!hasPermission(user, system, el.dataset.perm)) el.style.display = 'none';
    });
    document.querySelectorAll('[data-role]').forEach(el => {
      const roles = el.dataset.role.split(',').map(r => r.trim());
      if (!roles.includes(user.role)) el.style.display = 'none';
    });
    const nameEl = document.getElementById('user-name');
    const roleEl = document.getElementById('user-role');
    const avEl   = document.getElementById('user-avatar');
    if (nameEl) nameEl.textContent = user.full_name;
    if (roleEl) roleEl.textContent = user.role.toUpperCase();
    if (avEl)   avEl.textContent   = user.full_name.charAt(0).toUpperCase();
  }

  return { login, logout, guard, getSession, setSession, clearSession,
           saveToken, loadToken, canAccessSystem, hasPermission,
           getAccessibleSystems, applyUIPermissions, hashPassword, getHomeUrl,
           parseAssignedSystems, hasAssignedSystem, parseSystemRoles, roleForSystem };
})();
