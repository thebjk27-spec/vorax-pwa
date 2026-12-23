
"use strict";

const CACHE_NAME = "vorax-cache-v1";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./ai-service.js",
  "./app.js",
  "./manifest.json"
];

// Installation et mise en cache des fichiers essentiels.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(async (asset) => {
          try {
            await cache.add(asset);
          } catch (error) {
            console.warn("Fichier non mis en cache :", asset);
          }
        })
      );

      await self.skipWaiting();
    })
  );
});

// Nettoyage des anciennes versions du cache.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();
    })
  );
});

// Chargement des fichiers depuis le cache ou le réseau.
self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Ne pas intercepter les requêtes vers d'autres sites.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);

      if (cached) {
        return cached;
      }

      try {
        const response = await fetch(request);

        if (response.ok && response.type === "basic") {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }

        return response;
      } catch (error) {
        // En mode hors connexion, afficher la page principale
        // uniquement pour les demandes de navigation.
        if (request.mode === "navigate") {
          const offlinePage = await caches.match("./index.html");

          if (offlinePage) return offlinePage;
        }

        return new Response("Connexion indisponible.", {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8"
          }
        });
      }
    })()
  );
});
