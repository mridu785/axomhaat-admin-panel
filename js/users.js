import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  limit,
  startAfter,
  getCountFromServer,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  statusBadge,
  normalizeUser,
  openModal,
  confirmAction,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

const PAGE_SIZE = 20;

export async function renderUsers(container, params) {
  let cursorStack = [];
  let lastDoc = null;
  let hasNext = false;
  let loadedUsers = [];

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="text" id="userSearchInput" placeholder="Search name, email, phone, UID..." />
          <select id="userStatusFilter">
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <button id="userSearchBtn" class="btn btn-primary btn-sm">Search</button>
        </div>
        <div class="toolbar-group">
          <button id="userResetBtn" class="btn btn-outline btn-sm">Reset</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Phone</th>
              <th>UID</th>
              <th>Registered</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="usersTableBody">${renderSkeletonRows(7, 6)}</tbody>
        </table>
      </div>
      <div class="pagination-bar">
        <span id="usersPageInfo" class="text-secondary text-sm"></span>
        <div class="toolbar-group">
          <button id="usersPrevBtn" class="btn btn-outline btn-sm" disabled>Previous</button>
          <button id="usersNextBtn" class="btn btn-outline btn-sm" disabled>Next</button>
        </div>
      </div>
    </div>
  `;

  const tbody = document.getElementById("usersTableBody");
  const searchInput = document.getElementById("userSearchInput");
  const statusFilter = document.getElementById("userStatusFilter");
  const prevBtn = document.getElementById("usersPrevBtn");
  const nextBtn = document.getElementById("usersNextBtn");
  const pageInfo = document.getElementById("usersPageInfo");

  async function fetchUsersPage(direction = "reset") {
    tbody.innerHTML = renderSkeletonRows(7, 6);
    const term = searchInput.value.trim();
    const status = statusFilter.value;

    // Direct UID lookup optimization
    if (term && term.length >= 20 && !term.includes(" ") && !term.includes("@")) {
      const snap = await getDoc(doc(db, COLLECTIONS.users, term));
      loadedUsers = snap.exists() ? [normalizeUser(snap)] : [];
      hasNext = false;
      renderRows(loadedUsers);
      pageInfo.textContent = loadedUsers.length ? "Exact UID match" : "No matching UID";
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }

    const constraints = [collection(db, COLLECTIONS.users)];
    const parts = [];
    if (status) parts.push(where("status", "==", status));

    if (direction === "next" && lastDoc) {
      parts.push(startAfter(lastDoc));
    } else if (direction === "prev" && cursorStack.length > 1) {
      cursorStack.pop();
      const prevCursor = cursorStack[cursorStack.length - 1];
      if (prevCursor) parts.push(startAfter(prevCursor));
    } else if (direction === "reset") {
      cursorStack = [null];
    }

    parts.push(limit(PAGE_SIZE + 1));

    // Do not order by createdAt here: Firestore excludes documents that do not
    // contain the ordered field. Older Android-created profiles may lack it.
    // With no explicit orderBy, Firestore uses document ID order; startAfter()
    // continues to paginate consistently.
    let snap;
    try {
      snap = await getDocs(query(...constraints, ...parts));
    } catch (err) {
      console.error("Failed to load users from Firestore:", err);
      tbody.innerHTML = `<tr><td colspan="7"><div class="alert alert-danger">
        Could not load users (${escapeHtml(err.code || "unknown")}): ${escapeHtml(err.message || "Firestore read failed")}
      </div></td></tr>`;
      pageInfo.textContent = "User query failed";
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    const docs = snap.docs;
    hasNext = docs.length > PAGE_SIZE;
    const pageDocs = hasNext ? docs.slice(0, PAGE_SIZE) : docs;
    lastDoc = pageDocs[pageDocs.length - 1] || null;
    if (direction === "next" && pageDocs.length) {
      cursorStack.push(pageDocs[0]);
    }

    loadedUsers = pageDocs.map(normalizeUser);
    const filtered = term
      ? loadedUsers.filter((u) =>
          [u.fullName, u.email, u.phone, u.uid].some((v) =>
            String(v).toLowerCase().includes(term.toLowerCase())
          )
        )
      : loadedUsers;

    renderRows(filtered);
    prevBtn.disabled = cursorStack.length <= 1;
    nextBtn.disabled = !hasNext;
    pageInfo.textContent = `Showing ${filtered.length} user(s)`;
  }

  function renderRows(users) {
    if (!users.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">No users matched your filter.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = users.map((u) => `
      <tr>
        <td>
          <div class="cell-media">
            ${u.photoUrl ? `<img class="avatar" src="${escapeHtml(u.photoUrl)}" alt="">` : `<div class="avatar"></div>`}
            <span>${escapeHtml(u.fullName)}</span>
          </div>
        </td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.phone)}</td>
        <td class="mono">${escapeHtml(u.uid)}</td>
        <td class="text-xs text-secondary">${formatDate(u.createdAt)}</td>
        <td>${statusBadge(u.status)}</td>
        <td>
          <div class="actions-cell">
            <button class="btn btn-outline btn-sm" data-action="view" data-uid="${escapeHtml(u.uid)}">Profile</button>
            <a class="btn btn-outline btn-sm" href="#/listings?sellerId=${encodeURIComponent(u.uid)}">Listings</a>
            ${u.status === "suspended"
              ? `<button class="btn btn-success btn-sm" data-action="reactivate" data-uid="${escapeHtml(u.uid)}">Reactivate</button>`
              : `<button class="btn btn-danger btn-sm" data-action="suspend" data-uid="${escapeHtml(u.uid)}">Suspend</button>`}
          </div>
        </td>
      </tr>
    `).join("");
  }

  async function openUserDetails(uid) {
    const snap = await getDoc(doc(db, COLLECTIONS.users, uid));
    if (!snap.exists()) {
      showToast("User document not found.", "error");
      return;
    }
    const u = normalizeUser(snap);
    const listingsRef = collection(db, COLLECTIONS.listings);
    const [totalC, activeC, soldC] = await Promise.all([
      getCountFromServer(query(listingsRef, where("sellerId", "==", uid))).then((s) => s.data().count).catch(() => 0),
      getCountFromServer(query(listingsRef, where("sellerId", "==", uid), where("status", "==", "active"))).then((s) => s.data().count).catch(() => 0),
      getCountFromServer(query(listingsRef, where("sellerId", "==", uid), where("status", "==", "sold"))).then((s) => s.data().count).catch(() => 0)
    ]);

    openModal({
      title: `User Profile — ${u.fullName}`,
      bodyHtml: `
        <div class="cell-media">
          ${u.photoUrl ? `<img class="avatar" style="width:58px;height:58px;" src="${escapeHtml(u.photoUrl)}" alt="">` : `<div class="avatar" style="width:58px;height:58px;"></div>`}
          <div>
            <h3>${escapeHtml(u.fullName)}</h3>
            <div class="mono text-secondary">${escapeHtml(u.uid)}</div>
          </div>
          <div style="margin-left:auto;">${statusBadge(u.status)}</div>
        </div>
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-item-label">Email</div><div>${escapeHtml(u.email)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Phone</div><div>${escapeHtml(u.phone)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Location</div><div>${escapeHtml(u.location)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Registered</div><div>${formatDate(u.createdAt)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Total Listings</div><div>${totalC}</div></div>
          <div class="detail-item"><div class="detail-item-label">Active / Sold</div><div>${activeC} active / ${soldC} sold</div></div>
        </div>
        <div class="detail-item">
          <div class="detail-item-label">About</div>
          <div>${escapeHtml(u.about)}</div>
        </div>
        <p class="text-xs text-secondary">
          Note: Suspending sets <code>status: "suspended"</code> in Firestore so Security Rules block new listings and chat messages. Actual Firebase Auth account disabling requires a trusted Admin SDK backend.
        </p>
      `,
      footerHtml: `<a href="#/listings?sellerId=${encodeURIComponent(u.uid)}" class="btn btn-primary" onclick="document.getElementById('modalOverlay').classList.add('hidden')">View User Listings</a>`
    });
  }

  async function toggleSuspension(uid, nextStatus) {
    const isSuspending = nextStatus === "suspended";
    const { confirmed, reason } = await confirmAction({
      title: isSuspending ? "Suspend User Account" : "Reactivate User Account",
      message: isSuspending
        ? `Suspend user ${uid}? Security rules will prevent this user from creating listings or sending messages.`
        : `Reactivate user ${uid}?`,
      confirmLabel: isSuspending ? "Suspend Account" : "Reactivate Account",
      danger: isSuspending,
      requireReason: isSuspending,
      reasonLabel: "Suspension Reason"
    });
    if (!confirmed) return;

    await updateDoc(doc(db, COLLECTIONS.users, uid), {
      status: nextStatus,
      suspensionReason: isSuspending ? reason : "",
      moderatedBy: auth.currentUser?.uid || "",
      moderatedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await logAdminAction({
      action: isSuspending ? "user_suspended" : "user_reactivated",
      targetType: "user",
      targetId: uid,
      description: isSuspending ? `Suspended user ${uid}: ${reason}` : `Reactivated user ${uid}`
    });

    showToast(isSuspending ? "User suspended." : "User reactivated.", "success");
    fetchUsersPage("reset");
  }

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, uid } = btn.dataset;
    if (action === "view") openUserDetails(uid);
    if (action === "suspend") toggleSuspension(uid, "suspended");
    if (action === "reactivate") toggleSuspension(uid, "active");
  });

  document.getElementById("userSearchBtn")?.addEventListener("click", () => fetchUsersPage("reset"));
  statusFilter.addEventListener("change", () => fetchUsersPage("reset"));
  document.getElementById("userResetBtn")?.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "";
    fetchUsersPage("reset");
  });
  prevBtn.addEventListener("click", () => fetchUsersPage("prev"));
  nextBtn.addEventListener("click", () => fetchUsersPage("next"));

  if (params?.get("uid")) {
    searchInput.value = params.get("uid");
  }
  await fetchUsersPage("reset");
}
