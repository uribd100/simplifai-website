"use strict";
const CACHE = "tik-home-lock-210f4c5bac3f";
self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.add(new Request("./", {cache: "reload"}))).then(() => self.skipWaiting())));
// only this game's old copies are removed: other pages may share the origin
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("tik-home-lock-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(caches.open(CACHE).then(c => c.match("./")).then(r => r || fetch(e.request)));
});
