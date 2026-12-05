import type { z } from "zod";
import {
  auditSchema,
  chargeSchema,
  consentSchema,
  counsellingSchema,
  cultureLogSchema,
  custodyEventSchema,
  cycleSchema,
  documentSchema,
  donorSchema,
  drugBatchSchema,
  embryoSchema,
  episodeSchema,
  hmoClaimSchema,
  ledgerEntrySchema,
  medicalHistorySchema,
  noteSchema,
  notificationSchema,
  orderSchema,
  paymentSchema,
  personSchema,
  procedureSchema,
  refundSchema,
  requestSchema,
  settlementSchema,
  staffSchema,
  stimulationEntrySchema,
  stockMovementSchema,
  storagePositionSchema,
  surrogateSchema,
  vitalsSchema,
  waitingEntrySchema,
  walletMessageSchema,
  walletSchema,
} from "@/lib/schemas";
import {
  platformAuditSchema,
  subscriptionInvoiceSchema,
  supportTicketSchema,
  tenantSchema,
} from "@/lib/schemas/platform";

/**
 * Which stores live on the server, and the record collections inside each.
 *
 * A store's state is split into collections (arrays of records with an `id`, stored one row per record) and
 * "meta" (every other data field, stored as one JSON document). Fields listed in `local` never leave the browser.
 */
export interface StoreDef {
  collections: Record<string, z.ZodType>;
  /** Fields that stay in the browser (UI or sign-in state). */
  local?: string[];
  /** Roles allowed to write this store (absent = any signed-in staff member of the hospital). */
  writers?: string[];
}

export const SYNCED_STORES: Record<string, StoreDef> = {
  audit: { collections: { events: auditSchema } },
  persons: { collections: { persons: personSchema } },
  staff: { collections: { staff: staffSchema }, writers: ["admin", "hr", "manager"] },
  episodes: { collections: { episodes: episodeSchema } },
  cycles: { collections: { cycles: cycleSchema } },
  clinical: {
    collections: {
      notes: noteSchema,
      stimulation: stimulationEntrySchema,
      vitals: vitalsSchema,
      histories: medicalHistorySchema,
      documents: documentSchema,
    },
  },
  procedures: { collections: { procedures: procedureSchema } },
  embryology: {
    collections: {
      embryos: embryoSchema,
      storage: storagePositionSchema,
      cultureLogs: cultureLogSchema,
      custody: custodyEventSchema,
    },
  },
  orders: { collections: { orders: orderSchema, batches: drugBatchSchema, movements: stockMovementSchema } },
  billing: {
    collections: { charges: chargeSchema, payments: paymentSchema, refunds: refundSchema, claims: hmoClaimSchema },
  },
  programme: { collections: { donors: donorSchema, surrogates: surrogateSchema } },
  counselling: { collections: { records: counsellingSchema } },
  consents: { collections: { consents: consentSchema } },
  requests: { collections: { requests: requestSchema } },
  notifications: { collections: { notifications: notificationSchema } },
  waiting: { collections: { entries: waitingEntrySchema } },
  wallet: {
    collections: {
      wallets: walletSchema,
      entries: ledgerEntrySchema,
      settlements: settlementSchema,
      messages: walletMessageSchema,
    },
  },
  settings: { collections: {} },
  platform: {
    collections: {
      tenants: tenantSchema,
      invoices: subscriptionInvoiceSchema,
      tickets: supportTicketSchema,
      audit: platformAuditSchema,
    },
    local: ["superAdmin"],
  },
};

export type SyncedStoreName = keyof typeof SYNCED_STORES;

/** Hospital key under which the platform console's data is stored. */
export const PLATFORM_KEY = "__platform__";

export function isSyncedStore(name: string): name is SyncedStoreName {
  return Object.prototype.hasOwnProperty.call(SYNCED_STORES, name);
}

/** One change to a store: records to insert/replace, ids to delete, and (optionally) its new meta document. */
export interface StorePatch {
  store: string;
  upserts: { collection: string; record: Record<string, unknown> }[];
  deletes: { collection: string; id: string }[];
  meta?: Record<string, unknown>;
}

export interface RemoteChange {
  store: string;
  collection: string | null;
  id: string | null;
  data: unknown;
  deleted: boolean;
}
