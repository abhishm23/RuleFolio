/// <reference lib="webworker" />

import {
  cleanMessySheetClient,
  reconcileImsFilesClient,
  runInventoryFromFileClient,
  validateTrialBalanceFileClient,
} from "../lib/rulefolioEngines.ts";
import { scanSpreadsheetHealthClient } from "../lib/sheetScannerEngine.ts";
import type { ScannerColumnRole } from "../types/tools.ts";

export type WorkerTaskRequest =
  | {
      id: number;
      type: "ping";
    }
  | {
      id: number;
      type: "scan_sheet";
      payload: {
        bytes?: Uint8Array;
        text?: string;
        filename: string;
        sampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
        columnOverrides?: Record<string, ScannerColumnRole>;
      };
    }
  | {
      id: number;
      type: "clean_sheet";
      payload: {
        bytes?: Uint8Array;
        text?: string;
        filename: string;
      };
    }
  | {
      id: number;
      type: "ims_reconcile";
      payload: {
        pr: { bytes?: Uint8Array; text?: string; filename: string };
        ims: { bytes?: Uint8Array; text?: string; filename: string };
        toleranceInr: number;
      };
    }
  | {
      id: number;
      type: "trial_balance";
      payload: {
        bytes?: Uint8Array;
        text?: string;
        filename: string;
      };
    }
  | {
      id: number;
      type: "fifo_valuation";
      payload: {
        bytes?: Uint8Array;
        text?: string;
        filename: string;
        method: "FIFO" | "FEFO";
      };
    };

export interface WorkerTaskResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerTaskRequest>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case "ping": {
        const res: WorkerTaskResponse = { id: msg.id, ok: true, result: "pong" };
        self.postMessage(res);
        return;
      }
      case "scan_sheet": {
        const data = scanSpreadsheetHealthClient(
          {
            bytes: msg.payload.bytes,
            text: msg.payload.text,
            filename: msg.payload.filename,
            sampleId: msg.payload.sampleId,
          },
          msg.payload.columnOverrides
        );
        self.postMessage({ id: msg.id, ok: true, result: data } satisfies WorkerTaskResponse);
        return;
      }
      case "clean_sheet": {
        const data = cleanMessySheetClient(msg.payload);
        self.postMessage({ id: msg.id, ok: true, result: data } satisfies WorkerTaskResponse);
        return;
      }
      case "ims_reconcile": {
        const data = reconcileImsFilesClient(
          msg.payload.pr,
          msg.payload.ims,
          msg.payload.toleranceInr
        );
        self.postMessage({ id: msg.id, ok: true, result: data } satisfies WorkerTaskResponse);
        return;
      }
      case "trial_balance": {
        const data = validateTrialBalanceFileClient(msg.payload);
        self.postMessage({ id: msg.id, ok: true, result: data } satisfies WorkerTaskResponse);
        return;
      }
      case "fifo_valuation": {
        const data = runInventoryFromFileClient(
          {
            bytes: msg.payload.bytes,
            text: msg.payload.text,
            filename: msg.payload.filename,
          },
          msg.payload.method
        );
        self.postMessage({ id: msg.id, ok: true, result: data } satisfies WorkerTaskResponse);
        return;
      }
    }
  } catch (err: unknown) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : "Spreadsheet processing failed.",
    } satisfies WorkerTaskResponse);
  }
};
