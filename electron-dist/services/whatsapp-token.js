"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.canStoreToken = canStoreToken;
exports.saveToken = saveToken;
exports.getToken = getToken;
exports.clearToken = clearToken;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
/**
 * The Meta access token. It is encrypted with the operating system's key store and kept in its
 * own file, NOT in the database: the database is copied into every backup and its settings are
 * readable by the UI. The token itself never leaves the main process.
 */
let memoryToken = null;
const tokenFile = () => path_1.default.join(electron_1.app.getPath('userData'), 'whatsapp-token.bin');
/** False when there is no real key store (on Linux, Electron then uses a fixed, public key). */
function canStoreToken() {
    if (!electron_1.safeStorage.isEncryptionAvailable())
        return false;
    return process.platform !== 'linux' || electron_1.safeStorage.getSelectedStorageBackend() !== 'basic_text';
}
/** Returns whether the token will still be there after a restart. */
function saveToken(token) {
    memoryToken = token;
    if (!canStoreToken()) {
        fs_1.default.rmSync(tokenFile(), { force: true });
        return { persisted: false };
    }
    fs_1.default.writeFileSync(tokenFile(), electron_1.safeStorage.encryptString(token), { mode: 0o600 });
    return { persisted: true };
}
function getToken() {
    if (memoryToken)
        return memoryToken;
    try {
        if (!canStoreToken() || !fs_1.default.existsSync(tokenFile()))
            return null;
        memoryToken = electron_1.safeStorage.decryptString(fs_1.default.readFileSync(tokenFile()));
        return memoryToken;
    }
    catch (err) {
        console.error('The stored WhatsApp token could not be read:', err.message);
        return null;
    }
}
function clearToken() {
    memoryToken = null;
    fs_1.default.rmSync(tokenFile(), { force: true });
}
//# sourceMappingURL=whatsapp-token.js.map