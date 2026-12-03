/**
 * Branch-scoped fan-out for the operations screens.
 *
 * Like the guest channel, this carries a **signal**, not state: a screen that receives
 * `ticket.updated` re-reads the board. Pushing board payloads down the socket would create a second
 * source of truth that can lag the database, and the board is one indexed query — cheap enough to
 * re-read. The durable record remains the outbox event written in the same transaction.
 */
import { EventEmitter } from 'node:events';

import type { OperationsEvent } from '@restaurant-os/contracts';

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

const channel = (branchId: string) => `branch:${branchId}`;

export function publishOperationsEvent(
  branchId: string,
  event: { type: OperationsEvent['type']; orderId?: string | null; ticketId?: string | null },
): void {
  const payload: OperationsEvent = {
    type: event.type,
    orderId: event.orderId ?? null,
    ticketId: event.ticketId ?? null,
    at: new Date().toISOString(),
  };
  emitter.emit(channel(branchId), payload);
}

export function onOperationsEvent(
  branchId: string,
  listener: (event: OperationsEvent) => void,
): () => void {
  const event = channel(branchId);
  emitter.on(event, listener);
  return () => emitter.off(event, listener);
}
