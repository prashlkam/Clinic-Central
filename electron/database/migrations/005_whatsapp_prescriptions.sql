-- Automatic prescription sending through the WhatsApp Business Platform (Meta Cloud API)

ALTER TABLE patients ADD COLUMN whatsapp_opt_in INTEGER DEFAULT 0;
ALTER TABLE patients ADD COLUMN whatsapp_opt_in_at TEXT;

-- One row per send. It is both the send queue and the permanent record of what was sent.
CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id      INTEGER NOT NULL REFERENCES patients(id),
    prescription_id INTEGER REFERENCES prescriptions(id) ON DELETE SET NULL,
    mode            TEXT NOT NULL CHECK(mode IN ('test','live')),
    to_number       TEXT NOT NULL,
    params_json     TEXT NOT NULL,             -- message values as they were when queued
    pdf_name        TEXT NOT NULL,             -- exact PDF sent, in patient-files/<patient_id>/
    -- accepted = taken by WhatsApp, delivery not confirmed; unknown = connection lost while sending.
    -- delivered / read are reserved for delivery tracking.
    status          TEXT NOT NULL DEFAULT 'queued'
                    CHECK(status IN ('queued','sending','accepted','delivered','read','failed','unknown','cancelled')),
    attempts        INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL,          -- epoch milliseconds
    queued_at       INTEGER NOT NULL,          -- epoch milliseconds
    wa_message_id   TEXT,
    error           TEXT,
    notified        INTEGER NOT NULL DEFAULT 0, -- problem already shown to the user
    created_at      TEXT DEFAULT (datetime('now')),
    updated_at      TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_status ON whatsapp_messages(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_patient ON whatsapp_messages(patient_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_rx ON whatsapp_messages(prescription_id);
