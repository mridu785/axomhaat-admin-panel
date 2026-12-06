import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  openModal,
  confirmAction,
  logAdminAction,
  renderSkeletonRows
} from "./utils.js";

export async function renderChats(container) {
  container.innerHTML = `
    <div class="alert alert-warning">
      Privacy Policy: Conversation metadata is shown by default. Private messages are hidden unless opened via an explicit, audited moderation review. Administrators cannot send messages or impersonate users.
    </div>

    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="text" id="chatParticipantFilter" placeholder="Filter by Participant UID" />
          <input type="text" id="chatListingFilter" placeholder="Filter by Listing ID" />
          <button id="chatSearchBtn" class="btn btn-primary btn-sm">Search</button>
          <button id="chatResetBtn" class="btn btn-outline btn-sm">Reset</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Conversation ID</th>
              <th>Participants</th>
              <th>Listing ID</th>
              <th>Messages</th>
              <th>Last Activity</th>
              <th>Moderation</th>
            </tr>
          </thead>
          <tbody id="chatsTableBody">${renderSkeletonRows(6, 5)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tbody = document.getElementById("chatsTableBody");
  const participantInput = document.getElementById("chatParticipantFilter");
  const listingInput = document.getElementById("chatListingFilter");

  async function loadConversations() {
    tbody.innerHTML = renderSkeletonRows(6, 5);
    const pUid = participantInput.value.trim();
    const lId = listingInput.value.trim();

    const parts = [];
    if (pUid) parts.push(where("participants", "array-contains", pUid));
    if (lId) parts.push(where("listingId", "==", lId));
    parts.push(orderBy("lastMessageAt", "desc"), limit(50));

    try {
      const snap = await getDocs(query(collection(db, COLLECTIONS.conversations), ...parts));
      if (snap.empty) {
        tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">No conversations found.</div></td></tr>`;
        return;
      }

      tbody.innerHTML = snap.docs.map((d) => {
        const c = d.data();
        const participants = Array.isArray(c.participants) ? c.participants : [];
        return `
          <tr>
            <td class="mono">${escapeHtml(d.id)}</td>
            <td class="mono">${participants.map((p) => `<div>${escapeHtml(p)}</div>`).join("") || "—"}</td>
            <td class="mono">${escapeHtml(c.listingId || "—")}</td>
            <td>${c.messageCount ?? "—"}</td>
            <td class="text-xs text-secondary">${formatDate(c.lastMessageAt || c.createdAt)}</td>
            <td>
              <button class="btn btn-outline btn-sm" data-action="review" data-id="${escapeHtml(d.id)}">
                Moderation Review
              </button>
            </td>
          </tr>
        `;
      }).join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="alert alert-danger">${escapeHtml(err.message)}</div></td></tr>`;
    }
  }

  tbody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action='review']");
    if (!btn) return;
    const convId = btn.dataset.id;

    const { confirmed, reason } = await confirmAction({
      title: "Authorized Moderation Review",
      message: `Viewing private messages in conversation ${convId} will be recorded in Admin Activity Logs.`,
      confirmLabel: "Open Read-Only Transcript",
      danger: false,
      requireReason: true,
      reasonLabel: "Moderation Ticket / Reason"
    });
    if (!confirmed) return;

    await logAdminAction({
      action: "chat_moderation_review",
      targetType: "conversation",
      targetId: convId,
      description: `Reviewed conversation ${convId} messages: ${reason}`
    });

    const msgSnap = await getDocs(
      query(collection(db, COLLECTIONS.conversations, convId, "messages"), orderBy("createdAt", "desc"), limit(50))
    );

    const msgs = msgSnap.docs.map((m) => ({ id: m.id, ...m.data() })).reverse();

    openModal({
      title: `Moderation Transcript — ${convId}`,
      bodyHtml: msgs.length
        ? msgs.map((m) => `
            <div class="detail-item">
              <div class="detail-item-label">Sender: <span class="mono">${escapeHtml(m.senderId || "unknown")}</span> • ${formatDate(m.createdAt)}</div>
              <div>${escapeHtml(m.text || m.message || "[Media/Attachment]")}</div>
            </div>
          `).join("")
        : `<div class="empty-state">No messages in this conversation.</div>`
    });
  });

  document.getElementById("chatSearchBtn")?.addEventListener("click", loadConversations);
  document.getElementById("chatResetBtn")?.addEventListener("click", () => {
    participantInput.value = "";
    listingInput.value = "";
    loadConversations();
  });

  await loadConversations();
}
