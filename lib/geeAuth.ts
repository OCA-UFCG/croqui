// Server-only helper — do not import from client components.

import { readFileSync } from "node:fs";

// @google/earthengine ships without TypeScript types.
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
const ee: any = require("@google/earthengine");

let initPromise: Promise<void> | null = null;

/**
 * Loads the GEE service-account credentials. Two sources are supported:
 *
 *   1. `GEE_SERVICE_ACCOUNT_JSON` — the full key file pasted as a single
 *      env var (works on Render / Vercel / any host where you can't
 *      upload secret files). Takes precedence when set.
 *
 *   2. `GOOGLE_APPLICATION_CREDENTIALS` — absolute path to the JSON file
 *      on disk (convenient for local dev).
 *
 * Throws with a clear message if neither is configured or the JSON is bad.
 */
function loadServiceAccountKey(): unknown {
  const inlineJson = process.env.GEE_SERVICE_ACCOUNT_JSON;
  if (inlineJson && inlineJson.trim().length > 0) {
    try {
      return JSON.parse(inlineJson);
    } catch (err) {
      throw new Error(
        `Failed to parse GEE_SERVICE_ACCOUNT_JSON: ${(err as Error).message}`
      );
    }
  }

  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (keyPath && keyPath.trim().length > 0) {
    try {
      const contents = readFileSync(keyPath, "utf-8");
      return JSON.parse(contents);
    } catch (err) {
      throw new Error(
        `Failed to load service-account key at ${keyPath}: ${(err as Error).message}`
      );
    }
  }

  throw new Error(
    "GEE credentials missing — set GEE_SERVICE_ACCOUNT_JSON (inline JSON) " +
      "or GOOGLE_APPLICATION_CREDENTIALS (file path)."
  );
}

/**
 * Authenticates with Google Earth Engine and initialises the EE client.
 * Memoised — subsequent calls return the same promise. On failure the
 * cached promise is cleared so the next caller can retry.
 */
export function initGee(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = new Promise<void>((resolve, reject) => {
    let key: unknown;
    try {
      key = loadServiceAccountKey();
    } catch (err) {
      reject(err as Error);
      return;
    }

    ee.data.authenticateViaPrivateKey(
      key,
      () => {
        ee.initialize(
          null,
          null,
          () => resolve(),
          (err: unknown) =>
            reject(new Error(`ee.initialize failed: ${String(err)}`))
        );
      },
      (err: unknown) =>
        reject(new Error(`ee.authenticateViaPrivateKey failed: ${String(err)}`))
    );
  }).catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getEe(): any {
  return ee;
}
