import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getCountFromServer,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import {
  escapeHtml,
  formatDate,
  formatShortDate,
  formatCurrency,
  getRangeStartTimestamp,
  statusBadge,
  normalizeUser,
  normalizeListing
} from "./utils.js";

const charts = [];

function destroyCharts() {
  while (charts.length) {
    charts.pop().destroy();
  }
}

async function safeCount(q) {
  try {
    const snap = await getCountFromServer(q);
    return snap.data().count;
  } catch {
    return 0;
  }
}

function buildDailyBuckets(docs, dateField = "createdAt") {
  const map = new Map();
  docs.forEach((docSnap) => {
    const ts = docSnap.data()?.[dateField];
    const date = ts?.toDate ? ts.toDate() : null;
    if (!date) return;
    const key = date.toISOString().slice(0, 10);
    map.set(key, (map.get(key) || 0) + 1);
  });
  const sortedKeys = Array.from(map.keys()).sort();
  return {
    labels: sortedKeys.map((k) => formatShortDate(new Date(k))),
    values: sortedKeys.map((k) => map.get(k))
  };
}

export async function renderDashboard(container) {
  let currentRange = "30d";
  const unsubs = [];

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-group">
        <span class="text-secondary text-sm">Chart &amp; Trend Window:</span>
        <select id="dashRangeSelect">
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d" selected>Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="all">All time (capped 500)</option>
        </select>
      </div>
      <div class="toolbar-group">
        <button id="refreshDashBtn" class="btn btn-outline btn-sm">
          <i data-lucide="refresh-cw"></i><span>Refresh Stats</span>
        </button>
      </div>
    </div>

    <div id="dashStatsGrid" class="stats-grid">
      ${Array.from({ length: 11 }, () => `<div class="stat-card"><div class="skeleton"></div><div class="skeleton" style="height:28px;width:50%;"></div></div>`).join("")}
    </div>

    <div class="charts-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">User Growth</h3></div>
        <div class="chart-box"><canvas id="chartUserGrowth"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Listing Growth</h3></div>
        <div class="chart-box"><canvas id="chartListingGrowth"></canvas></div>
      </div>
    </div>

    <div class="charts-grid-3">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Category Distribution</h3></div>
        <div class="chart-box"><canvas id="chartCategories"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Listing Status Distribution</h3></div>
        <div class="chart-box"><canvas id="chartListingStatuses"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Package Orders</h3></div>
        <div class="chart-box"><canvas id="chartOrders"></canvas></div>
      </div>
    </div>

    <div class="split-grid">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Recent Listings (Live Instant Publish)</h3>
          <a href="#/listings" class="link-btn">View all</a>
        </div>
        <div id="recentListingsWrap"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Recent Users</h3>
          <a href="#/users" class="link-btn">View all</a>
        </div>
        <div id="recentUsersWrap"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Reported Products (Live Moderation Queue)</h3>
        <a href="#/reports" class="link-btn">Open moderation</a>
      </div>
      <div id="recentReportsWrap"></div>
    </div>
  `;

  async function loadStatsAndCharts() {
    destroyCharts();
    const startTs = getRangeStartTimestamp(currentRange);

    const usersRef = collection(db, COLLECTIONS.users);
    const listingsRef = collection(db, COLLECTIONS.listings);
    const reportsRef = collection(db, COLLECTIONS.reports);
    const chatsRef = collection(db, COLLECTIONS.conversations);
    const ordersRef = collection(db, COLLECTIONS.orders);

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalListings,
      activeListings,
      soldListings,
      inactiveListings,
      removedListings,
      reportedListings,
      totalChats,
      totalOrders
    ] = await Promise.all([
      safeCount(usersRef),
      safeCount(query(usersRef, where("status", "==", "active"))),
      safeCount(query(usersRef, where("status", "==", "suspended"))),
      safeCount(listingsRef),
      safeCount(query(listingsRef, where("status", "==", "active"))),
      safeCount(query(listingsRef, where("status", "==", "sold"))),
      safeCount(query(listingsRef, where("status", "==", "inactive"))),
      safeCount(query(listingsRef, where("status", "==", "removed"))),
      safeCount(reportsRef),
      safeCount(chatsRef),
      safeCount(ordersRef)
    ]);

    const statItems = [
      ["Total Users", totalUsers, "users"],
      ["Active Users", activeUsers, "user-check"],
      ["Suspended Users", suspendedUsers, "user-x"],
      ["Total Listings", totalListings, "package"],
      ["Active Listings", activeListings, "check-circle-2"],
      ["Sold Listings", soldListings, "badge-dollar-sign"],
      ["Inactive Listings", inactiveListings, "pause-circle"],
      ["Removed Listings", removedListings, "trash-2"],
      ["Reported Listings", reportedListings, "flag"],
      ["Total Conversations", totalChats, "messages-square"],
      ["Total Package Orders", totalOrders, "receipt"]
    ];

    document.getElementById("dashStatsGrid").innerHTML = statItems
      .map(([label, val, icon]) => `
        <div class="stat-card">
          <div class="stat-label">
            <span>${escapeHtml(label)}</span>
            <i data-lucide="${icon}"></i>
          </div>
          <div class="stat-value">${val.toLocaleString()}</div>
        </div>
      `).join("");

    window.lucide?.createIcons();

    // Bounded trend queries (avoid full collection scans)
    const userQ = startTs
      ? query(usersRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500))
      : query(usersRef, orderBy("createdAt", "desc"), limit(500));
    const listingQ = startTs
      ? query(listingsRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500))
      : query(listingsRef, orderBy("createdAt", "desc"), limit(500));
    const orderQ = startTs
      ? query(ordersRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500))
      : query(ordersRef, orderBy("createdAt", "desc"), limit(500));

    const [userSnap, listingSnap, orderSnap] = await Promise.all([
      getDocs(userQ).catch(() => ({ docs: [] })),
      getDocs(listingQ).catch(() => ({ docs: [] })),
      getDocs(orderQ).catch(() => ({ docs: [] }))
    ]);

    const userSeries = buildDailyBuckets(userSnap.docs);
    const listingSeries = buildDailyBuckets(listingSnap.docs);
    const orderSeries = buildDailyBuckets(orderSnap.docs);

    const catCounts = new Map();
    listingSnap.docs.forEach((d) => {
      const cat = d.data()?.categoryName || d.data()?.categoryId || "Other";
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    });

    const Chart = window.Chart;
    if (!Chart) return;
    Chart.defaults.color = "#A0A5B0";
    Chart.defaults.borderColor = "#30343C";

    charts.push(new Chart(document.getElementById("chartUserGrowth"), {
      type: "line",
      data: {
        labels: userSeries.labels,
        datasets: [{ label: "New Users", data: userSeries.values, borderColor: "#18DDD0", backgroundColor: "rgba(24,221,208,0.15)", fill: true, tension: 0.3 }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("chartListingGrowth"), {
      type: "line",
      data: {
        labels: listingSeries.labels,
        datasets: [{ label: "New Listings", data: listingSeries.values, borderColor: "#20C997", backgroundColor: "rgba(32,201,151,0.15)", fill: true, tension: 0.3 }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("chartCategories"), {
      type: "bar",
      data: {
        labels: Array.from(catCounts.keys()),
        datasets: [{ label: "Listings", data: Array.from(catCounts.values()), backgroundColor: "#18DDD0" }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("chartListingStatuses"), {
      type: "doughnut",
      data: {
        labels: ["Active", "Sold", "Inactive", "Removed"],
        datasets: [{
          data: [activeListings, soldListings, inactiveListings, removedListings],
          backgroundColor: ["#20C997", "#18DDD0", "#FFB547", "#FF5C65"],
          borderWidth: 0
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("chartOrders"), {
      type: "bar",
      data: {
        labels: orderSeries.labels,
        datasets: [{ label: "Package Orders", data: orderSeries.values, backgroundColor: "#FFB547" }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));
  }

  // Real-time listeners for newly created Android listings, recent users, and reported listings
  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.listings), orderBy("createdAt", "desc"), limit(6)),
      (snap) => {
        const wrap = document.getElementById("recentListingsWrap");
        if (!wrap) return;
        if (snap.empty) {
          wrap.innerHTML = `<div class="empty-state">No listings found.</div>`;
          return;
        }
        wrap.innerHTML = `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Price</th><th>Status</th><th>Posted</th></tr></thead>
              <tbody>
                ${snap.docs.map((d) => {
                  const l = normalizeListing(d);
                  return `<tr>
                    <td><div class="cell-media">
                      ${l.images[0] ? `<img class="thumb" src="${escapeHtml(l.images[0])}" alt="">` : `<div class="thumb"></div>`}
                      <div><div>${escapeHtml(l.title)}</div><div class="text-xs text-secondary">${escapeHtml(l.categoryName)}</div></div>
                    </div></td>
                    <td>${formatCurrency(l.price, l.currency)}</td>
                    <td>${statusBadge(l.status)}</td>
                    <td class="text-xs text-secondary">${formatDate(l.createdAt)}</td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.users), orderBy("createdAt", "desc"), limit(6)),
      (snap) => {
        const wrap = document.getElementById("recentUsersWrap");
        if (!wrap) return;
        if (snap.empty) {
          wrap.innerHTML = `<div class="empty-state">No users found.</div>`;
          return;
        }
        wrap.innerHTML = `
          <div class="table-wrap">
            <table>
              <thead><tr><th>User</th><th>Email</th><th>Status</th><th>Joined</th></tr></thead>
              <tbody>
                ${snap.docs.map((d) => {
                  const u = normalizeUser(d);
                  return `<tr>
                    <td><div class="cell-media">
                      ${u.photoUrl ? `<img class="avatar" src="${escapeHtml(u.photoUrl)}" alt="">` : `<div class="avatar"></div>`}
                      <span>${escapeHtml(u.fullName)}</span>
                    </div></td>
                    <td class="text-secondary">${escapeHtml(u.email)}</td>
                    <td>${statusBadge(u.status)}</td>
                    <td class="text-xs text-secondary">${formatDate(u.createdAt)}</td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.reports), orderBy("createdAt", "desc"), limit(6)),
      (snap) => {
        const wrap = document.getElementById("recentReportsWrap");
        if (!wrap) return;
        if (snap.empty) {
          wrap.innerHTML = `<div class="empty-state">No reports submitted.</div>`;
          return;
        }
        wrap.innerHTML = `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Report ID</th><th>Listing ID</th><th>Reason</th><th>Status</th><th>Reported</th></tr></thead>
              <tbody>
                ${snap.docs.map((d) => {
                  const r = d.data();
                  return `<tr>
                    <td class="mono">${escapeHtml(d.id)}</td>
                    <td class="mono">${escapeHtml(r.listingId || "—")}</td>
                    <td>${escapeHtml(r.reason || "—")}</td>
                    <td>${statusBadge(r.status || "pending")}</td>
                    <td class="text-xs text-secondary">${formatDate(r.createdAt)}</td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    )
  );

  document.getElementById("dashRangeSelect")?.addEventListener("change", (e) => {
    currentRange = e.target.value;
    loadStatsAndCharts();
  });
  document.getElementById("refreshDashBtn")?.addEventListener("click", loadStatsAndCharts);

  await loadStatsAndCharts();

  return () => {
    destroyCharts();
    unsubs.forEach((u) => u());
  };
}
