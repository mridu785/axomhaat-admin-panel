import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  orderBy,
  query,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS, DEFAULT_CATEGORIES } from "./firebase-config.js";
import {
  escapeHtml,
  openModal,
  closeModal,
  showToast,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

export async function renderCategories(container) {
  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div>
          <h3 class="card-title">Marketplace Categories</h3>
          <p class="text-xs text-secondary">Stable document IDs preserve compatibility with existing Android listings even when display names change.</p>
        </div>
        <div class="toolbar-group">
          <button id="seedCategoriesBtn" class="btn btn-outline btn-sm">Seed Missing Defaults (12)</button>
          <button id="addCategoryBtn" class="btn btn-primary btn-sm">
            <i data-lucide="plus"></i><span>Add Category</span>
          </button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Stable ID</th>
              <th>Name</th>
              <th>Lucide Icon</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="categoriesTableBody">${renderSkeletonRows(6, 6)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tbody = document.getElementById("categoriesTableBody");
  let categories = [];

  async function loadCategories() {
    tbody.innerHTML = renderSkeletonRows(6, 6);
    const snap = await getDocs(query(collection(db, COLLECTIONS.categories), orderBy("order", "asc")));
    categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (!categories.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">No categories in Firestore yet. Click "Seed Missing Defaults (12)" to initialize them.</div></td></tr>`;
      return;
    }

    tbody.innerHTML = categories.map((c) => `
      <tr>
        <td>${Number(c.order ?? 0)}</td>
        <td class="mono">${escapeHtml(c.id)}</td>
        <td><strong>${escapeHtml(c.name || c.id)}</strong></td>
        <td><span class="cell-media"><i data-lucide="${escapeHtml(c.icon || "tag")}"></i> <code>${escapeHtml(c.icon || "tag")}</code></span></td>
        <td>${c.enabled !== false ? `<span class="badge badge-success">Enabled</span>` : `<span class="badge badge-muted">Disabled</span>`}</td>
        <td>
          <div class="actions-cell">
            <button class="btn btn-outline btn-sm" data-action="edit" data-id="${escapeHtml(c.id)}">Edit</button>
            <button class="btn ${c.enabled !== false ? "btn-warning" : "btn-success"} btn-sm" data-action="toggle" data-id="${escapeHtml(c.id)}">
              ${c.enabled !== false ? "Disable" : "Enable"}
            </button>
          </div>
        </td>
      </tr>
    `).join("");

    window.lucide?.createIcons();
  }

  function openCategoryModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal({
      title: isEdit ? `Edit Category (${existing.id})` : "Add Category",
      bodyHtml: `
        <form id="categoryForm" class="auth-form">
          <div class="form-group">
            <label for="catIdInput">Stable Category ID (lowercase, underscores)</label>
            <input type="text" id="catIdInput" value="${escapeHtml(existing?.id || "")}" ${isEdit ? "disabled" : ""} placeholder="e.g. vehicles_spares" required />
          </div>
          <div class="form-group">
            <label for="catNameInput">Display Name</label>
            <input type="text" id="catNameInput" value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Vehicles & Spares" required />
          </div>
          <div class="detail-grid">
            <div class="form-group">
              <label for="catIconInput">Icon Name (Lucide / Android key)</label>
              <input type="text" id="catIconInput" value="${escapeHtml(existing?.icon || "tag")}" required />
            </div>
            <div class="form-group">
              <label for="catOrderInput">Display Order</label>
              <input type="number" id="catOrderInput" value="${Number(existing?.order ?? categories.length + 1)}" min="1" required />
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" onclick="document.getElementById('modalOverlay').classList.add('hidden')">Cancel</button>
        <button type="button" id="saveCatBtn" class="btn btn-primary">${isEdit ? "Save Changes" : "Create Category"}</button>
      `
    });

    document.getElementById("saveCatBtn")?.addEventListener("click", async () => {
      const id = (existing?.id || document.getElementById("catIdInput").value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"));
      const name = document.getElementById("catNameInput").value.trim();
      const icon = document.getElementById("catIconInput").value.trim() || "tag";
      const order = Number(document.getElementById("catOrderInput").value || 1);

      if (!id || !name) {
        showToast("Category ID and Name are required.", "warning");
        return;
      }

      if (isEdit) {
        await updateDoc(doc(db, COLLECTIONS.categories, id), {
          name,
          icon,
          order,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(doc(db, COLLECTIONS.categories, id), {
          id,
          name,
          icon,
          order,
          enabled: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
      }

      await logAdminAction({
        action: isEdit ? "category_updated" : "category_created",
        targetType: "category",
        targetId: id,
        description: `${isEdit ? "Updated" : "Created"} category "${name}" (order: ${order})`
      });

      closeModal();
      showToast("Category saved.", "success");
      loadCategories();
    });
  }

  document.getElementById("addCategoryBtn")?.addEventListener("click", () => openCategoryModal(null));

  document.getElementById("seedCategoriesBtn")?.addEventListener("click", async () => {
    const existingIds = new Set(categories.map((c) => c.id));
    let seeded = 0;
    for (const cat of DEFAULT_CATEGORIES) {
      if (!existingIds.has(cat.id)) {
        await setDoc(doc(db, COLLECTIONS.categories, cat.id), {
          ...cat,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        seeded++;
      }
    }
    if (seeded > 0) {
      await logAdminAction({
        action: "categories_seeded",
        targetType: "category",
        targetId: "defaults",
        description: `Seeded ${seeded} default Sellx categories`
      });
    }
    showToast(seeded ? `Seeded ${seeded} default categories.` : "All 12 default categories already exist.", "success");
    loadCategories();
  });

  tbody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const cat = categories.find((c) => c.id === btn.dataset.id);
    if (!cat) return;

    if (btn.dataset.action === "edit") {
      openCategoryModal(cat);
      return;
    }

    if (btn.dataset.action === "toggle") {
      const nextEnabled = cat.enabled === false;
      await updateDoc(doc(db, COLLECTIONS.categories, cat.id), {
        enabled: nextEnabled,
        updatedAt: serverTimestamp()
      });
      await logAdminAction({
        action: "category_toggled",
        targetType: "category",
        targetId: cat.id,
        description: `${nextEnabled ? "Enabled" : "Disabled"} category "${cat.name || cat.id}"`
      });
      showToast(`Category ${nextEnabled ? "enabled" : "disabled"}.`, "success");
      loadCategories();
    }
  });

  await loadCategories();
}
