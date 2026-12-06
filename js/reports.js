import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  statusBadge,
  openModal,
  confirmAction,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

export async function renderReports(container) {
  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <select id="reportStatusFilter">
            <option value="">All Review Statuses</option>
            <option value="pending" selected>Pending</option>
            <option value="under_review">Under Review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
          <button id="refreshReportsBtn" class="btn btn-outline btn-sm">Refresh</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Report ID</th>
              <th>Reason</th>
              <th>Listing ID</th>
              <th>Seller UID</th>
              <th>Reporter UID</th>
              <th>Status</th>
              <th>Submitted</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="reportsTableBody">${renderSkeletonRows(8, 5)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tbody = document.getElementById("reportsTableBody");
  const statusFilter = document.getElementById("reportStatusFilter");

  async function loadReports() {
    tbody.innerHTML = renderSkeletonRows(8, 5);
    const parts = [];
    if (statusFilter.value) parts.push(where("status", "==", statusFilter.value));
    parts.push(orderBy("createdAt", "desc"), limit(50));

    const snap = await getDocs(query(collection(db, COLLECTIONS.reports), ...parts));
    if (snap.empty) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">No reports for this filter.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = snap.docs.map((d) => {
      const r = d.data();
      return `
        <tr>
          <td class="mono">${escapeHtml(d.id)}</td>
          <td>${escapeHtml(r.reason || "—")}</td>
          <td class="mono">${escapeHtml(r.listingId || "—")}</td>
          <td class="mono">${escapeHtml(r.sellerId || "—")}</td>
          <td class="mono">${escapeHtml(r.reporterId || "—")}</td>
          <td>${statusBadge(r.status || "pending")}</td>
          <td class="text-xs text-secondary">${formatDate(r.createdAt)}</td>
          <td>
            <div class="actions-cell">
              <button class="btn btn-outline btn-sm" data-action="view" data-id="${escapeHtml(d.id)}">Review</button>
              ${r.status !== "resolved" ? `<button class="btn btn-success btn-sm" data-action="resolve" data-id="${escapeHtml(d.id)}">Resolve</button>` : ""}
              ${r.status !== "dismissed" ? `<button class="btn btn-outline btn-sm" data-action="dismiss" data-id="${escapeHtml(d.id)}">Dismiss</button>` : ""}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  async function openReportModal(reportId) {
    const snap = await getDoc(doc(db, COLLECTIONS.reports, reportId));
    if (!snap.exists()) return;
    const r = snap.data();

    openModal({
      title: `Report ${reportId}`,
      bodyHtml: `
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-item-label">Reason</div><div>${escapeHtml(r.reason || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Review Status</div><div>${statusBadge(r.status || "pending")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Reporter UID</div><div class="mono">${escapeHtml(r.reporterId || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Seller UID</div><div class="mono">${escapeHtml(r.sellerId || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Listing ID</div><div class="mono">${escapeHtml(r.listingId || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Timestamp</div><div>${formatDate(r.createdAt)}</div></div>
        </div>
        <div class="detail-item">
          <div class="detail-item-label">Description</div>
          <div>${escapeHtml(r.description || "No additional details provided.")}</div>
        </div>
      `,
      footerHtml: `
        ${r.listingId ? `<a href="#/listings?listingId=${encodeURIComponent(r.listingId)}" class="btn btn-outline" onclick="document.getElementById('modalOverlay').classList.add('hidden')">View Listing</a>` : ""}
        ${r.sellerId ? `<a href="#/users?uid=${encodeURIComponent(r.sellerId)}" class="btn btn-outline" onclick="document.getElementById('modalOverlay').classList.add('hidden')">View Seller</a>` : ""}
        ${r.listingId ? `<button type="button" id="repDeactivateBtn" class="btn btn-warning">Deactivate Listing</button>` : ""}
        ${r.listingId ? `<button type="button" id="repRemoveBtn" class="btn btn-danger">Remove Listing</button>` : ""}
      `
    });

    document.getElementById("repDeactivateBtn")?.addEventListener("click", () => moderateReportedListing(reportId, r.listingId, "inactive"));
    document.getElementById("repRemoveBtn")?.addEventListener("click", () => moderateReportedListing(reportId, r.listingId, "removed"));
  }

  async function moderateReportedListing(reportId, listingId, listingStatus) {
    const { confirmed, reason } = await confirmAction({
      title: listingStatus === "removed" ? "Remove Violating Listing" : "Deactivate Reported Listing",
      message: `Set listing ${listingId} to "${listingStatus}" and mark report ${reportId} as resolved?`,
      confirmLabel: listingStatus === "removed" ? "Remove & Resolve" : "Deactivate & Resolve",
      danger: listingStatus === "removed",
      requireReason: true,
      reasonLabel: "Moderation Note"
    });
    if (!confirmed) return;

    await updateDoc(doc(db, COLLECTIONS.listings, listingId), {
      status: listingStatus,
      moderationReason: reason,
      moderatedBy: auth.currentUser?.uid || "",
      moderatedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await updateDoc(doc(db, COLLECTIONS.reports, reportId), {
      status: "resolved",
      resolutionNote: reason,
      reviewedBy: auth.currentUser?.uid || "",
      reviewedAt: serverTimestamp()
    });

    await logAdminAction({
      action: "report_resolved_with_listing_action",
      targetType: "report",
      targetId: reportId,
      description: `Set listing ${listingId} -> ${listingStatus} and resolved report (${reason})`
    });

    showToast("Listing moderated and report resolved.", "success");
    loadReports();
  }

  async function updateReportStatus(reportId, nextStatus) {
    const { confirmed, reason } = await confirmAction({
      title: `Mark Report ${nextStatus}`,
      message: `Update report ${reportId} status to "${nextStatus}"?`,
      confirmLabel: "Update",
      danger: false,
      requireReason: true,
      reasonLabel: "Resolution / Dismissal Note"
    });
    if (!confirmed) return;

    await updateDoc(doc(db, COLLECTIONS.reports, reportId), {
      status: nextStatus,
      resolutionNote: reason,
      reviewedBy: auth.currentUser?.uid || "",
      reviewedAt: serverTimestamp()
    });

    await logAdminAction({
      action: `report_${nextStatus}`,
      targetType: "report",
      targetId: reportId,
      description: `Marked report ${reportId} as ${nextStatus}: ${reason}`
    });

    showToast(`Report marked as ${nextStatus}.`, "success");
    loadReports();
  }

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === "view") openReportModal(id);
    if (action === "resolve") updateReportStatus(id, "resolved");
    if (action === "dismiss") updateReportStatus(id, "dismissed");
  });

  statusFilter.addEventListener("change", loadReports);
  document.getElementById("refreshReportsBtn")?.addEventListener("click", loadReports);
  await loadReports();
}
