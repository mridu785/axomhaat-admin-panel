import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { logAdminAction, showToast } from "./utils.js";

function showAuthAlert(msg, type = "danger") {
  const el = document.getElementById("authAlert");
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.classList.remove("hidden");
}

function clearAuthAlert() {
  const el = document.getElementById("authAlert");
  if (el) el.classList.add("hidden");
}

export async function verifySuperAdmin(user, forceRefresh = true) {
  if (!user) return false;
  const tokenResult = await user.getIdTokenResult(forceRefresh);
  return tokenResult?.claims?.admin === true;
}

export function initLoginPage() {
  const form = document.getElementById("loginForm");
  const emailInput = document.getElementById("emailInput");
  const passwordInput = document.getElementById("passwordInput");
  const submitBtn = document.getElementById("loginSubmitBtn");
  const forgotBtn = document.getElementById("forgotPasswordBtn");
  const toggleBtn = document.getElementById("togglePasswordBtn");

  toggleBtn?.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
  });

  // Redirect if already authenticated with valid Super Admin claim
  onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    try {
      const isAdmin = await verifySuperAdmin(user, true);
      if (isAdmin) {
        window.location.replace("./index.html#/dashboard");
      } else {
        await signOut(auth);
      }
    } catch {
      await signOut(auth);
    }
  });

  forgotBtn?.addEventListener("click", async () => {
    clearAuthAlert();
    const email = emailInput.value.trim();
    if (!email) {
      showAuthAlert("Enter your administrator email address first to receive a password reset link.", "warning");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      showAuthAlert("Password reset email sent. Check your inbox.", "success");
    } catch (err) {
      showAuthAlert(mapAuthError(err), "danger");
    }
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthAlert();
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showAuthAlert("Please enter both email and password.", "warning");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.querySelector(".btn-label").textContent = "Verifying...";

    try {
      await setPersistence(auth, browserLocalPersistence);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const isAdmin = await verifySuperAdmin(cred.user, true);

      if (!isAdmin) {
        await signOut(auth);
        showAuthAlert("Access denied. This account does not hold the administrator custom claim.", "danger");
        return;
      }

      await logAdminAction({
        action: "admin_login",
        targetType: "auth",
        targetId: cred.user.uid,
        description: `Super Admin signed in (${cred.user.email || cred.user.uid})`
      });

      showToast("Signed in successfully", "success");
      window.location.replace("./index.html#/dashboard");
    } catch (err) {
      showAuthAlert(mapAuthError(err), "danger");
    } finally {
      submitBtn.disabled = false;
      submitBtn.querySelector(".btn-label").textContent = "Sign In to Dashboard";
    }
  });
}

export function requireAdminSession(onAuthorized) {
  const authGate = document.getElementById("authGate");
  const appShell = document.getElementById("appShell");
  const adminEmailLabel = document.getElementById("adminEmailLabel");

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.replace("./login.html");
      return;
    }

    try {
      const isAdmin = await verifySuperAdmin(user, true);
      if (!isAdmin) {
        await signOut(auth);
        window.location.replace("./login.html");
        return;
      }

      if (adminEmailLabel) {
        adminEmailLabel.textContent = user.email || user.uid;
      }
      authGate?.classList.add("hidden");
      appShell?.classList.remove("hidden");
      onAuthorized(user);
    } catch (err) {
      console.error("Session verification failed:", err);
      await signOut(auth);
      window.location.replace("./login.html");
    }
  });
}

export async function logoutAdmin() {
  try {
    await signOut(auth);
    window.location.replace("./login.html");
  } catch (err) {
    showToast(`Logout failed: ${err.message}`, "error");
  }
}

function mapAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email or password.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many failed attempts. Please wait and try again later.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error. Check your internet connection and Firebase authorized domains.";
  }
  return err?.message || "Authentication failed.";
}
