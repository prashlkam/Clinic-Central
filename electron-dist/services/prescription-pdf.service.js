"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderPrescriptionPdf = renderPrescriptionPdf;
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const READY_TIMEOUT_MS = 20000;
/**
 * Renders a prescription to PDF in a hidden window, using the same letterhead component as
 * printing (route "#/prescription-pdf/<id>", see src/pages/Print/PrescriptionPdfPage.tsx).
 */
async function renderPrescriptionPdf(prescriptionId) {
    const win = new electron_1.BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: {
            preload: path_1.default.join(__dirname, '../preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
        },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    try {
        const hash = `/prescription-pdf/${Number(prescriptionId)}`;
        if (process.env.NODE_ENV === 'development') {
            await win.loadURL(`${process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'}/#${hash}`);
        }
        else {
            await win.loadFile(path_1.default.join(__dirname, '../../dist/index.html'), { hash });
        }
        const deadline = Date.now() + READY_TIMEOUT_MS;
        for (;;) {
            const state = await win.webContents.executeJavaScript('document.documentElement.dataset.pdfState || ""');
            if (state === 'ready')
                break;
            if (state === 'error' || Date.now() > deadline)
                throw new Error('The prescription PDF could not be created');
            await new Promise(r => setTimeout(r, 50));
        }
        return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    }
    finally {
        win.destroy();
    }
}
//# sourceMappingURL=prescription-pdf.service.js.map