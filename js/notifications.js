import {
  collection,
  addDoc,
  getDocs,
  orderBy,
  query,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  statusBadge,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

export async function renderNotifications(container) {
  container.innerHTML = `
    <div class="alert alert-warning">
      Firestore Sync Notice: Publishing here stores notification documents in Cloud Firestore for in-app display and future FCM Cloud Function triggers. Creating a Firestore document alone does not send a background push notification without a server-side FCM worker.
    </div>

    <div class="split-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Compose Notification</h3></div>
        <form id="notifForm" class="auth-form">
          <div class="form-group">
            <label for="notifTitle">Title</label>
            <input type="text" id="notifTitle" placeholder="Marketplace update or announcement" required />
          </div>
          <div class="form-group">
            <label for="notifAudience">Target Audience</label>
            <select id="notifAudience">
              <option value="all">All Users</option>
              <option value="selected">Selected Users (by UID)</option>
              <option value="listing">Listing-Related Announcement</option>
            </select>
          </div>
          <div class="form-group hidden" id="notifUsersGroup">
            <label for="notifUserIds">Target User UIDs (comma-separated)</label>
            <input type="text" id="notifUserIds" placeholder="uid1, uid2" />
          </div>
          <div class="form-group hidden" id="notifListingGroup">
            <label for="notifListingId">Related Listing ID</label>
            <input type="text" id="notifListingId" placeholder="Optional listing document ID" />
          </div>
          <div class="form-group">
            <label for="notifMessage">Message</label>
            <textarea id="notifMessage" placeholder="Write notification message..." required></textarea>
          </div>
          <div class="form-group">
            <label for="notifStatus">Publishing Status</label>
            <select id="notifStatus">
              <option value="published">Published (Visible in Firestore)</option>
              <option value="draft">Draft</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary">Save Notification</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Notification History</h3></div>
        <div class="table-wrap">
          <table style="min-width:480px;">
            <thead>
              <tr>
                <th>Title</th>
                <th>Audience</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody id="notifTableBody">${renderSkeletonRows(4, 5)}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const audienceSel = document.getElementById("notifAudience");
  const usersGroup = document.getElementById("notifUsersGroup");
  const listingGroup = document.getElementById("notifListingGroup");
  const tbody = document.getElementById("notifTableBody");

  audienceSel.addEventListener("change", () => {
    usersGroup.classList.toggle("hidden", audienceSel.value !== "selected");
    listingGroup.classList.toggle("hidden", audienceSel.value !== "listing");
  });

  async function loadNotifications() {
    tbody.innerHTML = renderSkeletonRows(4, 5);
    const snap = await getDocs(query(collection(db, COLLECTIONS.notifications), orderBy("createdAt", "desc"), limit(30)));
    if (snap.empty) {
      tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state">No notifications published yet.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = snap.docs.map((d) => {
      const n = d.data();
      return `
        <tr>
          <td>
            <strong>${escapeHtml(n.title || "Untitled")}</strong>
            <div class="text-xs text-secondary">${escapeHtml(n.message || "")}</div>
          </td>
          <td>${escapeHtml(n.targetAudience || "all")}</td>
          <td>${statusBadge(n.status || "published")}</td>
          <td class="text-xs text-secondary">${formatDate(n.createdAt)}</td>
        </tr>
      `;
    }).join("");
  }

  document.getElementById("notifForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = document.getElementById("notifTitle").value.trim();
    const message = document.getElementById("notifMessage").value.trim();
    const targetAudience = audienceSel.value;
    const status = document.getElementById("notifStatus").value;
    const targetUserIds = targetAudience === "selected"
      ? document.getElementById("notifUserIds").value.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    const listingId = targetAudience === "listing"
      ? document.getElementById("notifListingId").value.trim()
      : "";

    if (!title || !message) {
      showToast("Title and message are required.", "warning");
      return;
    }

    const ref = await addDoc(collection(db, COLLECTIONS.notifications), {
      title,
      message,
      targetAudience,
      targetUserIds,
      listingId,
      status,
      fcmDispatched: false,
      createdBy: auth.currentUser?.uid || "",
      createdAt: serverTimestamp()
    });

    await logAdminAction({
      action: "notification_published",
      targetType: "notification",
      targetId: ref.id,
      description: `Saved ${status} notification "${title}" for audience: ${targetAudience}`
    });

    e.target.reset();
    usersGroup.classList.add("hidden");
    listingGroup.classList.add("hidden");
    showToast("Notification saved to Firestore.", "success");
    loadNotifications();
  });

  await loadNotifications();
}
