"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.whatsappService = exports.UNDO_MS = void 0;
exports.setPdfRenderer = setPdfRenderer;
exports.processQueue = processQueue;
exports.startWhatsAppQueue = startWhatsAppQueue;
exports.stopWhatsAppQueue = stopWhatsAppQueue;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const connection_1 = require("../database/connection");
const helpers_1 = require("../database/helpers");
const phone_1 = require("../utils/phone");
const file_service_1 = require("./file.service");
const prescription_service_1 = require("./prescription.service");
const prescription_pdf_service_1 = require("./prescription-pdf.service");
const whatsapp_token_1 = require("./whatsapp-token");
const whatsapp_queue_1 = require("./whatsapp-queue");
const whatsapp_api_1 = require("./whatsapp-api");
/** Time to press Cancel after saving: a WhatsApp message cannot be reliably taken back. */
exports.UNDO_MS = 10000;
/** A prescription is not sent if it could not go out within a day; the doctor decides again. */
const EXPIRES_MS = 24 * 60 * 60 * 1000;
const MAX_BACKOFF_MS = 15 * 60 * 1000;
const POLL_MS = 15000;
/** Wording of the template to register with Meta. Test messages carry the same text as a caption. */
const MESSAGE_TEXT = 'Hello {{1}}, your prescription from {{2}} dated {{3}} is attached. '
    + 'For any questions, please call the clinic at {{4}}. Replies to this number are not monitored.';
const SETTING_KEYS = {
    enabled: 'whatsapp_api_enabled',
    autoSend: 'whatsapp_api_auto_send',
    mode: 'whatsapp_api_mode',
    phoneNumberId: 'whatsapp_api_phone_number_id',
    testRecipient: 'whatsapp_api_test_recipient',
    templateName: 'whatsapp_api_template_name',
    templateLanguage: 'whatsapp_api_template_language',
    apiVersion: 'whatsapp_api_version',
};
function readConfig() {
    const get = (k) => (0, helpers_1.getSetting)(SETTING_KEYS[k]) || '';
    return {
        enabled: get('enabled') === '1',
        autoSend: get('autoSend') !== '0',
        mode: get('mode') === 'live' ? 'live' : 'test',
        phoneNumberId: get('phoneNumberId'),
        testRecipient: get('testRecipient'),
        templateName: get('templateName'),
        templateLanguage: get('templateLanguage') || 'en',
        apiVersion: get('apiVersion') || 'v27.0',
    };
}
const countryCode = () => (0, helpers_1.getSetting)('whatsapp_country_code') || '91';
/** What is still missing before anything can be sent (empty when ready). */
function missingSetup(c) {
    const missing = [];
    if (!c.phoneNumberId)
        missing.push('phone number ID');
    if (!(0, whatsapp_token_1.getToken)())
        missing.push('access token');
    // A new database starts with this placeholder, which patients must never see
    const clinicName = (0, helpers_1.getSetting)('clinic_name')?.trim();
    if (!clinicName || clinicName === 'My Dental Clinic')
        missing.push('clinic name');
    if (!(0, helpers_1.getSetting)('clinic_phone')?.trim())
        missing.push('clinic phone');
    if (c.mode === 'test' && !(0, phone_1.toAutoSendNumber)(c.testRecipient, countryCode()))
        missing.push('valid test phone');
    if (c.mode === 'live' && !c.templateName)
        missing.push('approved template name');
    return missing;
}
function apiConfig(c) {
    const token = (0, whatsapp_token_1.getToken)();
    if (!token || !c.phoneNumberId)
        throw new Error('Enter the phone number ID and the access token first');
    return { phoneNumberId: c.phoneNumberId, apiVersion: c.apiVersion, token };
}
/** One line of plain text, as message values must be. */
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const fmtDate = (d) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
function messageContent(row, mediaId, config) {
    const { values, filename } = JSON.parse(row.params_json);
    const document = { id: mediaId, filename };
    if (row.mode === 'test') {
        const caption = MESSAGE_TEXT.replace(/\{\{(\d)\}\}/g, (_m, n) => values[Number(n) - 1]).slice(0, 1024);
        return { type: 'document', document: { ...document, caption } };
    }
    return {
        type: 'template',
        template: {
            name: config.templateName,
            language: { code: config.templateLanguage },
            components: [
                { type: 'header', parameters: [{ type: 'document', document }] },
                { type: 'body', parameters: values.map(text => ({ type: 'text', text })) },
            ],
        },
    };
}
function pdfPath(row) {
    return path_1.default.join((0, file_service_1.getFilesRoot)(), String(row.patient_id), row.pdf_name);
}
function setStatus(id, status, extra = {}) {
    (0, connection_1.getDatabase)().prepare(`
    UPDATE whatsapp_messages SET status = ?, error = ?, wa_message_id = COALESCE(?, wa_message_id),
      next_attempt_at = COALESCE(?, next_attempt_at), updated_at = datetime('now')
    WHERE id = ?
  `).run(status, extra.error ?? null, extra.waId ?? null, extra.nextAttemptAt ?? null, id);
}
async function sendOne(row, config) {
    try {
        const api = apiConfig(config);
        if (!fs_1.default.existsSync(pdfPath(row)))
            throw new whatsapp_api_1.WhatsAppApiError('The PDF is missing from the data folder.', 'failed');
        const { filename } = JSON.parse(row.params_json);
        const mediaId = await (0, whatsapp_api_1.uploadPdf)(api, fs_1.default.readFileSync(pdfPath(row)), filename);
        const waId = await (0, whatsapp_api_1.sendMessage)(api, row.to_number, messageContent(row, mediaId, config));
        setStatus(row.id, 'accepted', { waId });
    }
    catch (err) {
        const kind = err instanceof whatsapp_api_1.WhatsAppApiError ? err.kind : 'failed';
        const error = err?.message || 'Could not send';
        if (kind === 'retry' || kind === 'auth') {
            const wait = kind === 'auth' ? MAX_BACKOFF_MS : Math.min(30000 * 2 ** row.attempts, MAX_BACKOFF_MS);
            setStatus(row.id, 'queued', { error, nextAttemptAt: Date.now() + wait });
            if (kind === 'auth')
                tokenProblem = error;
        }
        else {
            setStatus(row.id, kind, { error });
        }
    }
}
let tokenProblem = null;
let running = false;
let timer = null;
const preparing = new Set();
let pdfRenderer = prescription_pdf_service_1.renderPrescriptionPdf;
/** For the backend test, which runs without the UI. */
function setPdfRenderer(fn) { pdfRenderer = fn; }
/** Sends every message that is due, one at a time. Safe to call at any moment. */
async function processQueue() {
    if (running)
        return;
    running = true;
    try {
        const db = (0, connection_1.getDatabase)();
        db.prepare(`
      UPDATE whatsapp_messages SET status = 'failed', updated_at = datetime('now'),
        error = 'Not sent within 24 hours' || CASE WHEN error IS NULL THEN '' ELSE ': ' || error END
      WHERE status = 'queued' AND queued_at < ?
    `).run(Date.now() - EXPIRES_MS);
        const tried = new Set();
        for (;;) {
            const config = readConfig();
            if (!config.enabled || missingSetup(config).length > 0)
                return;
            const row = (0, connection_1.getDatabase)().prepare("SELECT * FROM whatsapp_messages WHERE status = 'queued' AND mode = ? AND next_attempt_at <= ? ORDER BY id").all(config.mode, Date.now()).find(r => !tried.has(r.id));
            if (!row)
                return;
            tried.add(row.id);
            // Claim it: Cancel works until exactly this point
            const claimed = (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET status = 'sending', attempts = attempts + 1, updated_at = datetime('now') WHERE id = ? AND status = 'queued'").run(row.id).changes;
            if (claimed)
                await sendOne(row, config);
        }
    }
    catch (err) {
        console.error('WhatsApp queue:', err.message);
    }
    finally {
        running = false;
    }
}
/** Called once at startup, after the database is ready. */
function startWhatsAppQueue() {
    (0, whatsapp_queue_1.markInterruptedAsUnknown)();
    timer = setInterval(() => { void processQueue(); }, POLL_MS);
    void processQueue();
}
function stopWhatsAppQueue() {
    if (timer)
        clearInterval(timer);
    timer = null;
}
/** Everything here is callable from the UI as `whatsapp:<name>`. The token is never returned. */
exports.whatsappService = {
    getConfig() {
        const config = readConfig();
        const missing = missingSetup(config);
        return {
            ...config,
            hasToken: !!(0, whatsapp_token_1.getToken)(),
            canStoreToken: (0, whatsapp_token_1.canStoreToken)(),
            tokenProblem,
            missing,
            ready: config.enabled && missing.length === 0,
            messageText: MESSAGE_TEXT,
            undoSeconds: exports.UNDO_MS / 1000,
        };
    },
    saveConfig(data) {
        const before = readConfig();
        const clean = {};
        for (const key of Object.keys(SETTING_KEYS)) {
            if (data[key] !== undefined)
                clean[key] = typeof data[key] === 'string' ? data[key].trim() : data[key];
        }
        // These two become part of the web address, so nothing but the expected form is accepted
        if (clean.phoneNumberId && !/^\d+$/.test(clean.phoneNumberId)) {
            throw new Error('The phone number ID is the long number shown by Meta, digits only. It is not the phone number itself.');
        }
        if (clean.apiVersion && !/^v\d+\.\d+$/.test(clean.apiVersion))
            throw new Error('The API version looks like v27.0');
        if (clean.mode && clean.mode !== 'test' && clean.mode !== 'live')
            throw new Error('Unknown mode');
        for (const key of Object.keys(clean)) {
            const v = clean[key];
            (0, helpers_1.setSetting)(SETTING_KEYS[key], typeof v === 'boolean' ? (v ? '1' : '0') : String(v ?? ''));
        }
        let persisted = true;
        const token = data.token?.trim();
        if (token) {
            if (/\s/.test(token))
                throw new Error('The access token must not contain spaces');
            persisted = (0, whatsapp_token_1.saveToken)(token).persisted;
            tokenProblem = null;
            // Messages that were waiting for a valid token go out now (the time to cancel is kept)
            (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET next_attempt_at = ? WHERE status = 'queued' AND attempts > 0").run(Date.now());
        }
        const after = readConfig();
        if (before.enabled && !after.enabled)
            (0, whatsapp_queue_1.cancelAllQueued)('WhatsApp sending was switched off');
        else if (before.mode !== after.mode)
            (0, whatsapp_queue_1.cancelAllQueued)('Switched between test and live sending');
        void processQueue();
        return { success: true, tokenPersisted: persisted };
    },
    removeToken() {
        (0, whatsapp_token_1.clearToken)();
        tokenProblem = null;
        return { success: true };
    },
    /** Checks the number and token with Meta without sending anything. */
    async testConnection() {
        const result = await (0, whatsapp_api_1.getPhoneNumber)(apiConfig(readConfig()));
        tokenProblem = null;
        return result;
    },
    /** One-time step for a real number. The PIN goes to Meta only; it is never stored or logged. */
    async registerNumber(pin) {
        const config = readConfig();
        if (config.mode !== 'live')
            throw new Error('Only a real number needs registering. Choose Patients and save first.');
        if (!/^\d{6}$/.test(pin))
            throw new Error('The PIN must be exactly 6 digits');
        await (0, whatsapp_api_1.registerNumber)(apiConfig(config), pin);
        return { success: true };
    },
    /**
     * Queues a prescription. The PDF is made now, so what is sent is exactly what was saved.
     * `resend` must be true when this prescription has already gone out (or may have).
     */
    async sendPrescription(prescriptionId, resend = false) {
        const config = readConfig();
        if (!config.enabled)
            throw new Error('WhatsApp sending is switched off in Settings');
        const missing = missingSetup(config);
        if (missing.length)
            throw new Error(`WhatsApp is not set up yet. Missing in Settings: ${missing.join(', ')}`);
        const db = (0, connection_1.getDatabase)();
        const rx = prescription_service_1.prescriptionService.getById(prescriptionId);
        if (!rx)
            throw new Error('Prescription not found');
        const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(rx.patient_id);
        if (!patient?.whatsapp_opt_in)
            throw new Error('The patient has not agreed to receive prescriptions on WhatsApp (see Edit patient)');
        const patientNumber = (0, phone_1.toAutoSendNumber)(patient.phone_primary, countryCode());
        if (!patientNumber)
            throw new Error(`"${patient.phone_primary}" is not a complete mobile number. Correct it in the patient record.`);
        const to = config.mode === 'test' ? (0, phone_1.toAutoSendNumber)(config.testRecipient, countryCode()) : patientNumber;
        const check = () => {
            const last = db.prepare("SELECT status FROM whatsapp_messages WHERE prescription_id = ? AND mode = ? AND status NOT IN ('failed','cancelled') ORDER BY id DESC LIMIT 1").get(prescriptionId, config.mode);
            if (last && ['queued', 'sending'].includes(last.status))
                throw new Error('This prescription is already on its way');
            if (last && !resend)
                throw new Error('This prescription has already been sent');
        };
        check();
        if (preparing.has(prescriptionId))
            throw new Error('This prescription is already on its way');
        preparing.add(prescriptionId);
        try {
            const pdf = await pdfRenderer(prescriptionId);
            // The prescription may have been edited or deleted while the PDF was being made
            const now = prescription_service_1.prescriptionService.getById(prescriptionId);
            if (JSON.stringify(now) !== JSON.stringify(rx))
                throw new Error('The prescription was changed. Please send it again.');
            check();
            const dir = path_1.default.join((0, file_service_1.getFilesRoot)(), String(rx.patient_id));
            fs_1.default.mkdirSync(dir, { recursive: true });
            const pdfName = `whatsapp-rx-${prescriptionId}-${crypto_1.default.randomUUID()}.pdf`;
            fs_1.default.writeFileSync(path_1.default.join(dir, pdfName), pdf);
            const values = [
                oneLine(`${patient.first_name} ${patient.last_name || ''}`),
                oneLine((0, helpers_1.getSetting)('clinic_name') || ''),
                fmtDate(rx.prescription_date),
                oneLine((0, helpers_1.getSetting)('clinic_phone') || ''),
            ];
            const filename = `Prescription-${rx.prescription_date.slice(0, 10)}.pdf`;
            const at = Date.now();
            const id = Number(db.prepare(`
        INSERT INTO whatsapp_messages (patient_id, prescription_id, mode, to_number, params_json, pdf_name, next_attempt_at, queued_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(rx.patient_id, prescriptionId, config.mode, to, JSON.stringify({ values, filename }), pdfName, at + exports.UNDO_MS, at).lastInsertRowid);
            setTimeout(() => { void processQueue(); }, exports.UNDO_MS + 50);
            return { id, to, mode: config.mode, undoSeconds: exports.UNDO_MS / 1000 };
        }
        finally {
            preparing.delete(prescriptionId);
        }
    },
    /** Stops a message that has not started sending. Returns false when it was too late. */
    cancel(id) {
        const changes = (0, connection_1.getDatabase)().prepare("UPDATE whatsapp_messages SET status = 'cancelled', error = 'Cancelled before sending', updated_at = datetime('now') WHERE id = ? AND status = 'queued'").run(id).changes;
        return { cancelled: changes > 0 };
    },
    /** Newest message per prescription, for the patient's prescription list. */
    latestByPatient(patientId) {
        return (0, connection_1.getDatabase)().prepare(`
      SELECT m.id, m.prescription_id, m.mode, m.to_number, m.status, m.error, m.created_at, m.updated_at,
        (p.updated_at > m.created_at) AS edited_since
      FROM whatsapp_messages m JOIN prescriptions p ON p.id = m.prescription_id
      WHERE m.patient_id = ? AND m.id IN (SELECT MAX(id) FROM whatsapp_messages GROUP BY prescription_id)
    `).all(patientId);
    },
    /** Problems the user has not been told about yet. Each is returned once. */
    takeProblems() {
        const db = (0, connection_1.getDatabase)();
        return db.transaction(() => {
            const rows = db.prepare(`
        SELECT m.id, m.patient_id, m.status, m.error, p.first_name, p.last_name
        FROM whatsapp_messages m JOIN patients p ON p.id = m.patient_id
        WHERE m.notified = 0 AND (m.status IN ('failed','unknown') OR (m.status = 'queued' AND m.attempts > 0))
      `).all();
            const mark = db.prepare('UPDATE whatsapp_messages SET notified = 1 WHERE id = ?');
            // A message that is still being retried may yet fail for good, which is worth a second notice
            rows.filter(r => r.status !== 'queued').forEach(r => mark.run(r.id));
            const waiting = rows.filter(r => r.status === 'queued' && !announcedWaiting.has(r.id));
            waiting.forEach(r => announcedWaiting.add(r.id));
            return [...rows.filter(r => r.status !== 'queued'), ...waiting];
        })();
    },
};
const announcedWaiting = new Set();
//# sourceMappingURL=whatsapp.service.js.map