import { requireAdminSession, logoutAdmin } from "./auth.js";
import { closeModal } from "./utils.js";
import { renderDashboard } from "./dashboard.js";
import { renderUsers } from "./users.js";
import { renderListings } from "./listings.js";
import { renderCategories } from "./categories.js";
import { renderReports } from "./reports.js";
import { renderChats } from "./chats.js";
import { renderPackages } from "./packages.js";
import { renderOrders } from "./orders.js";
import { renderNotifications } from "./notifications.js";
import { renderAnalytics } from "./analytics.js";
import { renderLogs } from "./logs.js";
import { renderSettings } from "./settings.js";

const ROUTES = {
  dashboard: {
    title: "Dashboard",
    subtitle: "Real-time Sellx marketplace overview",
    render: renderDashboard
  },
  users: {
    title: "User Management",
    subtitle: "Inspect accounts, listings count, and suspend/reactivate users",
    render: renderUsers
  },
  listings: {
    title: "Products / Listings",
    subtitle: "Instant-published listings moderation and status management",
    render: renderListings
  },
  categories: {
    title: "Categories",
    subtitle: "Manage marketplace categories, stable IDs, icons, and display order",
    render: renderCategories
  },
  reports: {
    title: "Reports & Moderation",
    subtitle: "Review reported listings and seller violations",
    render: renderReports
  },
  chats: {
    title: "Chat Metadata",
    subtitle: "Conversation oversight without user impersonation",
    render: renderChats
  },
  packages: {
    title: "Packages",
    subtitle: "Configure listing packages, pricing, duration, and limits",
    render: renderPackages
  },
  orders: {
    title: "Orders",
    subtitle: "View package order records and payment statuses",
    render: renderOrders
  },
  notifications: {
    title: "Notifications",
    subtitle: "Publish in-app announcements stored in Firestore",
    render: renderNotifications
  },
  analytics: {
    title: "Analytics",
    subtitle: "Growth trends, category popularity, and package performance",
    render: renderAnalytics
  },
  logs: {
    title: "Admin Activity Logs",
    subtitle: "Create-only audit trail of administrative actions",
    render: renderLogs
  },
  settings: {
    title: "Settings",
    subtitle: "Super Admin account, security checks, and schema diagnostics",
    render: renderSettings
  }
};

let activeCleanup = null;
let initialized = false;

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [routePart, queryPart] = raw.split("?");
  const route = ROUTES[routePart] ? routePart : "dashboard";
  const params = new URLSearchParams(queryPart || "");
  return { route, params };
}

function updateActiveNav(route) {
  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.route === route);
  });
}

function closeMobileSidebar() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.add("hidden");
}

async function handleRouteChange() {
  const { route, params } = parseHash();
  const cfg = ROUTES[route];
  const container = document.getElementById("appContent");

  if (typeof activeCleanup === "function") {
    try {
      activeCleanup();
    } catch (err) {
      console.warn("Cleanup error:", err);
    }
    activeCleanup = null;
  }

  document.getElementById("pageTitle").textContent = cfg.title;
  document.getElementById("pageSubtitle").textContent = cfg.subtitle;
  updateActiveNav(route);
  closeMobileSidebar();

  container.innerHTML = `<div class="card"><div class="skeleton" style="width:45%;margin-bottom:12px;"></div><div class="skeleton" style="height:120px;"></div></div>`;

  try {
    const cleanup = await cfg.render(container, params);
    if (typeof cleanup === "function") activeCleanup = cleanup;
    window.lucide?.createIcons();
  } catch (err) {
    console.error(`Route [${route}] error:`, err);
    container.innerHTML = `<div class="alert alert-danger">Failed to load module: ${err.message}</div>`;
  }
}

function bindShellControls() {
  document.getElementById("logoutBtn")?.addEventListener("click", logoutAdmin);
  document.getElementById("modalCloseBtn")?.addEventListener("click", closeModal);
  document.getElementById("modalOverlay")?.addEventListener("click", (e) => {
    if (e.target.id === "modalOverlay") closeModal();
  });

  const openBtn = document.getElementById("openSidebarBtn");
  const closeBtn = document.getElementById("closeSidebarBtn");
  const backdrop = document.getElementById("sidebarBackdrop");
  const sidebar = document.getElementById("sidebar");

  openBtn?.addEventListener("click", () => {
    sidebar?.classList.add("open");
    backdrop?.classList.remove("hidden");
  });
  closeBtn?.addEventListener("click", closeMobileSidebar);
  backdrop?.addEventListener("click", closeMobileSidebar);

  window.addEventListener("hashchange", handleRouteChange);
}

window.addEventListener("DOMContentLoaded", () => {
  requireAdminSession(() => {
    if (!initialized) {
      initialized = true;
      bindShellControls();
      if (!window.location.hash) {
        window.location.hash = "#/dashboard";
      } else {
        handleRouteChange();
      }
    }
  });
});
