// ============================================================
//  UI.JS — Shared UI Utilities
// ============================================================

const UI = (() => {

  function toast(message, type = 'info', duration = 3500) {
    let c = document.getElementById('toast-container');
    if (!c) { c = document.createElement('div'); c.id = 'toast-container'; document.body.appendChild(c); }
    const icons = { success:'✅', error:'❌', warning:'⚠️', info:'ℹ️' };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span>${icons[type]||'ℹ️'}</span><span>${message}</span>`;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity='0'; el.style.transform='translateX(20px)'; el.style.transition='all 0.3s'; setTimeout(()=>el.remove(),300); }, duration);
  }

  function loading(show, msg='Loading...') {
    let o = document.getElementById('loading-overlay');
    if (!o) { o=document.createElement('div'); o.id='loading-overlay'; o.className='loading-overlay'; o.innerHTML=`<div class="spinner"></div><div style="color:#94a3b8;font-size:14px">${msg}</div>`; document.body.appendChild(o); }
    o.querySelector('div:last-child').textContent = msg;
    o.classList.toggle('active', show);
  }

  function openModal(id)  { const m=document.getElementById(id); if(m) m.classList.add('active'); }
  function closeModal(id) { const m=document.getElementById(id); if(m) m.classList.remove('active'); }

  document.addEventListener('click', e => {
    if (e.target.classList.contains('modal-backdrop')) e.target.classList.remove('active');
  });

  function initTabs(containerSel) {
    document.querySelectorAll(containerSel||'.tabs').forEach(tabs => {
      tabs.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => {
          const paneId = tab.dataset.tab;
          tabs.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
          const wrapper = tabs.closest('.tab-wrapper')||document.body;
          wrapper.querySelectorAll('.tab-pane').forEach(p=>p.classList.remove('active'));
          tab.classList.add('active');
          const pane = document.getElementById(paneId);
          if (pane) pane.classList.add('active');
        });
      });
    });
  }

  function confirm(message, onConfirm, onCancel) {
    const id = 'cfm-'+Date.now();
    const div = document.createElement('div');
    div.id=id; div.className='modal-backdrop active';
    div.innerHTML=`<div class="modal" style="max-width:400px"><div class="modal-header"><span class="modal-title">⚠️ Confirmation</span></div><p style="color:#e2e8f0;margin-bottom:24px">${message}</p><div class="modal-footer"><button class="btn btn-ghost" id="${id}-no">Cancel</button><button class="btn btn-danger" id="${id}-yes">Yes, continue</button></div></div>`;
    document.body.appendChild(div);
    document.getElementById(`${id}-yes`).onclick=()=>{div.remove();onConfirm?.();};
    document.getElementById(`${id}-no`).onclick=()=>{div.remove();onCancel?.();};
    div.addEventListener('click',e=>{if(e.target===div){div.remove();onCancel?.();}});
  }

  function peso(v)       { return '₱'+parseFloat(v||0).toLocaleString('en-PH',{minimumFractionDigits:2}); }
  function dateStr(s)    { return s?new Date(s).toLocaleDateString('en-PH',{year:'numeric',month:'short',day:'numeric'}):'—'; }
  function dateTimeStr(s){ return s?new Date(s).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'}):'—'; }

  function roleBadge(role) {
    const map={superadmin:'badge-purple',admin:'badge-info',user:'badge-gray',staff:'badge-success',ojt:'badge-warning',guest:'badge-gray'};
    return `<span class="badge ${map[role]||'badge-gray'}">${role.toUpperCase()}</span>`;
  }
  function statusBadge(status) {
    const map={active:'badge-success',inactive:'badge-gray',suspended:'badge-danger',completed:'badge-success',pending:'badge-warning',cancelled:'badge-danger',approved:'badge-success',rejected:'badge-danger',present:'badge-success',absent:'badge-danger',late:'badge-warning',released:'badge-success',draft:'badge-gray','in-stock':'badge-success','low-stock':'badge-warning','out-of-stock':'badge-danger',paid:'badge-success'};
    return `<span class="badge ${map[status]||'badge-gray'}">${status}</span>`;
  }

  // Build sidebar — shows only systems the user can access
  // For a single-system user: just their one system link, flat, same as
  // always. For superadmin (or an admin assigned "all"): Dashboard + every
  // system + SuperAdmin Panel, collapsed under "Other Systems" so the
  // sidebar isn't a wall of links by default.
  function buildSidebar(user, currentSystem) {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    const isSuperAdmin = user.role === 'superadmin';
    const systems = Auth.getAccessibleSystems(user);
    const showSwitcher = isSuperAdmin || systems.length > 1;

    let sysItems = systems.map(s => {
      const sys = SYSTEMS[s];
      if (!sys) return '';
      const active = s === currentSystem ? 'active' : '';
      return `<a href="${_ROOT}${sys.file}" class="sidebar-item ${active}"><span class="icon">${sys.icon}</span>${sys.name}</a>`;
    }).join('');

    // Superadmin gets link to superadmin panel
    if (isSuperAdmin) {
      sysItems += `<a href="${_ROOT}superadmin.html" class="sidebar-item ${currentSystem==='superadmin'?'active':''}"><span class="icon">⚙️</span>SuperAdmin Panel</a>`;
    }

    // Per-system User Management for admins
    let userMgmtLink = '';
    if (currentSystem && Auth.hasPermission(user, currentSystem, 'manage_users')) {
      userMgmtLink = `<a href="#" class="sidebar-item" onclick="openUserMgmt&&openUserMgmt();return false"><span class="icon">👥</span>User Management</a>`;
    }

    const dashLink = showSwitcher
      ? `<a href="${_ROOT}dashboard.html" class="sidebar-item ${!currentSystem?'active':''}"><span class="icon">🏠</span>Dashboard</a>`
      : '';

    // Collapsible once there's more than one place to jump to; a
    // single-system user just gets their one flat link under Navigation,
    // unchanged -- only the multi-system/superadmin case gets a "System"
    // group, with User Management listed before Other Systems.
    const switcherBlock = showSwitcher
      ? `<div class="sidebar-item sidebar-item-parent" data-group="switch-system" onclick="UI.toggleSidebarGroup('switch-system')">
           <span class="icon">🔀</span>Other Systems<span class="sidebar-caret">▸</span>
         </div>
         <div class="sidebar-children" id="sidebargroup-switch-system">
           ${dashLink}
           ${sysItems}
         </div>`
      : '';
    // Company-wide Settings (logo/mission/vision) -- superadmin only,
    // reachable from every page's sidenav, not just SuperAdmin Panel's
    // own page.
    const settingsLink = isSuperAdmin
      ? `<a href="${_ROOT}superadmin.html#settings" class="sidebar-item ${currentSystem==='superadmin'?'active':''}"><span class="icon">⚙️</span>Settings</a>`
      : '';
    const systemSection = (userMgmtLink || switcherBlock || settingsLink) ? `
      <hr class="sidebar-divider">
      <div class="sidebar-section"><span class="sidebar-label">System</span></div>
      ${userMgmtLink}
      ${switcherBlock}
      ${settingsLink}` : '';

    sidebar.innerHTML = `
      <div class="sidebar-section"><span class="sidebar-label">Navigation</span></div>
      ${showSwitcher ? '' : sysItems}
      ${systemSection}
      <hr class="sidebar-divider">
      <a href="#" class="sidebar-item" onclick="Auth.logout()"><span class="icon">🚪</span>Logout</a>`;
  }

  // Expand/collapse the sidebar's "Other Systems" group.
  function toggleSidebarGroup(groupId) {
    const children = document.getElementById('sidebargroup-'+groupId);
    const parent = document.querySelector(`.sidebar-item-parent[data-group="${groupId}"]`);
    if (!children || !parent) return;
    const isOpen = children.classList.toggle('expanded');
    parent.classList.toggle('expanded', isOpen);
  }

  function buildNavbar(user, systemName) {
    const brand = document.getElementById('navbar-brand');
    const nameEl = document.getElementById('user-name');
    const roleEl = document.getElementById('user-role');
    const avEl   = document.getElementById('user-avatar');
    if (brand && systemName) brand.innerHTML += ` <span class="system-badge">${systemName}</span>`;
    if (nameEl) nameEl.textContent = user.full_name;
    if (roleEl) roleEl.textContent = user.role.toUpperCase();
    if (avEl)   avEl.textContent   = user.full_name.charAt(0).toUpperCase();
    mountSyncPill();
    mountProfileMenu(user);
  }

  // Turns the plain .user-chip into a clickable dropdown (name/role,
  // Edit Profile, Change Password, Dark Mode toggle, Logout) -- mounted
  // once per page load, right where .user-chip already sits in the
  // navbar, so no per-page HTML markup is needed beyond the chip itself.
  function mountProfileMenu(user) {
    const chip = document.querySelector('.user-chip');
    if (!chip || document.getElementById('profile-menu')) return;
    const wrap = document.createElement('div');
    wrap.style.position = 'relative';
    chip.parentNode.insertBefore(wrap, chip);
    wrap.appendChild(chip);
    chip.classList.add('clickable');
    chip.addEventListener('click', e => { e.stopPropagation(); toggleProfileMenu(); });

    const menu = document.createElement('div');
    menu.id = 'profile-menu';
    menu.className = 'profile-menu';
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    menu.innerHTML = `
      <div class="pm-header">
        <div class="pm-name">${user.full_name}</div>
        <div class="pm-role">${user.role}</div>
      </div>
      <a class="pm-item" href="${_ROOT}edit-profile.html">✏️ Edit Profile</a>
      <a class="pm-item" href="${_ROOT}change-password.html">🔑 Change Password</a>
      <div class="pm-theme-row">
        <span>🌙 Dark Mode</span>
        <label class="theme-switch">
          <input type="checkbox" id="theme-toggle-input" ${isDark?'checked':''} onchange="UI.toggleTheme(this.checked)">
          <span class="theme-switch-track"></span>
        </label>
      </div>
      <div class="pm-divider"></div>
      <button class="pm-item danger" onclick="Auth.logout()">🚪 Logout</button>
    `;
    wrap.appendChild(menu);
    document.addEventListener('click', e => {
      if (!e.target.closest('.user-chip') && !e.target.closest('#profile-menu')) closeProfileMenu();
    });
  }
  function toggleProfileMenu() {
    const m = document.getElementById('profile-menu');
    if (m) m.classList.toggle('open');
  }
  function closeProfileMenu() {
    const m = document.getElementById('profile-menu');
    if (m) m.classList.remove('open');
  }
  // localStorage key is namespaced ent_ (root app) -- deliberately
  // separate from the HR module's own hr_theme, since they're different
  // pages a user might want in different themes.
  function toggleTheme(isDark) {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    localStorage.setItem('ent_theme', isDark ? 'dark' : 'light');
  }

  // Online/offline + pending-sync indicator in the navbar. Live-updated
  // via the 'ent:sync-status' event dispatched by sync.js.
  function mountSyncPill() {
    if (typeof Sync === 'undefined') return;
    const right = document.querySelector('.navbar-right');
    if (!right || document.getElementById('sync-pill')) return;
    const pill = document.createElement('div');
    pill.id = 'sync-pill';
    pill.className = 'sync-pill';
    pill.title = 'Click to sync now';
    pill.onclick = () => Sync.flush().then(r => {
      if (r.synced) toast(`Synced ${r.synced} change(s) ✅`, 'success');
      else if (!Sync.status().online) toast('Offline — will save locally first.', 'warning');
      else toast('No new changes to sync.', 'info');
    });
    right.insertBefore(pill, right.firstChild);
    renderSyncPill(Sync.status());
    document.addEventListener('ent:sync-status', e => renderSyncPill(e.detail));
  }

  function renderSyncPill(s) {
    const pill = document.getElementById('sync-pill');
    if (!pill) return;
    if (!s.online) {
      pill.className = 'sync-pill offline';
      pill.innerHTML = `🔴 Offline${s.pending ? ` <span class="sync-count">${s.pending}</span>` : ''}`;
    } else if (s.pending) {
      pill.className = 'sync-pill pending';
      pill.innerHTML = `🟡 Syncing... <span class="sync-count">${s.pending}</span>`;
    } else {
      pill.className = 'sync-pill online';
      pill.innerHTML = `🟢 Online`;
    }
  }

  function paginate(rows, page, perPage=15) {
    const total=rows.length, pages=Math.ceil(total/perPage), start=(page-1)*perPage;
    return { rows:rows.slice(start,start+perPage), total, pages, page, showing:`Showing ${start+1}–${Math.min(start+perPage,total)} of ${total}` };
  }

  // Real DOM nodes + addEventListener, not a stringified-onclick -- onPage
  // often closes over local variables, and `onPage.toString()` only
  // captures the identifier *names*, not the values they're bound to --
  // an onclick built that way referenced undefined globals and silently
  // failed to advance the page.
  function renderPagination(containerId, paged, onPage) {
    const el=document.getElementById(containerId);
    if(!el||paged.pages<=1){if(el)el.innerHTML='';return;}
    el.innerHTML='';
    const wrap=document.createElement('div');
    wrap.style.cssText='display:flex;align-items:center;gap:8px;justify-content:flex-end;margin-top:16px';
    const showing=document.createElement('span');
    showing.style.cssText='color:#94a3b8;font-size:12px';
    showing.textContent=paged.showing;
    wrap.appendChild(showing);
    for(let i=1;i<=paged.pages;i++){
      const btn=document.createElement('button');
      btn.className=`btn btn-sm ${i===paged.page?'btn-primary':'btn-ghost'}`;
      btn.textContent=i;
      btn.addEventListener('click',()=>onPage(i));
      wrap.appendChild(btn);
    }
    el.appendChild(wrap);
  }

  return { toast, loading, openModal, closeModal, initTabs, confirm,
           peso, dateStr, dateTimeStr, roleBadge, statusBadge,
           buildSidebar, buildNavbar, paginate, renderPagination, toggleTheme,
           toggleSidebarGroup };
})();
