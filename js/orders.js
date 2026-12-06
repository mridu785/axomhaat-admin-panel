import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  formatCurrency,
  statusBadge,
  renderSkeletonRows
} from "./utils.js";

const PAGE_SIZE = 20;

export async function renderOrders(container) {
  let cursorStack = [];
  let lastDoc = null;
  let hasNext = false;

  container.innerHTML = `
    <div class="alert alert-warning">
      Payment Integrity: Orders are read-only here. Payment statuses are only marked <strong>completed</strong> by verified payment processor webhooks / trusted backend verification.
    </div>

    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <select id="orderStatusFilter">
            <option value="">All Payment Statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <button id="refreshOrdersBtn" class="btn btn-outline btn-sm">Refresh</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>User UID</th>
              <th>Package</th>
              <th>Amount</th>
              <th>Payment Status</th>
              <th>Created At</th>
            </tr>
          </thead>
          <tbody id="ordersTableBody">${renderSkeletonRows(6, 5)}</tbody>
        </table>
      </div>
      <div class="pagination-bar">
        <span id="ordersPageInfo" class="text-secondary text-sm"></span>
        <div class="toolbar-group">
          <button id="ordersPrevBtn" class="btn btn-outline btn-sm" disabled>Previous</button>
          <button id="ordersNextBtn" class="btn btn-outline btn-sm" disabled>Next</button>
        </div>
      </div>
    </div>
  `;

  const tbody = document.getElementById("ordersTableBody");
  const statusFilter = document.getElementById("orderStatusFilter");
  const prevBtn = document.getElementById("ordersPrevBtn");
  const nextBtn = document.getElementById("ordersNextBtn");
  const pageInfo = document.getElementById("ordersPageInfo");

  async function loadOrders(direction = "reset") {
    tbody.innerHTML = renderSkeletonRows(6, 5);
    const parts = [];
    if (statusFilter.value) parts.push(where("paymentStatus", "==", statusFilter.value));
    parts.push(orderBy("createdAt", "desc"));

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

    try {
      const snap = await getDocs(query(collection(db, COLLECTIONS.orders), ...parts));
      const docs = snap.docs;
      hasNext = docs.length > PAGE_SIZE;
      const pageDocs = hasNext ? docs.slice(0, PAGE_SIZE) : docs;
      lastDoc = pageDocs[pageDocs.length - 1] || null;
      if (direction === "next" && pageDocs.length) cursorStack.push(pageDocs[0]);

      if (!pageDocs.length) {
        tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">No orders found.</div></td></tr>`;
      } else {
        tbody.innerHTML = pageDocs.map((d) => {
          const o = d.data();
          return `
            <tr>
              <td class="mono">${escapeHtml(d.id)}</td>
              <td class="mono"><a href="#/users?uid=${encodeURIComponent(o.userId || "")}" class="text-accent">${escapeHtml(o.userId || "—")}</a></td>
              <td>${escapeHtml(o.packageName || o.packageId || "—")}</td>
              <td>${formatCurrency(o.amount ?? 0, o.currency || "USD")}</td>
              <td>${statusBadge(o.paymentStatus || "pending")}</td>
              <td class="text-xs text-secondary">${formatDate(o.createdAt)}</td>
            </tr>
          `;
        }).join("");
      }

      prevBtn.disabled = cursorStack.length <= 1;
      nextBtn.disabled = !hasNext;
      pageInfo.textContent = `Showing ${pageDocs.length} order(s)`;
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="alert alert-danger">${escapeHtml(err.message)}</div></td></tr>`;
    }
  }

  statusFilter.addEventListener("change", () => loadOrders("reset"));
  document.getElementById("refreshOrdersBtn")?.addEventListener("click", () => loadOrders("reset"));
  prevBtn.addEventListener("click", () => loadOrders("prev"));
  nextBtn.addEventListener("click", () => loadOrders("next"));

  await loadOrders("reset");
}
