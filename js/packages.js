import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  orderBy,
  query,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatCurrency,
  openModal,
  closeModal,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

export async function renderPackages(container) {
  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div>
          <h3 class="card-title">Listing Packages</h3>
          <p class="text-xs text-secondary">Shared package definitions used by the Sellx Android app.</p>
        </div>
        <button id="addPackageBtn" class="btn btn-primary btn-sm">
          <i data-lucide="plus"></i><span>Create Package</span>
        </button>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Price</th>
              <th>Duration (Days)</th>
              <th>Listing Limit</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="packagesTableBody">${renderSkeletonRows(6, 4)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tbody = document.getElementById("packagesTableBody");
  let packages = [];

  async function loadPackages() {
    tbody.innerHTML = renderSkeletonRows(6, 4);
    try {
      const snap = await getDocs(query(collection(db, COLLECTIONS.packages), orderBy("price", "asc")));
      packages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.error("Packages read failed:", err);
      const message = err?.code === "permission-denied"
        ? "Firestore denied access to /packages. Confirm the deployed rules include: match /packages/{packageId} { allow read: if true; allow create, update, delete: if isAdmin(); }"
        : (err?.message || "Unknown Firestore error");
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><strong>Could not load packages.</strong><br>${escapeHtml(message)}<br><button id="retryPackagesBtn" class="btn btn-outline btn-sm" type="button">Retry</button></div></td></tr>`;
      return;
    }

    if (!packages.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">No packages configured yet.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = packages.map((p) => `
      <tr>
        <td>
          <strong>${escapeHtml(p.name || "Untitled")}</strong>
          <div class="text-xs text-secondary">${escapeHtml(p.description || "")}</div>
        </td>
        <td>${formatCurrency(p.price ?? 0, p.currency || "USD")}</td>
        <td>${Number(p.durationDays ?? 30)} days</td>
        <td>${Number(p.listingLimit ?? 1)} listings</td>
        <td>${p.enabled !== false ? `<span class="badge badge-success">Enabled</span>` : `<span class="badge badge-muted">Disabled</span>`}</td>
        <td>
          <div class="actions-cell">
            <button class="btn btn-outline btn-sm" data-action="edit" data-id="${escapeHtml(p.id)}">Edit</button>
            <button class="btn ${p.enabled !== false ? "btn-warning" : "btn-success"} btn-sm" data-action="toggle" data-id="${escapeHtml(p.id)}">
              ${p.enabled !== false ? "Disable" : "Enable"}
            </button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  function openPackageModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal({
      title: isEdit ? `Edit Package — ${existing.name}` : "Create Package",
      bodyHtml: `
        <form id="pkgForm" class="auth-form">
          <div class="form-group">
            <label for="pkgName">Package Name</label>
            <input type="text" id="pkgName" value="${escapeHtml(existing?.name || "")}" required />
          </div>
          <div class="form-group">
            <label for="pkgDesc">Description</label>
            <textarea id="pkgDesc">${escapeHtml(existing?.description || "")}</textarea>
          </div>
          <div class="detail-grid">
            <div class="form-group">
              <label for="pkgPrice">Price</label>
              <input type="number" id="pkgPrice" min="0" step="0.01" value="${Number(existing?.price ?? 0)}" required />
            </div>
            <div class="form-group">
              <label for="pkgCurrency">Currency</label>
              <input type="text" id="pkgCurrency" value="${escapeHtml(existing?.currency || "USD")}" required />
            </div>
            <div class="form-group">
              <label for="pkgDuration">Duration (Days)</label>
              <input type="number" id="pkgDuration" min="1" value="${Number(existing?.durationDays ?? 30)}" required />
            </div>
            <div class="form-group">
              <label for="pkgLimit">Listing Limit</label>
              <input type="number" id="pkgLimit" min="1" value="${Number(existing?.listingLimit ?? 5)}" required />
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" onclick="document.getElementById('modalOverlay').classList.add('hidden')">Cancel</button>
        <button type="button" id="savePkgBtn" class="btn btn-primary">${isEdit ? "Save Package" : "Create Package"}</button>
      `
    });

    document.getElementById("savePkgBtn")?.addEventListener("click", async () => {
      const payload = {
        name: document.getElementById("pkgName").value.trim(),
        description: document.getElementById("pkgDesc").value.trim(),
        price: Number(document.getElementById("pkgPrice").value),
        currency: document.getElementById("pkgCurrency").value.trim().toUpperCase() || "USD",
        durationDays: Number(document.getElementById("pkgDuration").value),
        listingLimit: Number(document.getElementById("pkgLimit").value),
        updatedAt: serverTimestamp()
      };

      if (!payload.name || payload.price < 0 || payload.durationDays < 1 || payload.listingLimit < 1) {
        showToast("Please enter valid package values.", "warning");
        return;
      }

      if (isEdit) {
        await updateDoc(doc(db, COLLECTIONS.packages, existing.id), payload);
        await logAdminAction({
          action: "package_updated",
          targetType: "package",
          targetId: existing.id,
          description: `Updated package "${payload.name}" (${payload.price} ${payload.currency})`
        });
      } else {
        const ref = await addDoc(collection(db, COLLECTIONS.packages), {
          ...payload,
          enabled: true,
          createdAt: serverTimestamp()
        });
        await logAdminAction({
          action: "package_created",
          targetType: "package",
          targetId: ref.id,
          description: `Created package "${payload.name}"`
        });
      }

      closeModal();
      showToast("Package saved.", "success");
      loadPackages();
    });
  }

  document.getElementById("addPackageBtn")?.addEventListener("click", () => openPackageModal(null));

  tbody.addEventListener("click", async (e) => {
    if (e.target.closest("#retryPackagesBtn")) {
      await loadPackages();
      return;
    }
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const pkg = packages.find((p) => p.id === btn.dataset.id);
    if (!pkg) return;

    if (btn.dataset.action === "edit") {
      openPackageModal(pkg);
      return;
    }

    if (btn.dataset.action === "toggle") {
      const next = pkg.enabled === false;
      await updateDoc(doc(db, COLLECTIONS.packages, pkg.id), { enabled: next, updatedAt: serverTimestamp() });
      await logAdminAction({
        action: "package_toggled",
        targetType: "package",
        targetId: pkg.id,
        description: `${next ? "Enabled" : "Disabled"} package "${pkg.name}"`
      });
      showToast(`Package ${next ? "enabled" : "disabled"}.`, "success");
      loadPackages();
    }
  });

  await loadPackages();
}
