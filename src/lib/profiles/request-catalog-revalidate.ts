/** Client-side: ask the server to drop the SSR public catalog cache. */
export function requestPublicCatalogRevalidate(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  return fetch("/api/catalog/revalidate", { method: "POST" })
    .then(() => undefined)
    .catch(() => undefined);
}
