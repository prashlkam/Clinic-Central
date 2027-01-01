// WhatsApp part of the smoke test: the real queue and API client against a fake Meta server on
// this computer. Nothing is sent to the internet. Called by smoke-test.js.
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

/** Answers like graph.facebook.com and records what it was sent. */
async function startFakeMeta() {
  const fake = { requests: [], onMedia: null, onMessage: null, onRegister: null, status: 'PENDING' };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const r = { method: req.method, url: req.url, auth: req.headers.authorization, body };
      fake.requests.push(r);
      const reply = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
      if (req.url.endsWith('/media')) return fake.onMedia ? fake.onMedia(reply, req) : reply(200, { id: 'media-1' });
      if (req.url.endsWith('/messages')) return fake.onMessage ? fake.onMessage(reply, req) : reply(200, { messages: [{ id: `wamid.${fake.requests.length}` }] });
      if (req.url.endsWith('/register')) return fake.onRegister(reply, req);
      return reply(200, { display_phone_number: '+1 555 000 1111', verified_name: 'Test Number', status: fake.status });
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.close = () => new Promise(r => { server.closeAllConnections(); server.close(r); });
  fake.messages = () => fake.requests.filter(r => r.url.endsWith('/messages')).map(r => JSON.parse(r.body.toString()));
  fake.reset = () => { fake.requests.length = 0; fake.onMedia = null; fake.onMessage = null; };
  return fake;
}

const error = (code, message = 'x') => ({ error: { code, message, error_data: { details: message } } });

async function runWhatsApp(load, tmp) {
  const { safeStorage } = require('electron');
  const { getDatabase } = load('database/connection');
  const { setSetting, localDate } = load('database/helpers');
  const { patientService } = load('services/patient.service');
  const { prescriptionService } = load('services/prescription.service');
  const { backupService } = load('services/backup.service');
  const { whatsappService: wa, processQueue, setPdfRenderer } = load('services/whatsapp.service');
  const { markInterruptedAsUnknown } = load('services/whatsapp-queue');
  const { toAutoSendNumber } = load('utils/phone');
  const db = () => getDatabase();
  const fake = await startFakeMeta();
  process.env.CLINIC_WHATSAPP_TEST_API = fake.url;
  // Stand-in for the system key store, so the test never touches the real one
  safeStorage.isEncryptionAvailable = () => true;
  safeStorage.getSelectedStorageBackend = () => 'kwallet6';
  safeStorage.encryptString = s => Buffer.from([...s].reverse().join(''));
  safeStorage.decryptString = b => [...b.toString()].reverse().join('');
  let pdfCount = 0;
  setPdfRenderer(async () => Buffer.from(`%PDF-fake-${++pdfCount}`));

  const TOKEN = 'SECRET-TOKEN-123';
  const due = id => db().prepare('UPDATE whatsapp_messages SET next_attempt_at = 0 WHERE id = ?').run(id);
  const row = id => db().prepare('SELECT * FROM whatsapp_messages WHERE id = ?').get(id);
  const sendNow = async id => { due(id); await processQueue(); return row(id); };
  const newRx = patient_id => prescriptionService.save({ patient_id, prescription_date: localDate(), items: [{ medicine_name: 'Paracetamol' }] }).id;

  // Phone numbers: a mistyped Indian number must not be used
  assert.strictEqual(toAutoSendNumber('98765 43210'), '919876543210');
  assert.strictEqual(toAutoSendNumber('+91 98765-43210'), '919876543210');
  assert.strictEqual(toAutoSendNumber('+1 555 123 4567'), '15551234567');
  for (const bad of ['987654321', '1234567890', '', null, '+91 98765']) assert.strictEqual(toAutoSendNumber(bad), null, `refuses ${bad}`);

  // Consent and its date
  const pid = patientService.create({ first_name: 'Asha', last_name: 'Rao', phone_primary: '9876543210' }).id;
  const rx1 = newRx(pid);
  await assert.rejects(wa.sendPrescription(rx1), /switched off/);
  assert.throws(() => wa.saveConfig({ phoneNumberId: '../me' }), /digits only/);
  wa.saveConfig({ enabled: true });
  await assert.rejects(wa.sendPrescription(rx1), /phone number ID, access token, clinic name, clinic phone, valid test phone/);
  setSetting('clinic_name', 'Smile\n Clinic'); setSetting('clinic_phone', '080 1234');
  const saved = wa.saveConfig({ phoneNumberId: '12345', testRecipient: '9000000001', token: TOKEN });
  assert.strictEqual(saved.tokenPersisted, true);
  assert.deepStrictEqual(wa.getConfig().missing, []);
  await assert.rejects(wa.registerNumber('654321'), /Only a real number/);
  await assert.rejects(wa.sendPrescription(rx1), /not agreed/);
  patientService.update(pid, { whatsapp_opt_in: true });
  const since = patientService.getById(pid).whatsapp_opt_in_at;
  assert(since);
  patientService.update(pid, { whatsapp_opt_in: true, city: 'Mysuru' });
  assert.strictEqual(patientService.getById(pid).whatsapp_opt_in_at, since, 'consent date is kept');

  // The token stays out of the database, the settings and the UI
  assert(!JSON.stringify(wa.getConfig()).includes(TOKEN));
  assert(!JSON.stringify(db().prepare('SELECT * FROM settings').all()).includes(TOKEN));
  assert(!fs.readFileSync(path.join(tmp, 'whatsapp-token.bin')).includes(TOKEN));
  assert.strictEqual((await wa.testConnection()).number, '+1 555 000 1111');
  assert.strictEqual(fake.requests[0].auth, `Bearer ${TOKEN}`);

  // Test mode goes to the test phone, never to the patient; nothing leaves before the undo time
  fake.reset();
  let m = await wa.sendPrescription(rx1);
  await processQueue();
  assert.strictEqual(fake.requests.length, 0, 'waits for the undo time');
  await assert.rejects(wa.sendPrescription(rx1), /already on its way/);
  let r = await sendNow(m.id);
  assert.strictEqual(r.status, 'accepted'); assert(r.wa_message_id.startsWith('wamid.'));
  assert(fake.requests[0].body.includes('%PDF-fake-1') && fake.requests[0].url === '/v27.0/12345/media');
  let msg = fake.messages()[0];
  assert.strictEqual(msg.to, '919000000001');
  assert.strictEqual(msg.type, 'document');
  assert(msg.document.caption.startsWith('Hello Asha Rao, your prescription from Smile Clinic dated ') && !msg.document.caption.includes('{{'));
  await assert.rejects(wa.sendPrescription(rx1), /already been sent/);

  // Two presses at once make one message
  const rx2 = newRx(pid);
  const both = await Promise.allSettled([wa.sendPrescription(rx2), wa.sendPrescription(rx2)]);
  assert.deepStrictEqual(both.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  // Cancel
  const q2 = both.find(x => x.status === 'fulfilled').value.id;
  assert.strictEqual(wa.cancel(q2).cancelled, true);
  fake.reset();
  assert.strictEqual((await sendNow(q2)).status, 'cancelled');
  assert.strictEqual(fake.requests.length, 0);

  // Editing or deleting stops the old version
  m = await wa.sendPrescription(rx2);
  assert.strictEqual(prescriptionService.save({ id: rx2, patient_id: pid, prescription_date: localDate(), items: [{ medicine_name: 'B' }] }).cancelledMessages, 1);
  assert.strictEqual((await sendNow(m.id)).status, 'cancelled');
  const rx3 = newRx(pid); m = await wa.sendPrescription(rx3);
  prescriptionService.delete(rx3);
  r = await sendNow(m.id);
  assert.deepStrictEqual([r.status, r.prescription_id], ['cancelled', null]);
  // Edited while the PDF is being made
  const rx4 = newRx(pid);
  setPdfRenderer(async () => { db().prepare("UPDATE prescriptions SET advice = 'changed' WHERE id = ?").run(rx4); return Buffer.from('%PDF'); });
  await assert.rejects(wa.sendPrescription(rx4), /was changed/);
  setPdfRenderer(async () => Buffer.from('%PDF-x'));

  // Upload problems are retried: nothing has reached the patient at that point
  fake.reset(); fake.onMedia = reply => reply(500, error(1, 'down'));
  m = await wa.sendPrescription(rx4);
  r = await sendNow(m.id);
  assert.strictEqual(r.status, 'queued'); assert(r.next_attempt_at > Date.now());
  assert.strictEqual(wa.takeProblems().length, 1); assert.strictEqual(wa.takeProblems().length, 0, 'told once');
  fake.reset();
  assert.strictEqual((await sendNow(m.id)).status, 'accepted');

  // Connection lost during the send itself: unknown, and never repeated by itself
  const rx5 = newRx(pid); m = await wa.sendPrescription(rx5);
  fake.onMessage = (_reply, req) => req.socket.destroy();
  assert.strictEqual((await sendNow(m.id)).status, 'unknown');
  fake.reset(); await processQueue();
  assert.strictEqual(fake.requests.length, 0);
  await assert.rejects(wa.sendPrescription(rx5), /already been sent/);
  m = await wa.sendPrescription(rx5, true);
  fake.onMessage = reply => reply(503, error(2, 'busy'));
  assert.strictEqual((await sendNow(m.id)).status, 'unknown', 'a server error after posting is ambiguous');

  // Clear refusals fail with an explanation; throttling waits
  fake.reset(); const rx6 = newRx(pid); m = await wa.sendPrescription(rx6);
  fake.onMessage = reply => reply(400, error(131030));
  r = await sendNow(m.id);
  assert.strictEqual(r.status, 'failed'); assert(/recipient list/.test(r.error));
  m = await wa.sendPrescription(rx6);
  fake.onMessage = reply => reply(400, error(130429));
  assert.strictEqual((await sendNow(m.id)).status, 'queued');

  // Expired token: waits, and goes out as soon as a new one is saved
  fake.onMessage = reply => reply(401, error(190));
  assert.strictEqual((await sendNow(m.id)).status, 'queued');
  assert(/expired/.test(wa.getConfig().tokenProblem));
  fake.reset();
  wa.saveConfig({ token: 'NEW' });
  for (let i = 0; i < 100 && row(m.id).status !== 'accepted'; i++) await new Promise(x => setTimeout(x, 20));
  assert.strictEqual(row(m.id).status, 'accepted');
  assert.strictEqual(wa.getConfig().tokenProblem, null);

  // No internet at all
  const rx7 = newRx(pid); m = await wa.sendPrescription(rx7);
  process.env.CLINIC_WHATSAPP_TEST_API = 'http://127.0.0.1:1';
  assert.strictEqual((await sendNow(m.id)).status, 'queued');
  process.env.CLINIC_WHATSAPP_TEST_API = fake.url;
  // ...for more than a day
  db().prepare('UPDATE whatsapp_messages SET queued_at = ? WHERE id = ?').run(Date.now() - 25 * 3600e3, m.id);
  fake.reset(); r = await sendNow(m.id);
  assert.strictEqual(r.status, 'failed'); assert(/24 hours/.test(r.error)); assert.strictEqual(fake.requests.length, 0);

  // Going live cancels waiting test messages, then uses the template and the patient's own number
  m = await wa.sendPrescription(rx7);
  wa.saveConfig({ mode: 'live' });
  assert.strictEqual(row(m.id).status, 'cancelled');
  await assert.rejects(wa.sendPrescription(rx7), /approved template name/);
  wa.saveConfig({ templateName: 'prescription_ready', templateLanguage: 'en' });
  m = await wa.sendPrescription(rx7);
  assert.strictEqual((await sendNow(m.id)).status, 'accepted');
  msg = fake.messages().pop();
  assert.strictEqual(msg.to, '919876543210');
  assert.strictEqual(msg.template.name, 'prescription_ready');
  assert.strictEqual(msg.template.components[0].parameters[0].document.id, 'media-1');
  assert.deepStrictEqual(msg.template.components[1].parameters.map(p => p.text).filter((_, i) => i !== 2), ['Asha Rao', 'Smile Clinic', '080 1234']);

  // Registering the real number
  await assert.rejects(wa.registerNumber('12345'), /exactly 6 digits/);
  fake.reset(); fake.onRegister = reply => reply(200, { success: true });
  await wa.registerNumber('654321');
  assert.deepStrictEqual([fake.requests[0].url, JSON.parse(fake.requests[0].body.toString())],
    ['/v27.0/12345/register', { messaging_product: 'whatsapp', pin: '654321' }]);
  fake.onRegister = reply => reply(400, error(133005));
  await assert.rejects(wa.registerNumber('111111'), /PIN is wrong/);
  assert(!JSON.stringify(db().prepare('SELECT * FROM settings').all()).includes('654321'), 'the PIN is not stored');
  fake.onRegister = reply => reply(200, {});
  await assert.rejects(wa.registerNumber('654321'), /did not confirm/);

  // Switching off stops what is waiting
  m = await wa.sendPrescription(rx7, true);
  wa.saveConfig({ enabled: false });
  assert.strictEqual(row(m.id).status, 'cancelled');
  wa.saveConfig({ enabled: true });

  // Closed in the middle of sending
  m = await wa.sendPrescription(rx7, true);
  db().prepare("UPDATE whatsapp_messages SET status = 'sending' WHERE id = ?").run(m.id);
  const dest = path.join(tmp, 'wa-backup'); fs.mkdirSync(dest);
  const backup = backupService.createBackup(dest);
  assert.throws(() => backupService.restoreBackup(backup), /being sent/);
  markInterruptedAsUnknown();
  assert.strictEqual(row(m.id).status, 'unknown');

  // A restored backup never sends its old queue, and holds no token
  m = await wa.sendPrescription(rx7, true);
  const dest2 = path.join(tmp, 'wa-backup2'); fs.mkdirSync(dest2);
  const backup2 = backupService.createBackup(dest2);
  assert(!fs.readFileSync(backup2).includes(TOKEN));
  await new Promise(x => setTimeout(x, 1100)); // safety copies are named by the second
  backupService.restoreBackup(backup2);
  fake.reset();
  assert.strictEqual((await sendNow(m.id)).status, 'cancelled');
  assert.strictEqual(fake.requests.length, 0);

  backupService.factoryReset();
  assert(!fs.existsSync(path.join(tmp, 'whatsapp-token.bin')) && !wa.getConfig().hasToken, 'factory reset removes the token');
  await fake.close();
  delete process.env.CLINIC_WHATSAPP_TEST_API;
}

module.exports = { runWhatsApp, startFakeMeta };
