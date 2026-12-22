const CACHE = "monster-vendedor-v11";
const ASSETS = [
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js",
  "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.wasm",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"
];
 
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        ASSETS.map((url) =>
          fetch(url).then((r) => cache.put(url, r)).catch(() => {})
        )
      )
    )
  );
  self.skipWaiting();
});
 
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});
 
/* ---------------- Recordatorio de backup (día 18) en segundo plano ----------------
   Usa la misma IndexedDB "monster-reminder-meta" que la página, para
   no repetir el aviso dentro del mismo ciclo. Si el navegador nunca
   dispara "periodicsync" (iOS, o poco uso de la app), el aviso igual
   sale al abrir la app gracias al chequeo que hace index.html. */
const REMINDER_DB = "monster-reminder-meta";
function reminderDbOpen(){
  return new Promise((res, rej) => {
    const req = indexedDB.open(REMINDER_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
function reminderGet(key){
  return reminderDbOpen().then((db) => new Promise((res, rej) => {
    const tx = db.transaction("kv", "readonly");
    const r = tx.objectStore("kv").get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
function reminderSet(key, value){
  return reminderDbOpen().then((db) => new Promise((res, rej) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  }));
}
function closingCycleKey(){
  const now = new Date();
  let year = now.getFullYear(), month = now.getMonth() + 1;
  if (now.getDate() > 19){ month += 1; if (month > 12){ month = 1; year += 1; } }
  return `${year}-${month}`;
}
async function checkBackupReminder(){
  const day = new Date().getDate();
  if (day < 17 || day > 19) return; // fuera de la ventana de aviso
  const cycleKey = closingCycleKey();
  const last = await reminderGet("lastReminderCycle");
  if (last === cycleKey) return; // ya se avisó este ciclo
  await self.registration.showNotification("Monster — Recordatorio de backup", {
    body: "El ciclo cierra el día 19. Exportá un backup antes de que cambie el mes para no perder datos.",
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: "backup-reminder"
  });
  await reminderSet("lastReminderCycle", cycleKey);
}
self.addEventListener("periodicsync", (event) => {
  if (event.tag === "backup-reminder"){
    event.waitUntil(checkBackupReminder());
  }
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clientsArr) => {
      const existing = clientsArr.find((c) => c.url.includes("index.html") || c.url.endsWith("/"));
      if (existing) return existing.focus();
      return self.clients.openWindow("./index.html");
    })
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const isHTML =
    req.mode === "navigate" ||
    (req.headers.get("accept") || "").includes("text/html");
 
  // HTML: siempre intenta la red primero, así los cambios de index.html
  // se ven de inmediato. Si no hay internet, usa el último que quedó en caché.
  if (isHTML) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }
 
  // Todo lo demás (librerías, íconos, manifest): cache-first para que
  // cargue rápido y funcione offline, ya que casi no cambia.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => cached);
    })
  );
});
