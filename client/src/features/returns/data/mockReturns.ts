import type { RefundRecord, SalesReturnRecord } from '../types';

/**
 * Frontend-only initial mock sales returns and outgoing refund ledger.
 * Empty by default so all historical mock invoice quantities start cleanly returnable
 * and no stock mutations are re-applied on mount.
 */
export const INITIAL_SALES_RETURNS: readonly SalesReturnRecord[] = [];

export const INITIAL_REFUND_LEDGER: readonly RefundRecord[] = [];
