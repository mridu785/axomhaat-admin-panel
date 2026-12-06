import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/**
 * Replace with your exact Sellx Firebase project's Web App configuration
 * from Firebase Console -> Project Settings -> Your apps -> Web app.
 * Note: Web API keys are client-visible by design; security is enforced by
 * Firebase Auth custom claims (admin: true) and Firestore Security Rules.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyDl6HofUyd7FpkPiPTLs_RHZmDRUu5CoX0",
  authDomain: "axomhaat-prod-123.firebaseapp.com",
  projectId: "axomhaat-prod-123",
  storageBucket: "axomhaat-prod-123.firebasestorage.app",
  messagingSenderId: "800297677090",
  appId: "1:800297677090:web:1e26627b6f8785cf0b757b"
};

/**
 * Central collection & field-name mapping.
 * Update only here if your existing Android Firestore schema uses slightly different names.
 */
export const COLLECTIONS = {
  users: "users",
  listings: "listings",
  categories: "categories",
  reports: "reports",
  conversations: "conversations",
  packages: "packages",
  orders: "orders",
  notifications: "notifications",
  adminLogs: "adminLogs"
};

export const DEFAULT_CATEGORIES = [
  { id: "cars", name: "Cars", icon: "car", order: 1, enabled: true },
  { id: "properties", name: "Properties", icon: "building-2", order: 2, enabled: true },
  { id: "mobiles", name: "Mobiles", icon: "smartphone", order: 3, enabled: true },
  { id: "jobs", name: "Jobs", icon: "briefcase", order: 4, enabled: true },
  { id: "bikes", name: "Bikes", icon: "bike", order: 5, enabled: true },
  { id: "electronics", name: "Electronics", icon: "tv", order: 6, enabled: true },
  { id: "pets", name: "Pets", icon: "paw-print", order: 7, enabled: true },
  { id: "fashion", name: "Fashion", icon: "shirt", order: 8, enabled: true },
  { id: "services", name: "Services", icon: "wrench", order: 9, enabled: true },
  { id: "vehicles_spares", name: "Vehicles & Spares", icon: "cog", order: 10, enabled: true },
  { id: "books_sports", name: "Books & Sports", icon: "book-open", order: 11, enabled: true },
  { id: "furniture", name: "Furniture", icon: "sofa", order: 12, enabled: true }
];

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);