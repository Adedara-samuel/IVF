import type { PersistStorage, StorageValue } from "zustand/middleware";
import { toast } from "sonner";
import { isSyncedStore, SYNCED_STORES, type RemoteChange } from "@/lib/sync/registry";

/**
 * Browser side of the server sync.
 *
 * Each synced Zustand store loads its state from `GET /api/data/<store>` and, on every change, compares its
 * record arrays with the last synced snapshot by reference (Immer keeps unchanged records as the same object) to
 * send only the records that changed. Changes made by other users arrive by polling `GET /api/sync`.
 */

/** "server" (PostgreSQL behind the API) unless the build is the browser-only sandbox used by unit tests. */
export const DATA_MODE: "server" | "local" = process.env.NEXT_PUBLIC_DATA_MODE === "local" ? "local" : "server";
/** A live (production) deployment: no sandbox conveniences or "synthetic data" labels in the UI. */
export const LIVE = DATA_MODE === "server";
export const serverMode = (): boolean => DATA_MODE === "server" && typeof window !== "undefined";

type Rec = Record<string, unknown> & { id: string };
type State = Record<string, unknown>;

interface StoreApiLike {
  getState: () => State;
  setState: (partial: State) => void;
}

interface Entry {
  store: string;
  api?: StoreApiLike;
  snapshot: Record<string, Map<string, unknown>>;
  meta: Record<string, unknown>;
  pending: { upserts: Map<string, { collection: string; record: Rec }>; deletes: Map<string, { collection: string; id: string }>; meta?: State };
  inflight: Set<string>;
  timer?: ReturnType<typeof setTimeout>;
}

const entries = new Map<string, Entry>();
let enabled = false;
let applyingRemote = 0;
let cursor = 0;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let polling = false;
const savingListeners = new Set<(saving: boolean) => void>();

function entry(store: string): Entry {
  let e = entries.get(store);
  if (!e) {
    e = { store, snapshot: {}, meta: {}, pending: { upserts: new Map(), deletes: new Map() }, inflight: new Set() };
    entries.set(store, e);
  }
  return e;
}

const collectionsOf = (store: string): string[] => Object.keys(SYNCED_STORES[store]?.collections ?? {});
const localOf = (store: string): string[] => SYNCED_STORES[store]?.local ?? [];
const metaKeys = (store: string, state: State): string[] =>
  Object.keys(state).filter(
    (k) => typeof state[k] !== "function" && !collectionsOf(store).includes(k) && !localOf(store).includes(k),
  );

function takeSnapshot(e: Entry, state: State): void {
  collectionsOf(e.store).forEach((c) => {
    const list = (state[c] as Rec[] | undefined) ?? [];
    e.snapshot[c] = new Map(list.map((r) => [r.id, r]));
  });
  e.meta = {};
  metaKeys(e.store, state).forEach((k) => (e.meta[k] = state[k]));
}

/** Called after every change of a synced store: queue what differs from the last synced state. */
function diff(store: string, state: State): void {
  const e = entry(store);
  if (applyingRemote > 0 || !enabled) {
    takeSnapshot(e, state);
    return;
  }
  let changed = false;
  collectionsOf(store).forEach((c) => {
    const list = (state[c] as Rec[] | undefined) ?? [];
    const prev = e.snapshot[c] ?? new Map<string, unknown>();
    const next = new Map<string, unknown>();
    for (const r of list) {
      next.set(r.id, r);
      if (prev.get(r.id) !== r) {
        const key = `${c}\u0000${r.id}`;
        e.pending.deletes.delete(key);
        e.pending.upserts.set(key, { collection: c, record: r });
        changed = true;
      }
    }
    prev.forEach((_v, id) => {
      if (!next.has(id)) {
        const key = `${c}\u0000${id}`;
        e.pending.upserts.delete(key);
        e.pending.deletes.set(key, { collection: c, id });
        changed = true;
      }
    });
    e.snapshot[c] = next;
  });
  const keys = metaKeys(store, state);
  if (keys.some((k) => state[k] !== e.meta[k])) {
    e.meta = {};
    keys.forEach((k) => (e.meta[k] = state[k]));
    e.pending.meta = { ...e.meta };
    changed = true;
  }
  if (changed) schedule(e);
}

function schedule(e: Entry, delay = 250): void {
  if (e.timer) clearTimeout(e.timer);
  e.timer = setTimeout(() => void flush(e), delay);
  notifySaving();
}

let failures = 0;
async function flush(e: Entry): Promise<void> {
  e.timer = undefined;
  const upserts = [...e.pending.upserts.entries()];
  const deletes = [...e.pending.deletes.entries()];
  const meta = e.pending.meta;
  if (upserts.length === 0 && deletes.length === 0 && !meta) return notifySaving();
  e.pending = { upserts: new Map(), deletes: new Map() };
  const keys = [...upserts.map(([k]) => k), ...deletes.map(([k]) => k)];
  keys.forEach((k) => e.inflight.add(k));
  try {
    for (let i = 0; i < Math.max(1, upserts.length); i += 1500) {
      const res = await fetch(`/api/data/${e.store}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          upserts: upserts.slice(i, i + 1500).map(([, v]) => v),
          deletes: i === 0 ? deletes.map(([, v]) => v) : [],
          meta: i === 0 ? meta : undefined,
        }),
      });
      if (!res.ok) {
        const message = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${res.status}`;
        if (res.status >= 500 || res.status === 429) throw new Error(message);
        // rejected by the server (validation, permissions, read-only): undo locally by reloading the store
        toast.error("Change not saved", { description: message });
        await reloadStore(e.store);
        return;
      }
    }
    failures = 0;
  } catch {
    // offline or server error: put the changes back and retry with backoff
    failures += 1;
    upserts.forEach(([k, v]) => {
      if (!e.pending.upserts.has(k) && !e.pending.deletes.has(k)) e.pending.upserts.set(k, v);
    });
    deletes.forEach(([k, v]) => {
      if (!e.pending.upserts.has(k) && !e.pending.deletes.has(k)) e.pending.deletes.set(k, v);
    });
    if (meta && !e.pending.meta) e.pending.meta = meta;
    if (failures === 3) toast.warning("Connection problem", { description: "Changes are kept and will be saved when the server is reachable." });
    schedule(e, Math.min(30_000, 1000 * 2 ** failures));
  } finally {
    keys.forEach((k) => e.inflight.delete(k));
    notifySaving();
  }
}

function hasUnsaved(): boolean {
  for (const e of entries.values())
    if (e.timer || e.inflight.size > 0 || e.pending.upserts.size > 0 || e.pending.deletes.size > 0 || e.pending.meta)
      return true;
  return false;
}

function notifySaving(): void {
  const saving = hasUnsaved();
  savingListeners.forEach((l) => l(saving));
}

export function onSavingChange(listener: (saving: boolean) => void): () => void {
  savingListeners.add(listener);
  return () => savingListeners.delete(listener);
}

/** Send everything queued now (e.g. before signing out). */
export async function flushAll(): Promise<void> {
  await Promise.all(
    [...entries.values()].map((e) => {
      if (e.timer) clearTimeout(e.timer);
      return flush(e);
    }),
  );
}

async function fetchStore(store: string): Promise<{ state: State | null; cursor: number } | null> {
  const res = await fetch(`/api/data/${store}`, { cache: "no-store" });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Could not load ${store} (${res.status})`);
  return (await res.json()) as { state: State | null; cursor: number };
}

async function reloadStore(store: string): Promise<void> {
  const e = entry(store);
  const data = await fetchStore(store).catch(() => null);
  if (!data?.state || !e.api) return;
  applyingRemote += 1;
  try {
    e.api.setState(data.state);
    takeSnapshot(e, e.api.getState());
  } finally {
    applyingRemote -= 1;
  }
}

/** Persist storage backed by the API (used instead of localStorage in server mode). */
export function serverStorage(store: string, version: number): PersistStorage<unknown> {
  return {
    getItem: async (): Promise<StorageValue<unknown> | null> => {
      if (!enabled) return null;
      const data = await fetchStore(store);
      if (!data) return null;
      cursor = cursor === 0 ? data.cursor : Math.min(cursor, data.cursor);
      if (!data.state) return null;
      takeSnapshot(entry(store), data.state);
      return { state: data.state, version };
    },
    setItem: (_name, value) => diff(store, (value.state ?? {}) as State),
    removeItem: () => undefined,
  };
}

export function registerSyncedStore(store: string, api: StoreApiLike): void {
  if (isSyncedStore(store)) entry(store).api = api;
}

function applyRemote(changes: RemoteChange[]): void {
  const byStore = new Map<string, RemoteChange[]>();
  changes.forEach((c) => byStore.set(c.store, [...(byStore.get(c.store) ?? []), c]));
  byStore.forEach((list, store) => {
    const e = entries.get(store);
    if (!e?.api) return;
    const state = e.api.getState();
    const patch: State = {};
    const lists = new Map<string, Rec[]>();
    for (const c of list) {
      if (c.collection === null) {
        const data = (c.data ?? {}) as State;
        Object.keys(data).forEach((k) => {
          if (!localOf(store).includes(k) && JSON.stringify(state[k]) !== JSON.stringify(data[k])) patch[k] = data[k];
        });
        continue;
      }
      if (!collectionsOf(store).includes(c.collection) || !c.id) continue;
      const key = `${c.collection}\u0000${c.id}`;
      if (e.pending.upserts.has(key) || e.pending.deletes.has(key) || e.inflight.has(key)) continue;
      let arr = lists.get(c.collection);
      if (!arr) {
        arr = [...((state[c.collection] as Rec[] | undefined) ?? [])];
        lists.set(c.collection, arr);
      }
      const idx = arr.findIndex((r) => r.id === c.id);
      if (c.deleted) {
        if (idx >= 0) arr.splice(idx, 1);
      } else if (idx >= 0) {
        if (JSON.stringify(arr[idx]) !== JSON.stringify(c.data)) arr[idx] = c.data as Rec;
      } else arr.push(c.data as Rec);
    }
    lists.forEach((arr, c) => {
      const before = (state[c] as Rec[] | undefined) ?? [];
      if (arr.length !== before.length || arr.some((r, i) => r !== before[i])) patch[c] = arr;
    });
    if (Object.keys(patch).length === 0) return;
    applyingRemote += 1;
    try {
      e.api.setState(patch);
      takeSnapshot(e, e.api.getState());
    } finally {
      applyingRemote -= 1;
    }
  });
}

async function poll(exact = false): Promise<void> {
  if (!enabled || polling || cursor === 0) return;
  polling = true;
  try {
    const res = await fetch(`/api/sync?since=${cursor}${exact ? "&exact=1" : ""}`, { cache: "no-store" });
    if (res.status === 401) {
      stopSync();
      window.location.assign("/login?expired=1");
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as { changes: RemoteChange[]; cursor: number; more: boolean };
    applyRemote(data.changes);
    cursor = data.cursor;
    if (data.more) setTimeout(() => void poll(true), 0);
  } catch {
    // offline: try again on the next tick
  } finally {
    polling = false;
  }
}

/** Turn syncing on (after the server confirmed a signed-in session) and start receiving others' changes. */
export function startSync(): void {
  enabled = true;
  if (pollTimer) return;
  pollTimer = setInterval(() => void poll(), 5000);
  window.addEventListener("focus", () => void poll());
  window.addEventListener("beforeunload", (ev) => {
    if (hasUnsaved()) {
      void flushAll();
      ev.preventDefault();
    }
  });
}

export function enableSync(): void {
  enabled = true;
}

export function stopSync(): void {
  enabled = false;
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = undefined;
}

/** JSON helper for the auth endpoints. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}
