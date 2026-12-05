// ============================================================
//  USERMGMT.JS — Per-System User Management
//  Include on every system page. Uses a shared modal.
// ============================================================

const UserMgmt = (() => {
  let currentUser = null;
  let currentSystem = null;
  let allUsers = [];
  let editUsername = null;

  function init(user, system) {
    currentUser  = user;
    currentSystem = system;
    injectModal();
  }

  function injectModal() {
    if (document.getElementById('um-backdrop')) return;
    document.body.insertAdjacentHTML('beforeend', `
<!-- User Management Modal -->
<div class="modal-backdrop" id="um-backdrop">
  <div class="modal modal-lg" style="max-width:860px">
    <div class="modal-header">
      <span class="modal-title">👥 User Management — <span id="um-system-label"></span></span>
      <button class="modal-close" onclick="UI.closeModal('um-backdrop')">✕</button>
    </div>
    <!-- Stats row -->
    <div id="um-stats" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px"></div>
    <!-- Toolbar -->
    <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <div class="search-bar" style="flex:1;min-width:200px">
        <span>🔍</span>
        <input type="text" id="um-search" placeholder="Search user..." oninput="UserMgmt.filter()">
      </div>
      <select id="um-role-filter" style="padding:8px 12px;border-radius:8px;background:var(--surface2);border:1px solid var(--border);color:var(--text)" onchange="UserMgmt.filter()">
        <option value="">All Roles</option>
        <option value="admin">Admin</option>
        <option value="staff">Staff</option>
        <option value="ojt" id="um-role-filter-ojt">OJT</option>
        <option value="user" id="um-role-filter-user" style="display:none">User</option>
        <option value="guest" id="um-role-filter-guest">Guest</option>
      </select>
      <button class="btn btn-primary btn-sm" onclick="UserMgmt.openAdd()">+ New User</button>
    </div>
    <!-- Table -->
    <div class="table-wrap">
      <table>
        <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="um-tbody"></tbody>
      </table>
    </div>
    <div id="um-pagination"></div>
  </div>
</div>

<!-- Add/Edit User Form Modal -->
<div class="modal-backdrop" id="um-form-backdrop">
  <div class="modal" style="max-width:480px">
    <div class="modal-header">
      <span class="modal-title" id="um-form-title">+ New User</span>
      <button class="modal-close" onclick="UI.closeModal('um-form-backdrop')">✕</button>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Username *</label>
        <input type="text" id="umf-username" placeholder="lowercase, no spaces">
        <div id="umf-username-warn" style="display:none;font-size:11px;color:var(--warning,#e8a33d);margin-top:4px">⚠️ Renaming this account won't update other places that stored the OLD username (e.g. a PM project's "Share with" list) -- re-check those after saving.</div>
      </div>
      <div class="form-group"><label>Full Name *</label><input type="text" id="umf-fullname"></div>
    </div>
    <div class="form-group"><label>Email</label><input type="email" id="umf-email"></div>
    <div class="form-group">
      <label>Role *</label>
      <select id="umf-role">
        <option value="admin">Admin</option>
        <option value="staff">Staff</option>
        <option value="ojt" id="umf-role-ojt">OJT</option>
        <option value="user" id="umf-role-user" style="display:none">User</option>
        <option value="guest" id="umf-role-guest">Guest</option>
      </select>
      <div style="font-size:11px;color:var(--text3);margin-top:4px">ℹ️ This user will be able to access the <strong id="umf-system-name"></strong> system.</div>
    </div>
    <div class="form-group" id="umf-request-access-wrap" style="display:none">
      <label>Access to other systems</label>
      <button type="button" class="btn btn-ghost btn-sm" onclick="UserMgmt.requestAccessForEditing()">🔗 Request access to another system</button>
      <div style="font-size:11px;color:var(--text3);margin-top:4px">ℹ️ You can only manage this account's access to <strong id="umf-system-name2"></strong>. To let this same account (one login) also work in another system, ask that system's own admin -- this sends them a request.</div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label id="umf-pw-label">Password *</label>
        <input type="password" id="umf-password" placeholder="Min 6 characters">
      </div>
      <div class="form-group">
        <label>Confirm Password</label>
        <input type="password" id="umf-password2">
      </div>
    </div>
    <div id="umf-pw-note" style="display:none;font-size:11px;color:var(--text3);margin:-8px 0 12px">ℹ️ Leave the password blank if you don't want to change it.</div>
    <div class="form-group">
      <label>Status</label>
      <select id="umf-status"><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option></select>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="UI.closeModal('um-form-backdrop')">Cancel</button>
      <button class="btn btn-primary" onclick="UserMgmt.save()">Save</button>
    </div>
  </div>
</div>`);
  }

  // Preventive Maintenance & Project Management use a simplified 3-role
  // set (Admin/Staff/User) instead of the usual Admin/Staff/OJT/Guest --
  // OJT and Guest never carried a distinct meaning there (both were just
  // plain view-only, identical to "user"), so they're hidden in favor of
  // the one clear view-only option.
  function supportsUserRole() { return currentSystem === 'pm' || currentSystem === 'preventive'; }

  async function open() {
    if (!currentUser || !currentSystem) return;
    document.getElementById('um-system-label').textContent = SYSTEMS[currentSystem]?.name || currentSystem;
    document.getElementById('umf-system-name').textContent = SYSTEMS[currentSystem]?.name || currentSystem;
    document.getElementById('umf-system-name2').textContent = SYSTEMS[currentSystem]?.name || currentSystem;
    const simplified = supportsUserRole();
    document.getElementById('um-role-filter-user').style.display = simplified ? '' : 'none';
    document.getElementById('umf-role-user').style.display       = simplified ? '' : 'none';
    document.getElementById('um-role-filter-ojt').style.display  = simplified ? 'none' : '';
    document.getElementById('umf-role-ojt').style.display        = simplified ? 'none' : '';
    document.getElementById('um-role-filter-guest').style.display= simplified ? 'none' : '';
    document.getElementById('umf-role-guest').style.display      = simplified ? 'none' : '';
    UI.loading(true, 'Loading users...');
    try {
      allUsers = (await DB.withPath('db', () => DB.read('accountsDB', true)))
        .filter(u => Auth.hasAssignedSystem(u, currentSystem));
      renderStats();
      filter();
      UI.openModal('um-backdrop');
    } catch(e) { UI.toast('Error: '+e.message, 'error'); }
    UI.loading(false);
  }

  function renderStats() {
    const roles = supportsUserRole() ? ['admin','staff','user'] : ['admin','staff','ojt','guest'];
    const statsEl = document.getElementById('um-stats');
    statsEl.style.gridTemplateColumns = `repeat(${roles.length},1fr)`;
    statsEl.innerHTML = roles.map((r) => {
      const c = allUsers.filter(u=>Auth.roleForSystem(u,currentSystem)===r&&u.status==='active').length;
      return `<div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:10px;text-align:center"><div style="font-size:11px;color:var(--text3);text-transform:uppercase;letter-spacing:.5px">${r}</div><div style="font-size:22px;font-weight:700;color:var(--white)">${c}</div></div>`;
    }).join('');
  }

  function filter() {
    const q    = (document.getElementById('um-search')?.value||'').toLowerCase();
    const role = document.getElementById('um-role-filter')?.value||'';
    let rows = allUsers;
    if (q)    rows = rows.filter(u => u.username.toLowerCase().includes(q)||u.full_name.toLowerCase().includes(q));
    if (role) rows = rows.filter(u => Auth.roleForSystem(u,currentSystem) === role);
    renderTable(rows, 1);
  }

  function renderTable(rows, page) {
    const paged = UI.paginate(rows, page, 8);
    document.getElementById('um-tbody').innerHTML = paged.rows.map(u => `<tr>
      <td><strong class="mono">${u.username}</strong></td>
      <td>${u.full_name}</td>
      <td>${UI.roleBadge(Auth.roleForSystem(u,currentSystem))}</td>
      <td>${UI.statusBadge(u.status)}</td>
      <td style="display:flex;gap:4px">
        <button class="btn btn-ghost btn-sm" onclick="UserMgmt.openEdit('${u.username}')">✏️</button>
        <button class="btn btn-${u.status==='active'?'warning':'success'} btn-sm" onclick="UserMgmt.toggleStatus('${u.username}')">${u.status==='active'?'🔒':'🔓'}</button>
        <button class="btn btn-danger btn-sm" onclick="UserMgmt.deleteUser('${u.username}')">🗑</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text3)">No users</td></tr>';
    UI.renderPagination('um-pagination', paged, p => renderTable(rows, p));
  }

  // Resets the Add/Edit form's OJT/Guest options back to their normal
  // hidden-if-simplified state, undoing any per-account reveal from a
  // previous openEdit() call for an account with a legacy role.
  function resetFormRoleOptions() {
    const simplified = supportsUserRole();
    document.getElementById('umf-role-ojt').style.display   = simplified ? 'none' : '';
    document.getElementById('umf-role-guest').style.display = simplified ? 'none' : '';
  }

  function openAdd() {
    editUsername = null;
    ['umf-username','umf-fullname','umf-email','umf-password','umf-password2'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    resetFormRoleOptions();
    document.getElementById('umf-role').value='staff';
    document.getElementById('umf-status').value='active';
    document.getElementById('um-form-title').textContent='+ New User';
    document.getElementById('umf-pw-label').textContent='Password *';
    document.getElementById('umf-pw-note').style.display='none';
    document.getElementById('umf-request-access-wrap').style.display='none';
    const uEl=document.getElementById('umf-username');if(uEl)uEl.disabled=false;
    document.getElementById('umf-username-warn').style.display='none';
    UI.openModal('um-form-backdrop');
  }

  function openEdit(username) {
    const u = allUsers.find(x=>x.username===username); if(!u) return;
    editUsername = username;
    const canRename = currentUser.role === 'superadmin';
    document.getElementById('umf-username').value=u.username;
    document.getElementById('umf-username').disabled=!canRename;
    document.getElementById('umf-username-warn').style.display=canRename?'':'none';
    document.getElementById('umf-fullname').value=u.full_name;
    document.getElementById('umf-email').value=u.email||'';
    resetFormRoleOptions();
    const currentRole = Auth.roleForSystem(u,currentSystem);
    // A legacy OJT/Guest role from before this system switched to the
    // simplified Admin/Staff/User set is normally hidden from the
    // dropdown -- reveal it just for this account so its real role
    // shows correctly instead of silently falling back to the first
    // visible option.
    if (currentRole === 'ojt' || currentRole === 'guest') {
      const opt = document.getElementById(`umf-role-${currentRole}`);
      if (opt) opt.style.display = '';
    }
    document.getElementById('umf-role').value=currentRole;
    document.getElementById('umf-status').value=u.status;
    document.getElementById('umf-password').value='';
    document.getElementById('umf-password2').value='';
    document.getElementById('um-form-title').textContent='✏️ Edit User';
    document.getElementById('umf-pw-label').textContent='Password (optional)';
    document.getElementById('umf-pw-note').style.display='';
    document.getElementById('umf-request-access-wrap').style.display='';
    UI.openModal('um-form-backdrop');
  }

  // Opens the shared Access Requests modal's "request access" form for
  // whichever account is currently being edited here.
  function requestAccessForEditing() {
    const u = allUsers.find(x=>x.username===editUsername); if(!u) return;
    AccessRequests.requestAccess(u.username, u.full_name);
  }

  async function save() {
    const username  = document.getElementById('umf-username').value.trim().toLowerCase();
    const fullName  = document.getElementById('umf-fullname').value.trim();
    const email     = document.getElementById('umf-email').value.trim();
    const role      = document.getElementById('umf-role').value;
    const pw        = document.getElementById('umf-password').value;
    const pw2       = document.getElementById('umf-password2').value;
    const status    = document.getElementById('umf-status').value;

    if (!username||!fullName) { UI.toast('Fill in the required fields','warning'); return; }
    if (!editUsername && !pw) { UI.toast('A password is required for a new user','warning'); return; }
    if (pw && pw !== pw2)  { UI.toast('Passwords do not match!','error'); return; }
    if (pw && pw.length<6) { UI.toast('Password must be at least 6 characters','warning'); return; }

    UI.loading(true,'Saving...');
    try {
      let hashed = '';
      if (pw) hashed = await Auth.hashPassword(pw);
      const allAcc = await DB.withPath('db', () => DB.read('accountsDB', true));

      if (editUsername) {
        // Editing a role here only ever changes it for THIS system --
        // it's stored as a system_roles override rather than overwriting
        // the account's flat role, which might belong to a different
        // system it was originally created in.
        const existing = allAcc.find(u => u.username === editUsername);
        const overrides = Auth.parseSystemRoles(existing?.system_roles);
        // Only pin an explicit override here when the admin actually
        // picked a DIFFERENT role than what this account currently
        // resolves to in this system -- saving any other field (email,
        // status) must never silently stamp whatever the Role dropdown
        // happened to show as a permanent override, which would
        // otherwise diverge this account from its flat role here forever
        // after, even though nobody meant to change it.
        if (role !== Auth.roleForSystem(existing, currentSystem)) overrides[currentSystem] = role;
        const systemRolesStr = Object.entries(overrides).map(([s,r]) => `${s}:${r}`).join(',');
        const updates = { full_name:fullName, email, status, system_roles: systemRolesStr };
        if (hashed) updates.password_hash = hashed;
        // Only SuperAdmin can rename a username (see openEdit) -- the
        // field is disabled otherwise, but guard here too since this is
        // a destructive-ish change (other places that stored the OLD
        // username, like a PM project's "Share with" list, won't follow).
        if (currentUser.role === 'superadmin' && username !== editUsername) {
          if (allAcc.find(u => u.username === username)) {
            UI.toast('A user with this username already exists!','error');
            UI.loading(false); return;
          }
          updates.username = username;
        }
        await DB.withPath('db', () => DB.update('accountsDB', r=>r.username===editUsername, updates));
        UI.toast('User updated ✅','success');
      } else {
        if (allAcc.find(u=>u.username===username)) {
          UI.toast('A user with this username already exists!','error');
          UI.loading(false); return;
        }
        await DB.withPath('db', () => DB.insert('accountsDB', {
          username, password_hash:hashed, role,
          assigned_system: currentSystem,
          full_name:fullName, email, status,
          created_at: new Date().toISOString().split('T')[0]
        }));
        UI.toast('User added ✅','success');
      }
      UI.closeModal('um-form-backdrop');
      allUsers = (await DB.withPath('db', () => DB.read('accountsDB',true))).filter(u=>Auth.hasAssignedSystem(u, currentSystem));
      renderStats(); filter();
    } catch(e) { UI.toast('Error: '+e.message,'error'); }
    UI.loading(false);
  }

  async function toggleStatus(username) {
    const u = allUsers.find(x=>x.username===username); if(!u) return;
    const newStatus = u.status==='active'?'suspended':'active';
    UI.confirm(`${newStatus==='suspended'?'Suspend':'Activate'} the account of ${u.full_name}?`, async()=>{
      UI.loading(true);
      try {
        await DB.withPath('db', () => DB.update('accountsDB',r=>r.username===username,{status:newStatus}));
        UI.toast(`Account ${newStatus} ✅`,'success');
        allUsers=(await DB.withPath('db', () => DB.read('accountsDB',true))).filter(u=>Auth.hasAssignedSystem(u, currentSystem));
        renderStats(); filter();
      } catch(e){UI.toast('Error: '+e.message,'error');}
      UI.loading(false);
    });
  }

  async function deleteUser(username) {
    const u = allUsers.find(x=>x.username===username); if(!u) return;
    const systems = Auth.parseAssignedSystems(u.assigned_system);
    const multi = systems.length > 1 && !systems.includes('all');
    const msg = multi
      ? `Remove ${u.full_name}'s access to ${SYSTEMS[currentSystem]?.name || currentSystem} only? They will keep their same login and access to their other linked system(s).`
      : `DELETE the account of ${username}? This cannot be undone.`;
    UI.confirm(msg, async()=>{
      UI.loading(true);
      try {
        if (multi) {
          const remaining = systems.filter(s => s !== currentSystem).join(',');
          await DB.withPath('db', () => DB.update('accountsDB',r=>r.username===username,{assigned_system:remaining}));
          UI.toast('Access removed ✅','success');
        } else {
          await DB.withPath('db', () => DB.remove('accountsDB',r=>r.username===username));
          UI.toast('User deleted','success');
        }
        allUsers=(await DB.withPath('db', () => DB.read('accountsDB',true))).filter(u=>Auth.hasAssignedSystem(u, currentSystem));
        renderStats(); filter();
      } catch(e){UI.toast('Error: '+e.message,'error');}
      UI.loading(false);
    });
  }

  return { init, open, filter, openAdd, openEdit, save, toggleStatus, deleteUser, requestAccessForEditing };
})();

// Global function for the sidebar link
function openUserMgmt() { UserMgmt.open(); }
