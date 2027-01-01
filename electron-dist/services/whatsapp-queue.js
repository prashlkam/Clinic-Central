"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cancelQueuedForPrescription = cancelQueuedForPrescription;
exports.cancelAllQueued = cancelAllQueued;
exports.markInterruptedAsUnknown = markInterruptedAsUnknown;
exports.isSending = isSending;
const connection_1 = require("../database/connection");
/** Small queue helpers, kept apart from the sender so other services can use them freely. */
/** Cancels messages for a prescription that have not started sending yet. Returns how many. */
function cancelQueuedForPrescription(prescriptionId, reason) {
    return (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET status = 'cancelled', error = ?, updated_at = datetime('now') WHERE prescription_id = ? AND status = 'queued'").run(reason, prescriptionId).changes;
}
/** Cancels everything that is still waiting to go out. */
function cancelAllQueued(reason) {
    return (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET status = 'cancelled', error = ?, updated_at = datetime('now') WHERE status = 'queued'").run(reason).changes;
}
/**
 * A message that was being sent when the app closed may or may not have gone out.
 * It is never repeated automatically, because that could send it twice.
 */
function markInterruptedAsUnknown() {
    return (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET status = 'unknown', error = ?, updated_at = datetime('now') WHERE status = 'sending'").run('The app was closed while this was being sent. Check with the patient before sending again.').changes;
}
function isSending() {
    return !!(0, connection_1.getDatabase)().prepare("SELECT 1 FROM whatsapp_messages WHERE status = 'sending' LIMIT 1").get();
}
//# sourceMappingURL=whatsapp-queue.js.map