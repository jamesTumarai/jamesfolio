/**
 * Lightweight ES2024–ES2026 polyfills for iPadOS / iOS Safari (< 26.4) and older WebKit engines.
 * Loaded on both the main thread and inside Web Workers before pdfjs-dist initializes.
 */

// 1. Map / WeakMap .getOrInsert & .getOrInsertComputed (used by pdfjs-dist v6)
const mapProto = Map.prototype as Map<unknown, unknown> & {
  getOrInsert?: (key: unknown, defaultValue: unknown) => unknown;
  getOrInsertComputed?: (key: unknown, callback: (key: unknown) => unknown) => unknown;
};
if (typeof mapProto.getOrInsert !== 'function') {
  mapProto.getOrInsert = function (key: unknown, defaultValue: unknown) {
    if (!this.has(key)) this.set(key, defaultValue);
    return this.get(key);
  };
}
if (typeof mapProto.getOrInsertComputed !== 'function') {
  mapProto.getOrInsertComputed = function (key: unknown, callback: (k: unknown) => unknown) {
    if (!this.has(key)) {
      const value = callback(key);
      this.set(key, value);
      return value;
    }
    return this.get(key);
  };
}

const weakMapProto = WeakMap.prototype as WeakMap<WeakKey, unknown> & {
  getOrInsert?: (key: WeakKey, defaultValue: unknown) => unknown;
  getOrInsertComputed?: (key: WeakKey, callback: (key: WeakKey) => unknown) => unknown;
};
if (typeof weakMapProto.getOrInsert !== 'function') {
  weakMapProto.getOrInsert = function (key: WeakKey, defaultValue: unknown) {
    if (!this.has(key)) this.set(key, defaultValue);
    return this.get(key);
  };
}
if (typeof weakMapProto.getOrInsertComputed !== 'function') {
  weakMapProto.getOrInsertComputed = function (key: WeakKey, callback: (k: WeakKey) => unknown) {
    if (!this.has(key)) {
      const value = callback(key);
      this.set(key, value);
      return value;
    }
    return this.get(key);
  };
}

// 2. Promise.withResolvers (Safari < 17.4)
const promiseCtor = Promise as PromiseConstructor & {
  withResolvers?: <T>() => { promise: Promise<T>; resolve: (v: T | PromiseLike<T>) => void; reject: (r?: unknown) => void };
};
if (typeof promiseCtor.withResolvers !== 'function') {
  promiseCtor.withResolvers = function <T>() {
    let resolve!: (v: T | PromiseLike<T>) => void;
    let reject!: (r?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

// 3. URL.parse (Safari < 18)
const urlCtor = URL as typeof URL & { parse?: (url: string | URL, base?: string | URL) => URL | null };
if (typeof urlCtor.parse !== 'function') {
  urlCtor.parse = function (url: string | URL, base?: string | URL): URL | null {
    try {
      return base !== undefined ? new URL(url, base) : new URL(url);
    } catch {
      return null;
    }
  };
}

// 4. Math.sumPrecise (Safari < 26)
const mathObj = Math as Math & { sumPrecise?: (items: Iterable<number>) => number };
if (typeof mathObj.sumPrecise !== 'function') {
  mathObj.sumPrecise = function (items: Iterable<number>): number {
    let sum = 0;
    let c = 0;
    for (const v of items) {
      const y = v - c;
      const t = sum + y;
      c = t - sum - y;
      sum = t;
    }
    return sum;
  };
}

// 5. Uint8Array hex / base64 helpers (Safari < 18.2)
const u8Proto = Uint8Array.prototype as Uint8Array & {
  toHex?: () => string;
  toBase64?: () => string;
};
if (typeof u8Proto.toHex !== 'function') {
  u8Proto.toHex = function (): string {
    let out = '';
    for (let i = 0; i < this.length; i++) out += this[i]!.toString(16).padStart(2, '0');
    return out;
  };
}
if (typeof u8Proto.toBase64 !== 'function') {
  u8Proto.toBase64 = function (): string {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < this.length; i += chunk) {
      bin += String.fromCharCode(...this.subarray(i, i + chunk));
    }
    return btoa(bin);
  };
}
const u8Ctor = Uint8Array as Uint8ArrayConstructor & {
  fromHex?: (hex: string) => Uint8Array;
  fromBase64?: (b64: string) => Uint8Array;
};
if (typeof u8Ctor.fromHex !== 'function') {
  u8Ctor.fromHex = function (hex: string): Uint8Array {
    const clean = hex.trim();
    const out = new Uint8Array(Math.floor(clean.length / 2));
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  };
}
if (typeof u8Ctor.fromBase64 !== 'function') {
  u8Ctor.fromBase64 = function (b64: string): Uint8Array {
    const bin = atob(b64.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
}
