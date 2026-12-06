import { sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, getDocs, limit, query } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, COLLECTIONS, firebaseConfig } from "./firebase-config.js";
import { escapeHtml, showToast } from "./utils.js";

export async function renderSettings(container) {
  const user = auth.currentUser;
  const token = user ? await user.getIdTokenResult(true) : null;

  container.innerHTML = `
    <div class="split-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Super Admin Session</h3></div>
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-item-label">Email</div><div>${escapeHtml(user?.email || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">UID</div><div class="mono">${escapeHtml(user?.uid || "—")}</div></div>
          <div class="detail-item"><div class="detail-item-label">Custom Claim (admin)</div><div><span class="badge badge-success">${String(token?.claims?.admin === true)}</span></div></div>
          <div class="detail-item"><div class="detail-item-label">Firebase Project</div><div class="mono">${escapeHtml(firebaseConfig.projectId)}</div></div>
        </div>
        <div style="margin-top:16px;">
          <button id="sendResetBtn" class="btn btn-outline">Send Password Reset Email</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Architecture &amp; Publishing Policy</h3></div>
        <ul style="padding-left:18px;display:flex;flex-direction:column;gap:8px;" class="text-secondary">
          <li>Single Super Admin architecture enforced via Firebase Auth custom claim <code>admin: true</code>.</li>
          <li>Instant Publishing enabled: valid user listings are created directly with <code>status: "active"</code> and max 5 image URLs.</li>
          <li>No approval queue or public admin registration exists.</li>
          <li>Hosted statically via GitHub Pages with hash-based routing.</li>
        </ul>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Firestore Schema Compatibility Inspector</h3>
        <button id="runSchemaCheckBtn" class="btn btn-primary btn-sm">Inspect Sample Documents</button>
      </div>
      <p class="text-xs text-secondary" style="margin-bottom:12px;">
        Reads up to 1 document per collection to help verify field names match your Android application.
      </p>
      <div id="schemaResultsWrap" class="detail-grid"></div>
    </div>
  `;

  document.getElementById("sendResetBtn")?.addEventListener("click", async () => {
    if (!user?.email) return;
    await sendPasswordResetEmail(auth, user.email);
    showToast(`Password reset email sent to ${user.email}.`, "success");
  });

  document.getElementById("runSchemaCheckBtn")?.addEventListener("click", async () => {
    const wrap = document.getElementById("schemaResultsWrap");
    wrap.innerHTML = `<div class="skeleton" style="height:64px;"></div>`;

    const entries = await Promise.all(
      Object.entries(COLLECTIONS).map(async ([label, colName]) => {
        try {
          const snap = await getDocs(query(collection(db, colName), limit(1)));
          const keys = snap.empty ? ["(empty collection)"] : Object.keys(snap.docs[0].data());
          return { label, colName, ok: true, keys };
        } catch (err) {
          return { label, colName, ok: false, keys: [err.message] };
        }
      })
    );

    wrap.innerHTML = entries.map((item) => `
      <div class="detail-item">
        <div class="detail-item-label">${escapeHtml(item.colName)} ${item.ok ? `<span class="text-success">• readable</span>` : `<span class="text-danger">• error</span>`}</div>
        <div class="mono text-secondary">${escapeHtml(item.keys.join(", "))}</div>
      </div>
    `).join("");
  });
}
