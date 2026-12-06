# Sellx Admin Panel

Static web administration dashboard for the **Sellx** Buy & Sell Android marketplace, connecting directly to the existing Sellx Firebase Authentication & Cloud Firestore project.

## Architecture Highlights
- **Frontend**: Vanilla HTML5, CSS3, ES6 Modules, Firebase Web SDK v10 (modular), Chart.js, Lucide Icons.
- **Authorization**: Single Super Admin enforced by Firebase Auth Custom Claims (`admin: true`) and Firestore Security Rules (`request.auth.token.admin == true`). No `localStorage` or profile-field auth trust.
- **Instant Publishing**: Compatible with Android instant publishing (`status: "active"`, max 5 images, `sellerId == request.auth.uid`). No approval queue.
- **Hosting**: Static GitHub Pages using hash-based routing (`#/dashboard`, `#/users`, etc.).

---

## 1. Configure Firebase Web App
1. Open **Firebase Console** -> **Project Settings** -> **Your Apps** -> **Web App** (add a Web app to the existing Sellx Firebase project if none exists).
2. Copy the config values into `js/firebase-config.js` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
3. Inspect one document per existing collection in Firestore and verify field names match `COLLECTIONS` / `normalizeUser` / `normalizeListing` in `js/firebase-config.js` and `js/utils.js`.

---

## 2. Provision the Single Super Admin
1. In Firebase Console -> **Authentication**, create (or locate) the single Super Admin email/password account and copy its **UID**.
2. In Firebase Console -> **Project Settings** -> **Service Accounts**, generate a new private key JSON and save it locally as `./serviceAccountKey.json` (**never commit this file to GitHub**; `.gitignore` blocks it).
3. Install dependencies locally and run the provisioning script:
   ```bash
   npm install
   node scripts/provision-admin.js grant <ADMIN_UID>

4.  To verify or revoke later:
    node scripts/provision-admin.js inspect <ADMIN_UID>
    node scripts/provision-admin.js revoke <ADMIN_UID>
5.  Sign out and sign back in on login.html so the client refreshes its ID token
    and picks up admin: true.

3. Deploy Firestore Security Rules & Indexes

Using the Firebase CLI against your existing Sellx project:

npm install -g firebase-tools
firebase login
firebase use <YOUR_SELLX_PROJECT_ID>
firebase deploy --only firestore:rules,firestore:indexes

4. Deploy to GitHub Pages

1.  Create a GitHub repository (e.g., sellx-admin).
2.  Confirm serviceAccountKey.json and node_modules/ are NOT tracked (git
    status).
3.  Push the static site files (index.html, login.html, 404.html, css/, js/):
    git init
    git add .
    git commit -m "Initial Sellx Admin Panel"
    git branch -M main
    git remote add origin https://github.com/<USERNAME>/sellx-admin.git
    git push -u origin main
4.  In GitHub -> Settings -> Pages:
      - Source: Deploy from a branch (main / / (root)).
      - Save and copy your Pages URL (e.g.
        https://<USERNAME>.github.io/sellx-admin/).
5.  In Firebase Console -> Authentication -> Settings -> Authorized domains:
      - Add <USERNAME>.github.io (and your custom domain if applicable).
6.  In Google Cloud Console -> APIs & Services -> Credentials, restrict your
    Firebase Web API key HTTP referrers to https://<USERNAME>.github.io/* and
    http://localhost:*.

5. Security & Acceptance Verification Checklist

Before going live, verify manually in your Firebase project:

- [ ] Non-admin user login on login.html is rejected and signed out immediately.
- [ ] Unauthenticated visit to index.html#/users redirects to login.html with no
  dashboard data exposed.
- [ ] Creating a listing from Android sets status: "active", images.length <= 5,
  and appears live on the Dashboard/Listings page.
- [ ] Suspending a user updates status: "suspended" and Firestore Rules block
  that user from creating new listings or sending chat messages.
- [ ] Listing restoration checks required fields, image count (1–5), and seller
  status.
- [ ] adminLogs allows create and read only by admin == true, and rejects
  update/delete.
