// ============================================================
//  ACCESSREQUESTS.JS — Cross-System Access Requests
//  Include on every system page alongside usermgmt.js. Uses a shared modal.
//
//  A system's own admin can no longer directly grant an account access
//  to a DIFFERENT system (see usermgmt.js) -- instead they file a
//  request here, and that OTHER system's own admin approves (picking
//  the role the account gets there) or denies it. Approving never
//  copies the account's role from its home system -- the approving
//  admin always chooses it fresh for their own system.
// ============================================================

const AccessRequests = (() => {
  let currentUser = null;
  let currentSystem = null;
  let allRequests = [];
  let approveRequestId = null;
  let requestForUsername = null, requestForFullName = null;

  function init(user, system) {
    currentUser = user;
    currentSystem = system;
    injectModal();
    if (Auth.hasPermission(user, system, 'manage_users')) {
      pendingCountFor(system).then(count => {
        const badge = document.getElementById('ar-badge');
        if (badge && count > 0) { badge.textContent = count; badge.style.display = ''; }
      });
    }
  }

  function injectModal() {
    if (document.getElementById('ar-backdrop')) return;
    document.body.insertAdjacentHTML('beforeend', `
<!-- Access Requests Modal (incoming requests targeting THIS system) -->
<div class="modal-backdrop" id="ar-backdrop">
  <div class="modal modal-lg" style="max-width:760px">
    <div class="modal-header">
      <span class="modal-title">🔑 Access Requests — <span id="ar-system-label"></span></span>
      <button class="modal-close" onclick="UI.closeModal('ar-backdrop')">✕</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <select id="ar-status-filter" style="padding:8px 12px;border-radius:8px;background:var(--surface2);border:1px solid var(--border);color:var(--text)" onchange="AccessRequests.filter()">
        <option value="pending">Pending</option>
        <option value="approved">Approved</option>
        <option value="denied">Denied</option>
        <option value="">All</option>
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Account</th><th>Requested By</th><th>Note</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody id="ar-tbody"></tbody>
      </table>
    </div>
  </div>
</div>

<!-- Approve Modal: pick the role this account gets in THIS system -->
<div class="modal-backdrop" id="ar-approve-backdrop">
  <div class="modal" style="max-width:420px">
    <div class="modal-header">
      <span class="modal-title">✅ Approve Access</span>
      <button class="modal-close" onclick="UI.closeModal('ar-approve-backdrop')">✕</button>
    </div>
    <p style="font-size:13px;color:var(--text2);margin-bottom:12px" id="ar-approve-desc"></p>
    <div class="form-group">
      <label>Give this account which role in <span id="ar-approve-system-name"></span>?</label>
      <select id="ar-approve-role"></select>
      <div style="font-size:11px;color:var(--text3);margin-top:4px">ℹ️ This role only applies here -- it won't change their role anywhere else they're linked.</div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="UI.closeModal('ar-approve-backdrop')">Cancel</button>
      <button class="btn btn-primary" onclick="AccessRequests.confirmApprove()">Approve</button>
    </div>
  </div>
</div>

<!-- Request-Access Modal: filed FROM a system's own User Management, asking another system's admin -->
<div class="modal-backdrop" id="ar-request-backdrop">
  <div class="modal" style="max-width:420px">
    <div class="modal-header">
      <span class="modal-title">🔗 Request Access to Another System</span>
      <button class="modal-close" onclick="UI.closeModal('ar-request-backdrop')">✕</button>
    </div>
    <p style="font-size:13px;color:var(--text2);margin-bottom:12px" id="ar-request-desc"></p>
    <div class="form-group">
      <label>System</label>
      <select id="ar-request-system"></select>
    </div>
    <div class="form-group">
      <label>Note (optional)</label>
      <textarea id="ar-request-note" rows="3" placeholder="Why does this account need access?"></textarea>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="UI.closeModal('ar-request-backdrop')">Cancel</button>
      <button class="btn btn-primary" onclick="AccessRequests.submitRequest()">Send Request</button>
    </div>
  </div>
</div>`);
  }

  // Roles a system can grant -- mirrors usermgmt.js's supportsUserRole():
  // Preventive & PM use a simplified Admin/Staff/User set (no OJT/Guest,
  // which never carried a distinct meaning there).
  function rolesForSystem(system) {
    return (system === 'pm' || system === 'preventive')
      ? ['admin','staff','user']
      : ['admin','staff','ojt','guest'];
  }

  async function loadAll() {
    allRequests = await DB.withPath('db', () => DB.read('accessRequestsDB', true));
  }

  // Raw GitHub Contents API fetch, independent of GITHUB_CONFIG.dbPath --
  // used ONLY for this unawaited badge-count prefetch at page init.
  // DB.withPath mutates that single shared global and restores it in a
  // `finally` once its own read resolves; left unawaited (as init() does,
  // deliberately, so the badge doesn't block page load) it can still be
  // "in flight" with the global pointed at 'db' at the exact moment this
  // page's OWN very-next DB call (e.g. loadAll()'s DB.read('projectsDB'))
  // evaluates its URL, silently misdirecting that read/write to the root
  // db/ folder instead of this system's own subfolder. A plain fetch here
  // never touches that global, so it's safe to leave unawaited.
  async function fetchAccessRequestsRaw() {
    try {
      const { owner, repo, branch, token } = GITHUB_CONFIG;
      const url = `https://api.github.com/repos/${owner}/${repo}/contents/db/accessRequestsDB.txt?ref=${branch}`;
      const res = await fetch(url, { headers: { 'Authorization': `token ${token}`, 'Accept': 'application/vnd.github.v3.raw' }, cache: 'no-store' });
      if (!res.ok) return [];
      const lines = (await res.text()).trim().split('\n');
      if (lines.length < 1) return [];
      const headers = lines[0].split('|');
      return lines.slice(1).filter(l => l.trim()).map(line => {
        const vals = line.split('|');
        const obj = {};
        headers.forEach((h, i) => { obj[h.trim()] = (vals[i] || '').trim(); });
        return obj;
      });
    } catch (e) { return []; }
  }

  async function pendingCountFor(system) {
    const rows = await fetchAccessRequestsRaw();
    return rows.filter(r => r.requested_system === system && r.status === 'pending').length;
  }

  async function open() {
    document.getElementById('ar-system-label').textContent = SYSTEMS[currentSystem]?.name || currentSystem;
    UI.loading(true, 'Loading requests...');
    try {
      await loadAll();
      filter();
      UI.openModal('ar-backdrop');
    } catch (e) { UI.toast('Error: '+e.message,'error'); }
    UI.loading(false);
  }

  function filter() {
    const status = document.getElementById('ar-status-filter').value;
    let rows = allRequests.filter(r => r.requested_system === currentSystem);
    if (status) rows = rows.filter(r => r.status === status);
    rows = rows.slice().sort((a,b) => (b.requested_at||'').localeCompare(a.requested_at||''));
    renderTable(rows);
  }

  function statusBadge(s) {
    const map = { pending:'badge-warning', approved:'badge-success', denied:'badge-danger' };
    return `<span class="badge ${map[s]||'badge-gray'}">${(s||'').toUpperCase()}</span>`;
  }

  function renderTable(rows) {
    document.getElementById('ar-tbody').innerHTML = rows.map(r => `<tr>
      <td><strong>${r.full_name}</strong><br><span class="mono" style="font-size:11px;color:var(--text3)">${r.username}</span></td>
      <td>${r.requested_by}<br><span style="font-size:11px;color:var(--text3)">from ${SYSTEMS[r.home_system]?.name || r.home_system}</span></td>
      <td style="max-width:220px;font-size:12px;color:var(--text2)">${r.note || '—'}</td>
      <td>${statusBadge(r.status)}</td>
      <td style="font-size:11px;color:var(--text3)">${r.requested_at}</td>
      <td style="display:flex;gap:4px">
        ${r.status === 'pending' ? `
          <button class="btn btn-success btn-sm" onclick="AccessRequests.openApprove('${r.id}')">✅ Approve</button>
          <button class="btn btn-danger btn-sm" onclick="AccessRequests.deny('${r.id}')">✖ Deny</button>
        ` : (r.resolved_by ? `<span style="font-size:11px;color:var(--text3)">by ${r.resolved_by}</span>` : '')}
      </td>
    </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--text3)">No requests</td></tr>';
  }

  function openApprove(id) {
    const r = allRequests.find(x=>x.id===id); if (!r) return;
    approveRequestId = id;
    document.getElementById('ar-approve-desc').textContent = `Grant ${r.full_name} (${r.username}) access to ${SYSTEMS[r.requested_system]?.name || r.requested_system}?`;
    document.getElementById('ar-approve-system-name').textContent = SYSTEMS[r.requested_system]?.name || r.requested_system;
    const roles = rolesForSystem(r.requested_system);
    document.getElementById('ar-approve-role').innerHTML = roles.map(role =>
      `<option value="${role}">${role.charAt(0).toUpperCase()+role.slice(1)}</option>`).join('');
    UI.openModal('ar-approve-backdrop');
  }

  async function confirmApprove() {
    const r = allRequests.find(x=>x.id===approveRequestId); if (!r) return;
    const role = document.getElementById('ar-approve-role').value;
    UI.loading(true, 'Approving...');
    try {
      await DB.withPath('db', async () => {
        const accounts = await DB.read('accountsDB', true);
        const acct = accounts.find(a => a.username === r.username);
        if (!acct) throw new Error('That account no longer exists.');
        const systems = Auth.parseAssignedSystems(acct.assigned_system);
        if (!systems.includes(r.requested_system)) systems.push(r.requested_system);
        const roleOverrides = Auth.parseSystemRoles(acct.system_roles);
        roleOverrides[r.requested_system] = role;
        const systemRolesStr = Object.entries(roleOverrides).map(([s,ro]) => `${s}:${ro}`).join(',');
        await DB.update('accountsDB', row => row.username === r.username, {
          assigned_system: systems.join(','),
          system_roles: systemRolesStr
        });
        await DB.update('accessRequestsDB', row => row.id === r.id, {
          status: 'approved', resolved_by: currentUser.username, resolved_at: new Date().toISOString().split('T')[0]
        });
      });
      UI.toast('Access granted ✅','success');
      UI.closeModal('ar-approve-backdrop');
      await open();
    } catch (e) { UI.toast('Error: '+e.message,'error'); }
    UI.loading(false);
  }

  function deny(id) {
    UI.confirm('Deny this access request?', async () => {
      UI.loading(true);
      try {
        await DB.withPath('db', () => DB.update('accessRequestsDB', r=>r.id===id, {
          status: 'denied', resolved_by: currentUser.username, resolved_at: new Date().toISOString().split('T')[0]
        }));
        UI.toast('Request denied','success');
        await open();
      } catch (e) { UI.toast('Error: '+e.message,'error'); }
      UI.loading(false);
    });
  }

  // ---- Filing a request (called from usermgmt.js's/HR's edit-user screen) ----
  function requestAccess(username, fullName) {
    requestForUsername = username; requestForFullName = fullName;
    document.getElementById('ar-request-desc').textContent = `Ask another system's admin to let ${fullName} (${username}) access their system too.`;
    document.getElementById('ar-request-system').innerHTML = Object.keys(SYSTEMS)
      .filter(s => s !== currentSystem)
      .map(s => `<option value="${s}">${SYSTEMS[s].name}</option>`).join('');
    document.getElementById('ar-request-note').value = '';
    UI.openModal('ar-request-backdrop');
  }

  async function submitRequest() {
    const targetSystem = document.getElementById('ar-request-system').value;
    const note = document.getElementById('ar-request-note').value.trim();
    UI.loading(true, 'Sending request...');
    try {
      await DB.withPath('db', async () => {
        const existing = await DB.read('accessRequestsDB', true);
        const dup = existing.find(r => r.username===requestForUsername && r.requested_system===targetSystem && r.status==='pending');
        if (dup) throw new Error('There is already a pending request for that account/system.');
        await DB.insert('accessRequestsDB', {
          id: DB.nextId(existing, 'id', 'AR'),
          username: requestForUsername, full_name: requestForFullName,
          home_system: currentSystem, requested_system: targetSystem,
          requested_role: '', note,
          status: 'pending', requested_by: currentUser.username,
          requested_at: new Date().toISOString().split('T')[0],
          resolved_by: '', resolved_at: '', resolved_note: ''
        });
      });
      UI.toast('Access request sent ✅','success');
      UI.closeModal('ar-request-backdrop');
    } catch (e) { UI.toast('Error: '+e.message,'error'); }
    UI.loading(false);
  }

  return { init, open, filter, openApprove, confirmApprove, deny, requestAccess, submitRequest, pendingCountFor };
})();

// Global function for the sidebar link
function openAccessRequests() { AccessRequests.open(); }
