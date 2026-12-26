const CACHE = "invest-mask-7";
const ASSETS = [
  "./",
  "app.js",
  "core.js",
  "index.html",
  "readers.js",
  "style.css",
  "manifest.webmanifest",
  "icon.png",
  "vendor/cmaps/Adobe-Korea1-0.bcmap",
  "vendor/cmaps/Adobe-Korea1-1.bcmap",
  "vendor/cmaps/Adobe-Korea1-2.bcmap",
  "vendor/cmaps/Adobe-Korea1-UCS2.bcmap",
  "vendor/cmaps/KSC-EUC-H.bcmap",
  "vendor/cmaps/KSC-EUC-V.bcmap",
  "vendor/cmaps/KSC-H.bcmap",
  "vendor/cmaps/KSC-Johab-H.bcmap",
  "vendor/cmaps/KSC-Johab-V.bcmap",
  "vendor/cmaps/KSC-V.bcmap",
  "vendor/cmaps/KSCms-UHC-H.bcmap",
  "vendor/cmaps/KSCms-UHC-HW-H.bcmap",
  "vendor/cmaps/KSCms-UHC-HW-V.bcmap",
  "vendor/cmaps/KSCms-UHC-V.bcmap",
  "vendor/cmaps/KSCpc-EUC-H.bcmap",
  "vendor/cmaps/KSCpc-EUC-V.bcmap",
  "vendor/cmaps/UniKS-UCS2-H.bcmap",
  "vendor/cmaps/UniKS-UCS2-V.bcmap",
  "vendor/cmaps/UniKS-UTF16-H.bcmap",
  "vendor/cmaps/UniKS-UTF16-V.bcmap",
  "vendor/cmaps/UniKS-UTF32-H.bcmap",
  "vendor/cmaps/UniKS-UTF32-V.bcmap",
  "vendor/cmaps/UniKS-UTF8-H.bcmap",
  "vendor/cmaps/UniKS-UTF8-V.bcmap",
  "vendor/LICENSE-pdfjs",
  "vendor/LICENSE-sheetjs",
  "vendor/pdf.min.mjs",
  "vendor/pdf.worker.min.mjs",
  "vendor/xlsx.full.min.js",
];

self.addEventListener("install", (event) => {
  const requests = ASSETS.map((url) => new Request(url, { cache: "no-cache" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("invest-mask-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// 네트워크 우선, 끊기면 저장본. no-cache: GitHub Pages max-age=600 → 없으면 10분간 옛 버전
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(fetch(event.request, { cache: "no-cache" }).catch(() => caches.match(event.request, { ignoreSearch: true })));
});
