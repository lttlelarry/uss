const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  H = (s) => {
    let h = 5381;
    for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
    return h.toString(36);
  },
  rid = () => Math.random().toString(36).slice(2, 10),
  KEY = "duo2",
  SK = "duo2-session",
  TK = "duo2-typing",
  SEEN = "duo2-seen",
  ICON = {
    home: "🏠",
    people: "💞",
    msg: "💬",
    stalk: "👀",
    prof: "👤",
    set: "⚙️",
  },
  NAV = [
    ["home", "Home"],
    ["people", "Connect"],
    ["msg", "Messages"],
    ["stalk", "Stalk"],
    ["prof", "Profile"],
    ["set", "Settings"],
  ],
  REACT = ["❤️", "😂", "😮", "😢", "👍"],
  EMO = [
    ..."😀😂😍🥰😘😊😉😎🤩🥳😢😭😡🤔🙄😴🤗😇🙏👍👎👏🙌💪💖💕🧡💛💚💙💜🖤💔🔥✨🎉🌹🍕☕🎂🎁",
  ],
  THEMES = {
    pink: ["Light pink", "#d4577f"],
    brown: ["Cute brown", "#a56a43"],
  },
  CHATS = {
    rose: ["#d4577f", "#e47ba0"],
    cocoa: ["#a56a43", "#c28a62"],
    lilac: ["#7e5cc4", "#a285e0"],
    mint: ["#2f8a6d", "#4fae8f"],
  };
let actF = "all",
  toasted = "",
  enter = false,
  me = null,
  view = "home",
  lastBeat = 0,
  lastTyped = 0,
  rec = null,
  sig = "";
const urls = {};

/* ---------- data: two accounts only ---------- */
const person = (id, u, pw, name) => ({
  id,
  u,
  p: H(pw),
  name,
  bio: "",
  photo: "",
  nick: "",
  status: "",
  theme: "pink",
  chat: "rose",
});
const seed = () => ({
  users: [
    person("u1", "you", "changeme1", "You"),
    person("u2", "partner", "changeme2", "Partner"),
  ],
  conn: null,
  posts: [],
  msgs: [],
  since: "",
  stalks: { u1: { n: 0, last: "" }, u2: { n: 0, last: "" } },
});
function fix(d) {
  const s = seed();
  d.stalks ??= s.stalks;
  d.since ??= "";
  d.posts ??= [];
  d.msgs ??= [];
  d.cts ??= 0;
  d.sts ??= 0;
  d.users.forEach((u) => Object.assign(u, { ...s.users[0], ...u }));
  d.msgs.forEach((m) => (m.id ??= H(m.f + m.d)));
  d.posts.forEach((p) => {
    p.r ??= {};
    p.c ??= [];
    p.c.forEach((c) => (c.id ??= H(c.f + c.d)));
  });
  if (!d.acts) {
    d.acts = [
      ...d.posts.flatMap((p) => [
        {
          id: "bp" + p.id,
          k: "post",
          f: p.f,
          d: p.d,
          t: (p.x || "").slice(0, 60),
        },
        ...p.c.map((c) => ({
          id: "bc" + c.id,
          k: "comment",
          f: c.f,
          d: c.d,
          t: c.x.slice(0, 60),
        })),
      ]),
      ...d.msgs.map((m) => ({
        id: "bm" + m.id,
        k: "msg",
        f: m.f,
        d: m.d,
        s: m.m ? { audio: "voice", video: "video" }[m.m.t] || "photo" : "text",
        t: (m.x || "").slice(0, 60),
      })),
    ];
  }
  return d;
}
let db,
  raw = localStorage.getItem(KEY);
try {
  db = JSON.parse(raw);
} catch {}
if (!db) {
  try {
    const o = JSON.parse(localStorage.getItem("duo1"));
    if (o) db = { ...seed(), ...o };
  } catch {}
}
db = fix(db || seed());
let quiet = false;
const save = () => {
  try {
    raw = JSON.stringify(db);
    localStorage.setItem(KEY, raw);
  } catch {
    toast("Storage is full. Try a smaller file.");
  }
  if (!quiet) syncSend();
};
function load() {
  try {
    const r = localStorage.getItem(KEY);
    if (r && r !== raw) {
      raw = r;
      db = fix(JSON.parse(r));
      me = db.users.find((u) => u.id === me.id) || me;
      return true;
    }
  } catch {}
  return false;
}
const U = (id) => db.users.find((u) => u.id === id) || { name: "Unknown" },
  other = () => db.users.find((u) => u.id !== me.id),
  linked = () => db.conn && db.conn.st === "connected",
  nm = (u) => (u.id === me.id ? u.name : me.nick || u.name),
  when = (d) =>
    new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
  rel = (t) => {
    const m = Math.floor((Date.now() - t) / 6e4);
    return m < 1
      ? "moments"
      : m < 60
        ? m + " min"
        : m < 1440
          ? Math.floor(m / 60) + " h"
          : Math.floor(m / 1440) + " d";
  },
  psig = () => JSON.stringify(db.posts.map((p) => [p.id, p.r, p.c.length]));
const avatar = (u, size = "") =>
  `<span class="av ${size}" style="--h:${parseInt(H(u.id), 36) % 360}">${u.photo ? `<img src="${u.photo}" alt="">` : esc((u.name || "?").trim().slice(0, 1).toUpperCase())}</span>`;
function toast(t) {
  const e = $("#toast");
  e.textContent = t;
  e.className = "show";
  clearTimeout(toast.k);
  toast.k = setTimeout(() => (e.className = ""), 4000);
}

/* ---------- status (active now / last seen) ---------- */
const seen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN)) || {};
  } catch {
    return {};
  }
};
function beat() {
  lastBeat = Date.now();
  try {
    localStorage.setItem(
      SEEN,
      JSON.stringify({ ...seen(), [me.id]: lastBeat }),
    );
  } catch {}
}
const statusLine = (u) => {
  if (u.id === me.id) return "";
  if (online()) return "🟢 Active now";
  const t = seen()[u.id];
  return t
    ? "Active " + rel(t) + " ago"
    : "Offline. Messages sync when you are both online.";
};

/* ---------- photos, GIFs, videos and voice live in IndexedDB ---------- */
const idb = new Promise((ok, no) => {
  const r = indexedDB.open("duo1-media", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("m");
  r.onsuccess = () => ok(r.result);
  r.onerror = no;
});
const putM = (id, b) =>
  idb.then(
    (d) =>
      new Promise((ok, no) => {
        const t = d.transaction("m", "readwrite");
        t.objectStore("m").put(b, id);
        t.oncomplete = ok;
        t.onerror = no;
      }),
  );
const getM = (id) =>
  idb.then(
    (d) =>
      new Promise((ok, no) => {
        const q = d.transaction("m").objectStore("m").get(id);
        q.onsuccess = () => ok(q.result);
        q.onerror = no;
      }),
  );
const shrink = (f) =>
  new Promise((ok) => {
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, 1200 / Math.max(im.width, im.height)),
        c = document.createElement("canvas");
      c.width = im.width * s;
      c.height = im.height * s;
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      c.toBlob(ok, "image/jpeg", 0.85);
    };
    im.onerror = () => ok(f);
    im.src = URL.createObjectURL(f);
  });
async function store(f) {
  const v = f.type.startsWith("video/");
  if (!v && !f.type.startsWith("image/")) throw "type";
  if (f.size > 2.5e7) throw "size";
  const id = rid();
  await putM(id, v || f.type === "image/gif" ? f : await shrink(f));
  return { id, t: v ? "video" : "image" };
}
const bad = (e) =>
  toast(
    e === "size"
      ? "That file is over 25 MB."
      : e === "type"
        ? "Choose a photo, GIF or video."
        : "Could not store that file.",
  );
const tag = (m) =>
  !m
    ? ""
    : m.t === "video"
      ? `<video data-mid="${m.id}" controls playsinline></video>`
      : m.t === "audio"
        ? `<audio data-mid="${m.id}" controls></audio>`
        : `<img data-mid="${m.id}" alt="">`;
function hydrate() {
  document.querySelectorAll("[data-mid]:not([src])").forEach(async (el) => {
    const id = el.dataset.mid;
    try {
      urls[id] ||= URL.createObjectURL(await getM(id));
      el.src = urls[id];
    } catch {
      el.alt = "Not available on this device";
    }
  });
}

/* ---------- sign in ---------- */
function auth(m = "") {
  document.documentElement.dataset.theme = "pink";
  $("#app").innerHTML =
    `<div class=auth><h1>Our Place</h1><p class=mute>A private space for two.</p>${m ? `<div class=alert>${esc(m)}</div>` : ""}<form onsubmit="return login(this)"><label>Username</label><input name=u required autofocus autocapitalize=none><label>Password</label><input name=p type=password required><div class=row><button class=b>Sign in</button></div></form></div>`;
}
function login(f) {
  const u = db.users.find(
    (x) => x.u === f.u.value.trim().toLowerCase() && x.p === H(f.p.value),
  );
  if (!u) {
    auth("Wrong username or password.");
    return false;
  }
  me = u;
  view = "home";
  enter = true;
  beat();
  render();
  return false;
}
const saveSession = () => {
  try {
    localStorage.setItem(SK, JSON.stringify({ uid: me.id, view }));
  } catch {}
};
function restoreSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SK)),
      u = s && db.users.find((x) => x.id === s.uid);
    if (!u) return false;
    me = u;
    view = s.view || "home";
    beat();
    render();
    return true;
  } catch {
    return false;
  }
}
function out() {
  me = null;
  try {
    localStorage.removeItem(SK);
  } catch {}
  if (peer) peer.destroy();
  peer = pc = null;
  typeUntil = 0;
  toasted = "";
  auth();
}
function go(v) {
  load();
  view = v;
  enter = true;
  if (v === "stalk" && linked()) {
    const s = db.stalks[other().id];
    s.n++;
    s.last = new Date().toISOString();
    act("stalk");
    save();
  }
  scrollTo({ top: 0 });
  render();
}

/* ---------- activity feed: every action is logged and shown to both of you ---------- */
const FEAT = {
    post: "home",
    react: "home",
    comment: "home",
    msg: "msg",
    connect: "people",
    since: "people",
    stalk: "stalk",
    profile: "prof",
    set: "set",
  },
  BADGE = { ...FEAT, stalk: "prof", profile: "stalk" },
  AI = {
    post: "📝",
    react: "❤️",
    comment: "💬",
    msg: "✉️",
    connect: "💞",
    since: "📅",
    stalk: "👀",
    profile: "👤",
    set: "⚙️",
  };
function act(k, o = {}) {
  db.acts.push({ id: rid(), k, f: me.id, d: new Date().toISOString(), ...o });
}
function lastSeen() {
  const key = "duo3-ls-" + me.id;
  try {
    const s = JSON.parse(localStorage.getItem(key));
    if (s) return s;
  } catch {}
  const n = new Date().toISOString(),
    s = Object.fromEntries(Object.keys(ICON).map((k) => [k, n]));
  try {
    localStorage.setItem(key, JSON.stringify(s));
  } catch {}
  return s;
}
function markSeen(v) {
  const s = lastSeen(),
    n = new Date().toISOString();
  (v === "act" ? Object.keys(ICON) : [v]).forEach((k) => (s[k] = n));
  try {
    localStorage.setItem("duo3-ls-" + me.id, JSON.stringify(s));
  } catch {}
}
function badges() {
  if (!me) return;
  markSeen(view);
  const ls = lastSeen();
  let total = 0;
  Object.keys(ICON).forEach((k) => {
    const n = db.acts.filter(
        (a) => a.f !== me.id && !a.p && BADGE[a.k] === k && a.d > ls[k],
      ).length,
      e = $(`[data-b="${k}"]`);
    total += n;
    if (e) {
      e.textContent = n > 9 ? "9+" : n;
      e.hidden = !n;
    }
  });
  const b = $("#bell");
  if (b) {
    b.textContent = total > 9 ? "9+" : total;
    b.hidden = !total;
  }
}
function actText(a) {
  const mine = a.f === me.id,
    you = mine ? "You" : nm(U(a.f)),
    of = mine ? nm(other()) + "’s" : "your";
  const T = {
    post: `${you} shared a post`,
    react: `${you} reacted ${a.e} to a post`,
    comment: `${you} commented on a post`,
    msg: `${you} sent ${{ voice: "a voice message", photo: "a photo", video: "a video" }[a.s] || "a message"}`,
    connect: {
      req: `${you} sent a connect request`,
      accept: `${you} accepted the connect request`,
      unlink: `${you} disconnected`,
    }[a.s],
    since: `${you} set the together date`,
    stalk: `${you} viewed ${of} profile`,
    profile: `${you} updated ${mine ? "your" : "their"} ${a.s}`,
    set: `You changed ${a.s}`,
  };
  return T[a.k] || "";
}

/* ---------- shell ---------- */
function render() {
  document.documentElement.dataset.theme = me.theme;
  saveSession();
  sig = psig();
  const items = NAV.map(
    ([k, l]) =>
      `<button class="${k === view ? "on" : ""}" onclick="go('${k}')"><i>${ICON[k]}</i>${l}<em class=badge data-b="${k}" hidden></em></button>`,
  ).join("");
  $("#app").innerHTML =
    `<div class=shell><aside class=side><div class=brand><span class=logo>Us</span><b>Our Place</b><button class=bellb onclick="go('act')" title="Activity">🔔<em id=bell hidden></em></button></div><button class=me onclick="go('prof')">${avatar(me)}<span><b>${esc(me.name)}</b><small>View profile</small></span></button><nav>${items}</nav><button class=signout onclick="out()">Sign out</button></aside><main class="${enter ? "enter" : ""}">${V[view]()}</main></div>`;
  enter = false;
  hydrate();
  badges();
  if (view === "msg") updateChat(true);
}
const needLink = (t) =>
  `<h2>${t}</h2><div class=card><h3>Connect first</h3><p class=mute>You and ${esc(other().name)} need to be connected for this.</p><button class=b onclick="go('people')">Go to Connect</button></div>`;
const postHtml = (
  p,
) => `<div class=card><div class=who>${avatar(U(p.f))}<span><b>${esc(nm(U(p.f)))}</b><br><small>${when(p.d)}</small></span></div>${p.x ? `<p class=cap>${esc(p.x)}</p>` : ""}${tag(p.m)}
<div class=reacts>${REACT.map((e) => {
  const n = Object.values(p.r).filter((v) => v === e).length;
  return `<button class="rx ${p.r[me.id] === e ? "on" : ""}" onclick="react('${p.id}','${e}')">${e}${n ? " " + n : ""}</button>`;
}).join("")}</div>
${p.c.map((c) => `<p class=cm><b>${esc(nm(U(c.f)))}</b> ${esc(c.x)}</p>`).join("")}
<form class=row onsubmit="return comment(this,'${p.id}')"><input name=x placeholder="Write a comment" required><button class="b g">Send</button></form></div>`;
const days = () =>
  db.since
    ? Math.max(0, Math.floor((Date.now() - new Date(db.since)) / 864e5))
    : null;

const V = {
  home() {
    if (!linked()) return needLink("Home");
    const s = db.stalks[me.id],
      o = other();
    return `<h2>Home</h2>${s.n ? `<div class=card>👀 <b>${esc(nm(o))}</b> has viewed your profile <b>${s.n}</b> time${s.n > 1 ? "s" : ""}. Last: ${when(s.last)}</div>` : ""}
<div class=card><form onsubmit="return post(this)"><div class=who>${avatar(me)}<input name=x placeholder="Share an update, ${esc(me.name)}"></div><div class=row><label class="b g">📷 Photo / video<input type=file name=f accept="image/*,video/*" hidden onchange="this.form.querySelector('.fn').textContent=this.files[0]?this.files[0].name:''"></label><span class="fn mute"></span><button class=b>Post</button></div></form></div>
${db.posts.slice().reverse().map(postHtml).join("") || "<p class=mute>No posts yet. Share the first one.</p>"}`;
  },
  people() {
    const o = other(),
      c = db.conn,
      d = days();
    const a = !c
      ? `<button class=b onclick="req()">Connect</button>`
      : c.st === "connected"
        ? `<span class="tag ok">Connected</span> <button class=b onclick="go('msg')">Message</button> <button class="b g" onclick="go('stalk')">Stalk 👀</button> <button class="b g" onclick="unlink()">Disconnect</button>`
        : c.from === me.id
          ? `<span class="tag warn">Request sent</span> <button class="b g" onclick="unlink()">Cancel</button>`
          : `<button class=b onclick="accept()">Accept</button> <button class="b g" onclick="unlink()">Decline</button>`;
    return `<h2>Connect</h2>${code() ? "" : "<div class=alert>Set a pairing code in Settings so your devices can sync.</div>"}<div class=card><div class=who>${avatar(o, "lg")}<span><h3>${esc(nm(o))}</h3><p class=mute>${statusLine(o)}</p>${o.status ? `<p>💭 ${esc(o.status)}</p>` : ""}</span></div><div class=row>${a}</div>${linked() && c.at ? `<small class=mute>Connected since ${when(c.at)}</small>` : ""}</div>
${linked() ? `<div class=card><h3>Together</h3><p class=big>${d === null ? "💞" : "💞 " + d + " days"}</p><form onsubmit="return setSince(this)" class=row><input type=date name=d value="${db.since}" required><button class="b g">Save date</button></form><small class=mute>Pick the day you got together.</small></div>` : ""}`;
  },
  msg() {
    if (!linked()) return needLink("Messages");
    const o = other(),
      th = thread(),
      [c1, c2] = CHATS[me.chat];
    return `<h2>Messages</h2><div class="card chat" style="--c1:${c1};--c2:${c2}"><div class=chat-head>${avatar(o)}<span><b>${esc(nm(o))}</b><br><small id=st>${statusLine(o)}</small></span></div>
<div class=msgs id=thread data-n="${th.length}">${th.map(bub).join("")}</div><div id=typing class=typing></div>
<div id=emo class=emo hidden>${EMO.map((e) => `<button type=button onclick="addEmo('${e}')">${e}</button>`).join("")}</div>
<form onsubmit="return send()" class=composer><label class="b g ic" title="Photo, GIF or video">📎<input type=file accept="image/*,video/*" onchange="attach(this)" hidden></label>
<button type=button class="b g ic" onclick="$('#emo').hidden=!$('#emo').hidden">😊</button><button type=button class="b g ic" title="Voice message" onclick="mic(this)">🎤</button>
<input name=x id=mi placeholder="Aa" autocomplete=off oninput="typing()"><button class=b>Send</button></form></div>`;
  },
  act() {
    const ls = lastSeen(),
      F = {
        all: "All",
        home: "Home",
        people: "Connect",
        msg: "Messages",
        stalk: "Stalk",
        prof: "Profile",
        set: "Settings",
      };
    const rows = db.acts
      .filter(
        (a) =>
          (!a.p || a.f === me.id) && (actF === "all" || FEAT[a.k] === actF),
      )
      .reverse();
    return `<h2>Activity</h2><div class=chips>${Object.entries(F)
      .map(
        ([k, l]) =>
          `<button class="chip ${k === actF ? "on" : ""}" onclick="actF='${k}';render()">${l}</button>`,
      )
      .join("")}</div>
${rows.map((a) => `<div class="card act ${a.f !== me.id && a.d > ls[BADGE[a.k]] ? "new" : ""}" onclick="go('${a.k === "stalk" ? (a.f === me.id ? "people" : "prof") : FEAT[a.k]}')"><span class=ai>${AI[a.k]}</span><span>${esc(actText(a))}${a.t ? `<br><span class=mute>${esc(a.t)}</span>` : ""}<br><small class=mute>${when(a.d)}</small></span></div>`).join("") || "<p class=mute>Nothing here yet. New activity shows up as it happens.</p>"}`;
  },
  stalk() {
    if (!linked()) return needLink("Stalk");
    const o = other(),
      ps = db.posts.filter((p) => p.f === o.id).reverse();
    return `<h2>Stalk 👀</h2><div class=card><div class=cover></div><div class=pf>${avatar(o, "xl")}<h3>${esc(nm(o))}</h3><p class=mute>${statusLine(o)}</p>${o.status ? `<p>💭 ${esc(o.status)}</p>` : ""}<p class=mute>${esc(o.bio || "No bio yet.")}</p></div><small class=mute>${esc(o.name)} can see how many times you open this page.</small></div>${ps.map(postHtml).join("") || "<p class=mute>No posts yet.</p>"}`;
  },
  prof() {
    const s = db.stalks[me.id];
    return `<h2>Profile</h2><div class=card><div class=cover></div><div class=pf><label class=tap title="Change picture">${avatar(me, "xl")}<span class=cam>📷</span><input type=file accept="image/*" hidden onchange="upPhoto(this)"></label><h3>${esc(me.name)}</h3>${me.status ? `<p>💭 ${esc(me.status)}</p>` : ""}<p class=mute>${esc(me.bio || "No bio yet.")}</p><small class=mute>Tap your picture to change it.</small></div></div>
<div class=card><h3>Edit profile</h3><form onsubmit="return saveProf(this)"><label>Name</label><input name=name value="${esc(me.name)}" required><label>Bio</label><textarea name=bio rows=2>${esc(me.bio)}</textarea><label>Status</label><input name=status value="${esc(me.status)}" maxlength=60 placeholder="What's on your mind?"><div class=row><button class=b>Save profile</button></div></form></div>
<div class=card><h3>👀 Profile views</h3><p>${s.n ? `${esc(nm(other()))} viewed your profile <b>${s.n}</b> time${s.n > 1 ? "s" : ""}. Last: ${when(s.last)}` : "No views yet."}</p></div>`;
  },
  set() {
    const sw = (obj, cur, fn) =>
      Object.entries(obj)
        .map(
          ([k, v]) =>
            `<button class="sw ${k === cur ? "on" : ""}" title="${k}" style="background:${Array.isArray(v) ? (v[1].startsWith("#") && v.length === 2 && typeof v[0] === "string" && v[0].startsWith("#") ? `linear-gradient(135deg,${v[0]},${v[1]})` : v[1]) : v}" onclick="${fn}('${k}')"></button>`,
        )
        .join("");
    return `<h2>Settings</h2>${syncCard()}<div class=card><h3>Color theme</h3><p class=mute>${THEMES[me.theme][0]}</p><div class=row>${sw(THEMES, me.theme, "setTheme")}</div></div>
<div class=card><h3>Chat color</h3><div class=row>${sw(CHATS, me.chat, "setChat")}</div></div>
<div class=card><h3>Nickname for ${esc(other().name)}</h3><form onsubmit="return setNick(this)" class=row><input name=n value="${esc(me.nick)}" placeholder="Babe, love, ..." maxlength=24><button class="b g">Save</button></form></div>
<div class=card><h3>Password</h3><form onsubmit="return pw(this)"><label>Current password</label><input name=o type=password required><label>New password (8+ characters)</label><input name=n type=password minlength=8 required><div class=row><button class=b>Change password</button></div></form></div>
<div class=card><h3>Backup</h3><p class=mute>Saves everything: posts, messages, profiles, photos, videos and voice. Keep a copy somewhere safe, and use it to restore or move to a new device.</p><div class=row><button class="b g" onclick="backup()">Download backup</button><input type=file accept=".json" onchange="restore(this)"></div></div>`;
  },
};

/* ---------- home actions ---------- */
function post(f) {
  doPost(f);
  return false;
}
async function doPost(f) {
  const file = f.f.files[0],
    x = f.x.value.trim();
  if (!x && !file) return toast("Add a caption, photo or video.");
  let m = null;
  try {
    if (file) m = await store(file);
  } catch (e) {
    return bad(e);
  }
  load();
  db.posts.push({
    id: rid(),
    f: me.id,
    x,
    d: new Date().toISOString(),
    m,
    r: {},
    c: [],
  });
  act("post", {
    t: x.slice(0, 60) || (m.t === "video" ? "🎬 Video" : "📷 Photo"),
  });
  save();
  toast("Posted.");
  render();
}
function react(id, e) {
  load();
  const p = db.posts.find((x) => x.id === id);
  if (p.r[me.id] === e) delete p.r[me.id];
  else {
    p.r[me.id] = e;
    act("react", { e, t: p.x.slice(0, 60) });
  }
  save();
  render();
}
function comment(f, id) {
  load();
  const x = f.x.value;
  db.posts
    .find((q) => q.id === id)
    .c.push({ id: rid(), f: me.id, x, d: new Date().toISOString() });
  act("comment", { t: x.slice(0, 60) });
  save();
  render();
  return false;
}

/* ---------- connect actions ---------- */
function req() {
  load();
  db.cts = Date.now();
  db.conn = { from: me.id, to: other().id, st: "pending" };
  act("connect", { s: "req" });
  save();
  toast("Request sent.");
  render();
}
function accept() {
  load();
  db.cts = Date.now();
  db.conn.st = "connected";
  db.conn.at = new Date().toISOString();
  act("connect", { s: "accept" });
  save();
  toast("You are connected.");
  render();
}
function unlink() {
  load();
  db.cts = Date.now();
  db.conn = null;
  act("connect", { s: "unlink" });
  save();
  render();
}
function setSince(f) {
  db.since = f.d.value;
  db.sts = Date.now();
  act("since", { t: f.d.value });
  save();
  toast("Saved.");
  render();
  return false;
}

/* ---------- Messenger-style chat ---------- */
const thread = () => {
  const o = other();
  return db.msgs.filter(
    (m) => (m.f === me.id && m.to === o.id) || (m.f === o.id && m.to === me.id),
  );
};
const bub = (m) =>
  `<div class="line ${m.f === me.id ? "mine" : ""}">${m.f === me.id ? "" : avatar(U(m.f), "sm")}<div class=bub>${tag(m.m)}${m.x ? `<span>${esc(m.x)}</span>` : ""}<small>${new Date(m.d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></div></div>`;
function updateChat(scroll) {
  const t = $("#thread");
  if (!t) return;
  const th = thread(),
    n = +t.dataset.n,
    near = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
  if (th.length > n) {
    t.insertAdjacentHTML("beforeend", th.slice(n).map(bub).join(""));
    t.dataset.n = th.length;
    hydrate();
  }
  if (scroll || near) t.scrollTop = t.scrollHeight;
  $("#st").textContent = statusLine(other());
  $("#typing").innerHTML = isTyping()
    ? `${avatar(other(), "sm")}<span class=dots><i></i><i></i><i></i></span>${esc(nm(other()))} is typing…`
    : "";
}
function typing() {
  const n = Date.now();
  if (n - lastTyped < 1500) return;
  lastTyped = n;
  tx({ t: "ty" });
}
function isTyping() {
  return typeUntil > Date.now();
}
function push(media) {
  load();
  const i = $("#mi"),
    x = i.value.trim();
  if (!x && !media) return;
  db.msgs.push({
    id: rid(),
    f: me.id,
    to: other().id,
    x,
    d: new Date().toISOString(),
    m: media,
  });
  act("msg", {
    s: media ? { audio: "voice", video: "video" }[media.t] || "photo" : "text",
    t: x.slice(0, 60),
  });
  save();
  i.value = "";
  lastTyped = 0;
  updateChat(true);
}
function send() {
  push(null);
  return false;
}
function addEmo(e) {
  const i = $("#mi"),
    s = i.selectionStart ?? i.value.length;
  i.setRangeText(e, s, i.selectionEnd ?? s, "end");
  i.focus();
  typing();
}
async function attach(input) {
  const f = input.files[0];
  input.value = "";
  if (!f) return;
  try {
    push(await store(f));
  } catch (e) {
    bad(e);
  }
}
async function mic(btn) {
  if (rec) return rec.stop();
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true }),
      ch = [];
    rec = new MediaRecorder(st);
    rec.ondataavailable = (e) => ch.push(e.data);
    rec.onstop = async () => {
      st.getTracks().forEach((t) => t.stop());
      rec = null;
      btn.classList.remove("rec");
      const b = new Blob(ch, { type: ch[0]?.type || "audio/webm" });
      if (b.size < 500) return;
      const id = rid();
      await putM(id, b);
      push({ id, t: "audio" });
    };
    rec.start();
    btn.classList.add("rec");
    toast("Recording… tap 🎤 again to send.");
  } catch {
    toast("The microphone is blocked or not available.");
  }
}

/* ---------- profile and settings actions ---------- */
function saveProf(f) {
  const n = f.name.value.trim() || me.name,
    st = f.status.value.trim();
  if (n !== me.name) act("profile", { s: "name" });
  if (f.bio.value !== me.bio) act("profile", { s: "bio" });
  if (st !== me.status) act("profile", { s: "status", t: st });
  me.name = n;
  me.bio = f.bio.value;
  me.status = st;
  save();
  toast("Profile saved.");
  render();
  return false;
}
function upPhoto(input) {
  const file = input.files[0];
  if (!file) return;
  shrink(file).then((b) => {
    const r = new FileReader();
    r.onload = () => {
      me.photo = r.result;
      act("profile", { s: "picture" });
      save();
      render();
      toast("Picture updated.");
    };
    r.readAsDataURL(b);
  });
}
const setTheme = (t) => {
  me.theme = t;
  act("set", { p: 1, s: "the color theme" });
  save();
  render();
};
const setChat = (c) => {
  me.chat = c;
  act("set", { p: 1, s: "the chat color" });
  save();
  render();
};
function setNick(f) {
  me.nick = f.n.value.trim();
  act("set", { p: 1, s: "your nickname for " + other().name });
  save();
  toast("Nickname saved.");
  render();
  return false;
}
function pw(f) {
  if (H(f.o.value) !== me.p) {
    toast("Current password is wrong.");
    return false;
  }
  me.p = H(f.n.value);
  save();
  toast("Password changed.");
  f.reset();
  return false;
}
async function backup() {
  const ids = [...db.msgs, ...db.posts]
      .map((x) => x.m && x.m.id)
      .filter(Boolean),
    media = {};
  for (const id of new Set(ids)) {
    const b = await getM(id).catch(() => null);
    if (b)
      media[id] = {
        url: await new Promise((ok) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.readAsDataURL(b);
        }),
      };
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ ...db, media })], { type: "application/json" }),
  );
  a.download =
    "our-place-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  toast("Backup downloaded.");
}
async function restore(input) {
  const file = input.files[0];
  if (!file) return;
  try {
    const { media = {}, ...d } = JSON.parse(await file.text());
    if (!d.users || d.users.length !== 2) throw 0;
    for (const [id, m] of Object.entries(media))
      await putM(id, await (await fetch(m.url)).blob());
    db = fix(d);
    me = db.users.find((u) => u.id === me.id) || db.users[0];
    save();
    render();
    toast("Backup restored.");
  } catch {
    toast("That is not a valid backup file.");
  }
}

/* ---------- live updates (no refresh needed) ---------- */
function tick() {
  if (!me) {
    /* another tab signed in: follow it */
    try {
      const r = localStorage.getItem(KEY);
      if (r && r !== raw) {
        raw = r;
        db = fix(JSON.parse(r));
      }
    } catch {}
    if (localStorage.getItem(SK)) restoreSession();
    return;
  }
  /* another tab signed out: follow it */
  if (!localStorage.getItem(SK)) return out();
  startSync();
  const m0 = db.msgs.length,
    p0 = db.posts.length,
    ch = load();
  if (Date.now() - lastBeat > 5000) {
    beat();
    tx({ t: "hb" });
    link();
  }
  after(m0, p0, ch);
}
function after(m0, p0, ch) {
  const idle = !document.activeElement.matches("input,textarea"),
    a = db.acts.filter((x) => x.f !== me.id && !x.p).pop();
  if (a && a.d > toasted) {
    if (toasted && view !== "msg") toast(AI[a.k] + " " + actText(a));
    toasted = a.d;
  }
  if (view === "msg") {
    updateChat();
    return badges();
  }
  if (idle && ch && (view === "act" || (view === "home" && psig() !== sig)))
    render();
  else if (idle && view === "people" && (ch || Date.now() - lastBeat < 1500))
    render();
  badges();
}
/* ---------- device-to-device sync: WebRTC through PeerJS, no backend of our own ---------- */
const CODE = "duo3-code",
  asked = new Set();
let lastStart = 0,
  warned = false,
  peer = null,
  pc = null,
  typeUntil = 0,
  lastTry = 0;
const code = () => localStorage.getItem(CODE) || "",
  pid = (id) => "ourplace" + code() + id,
  online = () => !!(pc && pc.open),
  tx = (x) => {
    try {
      if (online()) pc.send(x);
    } catch {}
  },
  syncSend = () => {
    clearTimeout(syncSend.k);
    syncSend.k = setTimeout(() => tx({ t: "s", db: snap() }), 300);
  },
  touch = () => {
    try {
      localStorage.setItem(
        SEEN,
        JSON.stringify({ ...seen(), [other().id]: Date.now() }),
      );
    } catch {}
  },
  un = (a, b) => {
    const m = new Map(a.map((x) => [x.id, x]));
    b.forEach((x) => m.has(x.id) || m.set(x.id, x));
    return [...m.values()].sort((x, y) => (x.d < y.d ? -1 : 1));
  };
const snap = () => ({ ...db, acts: db.acts.filter((a) => !a.p) });
/* each person is the source of truth for their own profile, reactions and stalk count */
function merge(r) {
  const o = other(),
    ru = r.users.find((u) => u.id === o.id);
  if (ru) Object.assign(o, ru);
  db.msgs = un(db.msgs, r.msgs);
  db.acts = un(db.acts, r.acts || []);
  const mine = new Map(db.posts.map((p) => [p.id, p]));
  r.posts.forEach((rp) => {
    const p = mine.get(rp.id);
    if (!p) return db.posts.push(rp);
    rp.r[o.id] ? (p.r[o.id] = rp.r[o.id]) : delete p.r[o.id];
    p.c = un(p.c, rp.c);
  });
  db.posts.sort((a, b) => (a.d < b.d ? -1 : 1));
  if (r.stalks[me.id]) db.stalks[me.id] = r.stalks[me.id];
  if (r.cts > db.cts) {
    db.conn = r.conn;
    db.cts = r.cts;
  }
  if (r.sts > db.sts) {
    db.since = r.since;
    db.sts = r.sts;
  }
}
function startSync() {
  if (peer || !me || !code() || typeof Peer === "undefined") return;
  if (Date.now() - lastStart < 10000) return;
  lastStart = Date.now();
  peer = new Peer(pid(me.id));
  peer.on("open", link);
  peer.on("connection", (c) =>
    c.peer === pid(other().id) ? adopt(c) : c.close(),
  );
  peer.on("disconnected", () => peer && peer.reconnect());
  peer.on("error", (e) => {
    if (e.type !== "unavailable-id") return;
    if (!warned)
      toast(
        "This account is already open in another tab. This one will take over if that tab closes.",
      );
    warned = true;
    peer.destroy();
    peer = null;
  });
}
function link() {
  if (
    !peer ||
    !peer.open ||
    me.id !== "u1" ||
    online() ||
    Date.now() - lastTry < 6000
  )
    return;
  lastTry = Date.now();
  adopt(peer.connect(pid(other().id), { reliable: true }));
}
function adopt(c) {
  const ready = () => {
    if (pc && pc.open && pc !== c) pc.close();
    pc = c;
    touch();
    tx({ t: "s", db: snap() });
    toast("Connected to " + nm(other()));
    refreshLite();
  };
  c.open ? ready() : c.on("open", ready);
  c.on("data", onData);
  c.on("close", () => {
    if (pc === c) {
      pc = null;
      refreshLite();
    }
  });
  c.on("error", () => {});
}
function refreshLite() {
  if (view === "msg") updateChat();
  else if (
    ["people", "set"].includes(view) &&
    !document.activeElement.matches("input,textarea")
  )
    render();
}
function onData(d) {
  touch();
  if (d.t === "ty") {
    typeUntil = Date.now() + 3000;
    if (view === "msg") updateChat();
  }
  if (d.t === "s") {
    const m0 = db.msgs.length,
      p0 = db.posts.length;
    merge(fix(d.db));
    quiet = true;
    save();
    quiet = false;
    const t = $("#thread");
    if (t && db.msgs.length !== m0) {
      t.innerHTML = "";
      t.dataset.n = 0;
    }
    needMedia();
    after(m0, p0, true);
  }
  if (d.t === "need")
    d.ids.forEach(async (id) => {
      const b = await getM(id);
      if (b) tx({ t: "media", id, type: b.type, buf: await b.arrayBuffer() });
    });
  if (d.t === "media")
    putM(d.id, new Blob([d.buf], { type: d.type })).then(() => {
      delete urls[d.id];
      document
        .querySelectorAll(`[data-mid="${d.id}"]`)
        .forEach((el) => el.removeAttribute("src"));
      hydrate();
    });
}
async function needMedia() {
  const ids = [...db.msgs, ...db.posts]
      .map((x) => x.m && x.m.id)
      .filter((id) => id && !asked.has(id)),
    miss = [];
  for (const id of ids)
    if (!(await getM(id).catch(() => 1))) {
      miss.push(id);
      asked.add(id);
    }
  if (miss.length) tx({ t: "need", ids: miss });
}
function syncCard() {
  return `<div class=card><h3>Sync with ${esc(other().name)}</h3><p class=mute>${online() ? "🟢 Connected" : "⚪ Waiting. Open the site on both devices with the same code."}</p>
<form onsubmit="return setCode(this)" class=row><input name=c value="${esc(code())}" placeholder="Pairing code" pattern="[A-Za-z0-9]{8,}" title="8 or more letters or numbers" required><button class="b g">Save</button><button type=button class="b g" onclick="genCode()">New code</button></form>
<small class=mute>Use the same code on both devices. Treat it like a password.</small></div>`;
}
function useCode(c) {
  localStorage.setItem(CODE, c);
  if (peer) peer.destroy();
  peer = pc = null;
  startSync();
  render();
}
function setCode(f) {
  useCode(f.c.value.trim());
  toast("Pairing code saved.");
  return false;
}
function genCode() {
  useCode(
    Math.random().toString(36).slice(2, 8) +
      Math.random().toString(36).slice(2, 8),
  );
  toast("New code created. Send it to your partner.");
}

/* ask the browser not to clear our saved data */
try {
  navigator.storage && navigator.storage.persist && navigator.storage.persist();
} catch {}
setInterval(tick, 1000);
addEventListener("storage", tick);
restoreSession() || auth();