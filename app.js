import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot,
  query, where, orderBy, limit, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ====================================================================
   Constants
==================================================================== */
const BUSINESS = {
  name: "Kate's Bakery",
  address: "Cambus-oc, Buenavista, Bohol",
  facebook: "https://www.facebook.com/kate.divine.599837"
};

const DEFAULT_STORE = {
  ordersOpen: false,
  gcash: "", maya: "", phone: "",
  pickupAddress: BUSINESS.address,
  deliveryNote: "Delivery fee (if any) will be confirmed by Kate when she approves your order."
};

// Starter menu. Prices are PLACEHOLDERS: Kate edits them in Dashboard > Menu.
const STARTER = [
  { id: "kutsinta", name: "Kutsinta with Cheese", desc: "Soft, chewy kutsinta topped with grated cheese.", price: 60, unit: "per pack", category: "Kakanin", images: ["images/kutsinta.jpg", "images/kutsinta-cheese-2.jpg"] },
  { id: "puto", name: "Puto", desc: "Soft steamed rice cakes, great for any gathering.", price: 50, unit: "per tray", category: "Kakanin", images: ["images/puto.jpg"] },
  { id: "palitaw", name: "Palitaw", desc: "Sticky rice discs rolled in grated coconut and sesame.", price: 60, unit: "per tray", category: "Kakanin", images: ["images/palitaw.jpg"] },
  { id: "leche-flan", name: "Leche Flan", desc: "Creamy, glossy caramel custard.", price: 150, unit: "per llanera", category: "Desserts", images: ["images/leche-flan.jpg", "images/leche-flan-2.jpg"] },
  { id: "maja-blanca", name: "Maja Blanca", desc: "Creamy coconut pudding with sweet corn, topped with cheese.", price: 120, unit: "per tray", category: "Desserts", images: ["images/maja-blanca.jpg", "images/maja-blanca-2.jpg"] },
  { id: "lumpia", name: "Lumpia", desc: "Crispy golden lumpia served with dipping sauce.", price: 100, unit: "per tray", category: "Snacks", images: ["images/lumpia.jpg"] },
  { id: "empanada", name: "Empanada", desc: "Golden fried empanada with a hand-crimped edge.", price: 80, unit: "per pack", category: "Snacks", images: ["images/empanada.jpg"] },
  { id: "kakanin-platter", name: "Kakanin Party Tray", desc: "A mixed tray of kakanin, perfect for celebrations.", price: 450, unit: "per tray", category: "Trays & Boxes", images: ["images/kakanin-platter.jpg"] },
  { id: "pandan-puto-kutsinta", name: "Pandan Puto & Kutsinta Tray", desc: "Green puto arranged around cheesy kutsinta.", price: 350, unit: "per tray", category: "Trays & Boxes", images: ["images/pandan-puto-kutsinta.jpg"] },
  { id: "ube-puto-kutsinta", name: "Ube Puto & Kutsinta Box", desc: "Ube puto with cheese and kutsinta topped with grated cheese.", price: 120, unit: "per box", category: "Trays & Boxes", images: ["images/ube-puto-kutsinta.jpg"] },
  { id: "kutsinta-ube-box", name: "Kutsinta & Ube Kakanin Box", desc: "Cheesy kutsinta paired with layered ube kakanin.", price: 130, unit: "per box", category: "Trays & Boxes", images: ["images/kutsinta-ube-box.jpg"] }
];

const STATUS = {
  pending:   { cls: "s-pending",   label: "Waiting for approval" },
  approved:  { cls: "s-approved",  label: "Approved" },
  preparing: { cls: "s-preparing", label: "Preparing" },
  ready:     { cls: "s-ready",     label: "Ready" },
  completed: { cls: "s-completed", label: "Completed" },
  rejected:  { cls: "s-rejected",  label: "Rejected" },
  cancelled: { cls: "s-cancelled", label: "Cancelled" }
};
const FLOW = ["pending", "approved", "preparing", "ready", "completed"];
const NEXT = {
  pending:   [["approved", "Approve", "primary"], ["rejected", "Reject", "danger"]],
  approved:  [["preparing", "Start preparing", "primary"], ["rejected", "Reject", "danger"]],
  preparing: [["ready", null, "primary"]],
  ready:     [["completed", "Mark completed", "primary"]]
};

const AUTH_ERR = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "No account with that email. Try creating one.",
  "auth/email-already-in-use": "That email already has an account. Try logging in.",
  "auth/weak-password": "Password needs at least 6 characters.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/too-many-requests": "Too many tries. Please wait a moment and try again.",
  "auth/network-request-failed": "No internet connection. Please try again.",
  "auth/unauthorized-domain": "This website address is not allowed yet. In Firebase go to Authentication > Settings > Authorized domains and add it.",
  "auth/popup-closed-by-user": "", "auth/cancelled-popup-request": ""
};

/* ====================================================================
   State
==================================================================== */
const S = {
  user: null, isOwner: false,
  menu: [], store: { ...DEFAULT_STORE },
  cart: load("kb_cart", {}),
  cat: "All", q: "",
  myOrders: [], allOrders: [], chats: [], myChat: null,
  messages: [], activeChat: null,
  view: "menu", adminTab: "overview", orderFilter: "pending",
  authMode: "in", editImages: [], editId: null, claimNote: ""
};
const subs = { owner: null, myOrders: null, myChat: null, allOrders: null, chats: null, msgs: null };
let firstOrders = true, firstChats = true;

/* ====================================================================
   Helpers
==================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const peso = n => "₱" + Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 });
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }
const toDate = t => (t && t.toDate ? t.toDate() : t instanceof Date ? t : new Date());
const fmtDate = t => toDate(t).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
const fmtTime = t => toDate(t).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const fallbackImg = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#FCEBD3"/></svg>');
const img = i => (i.images && i.images[0]) || fallbackImg;

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}
function beep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext; const ctx = new C();
    const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; g.gain.setValueAtTime(.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + .03);
    g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .5);
    o.start(); o.stop(ctx.currentTime + .5);
  } catch { /* sound is optional */ }
}
const ICON = {
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16M5 11a7 7 0 0 1 14 0M6 11v6a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-6"/></svg>',
  orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/></svg>',
  cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11h10.2L20 8H6.2M9 20h.01M17 20h.01"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>'
};

/* ====================================================================
   Cart
==================================================================== */
const cartCount = () => Object.values(S.cart).reduce((a, b) => a + b, 0);
function cartLines() {
  return Object.entries(S.cart).map(([id, qty]) => ({ item: S.menu.find(m => m.id === id), qty })).filter(l => l.item);
}
const cartTotal = () => cartLines().reduce((s, l) => s + l.item.price * l.qty, 0);
function setQty(id, qty) {
  if (qty <= 0) delete S.cart[id]; else S.cart[id] = Math.min(qty, 99);
  save("kb_cart", S.cart); renderAll(); if (!$("#drawer").hidden) renderDrawer();
}

/* ====================================================================
   Firestore listeners
==================================================================== */
function unsub(k) { if (subs[k]) { subs[k](); subs[k] = null; } }

onSnapshot(collection(db, "menu"), snap => {
  S.menu = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
  renderAll();
}, e => console.warn("menu", e));

onSnapshot(doc(db, "settings", "store"), snap => {
  S.store = { ...DEFAULT_STORE, ...(snap.data() || {}) }; renderAll();
}, e => console.warn("store", e));

function watchOwner() {
  unsub("owner");
  if (!S.user) return;
  subs.owner = onSnapshot(doc(db, "settings", "owner"), snap => {
    const was = S.isOwner; S.isOwner = snap.exists();
    if (S.isOwner && !was) startOwnerWatchers();
    if (!S.isOwner && was) stopOwnerWatchers();
    renderAll();
  }, () => {
    // Permission denied means: not the owner (or no owner set up yet).
    const was = S.isOwner; S.isOwner = false; if (was) stopOwnerWatchers(); renderAll();
  });
}

function watchCustomer() {
  unsub("myOrders"); unsub("myChat");
  if (!S.user) return;
  subs.myOrders = onSnapshot(query(collection(db, "orders"), where("uid", "==", S.user.uid)), snap => {
    S.myOrders = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));
    renderAll();
  }, e => console.warn("orders", e));
  subs.myChat = onSnapshot(doc(db, "chats", S.user.uid), snap => {
    S.myChat = snap.exists() ? snap.data() : null; renderAll();
  }, e => console.warn("chat", e));
}

function startOwnerWatchers() {
  firstOrders = true; firstChats = true;
  subs.allOrders = onSnapshot(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(300)), snap => {
    S.allOrders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!firstOrders) {
      snap.docChanges().forEach(ch => {
        if (ch.type === "added" && ch.doc.data().status === "pending") {
          toast("New order from " + (ch.doc.data().customerName || "a customer") + "!"); beep();
        }
      });
    }
    firstOrders = false; renderAll();
  }, e => console.warn("allOrders", e));
  subs.chats = onSnapshot(query(collection(db, "chats"), orderBy("lastAt", "desc")), snap => {
    S.chats = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!firstChats) {
      snap.docChanges().forEach(ch => {
        const d = ch.doc.data();
        if (ch.type !== "removed" && d.unreadForOwner && ch.doc.id !== S.activeChat) {
          toast("New message from " + (d.customerName || "a customer")); beep();
        }
      });
    }
    firstChats = false;
    if (S.view === "admin" && S.adminTab === "messages") renderChatList(); else renderAll();
  }, e => console.warn("chats", e));
}
function stopOwnerWatchers() { unsub("allOrders"); unsub("chats"); S.allOrders = []; S.chats = []; }

function openThread(uid) {
  unsub("msgs"); S.activeChat = uid; S.messages = [];
  if (!uid) return;
  subs.msgs = onSnapshot(query(collection(db, "chats", uid, "messages"), orderBy("createdAt", "asc"), limit(300)), snap => {
    S.messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderThread(); markRead(uid);
  }, e => console.warn("messages", e));
}
function markRead(uid) {
  const mine = S.isOwner && uid !== S.user?.uid ? "unreadForOwner" : "unreadForCustomer";
  const meta = S.isOwner ? S.chats.find(c => c.id === uid) : S.myChat;
  if (meta && meta[mine]) updateDoc(doc(db, "chats", uid), { [mine]: false }).catch(() => { });
}
async function sendMessage(uid, text, from) {
  text = text.trim(); if (!text) return;
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "chats", uid, "messages")), { from, uid: S.user.uid, text: text.slice(0, 1000), createdAt: serverTimestamp() });
  const meta = { uid, lastMessage: text.slice(0, 120), lastAt: serverTimestamp() };
  if (from === "customer") {
    meta.customerName = S.user.displayName || S.user.email; meta.customerEmail = S.user.email; meta.unreadForOwner = true;
  } else meta.unreadForCustomer = true;
  batch.set(doc(db, "chats", uid), meta, { merge: true });
  await batch.commit();
}

/* ====================================================================
   Auth
==================================================================== */
onAuthStateChanged(auth, user => {
  S.user = user; S.isOwner = false; S.myOrders = []; S.myChat = null;
  unsub("owner"); unsub("myOrders"); unsub("myChat"); unsub("msgs"); stopOwnerWatchers();
  if (user) { watchOwner(); watchCustomer(); }
  closeModal(); route();
});

async function googleLogin() {
  const provider = new GoogleAuthProvider();
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    const m = AUTH_ERR[e.code]; if (m === "") return;
    if (e.code === "auth/popup-blocked") return showAuthError("Your browser blocked the Google pop-up. Allow pop-ups for this site and tap again, or use email and password instead.");
    showAuthError(m || "Could not sign in with Google. Please try again, or use email and password.");
  }
}
function showAuthError(m) { const el = $("#authErr"); if (el) el.textContent = m; else toast(m); }

/* ====================================================================
   Modal / drawer
==================================================================== */
function openModal(html) { $("#modalCard").innerHTML = html; $("#modal").hidden = false; document.body.style.overflow = "hidden"; }
function closeModal() { $("#modal").hidden = true; if ($("#drawer").hidden) document.body.style.overflow = ""; }
function openDrawer() { renderDrawer(); $("#drawer").hidden = false; document.body.style.overflow = "hidden"; }
function closeDrawer() { $("#drawer").hidden = true; if ($("#modal").hidden) document.body.style.overflow = ""; }

function loginModal() {
  const up = S.authMode === "up";
  openModal(`
    <div class="mhead"><h2>${up ? "Create account" : "Welcome back"}</h2><button class="x" data-act="close">×</button></div>
    <p class="muted">Log in to order, track your orders and chat with Kate.</p>
    <button class="btn block" style="margin-top:14px" data-act="google">
      <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
      Continue with Google</button>
    <div class="divider">or use email</div>
    <form data-form="auth">
      ${up ? '<label class="f">Your name</label><input class="in" name="name" required autocomplete="name">' : ""}
      <label class="f">Email</label><input class="in" name="email" type="email" required autocomplete="email">
      <label class="f">Password</label><input class="in" name="password" type="password" minlength="6" required autocomplete="${up ? "new-password" : "current-password"}">
      <div class="err" id="authErr"></div>
      <button class="btn primary block" style="margin-top:14px">${up ? "Create account" : "Log in"}</button>
    </form>
    <p class="hint" style="text-align:center;margin-top:12px">
      ${up ? 'Have an account? <a href="#" data-act="authmode" data-m="in">Log in</a>' : 'New here? <a href="#" data-act="authmode" data-m="up">Create an account</a> · <a href="#" data-act="reset">Forgot password?</a>'}
    </p>`);
}

function meModal() {
  if (!S.user) return loginModal();
  openModal(`
    <div class="mhead"><h2>Your account</h2><button class="x" data-act="close">×</button></div>
    <div class="line"><div class="citem" style="padding:0;border:0;cursor:default"><div class="av">${esc((S.user.displayName || S.user.email || "?")[0].toUpperCase())}</div></div>
      <div class="grow"><b>${esc(S.user.displayName || "Customer")}</b><span class="muted">${esc(S.user.email || "")}</span></div></div>
    <div class="actions" style="flex-direction:column">
      ${S.isOwner ? '<a class="btn primary" href="#/admin" data-act="close">Open owner dashboard</a>' : ""}
      <a class="btn" href="#/orders" data-act="close">My orders</a>
      <a class="btn" href="#/messages" data-act="close">Chat with Kate</a>
      <button class="btn danger" data-act="logout">Log out</button>
    </div>`);
}

/* ====================================================================
   Router + render
==================================================================== */
function route() {
  const [v, sub] = (location.hash.replace(/^#\/?/, "") || "menu").split("/");
  S.view = ["menu", "orders", "messages", "admin", "setup"].includes(v) ? v : "menu";
  if (S.view === "admin" && sub) S.adminTab = sub;
  if (S.view === "messages" && S.user && !S.isOwner) openThread(S.user.uid);
  else if (S.view !== "admin") unsub("msgs");
  closeDrawer(); renderAll(); window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

function typing() {
  const a = document.activeElement;
  return a && $("#view").contains(a) && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName);
}

function renderAll() {
  renderChrome();
  if (S.view === "messages" && S.user && !S.isOwner) { if (!$("#thread")) renderView(); return; }
  if (typing()) return;
  renderView();
}

function unreadOwner() { return S.chats.filter(c => c.unreadForOwner).length; }
function activeOrders() { return S.myOrders.filter(o => ["pending", "approved", "preparing", "ready"].includes(o.status)).length; }
function pendingCount() { return S.allOrders.filter(o => o.status === "pending").length; }

function renderChrome() {
  const v = S.view, n = cartCount();
  $("#searchWrap").style.display = v === "menu" ? "" : "none";
  const chatDot = S.isOwner ? unreadOwner() : (S.myChat?.unreadForCustomer ? 1 : 0);
  const ordDot = S.isOwner ? pendingCount() : activeOrders();
  const dot = k => k ? `<span class="dot">${k}</span>` : "";
  $("#topnav").innerHTML = `
    <a href="#/menu" class="${v === "menu" ? "on" : ""}">Menu</a>
    <a href="#/orders" class="${v === "orders" ? "on" : ""}">My orders ${S.isOwner ? "" : dot(ordDot)}</a>
    <a href="#/messages" class="${v === "messages" ? "on" : ""}">Chat ${S.isOwner ? "" : dot(chatDot)}</a>
    ${S.isOwner ? `<a href="#/admin" class="${v === "admin" ? "on" : ""}">Dashboard ${dot(pendingCount() + unreadOwner())}</a>` : ""}
    <button data-act="cart">Cart ${dot(n)}</button>
    <button data-act="me">${S.user ? esc((S.user.displayName || "Account").split(" ")[0]) : "Log in"}</button>`;
  const item = (href, ic, label, on, d) => `<a href="${href}" class="${on ? "on" : ""}">${ICON[ic]}${label}${dot(d)}</a>`;
  $("#bottomnav").innerHTML =
    item("#/menu", "menu", "Menu", v === "menu") +
    item(S.isOwner ? "#/admin" : "#/orders", "orders", S.isOwner ? "Dashboard" : "Orders", v === "orders" || v === "admin", S.isOwner ? pendingCount() + unreadOwner() : ordDot) +
    item(S.isOwner ? "#/admin/messages" : "#/messages", "chat", "Chat", v === "messages", S.isOwner ? 0 : chatDot) +
    `<button data-act="cart">${ICON.cart}Cart${dot(n)}</button>` +
    `<button data-act="me">${ICON.me}${S.user ? "Me" : "Log in"}</button>`;
  const bar = $("#cartbar");
  if (n > 0 && v === "menu") {
    bar.hidden = false;
    bar.setAttribute("data-act", "cart");
    bar.innerHTML = `<span><span class="n">${n}</span>View cart</span><span>${peso(cartTotal())}</span>`;
  } else bar.hidden = true;
  $("#footer").innerHTML = `<b>${BUSINESS.name}</b> · ${esc(BUSINESS.address)}<br>
    <a href="${BUSINESS.facebook}" target="_blank" rel="noopener">Message us on Facebook</a>${S.store.phone ? ` · <a href="tel:${esc(S.store.phone)}">${esc(S.store.phone)}</a>` : ""}`;
}

function renderView() {
  const el = $("#view");
  switch (S.view) {
    case "orders": el.innerHTML = ordersView(); break;
    case "messages": el.innerHTML = messagesView(); if (S.user && !S.isOwner) { renderThread(); } break;
    case "admin": el.innerHTML = adminView(); if (S.isOwner && S.adminTab === "messages") { renderChatList(); renderThread(); } break;
    case "setup": el.innerHTML = setupView(); break;
    default: el.innerHTML = menuView();
  }
}

/* ====================================================================
   Customer: menu
==================================================================== */
function categories() { return ["All", ...new Set(S.menu.map(i => i.category).filter(Boolean))]; }
function filteredMenu() {
  const q = S.q.trim().toLowerCase();
  return S.menu.filter(i => (S.cat === "All" || i.category === S.cat) &&
    (!q || `${i.name} ${i.desc || ""} ${i.category || ""}`.toLowerCase().includes(q)));
}

function itemCard(i) {
  const qty = S.cart[i.id] || 0, off = i.available === false;
  const ctl = off ? `<button class="add" disabled aria-label="Sold out">+</button>` :
    qty ? `<div class="stepper"><button data-act="dec" data-id="${esc(i.id)}">−</button><span>${qty}</span><button data-act="inc" data-id="${esc(i.id)}">+</button></div>` :
      `<button class="add" data-act="inc" data-id="${esc(i.id)}" aria-label="Add ${esc(i.name)} to cart">+</button>`;
  return `<article class="card">
    <div class="pic" data-act="detail" data-id="${esc(i.id)}"><img src="${esc(img(i))}" alt="${esc(i.name)}" loading="lazy">${off ? '<span class="badge">Sold out</span>' : ""}</div>
    <div class="body"><h3>${esc(i.name)}</h3><div class="desc">${esc(i.desc || "")}</div>
      <div class="row"><div class="price">${peso(i.price)} <small>${esc(i.unit || "")}</small></div>${ctl}</div></div></article>`;
}

function menuView() {
  const list = filteredMenu();
  const closed = !S.store.ordersOpen;
  let body;
  if (!S.menu.length) {
    body = `<div class="empty"><b>Menu coming soon</b>Kate is getting her menu ready. Please check back shortly or message us on Facebook.</div>`;
  } else if (!list.length) {
    body = `<div class="empty"><b>Nothing found</b>Try another word or category.</div>`;
  } else if (S.cat === "All" && !S.q.trim()) {
    body = categories().slice(1).map(c => {
      const items = list.filter(i => i.category === c);
      return items.length ? `<h2 class="section-title">${esc(c)}</h2><div class="grid">${items.map(itemCard).join("")}</div>` : "";
    }).join("") + (list.some(i => !i.category) ? `<h2 class="section-title">More</h2><div class="grid">${list.filter(i => !i.category).map(itemCard).join("")}</div>` : "");
  } else body = `<div class="grid" style="margin-top:12px">${list.map(itemCard).join("")}</div>`;
  return `
    <section class="hero"><h1>Kakanin, desserts &amp; snacks from Buenavista, Bohol</h1>
      <p>Pick your favorites, send your order, and Kate will confirm it with you.</p>
      <div class="tags"><span class="tag">📍 ${esc(BUSINESS.address)}</span><span class="tag">Order online</span><span class="tag">Chat with Kate</span></div></section>
    ${closed ? '<div class="banner">Orders are currently closed. You can browse the menu, and check back soon!</div>' : ""}
    <div class="chips">${categories().map(c => `<button class="chip ${S.cat === c ? "on" : ""}" data-act="cat" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>
    ${body}`;
}

function detailModal(id) {
  const i = S.menu.find(m => m.id === id); if (!i) return;
  const qty = S.cart[i.id] || 0, off = i.available === false;
  openModal(`
    <div class="mhead"><h2>${esc(i.name)}</h2><button class="x" data-act="close">×</button></div>
    <div class="gallery">${(i.images?.length ? i.images : [fallbackImg]).map(s => `<img src="${esc(s)}" alt="${esc(i.name)}">`).join("")}</div>
    <p style="margin:12px 0 4px">${esc(i.desc || "")}</p>
    <div class="line" style="border:0"><div class="grow"><div class="price" style="font-size:22px">${peso(i.price)} <small>${esc(i.unit || "")}</small></div><span class="muted">${esc(i.category || "")}</span></div>
    ${off ? '<span class="pill s-cancelled">Sold out</span>' : qty ? `<div class="stepper"><button data-act="dec" data-id="${esc(i.id)}" data-keep="1">−</button><span>${qty}</span><button data-act="inc" data-id="${esc(i.id)}" data-keep="1">+</button></div>` :
      `<button class="btn primary" data-act="inc" data-id="${esc(i.id)}" data-keep="1">Add to cart</button>`}</div>`);
}

/* ---------- cart drawer & checkout ---------- */
function renderDrawer() {
  const lines = cartLines(), total = cartTotal();
  $("#drawerCard").innerHTML = `
    <div class="mhead"><h2>Your cart</h2><button class="x" data-act="closedrawer">×</button></div>
    ${lines.length ? lines.map(({ item, qty }) => `
      <div class="line"><img src="${esc(img(item))}" alt=""><div class="grow"><b>${esc(item.name)}</b><span class="muted">${peso(item.price)} ${esc(item.unit || "")}</span></div>
      <div class="stepper"><button data-act="dec" data-id="${esc(item.id)}">−</button><span>${qty}</span><button data-act="inc" data-id="${esc(item.id)}">+</button></div></div>`).join("") +
      `<div class="totals"><span>Subtotal</span><span>${peso(total)}</span></div>
       <p class="hint">${esc(S.store.deliveryNote)}</p>
       ${S.store.ordersOpen ? "" : '<div class="banner">Orders are closed right now.</div>'}
       <button class="btn primary block" style="margin-top:12px" data-act="checkout" ${S.store.ordersOpen ? "" : "disabled"}>Checkout</button>
       <button class="btn ghost block" style="margin-top:6px" data-act="clearcart">Clear cart</button>`
      : '<div class="empty"><b>Your cart is empty</b>Add something delicious from the menu.</div>'}`;
}

function checkoutModal() {
  if (!S.user) { closeDrawer(); return loginModal(); }
  const pay = [["cod", "Cash on delivery / pickup"]];
  if (S.store.gcash) pay.push(["gcash", "GCash"]);
  if (S.store.maya) pay.push(["maya", "Maya"]);
  const last = load("kb_info", {});
  closeDrawer();
  openModal(`
    <div class="mhead"><h2>Checkout</h2><button class="x" data-act="close">×</button></div>
    <form data-form="checkout">
      <label class="f">Full name</label><input class="in" name="name" required value="${esc(last.name || S.user.displayName || "")}">
      <label class="f">Mobile number</label><input class="in" name="phone" type="tel" inputmode="tel" required placeholder="09XX XXX XXXX" value="${esc(last.phone || "")}">
      <label class="f">Get it by</label>
      <div class="seg"><label><input type="radio" name="method" value="delivery" ${last.method !== "pickup" ? "checked" : ""}><span>Delivery</span></label>
        <label><input type="radio" name="method" value="pickup" ${last.method === "pickup" ? "checked" : ""}><span>Pickup</span></label></div>
      <div id="addrWrap"><label class="f">Delivery address</label>
        <textarea class="in" name="address" placeholder="Barangay, street, landmark">${esc(last.address || "")}</textarea></div>
      <p class="hint" id="pickupNote" hidden>Pickup at ${esc(S.store.pickupAddress || BUSINESS.address)}.</p>
      <label class="f">Payment</label>
      <select class="in" name="payment">${pay.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
      <div id="payInfo" class="hint"></div>
      <label class="f">Notes for Kate (optional)</label>
      <textarea class="in" name="notes" placeholder="Date/time needed, allergies, etc."></textarea>
      <div class="totals"><span>Total</span><span>${peso(cartTotal())}</span></div>
      <p class="hint">Your order is sent to Kate for approval. You will see its status under <b>My orders</b> and can chat with her there.</p>
      <div class="err" id="coErr"></div>
      <button class="btn primary block" style="margin-top:12px">Place order</button>
    </form>`);
  syncCheckout();
}
function syncCheckout() {
  const f = $("form[data-form=checkout]"); if (!f) return;
  const m = f.elements.method.value;
  $("#addrWrap").hidden = m === "pickup"; $("#pickupNote").hidden = m !== "pickup";
  const p = f.elements.payment.value;
  $("#payInfo").textContent = p === "gcash" ? `Send to GCash ${S.store.gcash}, then tell Kate in the chat.` :
    p === "maya" ? `Send to Maya ${S.store.maya}, then tell Kate in the chat.` : "";
}

async function placeOrder(f) {
  const v = Object.fromEntries(new FormData(f)); const err = $("#coErr");
  const phone = String(v.phone).replace(/[\s-]/g, "");
  if (!/^(\+?63|0)9\d{9}$/.test(phone)) { err.textContent = "Please enter a valid mobile number (e.g. 09123456789)."; return; }
  if (v.method === "delivery" && !String(v.address).trim()) { err.textContent = "Please enter your delivery address."; return; }
  const lines = cartLines().filter(l => l.item.available !== false);
  if (!lines.length) { err.textContent = "Your cart has no available items."; return; }
  if (!S.store.ordersOpen) { err.textContent = "Orders are closed right now."; return; }
  const btn = f.querySelector("button.primary"); btn.disabled = true; btn.textContent = "Sending…";
  try {
    const ref = doc(collection(db, "orders")); const code = ref.id.slice(-6).toUpperCase();
    const items = lines.map(l => ({ id: l.item.id, name: l.item.name, price: l.item.price, qty: l.qty, unit: l.item.unit || "" }));
    const total = items.reduce((s, i) => s + i.price * i.qty, 0);
    const b = writeBatch(db);
    b.set(ref, {
      uid: S.user.uid, code, customerName: v.name.trim(), customerEmail: S.user.email || "", phone,
      method: v.method, address: v.method === "delivery" ? v.address.trim() : "", payment: v.payment,
      notes: (v.notes || "").trim(), items, subtotal: total, total,
      status: "pending", createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    b.set(doc(collection(db, "chats", S.user.uid, "messages")), {
      from: "customer", uid: S.user.uid, text: `Hi Kate! I just placed order #${code}.`, createdAt: serverTimestamp()
    });
    b.set(doc(db, "chats", S.user.uid), {
      uid: S.user.uid, customerName: v.name.trim(), customerEmail: S.user.email || "",
      lastMessage: `New order #${code}`, lastAt: serverTimestamp(), unreadForOwner: true
    }, { merge: true });
    await b.commit();
    save("kb_info", { name: v.name, phone, method: v.method, address: v.address });
    lines.forEach(l => delete S.cart[l.item.id]); save("kb_cart", S.cart);
    closeModal(); location.hash = "#/orders"; toast("Order sent! Kate will review it shortly.");
  } catch (e) {
    console.error(e); btn.disabled = false; btn.textContent = "Place order";
    err.textContent = "Could not send your order. Please check your connection and try again.";
  }
}

/* ====================================================================
   Customer: orders + messages
==================================================================== */
function statusLabel(o) {
  if (o.status === "ready") return o.method === "pickup" ? "Ready for pickup" : "Out for delivery";
  return STATUS[o.status]?.label || o.status;
}
function orderCard(o, ownerSide) {
  const st = STATUS[o.status] || STATUS.pending, idx = FLOW.indexOf(o.status);
  const steps = idx >= 0 ? `<div class="steps">${FLOW.map((_, k) => `<i class="${k <= idx ? "on" : ""}"></i>`).join("")}</div>` : "";
  const actions = ownerSide
    ? (NEXT[o.status] || []).map(([to, label, cls]) => `<button class="btn sm ${cls}" data-act="setstatus" data-id="${o.id}" data-to="${to}">${esc(label || (o.method === "pickup" ? "Mark ready for pickup" : "Mark out for delivery"))}</button>`).join("") +
    `<button class="btn sm" data-act="chatwith" data-uid="${esc(o.uid)}">Chat</button>` +
    `<a class="btn sm" href="tel:${esc(o.phone)}">Call</a>`
    : (o.status === "pending" ? `<button class="btn sm danger" data-act="cancelorder" data-id="${o.id}">Cancel order</button>` : "") +
    `<a class="btn sm" href="#/messages">Chat with Kate</a>`;
  return `<div class="ocard">
    <div class="ohead"><div><b>#${esc(o.code || o.id.slice(-6).toUpperCase())}</b><div class="muted">${fmtDate(o.createdAt)}${ownerSide ? " · " + esc(o.customerName) : ""}</div></div>
      <span class="pill ${st.cls}">${esc(statusLabel(o))}</span></div>
    ${steps}
    <div class="items">${(o.items || []).map(i => `<div><span>${i.qty} × ${esc(i.name)}</span><span>${peso(i.price * i.qty)}</span></div>`).join("")}
      <div style="font-weight:800;border-top:1px dashed var(--line);margin-top:4px;padding-top:6px"><span>Total</span><span>${peso(o.total)}</span></div></div>
    <div class="muted">${o.method === "pickup" ? "Pickup" : "Delivery"}${o.address ? " · " + esc(o.address) : ""} · ${o.payment === "gcash" ? "GCash" : o.payment === "maya" ? "Maya" : "Cash"}${ownerSide ? " · " + esc(o.phone) : ""}</div>
    ${o.notes ? `<div class="note">Note: ${esc(o.notes)}</div>` : ""}
    ${o.statusNote ? `<div class="note">Kate: ${esc(o.statusNote)}</div>` : ""}
    <div class="actions">${actions}</div></div>`;
}

function loginCard(msg) {
  return `<div class="empty"><b>Please log in</b>${esc(msg)}<br><br><button class="btn primary" data-act="me">Log in</button></div>`;
}
function ordersView() {
  if (!S.user) return `<h2 class="section-title">My orders</h2>` + loginCard("Log in to see your orders.");
  return `<h2 class="section-title">My orders</h2>` + (S.myOrders.length ? S.myOrders.map(o => orderCard(o, false)).join("") :
    `<div class="empty"><b>No orders yet</b>Your orders will show up here.<br><br><a class="btn primary" href="#/menu">Browse the menu</a></div>`);
}

function messagesView() {
  if (!S.user) return `<h2 class="section-title">Chat with Kate</h2>` + loginCard("Log in to message Kate about your order.");
  if (S.isOwner) return `<div class="empty"><b>You are the owner</b>Reply to customers from the dashboard.<br><br><a class="btn primary" href="#/admin/messages">Open messages</a></div>`;
  return `<h2 class="section-title">Chat with Kate</h2>${threadShell(S.user.uid, "Kate's Bakery", false)}`;
}
function threadShell(uid, title, withBack) {
  return `<div class="thread" id="thread" data-uid="${esc(uid)}">
    <div class="thead">${withBack ? '<button class="x backbtn" data-act="backchat">‹</button>' : ""}<b>${esc(title)}</b></div>
    <div class="msgs" id="msgs"></div>
    <form class="tform" data-form="chat" data-uid="${esc(uid)}"><input name="text" placeholder="Type a message…" autocomplete="off" maxlength="1000"><button aria-label="Send">${ICON.send}</button></form></div>`;
}
function renderThread() {
  const box = $("#msgs"); if (!box) return;
  const mine = S.isOwner && S.view === "admin" ? "owner" : "customer";
  box.innerHTML = S.messages.length ? S.messages.map(m =>
    `<div class="msg ${m.from === mine ? "me" : "them"}">${esc(m.text)}<small>${m.createdAt ? fmtTime(m.createdAt) : "sending…"}</small></div>`).join("")
    : `<div class="empty" style="padding:20px">${mine === "customer" ? "Say hi to Kate! Ask about your order or anything on the menu." : "No messages yet."}</div>`;
  box.scrollTop = box.scrollHeight;
}

/* ====================================================================
   Owner dashboard
==================================================================== */
function setupView() {
  return `<div class="panel" style="max-width:520px;margin:20px auto"><h3>Set up the owner account</h3>
    <p class="muted">Only the Gmail approved in the security rules can claim ownership, and only while no owner exists yet.</p>
    ${!S.user ? '<br><button class="btn primary" data-act="me">Log in</button>' :
      S.isOwner ? '<p style="margin-top:12px"><b>You are the owner.</b></p><a class="btn primary" href="#/admin">Open dashboard</a>' :
        `<p style="margin-top:10px">Logged in as <b>${esc(S.user.email)}</b></p>
         ${S.user.emailVerified ? "" : `<div class="note">Your email is not verified yet. Open the verification email we sent, tap the link, then come back and tap the button below.<br><button class="btn sm" style="margin-top:8px" data-act="refreshverify">I verified my email</button></div>`}
         <button class="btn primary" style="margin-top:10px" data-act="claim">Claim owner access</button>
         <div class="err">${esc(S.claimNote)}</div>`}</div>`;
}

function adminView() {
  if (!S.user) return `<h2 class="section-title">Owner dashboard</h2>` + loginCard("Log in with the owner account.");
  if (!S.isOwner) return `<div class="empty"><b>Owner only</b>This page is only for the shop owner.<br><br><a class="btn" href="#/menu">Back to menu</a></div>`;
  const tabs = [["overview", "Overview", 0], ["orders", "Orders", pendingCount()], ["menu", "Menu", 0], ["messages", "Messages", unreadOwner()], ["settings", "Settings", 0]];
  const body = { overview: adminOverview, orders: adminOrders, menu: adminMenu, messages: adminMessages, settings: adminSettings }[S.adminTab] || adminOverview;
  return `<div class="atabs">${tabs.map(([k, l, d]) => `<a class="atab ${S.adminTab === k ? "on" : ""}" href="#/admin/${k}">${l}${d ? `<span class="dot">${d}</span>` : ""}</a>`).join("")}</div>${body()}`;
}

const live = o => !["rejected", "cancelled"].includes(o.status);
function adminOverview() {
  const now = new Date(), today = S.allOrders.filter(o => sameDay(toDate(o.createdAt), now));
  const sales = list => list.filter(live).reduce((s, o) => s + (o.total || 0), 0);
  const top = {};
  S.allOrders.filter(live).forEach(o => (o.items || []).forEach(i => { top[i.name] = (top[i.name] || 0) + i.qty; }));
  const topList = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 6), max = topList[0]?.[1] || 1;
  const pend = S.allOrders.filter(o => o.status === "pending");
  return `
    ${!S.store.ordersOpen ? `<div class="banner" style="margin:0 0 12px">Orders are <b>closed</b> to customers. Update your menu prices, then turn on <a href="#/admin/settings">Accept orders</a>.</div>` : ""}
    <div class="stats">
      <div class="stat ${pend.length ? "hot" : ""}"><div class="v">${pend.length}</div><div class="l">Waiting for approval</div></div>
      <div class="stat"><div class="v">${today.length}</div><div class="l">Orders today</div></div>
      <div class="stat"><div class="v">${peso(sales(today))}</div><div class="l">Sales today</div></div>
      <div class="stat"><div class="v">${peso(sales(S.allOrders))}</div><div class="l">All sales (excl. rejected)</div></div>
    </div>
    <div class="panel"><h3>Needs your approval</h3>${pend.length ? pend.slice(0, 5).map(o => orderCard(o, true)).join("") : '<p class="muted">No pending orders. 🎉</p>'}</div>
    <div class="panel"><h3>Best sellers</h3>${topList.length ? topList.map(([n, q]) => `<div class="bar"><span style="width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n)}</span><span class="t"><i style="width:${Math.round(q / max * 100)}%"></i></span><span>${q}</span></div>`).join("") : '<p class="muted">Sales will show up after the first orders.</p>'}</div>`;
}

function adminOrders() {
  const F = {
    pending: o => o.status === "pending", active: o => ["approved", "preparing", "ready"].includes(o.status),
    completed: o => o.status === "completed", closed: o => ["rejected", "cancelled"].includes(o.status), all: () => true
  };
  const names = { pending: "Pending", active: "In progress", completed: "Completed", closed: "Rejected / cancelled", all: "All" };
  const list = S.allOrders.filter(F[S.orderFilter] || F.all);
  return `<div class="chips" style="position:static;padding-top:0">${Object.keys(F).map(k => `<button class="chip ${S.orderFilter === k ? "on" : ""}" data-act="ofilter" data-k="${k}">${names[k]} (${S.allOrders.filter(F[k]).length})</button>`).join("")}</div>
    ${list.length ? list.map(o => orderCard(o, true)).join("") : '<div class="empty"><b>Nothing here</b>Orders in this group will appear automatically.</div>'}`;
}

function adminMenu() {
  const cats = [...new Set(S.menu.map(i => i.category).filter(Boolean))];
  return `<div class="panel"><div class="ohead"><h3>Menu items (${S.menu.length})</h3><button class="btn primary sm" data-act="additem">+ Add item</button></div>
    ${S.menu.length ? "" : `<p class="muted">Your menu is empty. Load the starter menu from your photos, then edit names and prices.</p><button class="btn" data-act="starter">Load starter menu</button>`}
    ${S.menu.map(i => `<div class="mrow ${i.available === false ? "off" : ""}"><img src="${esc(img(i))}" alt="">
      <div class="grow"><b>${esc(i.name)}</b><div class="muted">${peso(i.price)} ${esc(i.unit || "")} · ${esc(i.category || "No category")}${i.available === false ? " · Sold out" : ""}</div></div>
      <div class="actions" style="margin:0"><button class="btn sm" data-act="edititem" data-id="${esc(i.id)}">Edit</button></div></div>`).join("")}
    ${cats.length ? "" : ""}</div>`;
}

function adminSettings() {
  const st = S.store;
  return `<div class="panel"><h3>Store</h3>
    <form data-form="settings">
      <label class="switch"><span><b>Accept orders</b><div class="hint">Turn off when you are closed or sold out.</div></span><input type="checkbox" name="ordersOpen" ${st.ordersOpen ? "checked" : ""}></label>
      <label class="f">Contact number (shown in the footer, optional)</label><input class="in" name="phone" value="${esc(st.phone)}" placeholder="09XX XXX XXXX">
      <label class="f">GCash number (optional)</label><input class="in" name="gcash" value="${esc(st.gcash)}" placeholder="Leave empty to hide GCash">
      <label class="f">Maya number (optional)</label><input class="in" name="maya" value="${esc(st.maya)}" placeholder="Leave empty to hide Maya">
      <label class="f">Pickup address</label><input class="in" name="pickupAddress" value="${esc(st.pickupAddress)}">
      <label class="f">Delivery note shown in cart</label><textarea class="in" name="deliveryNote">${esc(st.deliveryNote)}</textarea>
      <button class="btn primary" style="margin-top:14px">Save settings</button>
    </form></div>
    <div class="panel"><h3>Transfer ownership</h3>
      <p class="muted">Give the owner role to another Gmail (for example Kate's). They log in with Google and see the dashboard; you lose access immediately. Double-check the address first.</p>
      <form data-form="transfer"><label class="f">New owner's Gmail</label><input class="in" name="email" type="email" required placeholder="kate@gmail.com">
      <button class="btn danger" style="margin-top:12px">Transfer ownership</button></form></div>`;
}

function adminMessages() {
  return `<div class="chat-layout ${S.activeChat ? "show-thread" : ""}" id="chatLayout"><div class="clist" id="chatList"></div>
    <div id="threadWrap">${S.activeChat ? threadShell(S.activeChat, chatName(S.activeChat), true) : '<div class="thread"><div class="empty">Pick a customer to read and reply.</div></div>'}</div></div>`;
}
const chatName = uid => S.chats.find(c => c.id === uid)?.customerName || "Customer";
function renderChatList() {
  const el = $("#chatList"); if (!el) return;
  el.innerHTML = S.chats.length ? S.chats.map(c => `<div class="citem ${c.id === S.activeChat ? "on" : ""}" data-act="openchat" data-uid="${esc(c.id)}">
    <div class="av">${esc((c.customerName || "?")[0].toUpperCase())}</div><div class="grow"><b>${esc(c.customerName || "Customer")}</b><span>${esc(c.lastMessage || "")}</span></div>
    ${c.unreadForOwner ? '<span class="dot">new</span>' : ""}</div>`).join("") : '<div class="empty" style="padding:24px">No conversations yet.</div>';
}

/* ---------- menu editor ---------- */
function itemModal(id) {
  const i = id ? S.menu.find(m => m.id === id) : null;
  S.editId = id || null; S.editImages = [...(i?.images || [])];
  const cats = [...new Set([...S.menu.map(m => m.category).filter(Boolean), "Kakanin", "Desserts", "Snacks", "Trays & Boxes"])];
  openModal(`
    <div class="mhead"><h2>${i ? "Edit item" : "New item"}</h2><button class="x" data-act="close">×</button></div>
    <form data-form="item">
      <label class="f">Name</label><input class="in" name="name" required value="${esc(i?.name || "")}">
      <label class="f">Description</label><textarea class="in" name="desc">${esc(i?.desc || "")}</textarea>
      <div style="display:flex;gap:10px"><div style="flex:1"><label class="f">Price (₱)</label><input class="in" name="price" type="number" min="0" step="0.01" required value="${i ? i.price : ""}"></div>
        <div style="flex:1"><label class="f">Per</label><input class="in" name="unit" placeholder="per tray" value="${esc(i?.unit || "")}"></div></div>
      <label class="f">Category</label><input class="in" name="category" list="cats" value="${esc(i?.category || "")}" required>
      <datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join("")}</datalist>
      <label class="switch"><span><b>Available</b><div class="hint">Turn off to show "Sold out".</div></span><input type="checkbox" name="available" ${i?.available === false ? "" : "checked"}></label>
      <label class="f">Photos</label><div class="thumbs" id="thumbs"></div>
      <input type="file" id="photo" accept="image/*" multiple style="margin-top:8px">
      <div class="err" id="itemErr"></div>
      <button class="btn primary block" style="margin-top:14px">Save item</button>
      ${i ? '<button type="button" class="btn danger block" style="margin-top:8px" data-act="delitem">Delete item</button>' : ""}
    </form>`);
  renderThumbs();
}
function renderThumbs() {
  const t = $("#thumbs"); if (!t) return;
  t.innerHTML = S.editImages.map((s, k) => `<div><img src="${esc(s)}" alt=""><button type="button" data-act="rmimg" data-k="${k}" aria-label="Remove photo">×</button></div>`).join("") || '<span class="hint">No photos yet.</span>';
}
async function compress(file, max = 800, q = 0.78) {
  const bmp = await createImageBitmap(file); const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", q);
}

/* ====================================================================
   Events
==================================================================== */
const actions = {
  close: () => closeModal(),
  closedrawer: () => closeDrawer(),
  cart: () => openDrawer(),
  me: () => meModal(),
  google: () => googleLogin(),
  logout: async () => { await signOut(auth); closeModal(); location.hash = "#/menu"; toast("Logged out"); },
  authmode: el => { S.authMode = el.dataset.m; loginModal(); },
  reset: async () => {
    const email = $("form[data-form=auth] [name=email]")?.value.trim();
    if (!email) return showAuthError("Type your email above first, then tap Forgot password.");
    try { await sendPasswordResetEmail(auth, email); showAuthError(""); toast("Password reset email sent."); }
    catch (e) { showAuthError(AUTH_ERR[e.code] || "Could not send the email."); }
  },
  cat: el => { S.cat = el.dataset.c; renderView(); },
  detail: el => detailModal(el.dataset.id),
  inc: el => { const m = S.menu.find(x => x.id === el.dataset.id); if (m && m.available !== false) { setQty(el.dataset.id, (S.cart[el.dataset.id] || 0) + 1); if (el.dataset.keep) detailModal(el.dataset.id); } },
  dec: el => { setQty(el.dataset.id, (S.cart[el.dataset.id] || 0) - 1); if (el.dataset.keep) detailModal(el.dataset.id); },
  clearcart: () => { S.cart = {}; save("kb_cart", S.cart); renderAll(); renderDrawer(); },
  checkout: () => checkoutModal(),
  cancelorder: async el => {
    if (!confirm("Cancel this order?")) return;
    try { await updateDoc(doc(db, "orders", el.dataset.id), { status: "cancelled", updatedAt: serverTimestamp() }); toast("Order cancelled."); }
    catch { toast("Could not cancel. Kate may have already approved it. Please chat with her."); }
  },
  setstatus: async el => {
    const to = el.dataset.to; const data = { status: to, updatedAt: serverTimestamp() };
    if (to === "rejected") { const why = prompt("Reason for rejecting (the customer will see this):", ""); if (why === null) return; data.statusNote = why.trim(); }
    try { await updateDoc(doc(db, "orders", el.dataset.id), data); toast("Order updated: " + (STATUS[to]?.label || to)); }
    catch (e) { console.error(e); toast("Could not update the order."); }
  },
  ofilter: el => { S.orderFilter = el.dataset.k; renderView(); },
  chatwith: el => { openThread(el.dataset.uid); location.hash = "#/admin/messages"; },
  openchat: el => { openThread(el.dataset.uid); $("#view").innerHTML = adminView(); renderChatList(); renderThread(); },
  backchat: () => { unsub("msgs"); S.activeChat = null; renderView(); },
  additem: () => itemModal(null),
  edititem: el => itemModal(el.dataset.id),
  rmimg: el => { S.editImages.splice(+el.dataset.k, 1); renderThumbs(); },
  delitem: async () => {
    if (!S.editId || !confirm("Delete this item for good?")) return;
    await deleteDoc(doc(db, "menu", S.editId)); closeModal(); toast("Item deleted.");
  },
  starter: async () => {
    const b = writeBatch(db);
    STARTER.forEach((it, k) => { const { id, ...rest } = it; b.set(doc(db, "menu", id), { ...rest, available: true, sort: k }); });
    await b.commit(); toast("Starter menu loaded. Please check the prices!");
  },
  refreshverify: async () => {
    try {
      await auth.currentUser.reload(); await auth.currentUser.getIdToken(true);
      S.user = auth.currentUser; watchOwner(); renderAll();
      toast(S.user.emailVerified ? "Email verified. You can claim ownership now." : "Still not verified. Check your inbox and spam folder.");
    } catch { toast("Could not refresh. Please log out and log in again."); }
  },
  claim: async () => {
    S.claimNote = "";
    try {
      await setDoc(doc(db, "settings", "owner"), { email: S.user.email.toLowerCase(), updatedAt: serverTimestamp() });
      await setDoc(doc(db, "settings", "store"), { ...DEFAULT_STORE }, { merge: true });
      watchOwner(); toast("You are now the owner.");
    } catch (e) { console.error(e); S.claimNote = "This account can't claim ownership (wrong email, not verified, or an owner already exists)."; renderView(); }
  }
};

document.addEventListener("click", e => {
  const modal = $("#modal"), drawer = $("#drawer");
  if (e.target === modal) return closeModal();
  if (e.target === drawer) return closeDrawer();
  const el = e.target.closest("[data-act]"); if (!el) return;
  if (el.tagName === "A" && el.getAttribute("href") === "#") e.preventDefault();
  const fn = actions[el.dataset.act]; if (fn) { fn(el, e); if (el.dataset.act === "close" && el.tagName === "A") closeModal(); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeModal(); closeDrawer(); } });
document.addEventListener("change", e => {
  if (e.target.closest("form[data-form=checkout]")) syncCheckout();
  if (e.target.id === "photo") addPhotos(e.target);
});
$("#q").addEventListener("input", e => { S.q = e.target.value; renderView(); });

async function addPhotos(input) {
  const err = $("#itemErr"); err.textContent = "";
  for (const f of input.files) {
    if (S.editImages.length >= 4) { err.textContent = "Up to 4 photos per item."; break; }
    try { S.editImages.push(await compress(f)); } catch { err.textContent = "Could not read one of the photos."; }
  }
  input.value = ""; renderThumbs();
}

const forms = {
  async auth(f) {
    const v = Object.fromEntries(new FormData(f)); const btn = f.querySelector("button"); btn.disabled = true;
    try {
      if (S.authMode === "up") {
        const cred = await createUserWithEmailAndPassword(auth, v.email.trim(), v.password);
        await updateProfile(cred.user, { displayName: v.name.trim() });
        sendEmailVerification(cred.user).catch(() => { });
        toast("Account created! We sent a verification email.");
      } else await signInWithEmailAndPassword(auth, v.email.trim(), v.password);
    } catch (e) { btn.disabled = false; showAuthError(AUTH_ERR[e.code] ?? "Something went wrong. Please try again."); }
  },
  checkout: f => placeOrder(f),
  async chat(f) {
    const input = f.elements.text; const text = input.value; if (!text.trim()) return; input.value = "";
    try { await sendMessage(f.dataset.uid, text, S.isOwner && S.view === "admin" ? "owner" : "customer"); }
    catch (e) { console.error(e); input.value = text; toast("Message not sent. Please try again."); }
  },
  async item(f) {
    const v = Object.fromEntries(new FormData(f)); const err = $("#itemErr");
    if (!S.editImages.length) { err.textContent = "Please add at least one photo."; return; }
    const data = {
      name: v.name.trim(), desc: (v.desc || "").trim(), price: Number(v.price), unit: (v.unit || "").trim(),
      category: v.category.trim(), available: !!v.available, images: S.editImages
    };
    if (JSON.stringify(data).length > 900000) { err.textContent = "Photos are too large. Remove one and try again."; return; }
    try {
      if (S.editId) await setDoc(doc(db, "menu", S.editId), data, { merge: true });
      else await addDoc(collection(db, "menu"), { ...data, sort: Date.now() });
      closeModal(); toast("Saved.");
    } catch (e) { console.error(e); err.textContent = "Could not save. Please try again."; }
  },
  async settings(f) {
    const v = Object.fromEntries(new FormData(f));
    try {
      await setDoc(doc(db, "settings", "store"), {
        ordersOpen: !!v.ordersOpen, phone: v.phone.trim(), gcash: v.gcash.trim(), maya: v.maya.trim(),
        pickupAddress: v.pickupAddress.trim(), deliveryNote: v.deliveryNote.trim()
      }, { merge: true });
      toast("Settings saved.");
    } catch { toast("Could not save settings."); }
  },
  async transfer(f) {
    const email = new FormData(f).get("email").trim().toLowerCase();
    if (!/^[^@\s]+@gmail\.com$/.test(email)) return toast("Please enter a Gmail address.");
    if (email === S.user.email.toLowerCase()) return toast("That's already your email.");
    if (!confirm(`Transfer ownership to ${email}?\n\nYou will lose access to the dashboard immediately.`)) return;
    try { await updateDoc(doc(db, "settings", "owner"), { email, updatedAt: serverTimestamp() }); toast("Ownership transferred to " + email); }
    catch { toast("Transfer failed."); }
  }
};
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-form]"); if (!f) return;
  e.preventDefault(); forms[f.dataset.form]?.(f);
});

/* ====================================================================
   Go
==================================================================== */
route();
