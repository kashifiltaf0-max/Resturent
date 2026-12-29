/**
 * In-process fan-out for order status, feeding the guest's SSE stream.
 *
 * The durable record is `outbox_events`, written in the same transaction as the status change. This
 * emitter only removes the latency between "the kitchen tapped Ready" and "the guest's phone shows
 * it" — it carries no state, so losing an event costs a few seconds, not an order. The stream also
 * re-reads the order on a slow timer, which means a missed emit converges instead of hanging.
 */
import { EventEmitter } from 'node:events';

const emitter = new EventEmitter();
// One listener per open stream; the default limit of 10 would warn on a busy service.
emitter.setMaxListeners(0);

const channel = (orderId: string) => `order:${orderId}`;

/** Called after a committed transition. Never inside the transaction: a rollback must not emit. */
export function publishOrderUpdate(orderId: string): void {
  emitter.emit(channel(orderId), orderId);
}

/** Subscribes to one order. Returns the unsubscribe function the stream calls on close. */
export function onOrderUpdate(orderId: string, listener: () => void): () => void {
  const event = channel(orderId);
  emitter.on(event, listener);
  return () => emitter.off(event, listener);
}
