/**
 * Offline-safe Singleton Browser Web Worker dispatcher for RuleFolio.
 * - `warmSpreadsheetWorker()` boots the worker while online post-paint so that switching
 *   to Airplane Mode / Offline after initial load executes 10,000+ row scans with 0 network calls.
 * - Falls back seamlessly to direct execution if Worker is unavailable (SSR/Node/blocked).
 */

import {
  cleanMessySheetClient,
  reconcileImsFilesClient,
  runInventoryFromFileClient,
  validateTrialBalanceFileClient,
} from "./rulefolioEngines.ts";
import { scanSpreadsheetHealthClient } from "./sheetScannerEngine.ts";
import type {
  WorkerTaskRequest,
  WorkerTaskResponse,
} from "../workers/spreadsheet.worker.ts";
import type {
  FifoValuationResponse,
  ImsReconcileResponse,
  ScannerColumnRole,
  SheetCleanResult,
  SheetScanResult,
  TrialBalanceResponse,
} from "../types/tools.ts";

let singletonWorker: Worker | null = null;
let workerReady = false;
let workerBroken = false;
let nextReqId = 1;

const pendingMap = new Map<
  number,
  { resolve: (v: unknown) => void; reject: (e: Error) => void }
>();

function initWorker(): Worker | null {
  if (workerBroken || typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  if (singletonWorker) return singletonWorker;

  try {
    const w = new Worker(
      new URL("../workers/spreadsheet.worker.ts", import.meta.url),
      { type: "module" }
    );
    w.onmessage = (ev: MessageEvent<WorkerTaskResponse>) => {
      const data = ev.data;
      const entry = pendingMap.get(data.id);
      if (!entry) return;
      pendingMap.delete(data.id);
      if (data.ok) {
        workerReady = true;
        entry.resolve(data.result);
      } else {
        entry.reject(new Error(data.error || "Worker execution failed."));
      }
    };
    w.onerror = () => {
      workerBroken = true;
      singletonWorker = null;
      for (const [, pending] of pendingMap.entries()) {
        pending.reject(new Error("Web Worker failed to initialize; retrying on main thread."));
      }
      pendingMap.clear();
    };
    singletonWorker = w;
    return w;
  } catch {
    workerBroken = true;
    return null;
  }
}

/**
 * Call once post-paint while online so the bundled Worker chunk is warm in browser memory
 * before the user ever toggles Airplane Mode / DevTools Offline.
 */
export function warmSpreadsheetWorker(): Promise<void> {
  const w = initWorker();
  if (!w || workerReady) return Promise.resolve();
  const id = nextReqId++;
  return new Promise<void>((resolve) => {
    pendingMap.set(id, {
      resolve: () => {
        workerReady = true;
        resolve();
      },
      reject: () => {
        workerBroken = true;
        resolve();
      },
    });
    w.postMessage({ id, type: "ping" } satisfies WorkerTaskRequest);
  });
}

async function dispatchWorkerOrFallback<T>(
  msgWithoutId:
    | Omit<Extract<WorkerTaskRequest, { type: "scan_sheet" }>, "id">
    | Omit<Extract<WorkerTaskRequest, { type: "clean_sheet" }>, "id">
    | Omit<Extract<WorkerTaskRequest, { type: "ims_reconcile" }>, "id">
    | Omit<Extract<WorkerTaskRequest, { type: "trial_balance" }>, "id">
    | Omit<Extract<WorkerTaskRequest, { type: "fifo_valuation" }>, "id">,
  fallbackFn: () => T
): Promise<T> {
  // Only spawn a brand-new Worker when online or already warm (prevents Offline ChunkLoadError)
  const canUseWorker =
    !workerBroken &&
    typeof window !== "undefined" &&
    typeof Worker !== "undefined" &&
    (singletonWorker !== null || navigator.onLine !== false);

  if (canUseWorker) {
    const w = initWorker();
    if (w) {
      const id = nextReqId++;
      try {
        const result = await new Promise<T>((resolve, reject) => {
          pendingMap.set(id, {
            resolve: (v) => resolve(v as T),
            reject,
          });
          w.postMessage({ ...msgWithoutId, id } as WorkerTaskRequest);
        });
        return result;
      } catch (err: unknown) {
        // Only fall back to main thread if worker failed to boot; rethrow genuine data errors!
        if (
          err instanceof Error &&
          err.message.includes("Web Worker failed to initialize")
        ) {
          return fallbackFn();
        }
        throw err;
      }
    }
  }
  return fallbackFn();
}

export async function runScanSheetTask(
  payload: {
    bytes?: Uint8Array;
    text?: string;
    filename: string;
    sampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
    columnOverrides?: Record<string, ScannerColumnRole>;
  }
): Promise<SheetScanResult> {
  return dispatchWorkerOrFallback(
    { type: "scan_sheet", payload },
    () =>
      scanSpreadsheetHealthClient(
        {
          bytes: payload.bytes,
          text: payload.text,
          filename: payload.filename,
          sampleId: payload.sampleId,
        },
        payload.columnOverrides
      )
  );
}

export async function runCleanSheetTask(payload: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
}): Promise<SheetCleanResult> {
  return dispatchWorkerOrFallback({ type: "clean_sheet", payload }, () =>
    cleanMessySheetClient(payload)
  );
}

export async function runImsReconcileTask(payload: {
  pr: { bytes?: Uint8Array; text?: string; filename: string };
  ims: { bytes?: Uint8Array; text?: string; filename: string };
  toleranceInr: number;
}): Promise<ImsReconcileResponse> {
  return dispatchWorkerOrFallback({ type: "ims_reconcile", payload }, () =>
    reconcileImsFilesClient(payload.pr, payload.ims, payload.toleranceInr)
  );
}

export async function runTrialBalanceTask(payload: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
}): Promise<TrialBalanceResponse> {
  return dispatchWorkerOrFallback({ type: "trial_balance", payload }, () =>
    validateTrialBalanceFileClient(payload)
  );
}

export async function runFifoValuationTask(payload: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
  method: "FIFO" | "FEFO";
}): Promise<FifoValuationResponse> {
  return dispatchWorkerOrFallback({ type: "fifo_valuation", payload }, () =>
    runInventoryFromFileClient(
      { bytes: payload.bytes, text: payload.text, filename: payload.filename },
      payload.method
    )
  );
}
