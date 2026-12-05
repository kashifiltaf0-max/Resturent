/**
 * Branch-scoped fan-out for the POS screens.
 *
 * Same contract as the kitchen stream: a signal, not state. A terminal that hears `bill.updated`
 * re-reads the bill. Sending bill payloads over a socket would put a second copy of the money next to
 * the database, and the one thing a till must never have is two answers to "how much is left to pay".
 */
import { EventEmitter } from 'node:events';

import type { PosEvent } from '@restaurant-os/contracts';

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

const channel = (branchId: string) => `pos:${branchId}`;

export function publishPosEvent(
  branchId: string,
  event: { type: PosEvent['type']; billId?: string | null; paymentId?: string | null },
): void {
  const payload: PosEvent = {
    type: event.type,
    billId: event.billId ?? null,
    paymentId: event.paymentId ?? null,
    at: new Date().toISOString(),
  };
  emitter.emit(channel(branchId), payload);
}

export function onPosEvent(branchId: string, listener: (event: PosEvent) => void): () => void {
  const event = channel(branchId);
  emitter.on(event, listener);
  return () => emitter.off(event, listener);
}
