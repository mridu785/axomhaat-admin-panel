import {
  collection,
  addDoc,
  serverTimestamp,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS } from "./firebase-config.js";

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatDate(ts) {
  if (!ts) return "—";
  const date = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function formatShortDate(ts) {
  if (!ts) return "—";
  const date = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatCurrency(amount, currency = "USD") {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function getRangeStartTimestamp(rangeKey) {
  const now = new Date();
  if (rangeKey === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Timestamp.fromDate(start);
  }
  const daysMap = { "7d": 7, "30d": 30, "90d": 90 };
  const days = daysMap[rangeKey];
  if (!days) return null;
  const start = new Date(now.getTime() - days * 86400000);
  return Timestamp.fromDate(start);
}

export function statusBadge(status) {
  const s = String(status || "unknown").toLowerCase();
  const map = {
    active: "badge-success",
    completed: "badge-success",
    resolved: "badge-success",
    published: "badge-success",
    sold: "badge-accent",
    pending: "badge-warning",
    under_review: "badge-warning",
    inactive: "badge-muted",
    dismissed: "badge-muted",
    draft: "badge-muted",
    cancelled: "badge-muted",
    suspended: "badge-danger",
    removed: "badge-danger",
    failed: "badge-danger"
  };
  return `<span class="badge ${map[s] || "badge-muted"}">${escapeHtml(s.replaceAll("_", " "))}</span>`;
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

export function openModal({ title, bodyHtml, footerHtml = "" }) {
  const overlay = document.getElementById("modalOverlay");
  const titleEl = document.getElementById("modalTitle");
  const bodyEl = document.getElementById("modalBody");
  const footerEl = document.getElementById("modalFooter");
  if (!overlay) return;

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  footerEl.innerHTML = footerHtml;
  overlay.classList.remove("hidden");
  window.lucide?.createIcons();
}

export function closeModal() {
  const overlay = document.getElementById("modalOverlay");
  if (overlay) overlay.classList.add("hidden");
}

export function confirmAction({
  title,
  message,
  confirmLabel = "Confirm",
  danger = true,
  requireReason = false,
  reasonLabel = "Moderation Reason"
}) {
  return new Promise((resolve) => {
    const bodyHtml = `
      <p class="text-secondary">${escapeHtml(message)}</p>
      ${requireReason ? `
        <div class="form-group">
          <label for="confirmReasonInput">${escapeHtml(reasonLabel)}</label>
          <textarea id="confirmReasonInput" placeholder="Enter detailed reason..."></textarea>
        </div>
      ` : ""}
    `;
    const footerHtml = `
      <button type="button" id="modalCancelBtn" class="btn btn-outline">Cancel</button>
      <button type="button" id="modalConfirmBtn" class="btn ${danger ? "btn-danger" : "btn-primary"}">${escapeHtml(confirmLabel)}</button>
    `;
    openModal({ title, bodyHtml, footerHtml });

    document.getElementById("modalCancelBtn")?.addEventListener("click", () => {
      closeModal();
      resolve({ confirmed: false, reason: "" });
    });

    document.getElementById("modalConfirmBtn")?.addEventListener("click", () => {
      const reasonInput = document.getElementById("confirmReasonInput");
      const reason = reasonInput ? reasonInput.value.trim() : "";
      if (requireReason && !reason) {
        showToast("Please provide a moderation reason.", "warning");
        return;
      }
      closeModal();
      resolve({ confirmed: true, reason });
    });
  });
}

export function renderSkeletonRows(cols = 6, rows = 5) {
  return Array.from({ length: rows }, () => `
    <tr>
      ${Array.from({ length: cols }, () => `<td><div class="skeleton"></div></td>`).join("")}
    </tr>
  `).join("");
}

/**
 * Append-only audit log written by the authenticated Super Admin.
 * Note: Client-side logs are enforced create-only in Firestore Rules,
 * while stronger tamper-proof audit guarantees require a trusted backend.
 */
export async function logAdminAction({ action, targetType, targetId, description }) {
  try {
    const user = auth.currentUser;
    if (!user) return;
    await addDoc(collection(db, COLLECTIONS.adminLogs), {
      adminUid: user.uid,
      action,
      targetType,
      targetId: String(targetId || "n/a"),
      description,
      timestamp: serverTimestamp()
    });
  } catch (err) {
    console.warn("Failed to record admin log:", err);
  }
}

export function normalizeUser(docSnap) {
  const d = docSnap.data() || {};
  return {
    id: docSnap.id,
    uid: d.uid || docSnap.id,
    fullName: d.fullName || d.name || d.displayName || "Unnamed User",
    email: d.email || "—",
    phone: d.phone || d.phoneNumber || "—",
    photoUrl: d.photoUrl || d.profileImage || d.avatarUrl || "",
    location: d.location || d.city || "—",
    about: d.about || d.bio || "—",
    status: d.status || "active",
    createdAt: d.createdAt || null
  };
}

export function normalizeListing(docSnap) {
  const d = docSnap.data() || {};
  const images = Array.isArray(d.images)
    ? d.images
    : Array.isArray(d.imageUrls)
      ? d.imageUrls
      : [];
  return {
    id: docSnap.id,
    title: d.title || "Untitled Listing",
    description: d.description || "",
    price: d.price ?? 0,
    currency: d.currency || "USD",
    categoryId: d.categoryId || d.category || "",
    categoryName: d.categoryName || d.category || d.categoryId || "Uncategorized",
    brand: d.brand || "",
    model: d.model || "",
    year: d.year || "",
    location: d.location || "—",
    images: images.slice(0, 5),
    sellerId: d.sellerId || d.userId || "",
    sellerName: d.sellerName || "",
    status: d.status || "active",
    createdAt: d.createdAt || null,
    moderationReason: d.moderationReason || "",
    raw: d
  };
}
