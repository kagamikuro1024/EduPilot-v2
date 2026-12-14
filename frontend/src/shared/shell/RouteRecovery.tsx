"use client";

import { usePathname } from "next/navigation";
import { startTransition, useLayoutEffect } from "react";

const JOIN = "/join";
type CleanPath = typeof JOIN | "/invite/%C2%B7";
type Scrub = { from: Promise<string | undefined>; to: CleanPath };
type Visit = { key: string; awaitsData: boolean; owner: symbol; receipt?: Scrub };
let active: Visit | undefined;
let scrub: Scrub | undefined;

async function keyFor(path: string) {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
    return `ep:auto-heal:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return undefined;
  }
}

async function matches(visit: Visit, path: string, key: string | undefined, receipt?: Scrub) {
  if (visit.key !== key) return receipt?.to === path && await receipt.from === visit.key;
  // Two distinct links can use the same scrubbed pathname in one document.
  if (receipt === visit.receipt) return true;
  const from = await receipt?.from;
  return !!from && receipt?.to === path && path === visit.receipt?.to && from === await visit.receipt.from;
}

function clear(visit: Visit, keepInMemory = false) {
  if (active !== visit) return;
  if (!keepInMemory) active = undefined;
  try { sessionStorage.removeItem(visit.key); } catch { /* sessionStorage có thể bị chặn */ }
}

// The layout survives both the fallback and the remounted page waiting for its data.
export function RouteRecovery() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const visit = active;
    const receipt = scrub;
    const path = location.pathname;
    if (receipt?.to !== path) scrub = undefined;
    if (!visit) return;
    void keyFor(path).then(async (key) => {
      if (key && !(await matches(visit, path, key, receipt))) clear(visit);
    });
  }, [pathname]);
  useLayoutEffect(() => {
    const leave = (event: PageTransitionEvent) => {
      if (active) clear(active, event.persisted);
      if (!event.persisted) scrub = undefined;
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);
  return null;
}

export function armRouteRecovery(path: string, reset: () => void) {
  let mounted = true;
  let generation = 0;
  let visit: Visit | undefined;
  const owner = Symbol();
  const inherited = active;
  const inheritedOwner = inherited?.owner;

  async function heal() {
    const expected = ++generation;
    const browserPath = location.pathname;
    const receipt = scrub;
    const routerKey = await keyFor(path);
    if (!routerKey) return;
    // A router pathname may lag replaceState. Only the scrub that just removed that
    // exact source may explain the mismatch; an unrelated route never gets a retry.
    if (browserPath !== path && (receipt?.to !== browserPath || await receipt.from !== routerKey)) return;
    const key = browserPath === path ? routerKey : await keyFor(browserPath);
    const isCurrent = () => mounted && generation === expected && location.pathname === browserPath && scrub === receipt;
    if (!key || !isCurrent()) return;
    const previous = active;
    if (previous && await matches(previous, browserPath, key, receipt)) {
      if (!isCurrent() || active !== previous) return;
      visit = previous;
      visit.owner = owner;
      return;
    }
    if (!isCurrent() || active !== previous) return;
    if (previous) clear(previous);
    try {
      const spent = sessionStorage.getItem(key) === "1";
      if (!spent) sessionStorage.setItem(key, "1");
      active = visit = { key, awaitsData: browserPath === JOIN || browserPath.startsWith("/join/") ||
        browserPath.startsWith("/invite/"), owner, receipt };
      if (!spent) startTransition(reset);
    } catch {
      // Không ghi được dấu thì không tự thử, tránh lặp.
    }
  }

  const leave = () => { generation++; };
  const resume = (event: PageTransitionEvent) => { if (event.persisted) void heal(); };
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", resume);
  void heal();
  return () => {
    mounted = false;
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", resume);
    queueMicrotask(() => {
      const candidate = visit ?? inherited;
      const expectedOwner = visit ? owner : inheritedOwner;
      const ready = () => candidate?.owner === expectedOwner && !document.querySelector("[data-ep-route-error]");
      // Absence of the fallback doesn't mean a preview has finished loading.
      if (!candidate || candidate.awaitsData || !ready()) return;
      if (visit) clear(candidate);
      // A manual retry can succeed before a remounted fallback finishes hashing.
      else void keyFor(path).then(key => {
        if (candidate.key === key && location.pathname === path && ready()) clear(candidate);
      });
    });
  };
}

export function scrubRecoveryPath(to: CleanPath, value: string) {
  const from = location.pathname;
  if (from !== to) {
    const prefix = to === JOIN ? "/join/" : "/invite/";
    try {
      if (decodeURIComponent(from) !== prefix + value) return;
    } catch {
      return;
    }
    const receipt = scrub = { from: keyFor(from), to };
    const visit = active;
    if (visit) void receipt.from.then(async key => {
      if (key && key !== visit.key && key !== await visit.receipt?.from && scrub === receipt) clear(visit);
    });
    window.history.replaceState(null, "", to);
  }
}

// Call from a successful React commit, never from the request's finally or render.
export function routeDataReady() {
  const visit = active;
  if (!visit?.awaitsData) return;
  const path = location.pathname;
  const receipt = scrub;
  let committed = true;
  void keyFor(path).then(async (key) => {
    if (await matches(visit, path, key, receipt) && committed && location.pathname === path && scrub === receipt) clear(visit);
  });
  return () => { committed = false; };
}
