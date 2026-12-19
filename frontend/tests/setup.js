import "fake-indexeddb/auto";
import { afterEach, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function createDefaultQueryBuilder() {
  const result = { data: [], error: null };
  const builder = {
    upsert: vi.fn(() => builder),
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    gte: vi.fn(() => builder),
    order: vi.fn(() => builder),
    range: vi.fn(() => builder),
    abortSignal: vi.fn(() => builder),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject)
  };
  return builder;
}

const mockListeners = new Set();

const supabaseMockState = {
  fromImpl: null,
  getSessionImpl: async () => ({ data: { session: null }, error: null }),
  signOutImpl: async () => ({ error: null }),
  emitAuthChange(event, session) {
    for (const cb of [...mockListeners]) {
      cb(event, session);
    }
  },
  reset() {
    this.fromImpl = null;
    this.getSessionImpl = async () => ({ data: { session: null }, error: null });
    this.signOutImpl = async () => ({ error: null });
    mockListeners.clear();
  }
};

globalThis.__supabaseMock = supabaseMockState;

const supabaseMock = {
  from: vi.fn((table) => {
    if (typeof supabaseMockState.fromImpl === "function") {
      return supabaseMockState.fromImpl(table);
    }
    return createDefaultQueryBuilder();
  }),
  auth: {
    getSession: vi.fn((...args) => supabaseMockState.getSessionImpl(...args)),
    onAuthStateChange: vi.fn((cb) => {
      mockListeners.add(cb);
      return {
        data: {
          subscription: {
            unsubscribe: () => mockListeners.delete(cb)
          }
        }
      };
    }),
    signOut: vi.fn((...args) => supabaseMockState.signOutImpl(...args)),
    signUp: vi.fn(async () => ({ data: {}, error: null })),
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
    signInWithOAuth: vi.fn(async () => ({ data: {}, error: null }))
  }
};

vi.mock("../src/lib/supabaseClient.js", () => ({
  hasSupabaseConfig: true,
  supabase: supabaseMock
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn()
  }));
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => {
  vi.useRealTimers();
});
