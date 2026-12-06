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
  startAfter,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  formatCurrency,
  statusBadge,
  normalizeListing,
  openModal,
  confirmAction,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

const PAGE_SIZE = 20;

export async function renderListings(container, params) {
  let cursorStack = [];
  let lastDoc = null;
  let hasNext = false;

  const categoriesSnap = await getDocs(query(collection(db, COLLECTIONS.categories), orderBy("order", "asc"))).catch(() => ({ docs: [] }));
  const categories = categoriesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <select id="listingCatFilter">
            <option value="">All Categories</option>
            ${categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name || c.id)}</option>`).join("")}
          </select>
          <select id="listingStatusFilter">
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="sold">Sold</option>
            <option value="inactive">Inactive</option>
            <option value="removed">Removed</option>
          </select>
          <input type="text" id="listingSellerFilter" placeholder="Seller UID" />
          <input type="text" id="listingLocationFilter" placeholder="Location contains..." />
          <input type="number" id="listingMaxPrice" placeholder="Max Price" min="0" />
          <input type="date" id="listingFromDate" title="Posted on or after" />
          <button id="listingApplyBtn" class="btn btn-primary btn-sm">Apply Filters</button>
          <button id="listingResetBtn" class="btn btn-outline btn-sm">Reset</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Seller UID</th>
              <th>Price</th>
              <th>Location</th>
              <th>Status</th>
              <th>Posted</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="listingsTableBody">${renderSkeletonRows(8, 6)}</tbody>
        </table>
      </div>
      <div class="pagination-bar">
        <span id="listingsPageInfo" class="text-secondary text-sm"></span>
        <div class="toolbar-group">
          <button id="listingsPrevBtn" class="btn btn-outline btn-sm" disabled>Previous</button>
          <button id="listingsNextBtn" class="btn btn-outline btn-sm" disabled>Next</button>
        </div>
      </div>
    </div>
  `;

  const tbody = document.getElementById("listingsTableBody");
  const catFilter = document.getElementById("listingCatFilter");
  const statusFilter = document.getElementById("listingStatusFilter");
  const sellerFilter = document.getElementById("listingSellerFilter");
  const locFilter = document.getElementById("listingLocationFilter");
  const maxPriceInput = document.getElementById("listingMaxPrice");
  const fromDateInput = document.getElementById("listingFromDate");
  const prevBtn = document.getElementById("listingsPrevBtn");
  const nextBtn = document.getElementById("listingsNextBtn");
  const pageInfo = document.getElementById("listingsPageInfo");

  if (params?.get("sellerId")) sellerFilter.value = params.get("sellerId");

  async function fetchListings(direction = "reset") {
    tbody.innerHTML = renderSkeletonRows(8, 6);
    const parts = [];
    if (catFilter.value) parts.push(where("categoryId", "==", catFilter.value));
    if (statusFilter.value) parts.push(where("status", "==", statusFilter.value));
    if (sellerFilter.value.trim()) parts.push(where("sellerId", "==", sellerFilter.value.trim()));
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
      const snap = await getDocs(query(collection(db, COLLECTIONS.listings), ...parts));
      const docs = snap.docs;
      hasNext = docs.length > PAGE_SIZE;
      const pageDocs = hasNext ? docs.slice(0, PAGE_SIZE) : docs;
      lastDoc = pageDocs[pageDocs.length - 1] || null;
      if (direction === "next" && pageDocs.length) cursorStack.push(pageDocs[0]);

      let items = pageDocs.map(normalizeListing);

      // Client-side refinements on current page for location, price ceiling, and posting date
      const locTerm = locFilter.value.trim().toLowerCase();
      const maxPrice = maxPriceInput.value ? Number(maxPriceInput.value) : null;
      const fromDate = fromDateInput.value ? new Date(fromDateInput.value) : null;

      items = items.filter((item) => {
        if (locTerm && !String(item.location).toLowerCase().includes(locTerm)) return false;
        if (maxPrice !== null && Number(item.price) > maxPrice) return false;
        if (fromDate && item.createdAt?.toDate && item.createdAt.toDate() < fromDate) return false;
        return true;
      });

      renderRows(items);
      prevBtn.disabled = cursorStack.length <= 1;
      nextBtn.disabled = !hasNext;
      pageInfo.textContent = `Showing ${items.length} listing(s)`;
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="alert alert-danger">${escapeHtml(err.message)}</div></td></tr>`;
    }
  }

  function renderRows(items) {
    if (!items.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">No listings matched your filters.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((l) => `
      <tr>
        <td>
          <div class="cell-media">
            ${l.images[0] ? `<img class="thumb" src="${escapeHtml(l.images[0])}" alt="">` : `<div class="thumb"></div>`}
            <div>
              <div>${escapeHtml(l.title)}</div>
              <div class="text-xs text-secondary">${l.images.length}/5 images</div>
            </div>
          </div>
        </td>
        <td>${escapeHtml(l.categoryName)}</td>
        <td class="mono"><a href="#/users?uid=${encodeURIComponent(l.sellerId)}" class="text-accent">${escapeHtml(l.sellerId)}</a></td>
        <td>${formatCurrency(l.price, l.currency)}</td>
        <td>${escapeHtml(l.location)}</td>
        <td>${statusBadge(l.status)}</td>
        <td class="text-xs text-secondary">${formatDate(l.createdAt)}</td>
        <td>
          <div class="actions-cell">
            <button class="btn btn-outline btn-sm" data-action="view" data-id="${escapeHtml(l.id)}">View</button>
            ${l.status === "active"
              ? `<button class="btn btn-warning btn-sm" data-action="deactivate" data-id="${escapeHtml(l.id)}">Deactivate</button>
                 <button class="btn btn-outline btn-sm" data-action="sold" data-id="${escapeHtml(l.id)}">Mark Sold</button>`
              : `<button class="btn btn-success btn-sm" data-action="restore" data-id="${escapeHtml(l.id)}">Restore</button>`}
            ${l.status !== "removed"
              ? `<button class="btn btn-danger btn-sm" data-action="remove" data-id="${escapeHtml(l.id)}">Remove</button>`
              : ""}
          </div>
        </td>
      </tr>
    `).join("");
  }

  async function viewListingDetails(listingId) {
    const snap = await getDoc(doc(db, COLLECTIONS.listings, listingId));
    if (!snap.exists()) {
      showToast("Listing not found.", "error");
      return;
    }
    const l = normalizeListing(snap);
    let sellerInfo = l.sellerName || l.sellerId;
    if (l.sellerId) {
      const sellerSnap = await getDoc(doc(db, COLLECTIONS.users, l.sellerId)).catch(() => null);
      if (sellerSnap?.exists()) {
        const s = sellerSnap.data();
        sellerInfo = `${s.fullName || s.name || "User"} (${s.email || l.sellerId}) — Status: ${s.status || "active"}`;
      }
    }

    const excludedKeys = new Set(["title", "description", "price", "currency", "categoryId", "categoryName", "category", "brand", "model", "year", "location", "images", "imageUrls", "sellerId", "sellerName", "status", "createdAt", "updatedAt", "moderationReason", "moderatedBy", "moderatedAt"]);
    const extraFields = Object.entries(l.raw).filter(([k, v]) => !excludedKeys.has(k) && v !== "" && v !== null && typeof v !== "object");

    openModal({
      title: l.title,
      bodyHtml: `
        <div class="gallery-grid">
          ${l.images.length
            ? l.images.map((url) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(url)}" alt="Listing photo"></a>`).join("")
            : `<div class="text-secondary">No images uploaded.</div>`}
        </div>
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-item-label">Price</div><div>${formatCurrency(l.price, l.currency)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Status</div><div>${statusBadge(l.status)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Category</div><div>${escapeHtml(l.categoryName)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Location</div><div>${escapeHtml(l.location)}</div></div>
          <div class="detail-item"><div class="detail-item-label">Brand / Model / Year</div><div>${escapeHtml([l.brand, l.model, l.year].filter(Boolean).join(" • ") || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Listed Date</div><div>${formatDate(l.createdAt)}</div></div>
        </div>
        <div class="detail-item">
          <div class="detail-item-label">Seller Information</div>
          <div>${escapeHtml(sellerInfo)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-item-label">Description</div>
          <div>${escapeHtml(l.description || "—")}</div>
        </div>
        ${extraFields.length ? `
          <div class="detail-item">
            <div class="detail-item-label">Category-Specific / Additional Fields</div>
            <div class="detail-grid" style="margin-top:6px;">
              ${extraFields.map(([k, v]) => `<div><span class="text-secondary text-xs">${escapeHtml(k)}:</span> <span>${escapeHtml(v)}</span></div>`).join("")}
            </div>
          </div>
        ` : ""}
        ${l.moderationReason ? `<div class="alert alert-warning">Moderation Reason: ${escapeHtml(l.moderationReason)}</div>` : ""}
      `,
      footerHtml: `<a href="#/users?uid=${encodeURIComponent(l.sellerId)}" class="btn btn-outline" onclick="document.getElementById('modalOverlay').classList.add('hidden')">View Seller</a>`
    });
  }

  async function moderateListing(listingId, nextStatus) {
    const snap = await getDoc(doc(db, COLLECTIONS.listings, listingId));
    if (!snap.exists()) {
      showToast("Listing not found.", "error");
      return;
    }
    const l = normalizeListing(snap);

    // Eligibility checks when restoring to active
    if (nextStatus === "active") {
      if (!l.title || Number(l.price) < 0 || !l.location || l.images.length < 1 || l.images.length > 5) {
        showToast("Listing is missing required fields or violates the 1–5 image rule and cannot be restored.", "error");
        return;
      }
      if (l.sellerId) {
        const sellerSnap = await getDoc(doc(db, COLLECTIONS.users, l.sellerId)).catch(() => null);
        if (sellerSnap?.exists() && sellerSnap.data()?.status === "suspended") {
          showToast("Cannot restore listing because the seller account is currently suspended.", "error");
          return;
        }
      }
    }

    const needsReason = nextStatus === "inactive" || nextStatus === "removed";
    const { confirmed, reason } = await confirmAction({
      title: `Change Listing Status → ${nextStatus.toUpperCase()}`,
      message: `Confirm updating "${l.title}" (${listingId}) to "${nextStatus}". Seller ownership (${l.sellerId}) remains unchanged.`,
      confirmLabel: `Set ${nextStatus}`,
      danger: nextStatus === "removed",
      requireReason: needsReason,
      reasonLabel: "Moderation Reason (recorded in listing & audit log)"
    });
    if (!confirmed) return;

    // Never touch sellerId or createdAt
    await updateDoc(doc(db, COLLECTIONS.listings, listingId), {
      status: nextStatus,
      moderationReason: needsReason ? reason : "",
      moderatedBy: auth.currentUser?.uid || "",
      moderatedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const actionMap = {
      inactive: "listing_deactivated",
      removed: "listing_removed",
      active: "listing_restored",
      sold: "listing_marked_sold"
    };

    await logAdminAction({
      action: actionMap[nextStatus] || "listing_updated",
      targetType: "listing",
      targetId: listingId,
      description: `Set listing "${l.title}" to ${nextStatus}${reason ? ` — Reason: ${reason}` : ""}`
    });

    showToast(`Listing updated to ${nextStatus}.`, "success");
    fetchListings("reset");
  }

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === "view") viewListingDetails(id);
    if (action === "deactivate") moderateListing(id, "inactive");
    if (action === "remove") moderateListing(id, "removed");
    if (action === "restore") moderateListing(id, "active");
    if (action === "sold") moderateListing(id, "sold");
  });

  document.getElementById("listingApplyBtn")?.addEventListener("click", () => fetchListings("reset"));
  document.getElementById("listingResetBtn")?.addEventListener("click", () => {
    catFilter.value = "";
    statusFilter.value = "";
    sellerFilter.value = "";
    locFilter.value = "";
    maxPriceInput.value = "";
    fromDateInput.value = "";
    fetchListings("reset");
  });
  prevBtn.addEventListener("click", () => fetchListings("prev"));
  nextBtn.addEventListener("click", () => fetchListings("next"));

  if (params?.get("listingId")) {
    await fetchListings("reset");
    await viewListingDetails(params.get("listingId"));
  } else {
    await fetchListings("reset");
  }
}
