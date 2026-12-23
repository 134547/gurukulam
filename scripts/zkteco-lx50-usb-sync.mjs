#!/usr/bin/env node
/**
 * ZKTeco LX50 USB Flash Drive -> School Portal Local Sync Script
 *
 * NOTE ABOUT HARDWARE PROTOCOL:
 * The ZKTeco LX50 uses SSR (Self-Service Recorder) standalone firmware.
 * It transfers attendance logs via USB flash drive (FAT32) as Excel (.xls/.xlsx),
 * .dat, .csv, or .txt — it does NOT push directly over Wi-Fi/TCP to Vercel.
 *
 * USAGE ON SCHOOL OFFICE PC (Node.js 18+):
 *   1. Set environment variables:
 *        PORTAL_URL="https://your-school-portal.vercel.app"
 *        BIOMETRIC_SYNC_SECRET="<same value as Vercel env var>"
 *   2. Insert the LX50 USB flash drive (or save the exported log file) and run:
 *        node scripts/zkteco-lx50-usb-sync.mjs "E:\\attlog.dat"
 *      OR pass a CSV/TXT export:
 *        node scripts/zkteco-lx50-usb-sync.mjs "C:\\Attendance\\lx50_export.csv"
 */

import fs from 'fs';
import path from 'path';

const filePath = process.argv[2];
const portalUrl = (process.env.PORTAL_URL || '').replace(/\/+$/, '');
const syncSecret = (process.env.BIOMETRIC_SYNC_SECRET || '').trim();

if (!filePath) {
  console.error('Usage: node scripts/zkteco-lx50-usb-sync.mjs <path-to-log-file.dat|.csv|.txt>');
  process.exit(1);
}
if (!portalUrl || !syncSecret) {
  console.error('Error: Set PORTAL_URL and BIOMETRIC_SYNC_SECRET environment variables first.');
  process.exit(1);
}

const resolved = path.resolve(filePath);
if (!fs.existsSync(resolved)) {
  console.error(`Error: File not found: ${resolved}`);
  process.exit(1);
}

const rawText = fs.readFileSync(resolved, 'utf8');
const fileName = path.basename(resolved);

const res = await fetch(`${portalUrl}/api/biometric/sync`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Biometric-Sync-Key': syncSecret,
  },
  body: JSON.stringify({
    syncMode: 'API Bridge',
    deviceModel: 'ZKTeco LX50',
    fileName,
    rawText,
  }),
});

const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`Sync failed (HTTP ${res.status}):`, data.error || 'Unknown error');
  process.exit(1);
}

console.log('Sync complete:', JSON.stringify(data.historyEntry, null, 2));
