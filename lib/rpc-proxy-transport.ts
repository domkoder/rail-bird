const PUBLIC_SOLANA_HOSTS = new Set([
  "api.devnet.solana.com",
  "api.mainnet-beta.solana.com",
  "api.testnet.solana.com",
]);

const COALESCABLE_READ_METHODS = new Set<string>([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getHealth",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getParsedAccountInfo",
  "getParsedTokenAccountsByOwner",
  "getProgramAccounts",
  "getRecentPrioritizationFees",
  "getSignaturesForAddress",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTransaction",
  "getVersion",
]);

const CACHE_TTL_MS_BY_METHOD: Record<string, number> = {
  getProgramAccounts: 2_500,
  getMultipleAccounts: 1_500,
  getBalance: 1_000,
  getTokenAccountBalance: 1_000,
  getTokenAccountsByOwner: 1_000,
  getParsedTokenAccountsByOwner: 1_000,
  getAccountInfo: 1_000,
  getParsedAccountInfo: 1_000,
};

const MAX_CACHE_ENTRIES = 200;
const MAX_429_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 350;
const MAX_RETRY_DELAY_MS = 3_000;

interface UpstreamResult {
  status: number;
  contentType: string;
  bodyText: string;
}

interface CacheEntry {
  expiresAt: number;
  result: UpstreamResult;
}

interface UpstreamQueue {
  active: number;
  limit: number;
  waiters: Array<() => void>;
}

const upstreamQueues = new Map<string, UpstreamQueue>();
const inFlightReads = new Map<string, Promise<UpstreamResult>>();
const responseCache = new Map<string, CacheEntry>();

function isPublicSolanaRpc(upstreamUrl: string): boolean {
  try {
    return PUBLIC_SOLANA_HOSTS.has(new URL(upstreamUrl).hostname);
  } catch {
    return false;
  }
}

function getQueue(upstreamUrl: string): UpstreamQueue {
  let queue = upstreamQueues.get(upstreamUrl);
  if (!queue) {
    queue = {
      active: 0,
      limit: isPublicSolanaRpc(upstreamUrl) ? 2 : 8,
      waiters: [],
    };
    upstreamQueues.set(upstreamUrl, queue);
  }
  return queue;
}

async function acquireSlot(upstreamUrl: string): Promise<() => void> {
  const queue = getQueue(upstreamUrl);
  if (queue.active < queue.limit) {
    queue.active += 1;
  } else {
    await new Promise<void>((resolve) => {
      queue.waiters.push(resolve);
    });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = queue.waiters.shift();
    if (next) {
      next();
    } else {
      queue.active = Math.max(0, queue.active - 1);
    }
  };
}

function parseRetryDelayMs(res: Response, attempt: number): number {
  const retryAfter = res.headers.get("retry-after");
  if (retryAfter !== null) {
    const secs = Number(retryAfter);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.min(Math.round(secs * 1000), MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(BASE_RETRY_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchUpstreamWithRetry(
  upstreamUrl: string,
  rawBody: string,
): Promise<UpstreamResult> {
  const release = await acquireSlot(upstreamUrl);
  try {
    for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt += 1) {
      const upstreamRes = await fetch(upstreamUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: rawBody,
        cache: "no-store",
      });
      const bodyText = await upstreamRes.text();
      const contentType = upstreamRes.headers.get("content-type") ?? "application/json";

      if (upstreamRes.status !== 429 || attempt === MAX_429_RETRIES) {
        return { status: upstreamRes.status, contentType, bodyText };
      }

      const delayMs = parseRetryDelayMs(upstreamRes, attempt);
      await sleep(delayMs);
    }

    throw new Error("Unreachable retry state");
  } finally {
    release();
  }
}

function rewriteJsonRpcId(bodyText: string, requestId: unknown): string {
  if (requestId === undefined) return bodyText;
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "id" in parsed) {
      if (parsed.id === requestId) return bodyText;
      return JSON.stringify({ ...parsed, id: requestId });
    }
  } catch {
    // Return original body if upstream did not return JSON.
  }
  return bodyText;
}

function shouldCacheBody(status: number, bodyText: string): boolean {
  if (status !== 200) return false;
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && "error" in parsed) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function setCachedResult(key: string, ttlMs: number, result: UpstreamResult): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) {
      responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, {
    expiresAt: Date.now() + ttlMs,
    result,
  });
}

export async function forwardRpcRequest(
  upstreamUrl: string,
  rawBody: string,
  parsed: unknown,
): Promise<UpstreamResult> {
  const isSingleObject =
    Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed);

  if (!isSingleObject) {
    return fetchUpstreamWithRetry(upstreamUrl, rawBody);
  }

  const rpcObj = parsed as { method?: unknown; params?: unknown; id?: unknown };
  const method = typeof rpcObj.method === "string" ? rpcObj.method : "";
  if (!COALESCABLE_READ_METHODS.has(method)) {
    return fetchUpstreamWithRetry(upstreamUrl, rawBody);
  }

  const cacheKey = `${upstreamUrl}\0${method}\0${JSON.stringify(rpcObj.params ?? [])}`;
  const ttlMs = CACHE_TTL_MS_BY_METHOD[method] ?? 0;

  if (ttlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached) {
      if (cached.expiresAt > Date.now()) {
        return {
          ...cached.result,
          bodyText: rewriteJsonRpcId(cached.result.bodyText, rpcObj.id),
        };
      }
      responseCache.delete(cacheKey);
    }
  }

  let inFlight = inFlightReads.get(cacheKey);
  if (!inFlight) {
    inFlight = fetchUpstreamWithRetry(upstreamUrl, rawBody)
      .then((result) => {
        if (ttlMs > 0 && shouldCacheBody(result.status, result.bodyText)) {
          setCachedResult(cacheKey, ttlMs, result);
        }
        return result;
      })
      .finally(() => {
        inFlightReads.delete(cacheKey);
      });
    inFlightReads.set(cacheKey, inFlight);
  }

  const sharedResult = await inFlight;
  return {
    ...sharedResult,
    bodyText: rewriteJsonRpcId(sharedResult.bodyText, rpcObj.id),
  };
}

export function resetRpcProxyTransportForTests(): void {
  upstreamQueues.clear();
  inFlightReads.clear();
  responseCache.clear();
}
