// Paste the values from Firebase console > Project settings > General > Your apps.
// These identify the project and are safe to publish; access is controlled by database.rules.json.
export const firebaseConfig = {
  apiKey: "AIzaSyBtv5ky6ueGIvDJvZ6gjLh7fvjQUyZz0iA",
  authDomain: "aqua-regen.firebaseapp.com",
  databaseURL: "https://aqua-regen-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "aqua-regen",
  appId: "1:1093162897975:web:84c5cbe33b1edacd9d25b2",
};
export const DEVICE = "aqua-regen-1";
export const isConfigured = !Object.values(firebaseConfig).some((v) => v.includes("YOUR_"));
