import {
  collection,
  getDocs,
  query,
  orderBy,
  limit,
  startAfter
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import { escapeHtml, formatDate, renderSkeletonRows } from "./utils.js";

const PAGE_SIZE = 25;

export async function renderLogs(container) {
  let cursorStack = [];
  let lastDoc = null;
  let hasNext = false;

  container.innerHTML = `
    <div class="alert alert-warning">
      Audit Note: Admin activity logs are append-only from this dashboard (Firestore Security Rules forbid update and delete). Stronger tamper-proof audit guarantees require a trusted server backend.
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Action</th>
              <th>Target</th>
              <th>Description</th>
              <th>Admin UID</th>
            </tr>
          </thead>
          <tbody id="logsTableBody">${renderSkeletonRows(5, 6)}</tbody>
        </table>
      </div>
      <div class="pagination-bar">
        <span id="logsPageInfo" class="text-secondary text-sm"></span>
        <div class="toolbar-group">
          <button id="logsPrevBtn" class="btn btn-outline btn-sm" disabled>Previous</button>
          <button id="logsNextBtn" class="btn btn-outline btn-sm" disabled>Next</button>
        </div>
      </div>
    </div>
  `;

  const tbody = document.getElementById("logsTableBody");
  const prevBtn = document.getElementById("logsPrevBtn");
  const nextBtn = document.getElementById("logsNextBtn");
  const pageInfo = document.getElementById("logsPageInfo");

  async function loadLogs(direction = "reset") {
    tbody.innerHTML = renderSkeletonRows(5, 6);
    const parts = [orderBy("timestamp", "desc")];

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
    const snap = await getDocs(query(collection(db, COLLECTIONS.adminLogs), ...parts));
    const docs = snap.docs;
    hasNext = docs.length > PAGE_SIZE;
    const pageDocs = hasNext ? docs.slice(0, PAGE_SIZE) : docs;
    lastDoc = pageDocs[pageDocs.length - 1] || null;
    if (direction === "next" && pageDocs.length) cursorStack.push(pageDocs[0]);

    if (!pageDocs.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state">No audit logs recorded yet.</div></td></tr>`;
    } else {
      tbody.innerHTML = pageDocs.map((d) => {
        const l = d.data();
        return `
          <tr>
            <td class="text-xs text-secondary">${formatDate(l.timestamp)}</td>
            <td><span class="badge badge-accent">${escapeHtml(l.action || "—")}</span></td>
            <td class="mono">${escapeHtml(l.targetType || "")}:${escapeHtml(l.targetId || "")}</td>
            <td>${escapeHtml(l.description || "—")}</td>
            <td class="mono">${escapeHtml(l.adminUid || "—")}</td>
          </tr>
        `;
      }).join("");
    }

    prevBtn.disabled = cursorStack.length <= 1;
    nextBtn.disabled = !hasNext;
    pageInfo.textContent = `Showing ${pageDocs.length} log entries`;
  }

  prevBtn.addEventListener("click", () => loadLogs("prev"));
  nextBtn.addEventListener("click", () => loadLogs("next"));
  await loadLogs("reset");
}
