import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getDatabase, ref, onValue, get, set, query, orderByChild, startAt, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { firebaseConfig, DEVICE } from "./config.js";

export function createSource(on) {
  const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getDatabase(app);
  const path = `devices/${DEVICE}`;
  let offset = 0, stopHistory = () => {};

  onValue(ref(db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
  onValue(ref(db, ".info/connected"), (s) => on.connection(s.val() === true));
  onValue(ref(db, `${path}/live`), (s) => on.live(s.val()), (e) => on.problem(`Readings can't be loaded: ${e.message}`));

  onValue(ref(db, `${path}/settings`), (s) => on.settings(s.val()), (e) => console.error(e));
  onValue(ref(db, `${path}/firmware`), (s) => on.firmware(s.val()), (e) => console.error(e));

  onAuthStateChanged(auth, async (user) => {
    on.user(user, undefined);
    if (!user) return;
    let role = null;
    try { role = (await get(ref(db, `roles/${user.uid}`))).val(); } catch { /* treated as no access */ }
    if (auth.currentUser?.uid === user.uid) on.user(user, role);
  });

  return {
    now: () => Date.now() + offset,   // Firebase's clock, so a wrong PC clock can't hide an outage
    watchHistory(from) {
      stopHistory();
      stopHistory = onValue(query(ref(db, `${path}/history`), orderByChild("ts"), startAt(from)), (s) => {
        const list = [];
        s.forEach((c) => { list.push(c.val()); });
        on.history(list);
      }, (e) => { console.error(e); on.historyProblem(); });
    },
    send: (id, action) => set(ref(db, `${path}/command`), { id, action, ts: serverTimestamp(), uid: auth.currentUser.uid }),
    setDeveloper: (developer) => set(ref(db, `${path}/settings`), { developer, ts: serverTimestamp(), uid: auth.currentUser.uid }),
    signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
    signOut: () => signOut(auth),
  };
}
