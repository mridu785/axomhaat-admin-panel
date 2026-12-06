/**
 * Sellx Single Super Admin Provisioning Script
 * Usage:
 *   node scripts/provision-admin.js grant <UID>
 *   node scripts/provision-admin.js revoke <UID>
 *   node scripts/provision-admin.js inspect <UID>
 *
 * Place your Firebase service account JSON outside GitHub (e.g. ./serviceAccountKey.json).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [, , action, uid] = process.argv;
const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || resolve("./serviceAccountKey.json");

if (!action || !uid || !["grant", "revoke", "inspect"].includes(action)) {
  console.error("Usage: node scripts/provision-admin.js <grant|revoke|inspect> <FIREBASE_UID>");
  process.exit(1);
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(readFileSync(serviceAccountPath, "utf8"));
} catch (err) {
  console.error(`Failed to read service account JSON at: ${serviceAccountPath}`);
  console.error(err.message);
  process.exit(1);
}

initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth();

async function run() {
  const user = await auth.getUser(uid);
  console.log(`Target User: ${user.uid} (${user.email || "no-email"})`);

  if (action === "inspect") {
    console.log("Current custom claims:", user.customClaims || {});
    return;
  }

  if (action === "grant") {
    await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), admin: true });
    await auth.revokeRefreshTokens(uid);
    const updated = await auth.getUser(uid);
    console.log("SUCCESS: Admin claim granted and refresh tokens revoked.");
    console.log("Updated claims:", updated.customClaims);
    return;
  }

  if (action === "revoke") {
    const nextClaims = { ...(user.customClaims || {}) };
    delete nextClaims.admin;
    await auth.setCustomUserClaims(uid, nextClaims);
    await auth.revokeRefreshTokens(uid);
    const updated = await auth.getUser(uid);
    console.log("SUCCESS: Admin claim removed and refresh tokens revoked.");
    console.log("Updated claims:", updated.customClaims || {});
  }
}

run().catch((err) => {
  console.error("Operation failed:", err);
  process.exit(1);
});
