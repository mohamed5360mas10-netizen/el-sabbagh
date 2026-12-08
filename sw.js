// Service Worker - مكتب الصباغ للمحاماة (المرحلة 2: العمل الكامل بدون نت)
const CACHE_NAME = "el-sabbagh-v4-offline";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./icon.png",
  "./manifest.json",
  "./manifest.json?v=5"
];

const EXTERNAL_PRECACHE = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js",
  "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap"
];

const BYPASS_HOSTS = [
  "firestore.googleapis.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "firebaseinstallations.googleapis.com",
  "firebaselogging-pa.googleapis.com",
  "www.googleapis.com"
];

const CACHEABLE_EXTERNAL_HOSTS = [
  "www.gstatic.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // تخزين ملفات التطبيق الأساسية
    await Promise.allSettled(
      CORE_ASSETS.map((url) => cache.add(new Request(url, { cache: "reload" })))
    );
    // تخزين مكتبات Firebase والخطوط مسبقاً للعمل في وضع الطيران
    await Promise.allSettled(
      EXTERNAL_PRECACHE.map(async (url) => {
        try {
          const resp = await fetch(url, { mode: "cors" });
          if (resp && resp.ok) await cache.put(url, resp);
        } catch (_) {}
      })
    );
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // عدم التدخل في اتصالات قاعدة البيانات والمصادقة (Firebase يديرها محلياً عبر IndexedDB)
  if (BYPASS_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith("." + h))) {
    return;
  }

  // 1. صفحات التطبيق (Navigation / HTML): الشبكة أولاً لتحديث التطبيق فوراً، والكاش عند انقطاع النت
  if (req.mode === "navigate" || (url.origin === self.location.origin && (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html")))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put("./index.html", fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch (_) {
        const cached = await cache.match("./index.html") || await cache.match("./") || await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        return new Response(
          '<html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:40px;background:#070707;color:#fff;"><h2>🟠 لا يوجد اتصال بالإنترنت</h2><p>افتح التطبيق مرة واحدة بوجود إنترنت لحفظه على جهازك.</p></body></html>',
          { headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  // 2. ملفات Firebase SDK والخطوط: الكاش أولاً لسرعة فورية وتشغيل كامل بدون نت
  if (CACHEABLE_EXTERNAL_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const resp = await fetch(req);
        if (resp && (resp.ok || resp.type === "opaque")) {
          cache.put(req, resp.clone()).catch(() => {});
        }
        return resp;
      } catch (_) {
        return new Response("", { status: 504, statusText: "Offline" });
      }
    })());
    return;
  }

  // 3. باقي ملفات نفس الموقع (الأيقونة وملف manifest): الكاش مع التحديث في الخلفية
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req) || await cache.match(req, { ignoreSearch: true });
      const fetchPromise = fetch(req).then((resp) => {
        if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
        return resp;
      }).catch(() => null);
      return cached || (await fetchPromise) || new Response("", { status: 504 });
    })());
  }
});
