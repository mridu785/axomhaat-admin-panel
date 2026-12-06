import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getCountFromServer
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, COLLECTIONS } from "./firebase-config.js";
import { formatShortDate, getRangeStartTimestamp } from "./utils.js";

const charts = [];

function destroyCharts() {
  while (charts.length) charts.pop().destroy();
}

function groupByDate(docs) {
  const map = new Map();
  docs.forEach((d) => {
    const ts = d.data()?.createdAt;
    const dt = ts?.toDate ? ts.toDate() : null;
    if (!dt) return;
    const key = dt.toISOString().slice(0, 10);
    map.set(key, (map.get(key) || 0) + 1);
  });
  const keys = Array.from(map.keys()).sort();
  return {
    labels: keys.map((k) => formatShortDate(new Date(k))),
    values: keys.map((k) => map.get(k))
  };
}

export async function renderAnalytics(container) {
  let range = "30d";

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-group">
        <span class="text-secondary text-sm">Date Range:</span>
        <select id="analyticsRangeSelect">
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d" selected>Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="all">All time (bounded 500)</option>
        </select>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card"><div class="card-header"><h3 class="card-title">Registration Trends &amp; User Growth</h3></div><div class="chart-box"><canvas id="anUserChart"></canvas></div></div>
      <div class="card"><div class="card-header"><h3 class="card-title">Listing Growth</h3></div><div class="chart-box"><canvas id="anListingChart"></canvas></div></div>
      <div class="card"><div class="card-header"><h3 class="card-title">Popular Categories</h3></div><div class="chart-box"><canvas id="anCategoryChart"></canvas></div></div>
      <div class="card"><div class="card-header"><h3 class="card-title">Active vs Sold Products</h3></div><div class="chart-box"><canvas id="anActiveSoldChart"></canvas></div></div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Package Orders Trend</h3></div>
      <div class="chart-box"><canvas id="anOrdersChart"></canvas></div>
    </div>
  `;

  async function loadCharts() {
    destroyCharts();
    const startTs = getRangeStartTimestamp(range);

    const usersRef = collection(db, COLLECTIONS.users);
    const listingsRef = collection(db, COLLECTIONS.listings);
    const ordersRef = collection(db, COLLECTIONS.orders);

    const uQ = startTs ? query(usersRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500)) : query(usersRef, orderBy("createdAt", "desc"), limit(500));
    const lQ = startTs ? query(listingsRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500)) : query(listingsRef, orderBy("createdAt", "desc"), limit(500));
    const oQ = startTs ? query(ordersRef, where("createdAt", ">=", startTs), orderBy("createdAt", "asc"), limit(500)) : query(ordersRef, orderBy("createdAt", "desc"), limit(500));

    const [uSnap, lSnap, oSnap, activeCount, soldCount] = await Promise.all([
      getDocs(uQ).catch(() => ({ docs: [] })),
      getDocs(lQ).catch(() => ({ docs: [] })),
      getDocs(oQ).catch(() => ({ docs: [] })),
      getCountFromServer(query(listingsRef, where("status", "==", "active"))).then((s) => s.data().count).catch(() => 0),
      getCountFromServer(query(listingsRef, where("status", "==", "sold"))).then((s) => s.data().count).catch(() => 0)
    ]);

    const uSeries = groupByDate(uSnap.docs);
    const lSeries = groupByDate(lSnap.docs);
    const oSeries = groupByDate(oSnap.docs);

    const catMap = new Map();
    lSnap.docs.forEach((d) => {
      const cat = d.data()?.categoryName || d.data()?.categoryId || "Other";
      catMap.set(cat, (catMap.get(cat) || 0) + 1);
    });

    const Chart = window.Chart;
    if (!Chart) return;
    Chart.defaults.color = "#A0A5B0";
    Chart.defaults.borderColor = "#30343C";

    charts.push(new Chart(document.getElementById("anUserChart"), {
      type: "line",
      data: { labels: uSeries.labels, datasets: [{ label: "Registrations", data: uSeries.values, borderColor: "#18DDD0", tension: 0.3 }] },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("anListingChart"), {
      type: "line",
      data: { labels: lSeries.labels, datasets: [{ label: "Listings Created", data: lSeries.values, borderColor: "#20C997", tension: 0.3 }] },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("anCategoryChart"), {
      type: "bar",
      data: { labels: Array.from(catMap.keys()), datasets: [{ label: "Listings", data: Array.from(catMap.values()), backgroundColor: "#18DDD0" }] },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("anActiveSoldChart"), {
      type: "doughnut",
      data: {
        labels: ["Active Products", "Sold Products"],
        datasets: [{ data: [activeCount, soldCount], backgroundColor: ["#20C997", "#18DDD0"], borderWidth: 0 }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    }));

    charts.push(new Chart(document.getElementById("anOrdersChart"), {
      type: "bar",
      data: { labels: oSeries.labels, datasets: [{ label: "Package Orders", data: oSeries.values, backgroundColor: "#FFB547" }] },
      options: { responsive: true, maintainAspectRatio: false }
    }));
  }

  document.getElementById("analyticsRangeSelect")?.addEventListener("change", (e) => {
    range = e.target.value;
    loadCharts();
  });

  await loadCharts();
  return () => destroyCharts();
}
