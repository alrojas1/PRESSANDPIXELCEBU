import { clearAccessToken } from '../lib/firebase';
import { SavedOrder } from '../types/printshop';
import { formatPHP, resolveOrderPayments } from './formatters';
import { WorkspaceBackupPayload } from './storage';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  owners?: { emailAddress?: string }[];
  parents?: string[];
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: SheetTabInfo[];
}

export interface PickedDriveDocument {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
}

export interface CalendarSummary {
  id: string;
  summary: string;
  primary?: boolean;
  timeZone?: string;
  backgroundColor?: string;
  accessRole?: string;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_API = 'https://sheets.googleapis.com/v4';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
export const DRIVE_BACKUP_FILENAME = 'press-pixel-cebu-backup.json';
export const STUDIO_DRIVE_EMAIL = 'pressandpixelcebu@gmail.com';
export const STUDIO_DRIVE_FOLDER_NAME = 'Press & Pixel Cebu Studio';

function ensureOnline(actionLabel: string): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(`You are offline. Reconnect to the internet to ${actionLabel}.`);
  }
}

async function parseGoogleError(res: Response, fallback: string): Promise<string> {
  if (res.status === 401) {
    clearAccessToken();
    return 'Google Workspace session expired. Please reconnect your Google account.';
  }
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) return json.error.message;
  } catch {
    // Ignore parse failures
  }
  return `${fallback} (HTTP ${res.status})`;
}

export async function listDriveBackupAndSheetFiles(
  accessToken: string
): Promise<DriveFileSummary[]> {
  ensureOnline('load Google Drive files');
  const q = encodeURIComponent(
    "trashed = false and (name contains 'press-pixel' or name contains 'Press & Pixel' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/json')"
  );
  const fields = encodeURIComponent(
    'files(id,name,mimeType,modifiedTime,webViewLink,owners(emailAddress),parents)'
  );
  const res = await fetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime desc&pageSize=25&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=${fields}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to list Google Drive files'));
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return (data.files ?? []).filter((f) => f.mimeType !== 'application/vnd.google-apps.folder');
}

export async function findExistingStudioDriveFolder(
  accessToken: string,
  folderName = STUDIO_DRIVE_FOLDER_NAME
): Promise<DriveFileSummary | null> {
  ensureOnline('find studio Google Drive folder');
  const escaped = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `trashed = false and mimeType = 'application/vnd.google-apps.folder' and name = '${escaped}'`
  );
  const fields = encodeURIComponent(
    'files(id,name,mimeType,modifiedTime,webViewLink,owners(emailAddress),parents)'
  );
  const res = await fetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime desc&pageSize=10&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=${fields}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to search Google Drive folders'));
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  const files = data.files ?? [];
  if (files.length === 0) return null;
  // Prefer the folder owned by pressandpixelcebu@gmail.com when multiple exist
  const ownedByStudio = files.find((f) =>
    f.owners?.some((o) => o.emailAddress?.toLowerCase() === STUDIO_DRIVE_EMAIL)
  );
  return ownedByStudio || files[0];
}

export async function findOrCreateStudioDriveFolder(
  accessToken: string,
  folderName = STUDIO_DRIVE_FOLDER_NAME
): Promise<DriveFileSummary> {
  const existing = await findExistingStudioDriveFolder(accessToken, folderName);
  if (existing) return existing;

  const res = await fetch(
    `${DRIVE_API}/files?supportsAllDrives=true&fields=id,name,mimeType,modifiedTime,webViewLink,owners(emailAddress),parents`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        description: `Shared Press & Pixel Cebu studio folder (${STUDIO_DRIVE_EMAIL}).`,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to create studio Google Drive folder'));
  }
  return (await res.json()) as DriveFileSummary;
}

export async function moveFileToDriveFolder(
  accessToken: string,
  fileId: string,
  folderId: string
): Promise<void> {
  const metaRes = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=parents`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!metaRes.ok) {
    throw new Error(await parseGoogleError(metaRes, 'Failed to inspect file folder metadata'));
  }
  const meta = (await metaRes.json()) as { parents?: string[] };
  const currentParents = meta.parents ?? [];
  if (currentParents.includes(folderId)) return;

  const params = new URLSearchParams({
    supportsAllDrives: 'true',
    addParents: folderId,
  });
  if (currentParents.length > 0) {
    params.set('removeParents', currentParents.join(','));
  }
  const moveRes = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!moveRes.ok) {
    throw new Error(await parseGoogleError(moveRes, 'Failed to move file into studio Drive folder'));
  }
}

export async function shareDriveFolderWithTeam(
  accessToken: string,
  folderId: string,
  emails: string[]
): Promise<{ shared: string[]; failed: string[] }> {
  ensureOnline('share Google Drive folder');
  const shared: string[] = [];
  const failed: string[] = [];
  for (const rawEmail of emails) {
    const email = rawEmail.trim().toLowerCase();
    if (!email) continue;
    try {
      const res = await fetch(
        `${DRIVE_API}/files/${encodeURIComponent(folderId)}/permissions?sendNotificationEmail=true&supportsAllDrives=true`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'user',
            role: 'writer',
            emailAddress: email,
          }),
        }
      );
      if (res.ok) {
        shared.push(email);
      } else {
        failed.push(email);
      }
    } catch {
      failed.push(email);
    }
  }
  return { shared, failed };
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  contentType: string,
  content: string | Blob
): { body: Blob; boundary: string } {
  const boundary = `ppc_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  const body = new Blob([metaPart, content, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });
  return { body, boundary };
}

export async function createDriveBackup(
  accessToken: string,
  payload: WorkspaceBackupPayload,
  filename = DRIVE_BACKUP_FILENAME,
  parentFolderId?: string
): Promise<DriveFileSummary> {
  const metadata: Record<string, unknown> = {
    name: filename,
    mimeType: 'application/json',
    description: 'Press & Pixel Cebu full workspace backup (orders, inventory, settings).',
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }
  const { body, boundary } = buildMultipartBody(
    metadata,
    'application/json; charset=UTF-8',
    JSON.stringify(payload, null, 2)
  );

  const res = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,modifiedTime,webViewLink,owners(emailAddress),parents`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to upload backup to Google Drive'));
  }
  return (await res.json()) as DriveFileSummary;
}

export async function updateDriveBackup(
  accessToken: string,
  fileId: string,
  payload: WorkspaceBackupPayload
): Promise<DriveFileSummary> {
  const metadata = {
    mimeType: 'application/json',
    description: `Press & Pixel Cebu backup updated at ${new Date().toISOString()}`,
  };
  const { body, boundary } = buildMultipartBody(
    metadata,
    'application/json; charset=UTF-8',
    JSON.stringify(payload, null, 2)
  );

  const res = await fetch(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to update backup in Google Drive'));
  }
  return (await res.json()) as DriveFileSummary;
}

export async function uploadBlobToDrive(
  accessToken: string,
  filename: string,
  blob: Blob,
  mimeType: string
): Promise<DriveFileSummary> {
  const { body, boundary } = buildMultipartBody({ name: filename, mimeType }, mimeType, blob);
  const res = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to upload file to Google Drive'));
  }
  return (await res.json()) as DriveFileSummary;
}

export async function downloadDriveBackupJson(
  accessToken: string,
  fileId: string
): Promise<WorkspaceBackupPayload> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to download backup from Google Drive'));
  }
  const text = await res.text();
  return JSON.parse(text) as WorkspaceBackupPayload;
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to move file to Google Drive trash'));
  }
}

export function buildOrdersSheetRows(orders: SavedOrder[]): (string | number)[][] {
  const header = [
    'Quote / Receipt #',
    'Document Type',
    'Order Date',
    'Due Date',
    'Customer Name',
    'Contact',
    'Fulfillment Method',
    'Items Summary',
    'Total Units',
    'Grand Total (PHP)',
    'Production Cost (PHP)',
    'Net Profit (PHP)',
    'Downpayment Paid (PHP)',
    'Delivery Paid (PHP)',
    'Total Received (PHP)',
    'Balance Due (PHP)',
    'Order Status',
    'Notes',
  ];

  const rows = orders.map((o) => {
    const payments = resolveOrderPayments({
      grandTotal: o.totals.grandTotal,
      requiredDownpayment: o.totals.requiredDownpayment,
      dpPaidAmount: o.dpPaidAmount,
      downpaymentPaid: o.downpaymentPaid,
      deliveryPaidAmount: o.deliveryPaidAmount,
      status: o.status,
    });
    const summary = o.totals.lines.map((l) => `${l.qty}x ${l.item.name}`).join('; ') || 'Custom Fee Only';
    return [
      o.invoiceNumber,
      o.documentType === 'Sales Invoice'
        ? 'Acknowledgement Receipt'
        : 'Order Summary & Payment Note',
      o.customer.orderDate,
      o.customer.dueDate,
      o.customer.name || 'Walk-in / Online Client',
      o.customer.contact || '',
      o.customer.deliveryMethod,
      summary,
      o.totals.totalUnits,
      Number(o.totals.grandTotal.toFixed(2)),
      Number(o.totals.totalCost.toFixed(2)),
      Number(o.totals.netProfit.toFixed(2)),
      Number(payments.downpaymentPaid.toFixed(2)),
      Number(payments.deliveryPaidAmount.toFixed(2)),
      Number(payments.totalReceived.toFixed(2)),
      Number(payments.remainingBalance.toFixed(2)),
      o.status,
      o.customer.notes || '',
    ];
  });

  return [header, ...rows];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to read spreadsheet metadata'));
  }
  const data = (await res.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  };

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheets: (data.sheets || []).map((s, i) => ({
      sheetId: s.properties?.sheetId ?? i,
      title: s.properties?.title || `Sheet ${i + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

function escapeSheetTitle(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

export async function createOrdersSpreadsheet(
  accessToken: string,
  orders: SavedOrder[],
  title = `Press & Pixel Cebu Orders (${new Date().toISOString().slice(0, 10)})`
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const sheetTitle = 'Orders Tracker';
  const createRes = await fetch(`${SHEETS_API}/spreadsheets`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: sheetTitle,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    throw new Error(await parseGoogleError(createRes, 'Failed to create Google Sheet'));
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };
  const spreadsheetId = created.spreadsheetId;
  const rows = buildOrdersSheetRows(orders);
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:R${rows.length}`);

  const updateRes = await fetch(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (!updateRes.ok) {
    throw new Error(await parseGoogleError(updateRes, 'Created Sheet but failed writing order rows'));
  }

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitle,
  };
}

export async function syncOrdersToExistingSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  orders: SavedOrder[]
): Promise<{ updatedRows: number; spreadsheetUrl: string }> {
  ensureOnline('sync orders to Google Sheets');
  const safeTab = escapeSheetTitle(sheetTitle);
  const clearRange = encodeURIComponent(`${safeTab}!A:Z`);
  const clearRes = await fetch(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!clearRes.ok) {
    throw new Error(await parseGoogleError(clearRes, 'Failed to clear existing Google Sheet tab'));
  }

  const rows = buildOrdersSheetRows(orders);
  const writeRange = encodeURIComponent(`${safeTab}!A1:R${rows.length}`);
  const writeRes = await fetch(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (!writeRes.ok) {
    throw new Error(await parseGoogleError(writeRes, 'Failed to sync orders to Google Sheet'));
  }

  return {
    updatedRows: rows.length,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function readSpreadsheetRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:R200`);
  const res = await fetch(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to read Google Sheet rows'));
  }
  const data = (await res.json()) as { values?: string[][] };
  return data.values ?? [];
}

let gapiLoaderPromise: Promise<void> | null = null;

function ensureGapiPickerLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in a browser.'));
  }
  const w = window as any;
  if (w.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (!gapiLoaderPromise) {
    gapiLoaderPromise = new Promise<void>((resolve, reject) => {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src="https://apis.google.com/js/api.js"]'
      );
      const initPickerLib = () => {
        if (!w.gapi?.load) {
          reject(new Error('Google API script loaded without gapi.load'));
          return;
        }
        w.gapi.load('picker', {
          callback: () => resolve(),
          onerror: () => reject(new Error('Failed to load Google Picker library')),
          timeout: 10000,
          ontimeout: () => reject(new Error('Timed out loading Google Picker')),
        });
      };

      if (existingScript && w.gapi) {
        initPickerLib();
        return;
      }

      const script = existingScript || document.createElement('script');
      script.src = 'https://apis.google.com/js/api.js';
      script.async = true;
      script.defer = true;
      script.onload = initPickerLib;
      script.onerror = () => {
        gapiLoaderPromise = null;
        reject(new Error('Could not load Google Picker API (check internet connection).'));
      };
      if (!existingScript) {
        document.head.appendChild(script);
      }
    });
  }
  return gapiLoaderPromise;
}

export async function openGooglePicker(
  accessToken: string,
  mode: 'backup' | 'spreadsheet' | 'all' = 'all'
): Promise<PickedDriveDocument | null> {
  await ensureGapiPickerLoaded();
  const w = window as any;
  const google = w.google;
  if (!google?.picker?.PickerBuilder) {
    throw new Error('Google Picker is unavailable.');
  }

  return new Promise<PickedDriveDocument | null>((resolve) => {
    const pickerOrigin =
      window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
        ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
        : window.location.origin;

    const view =
      mode === 'spreadsheet'
        ? google.picker.ViewId.SPREADSHEETS
        : google.picker.ViewId.DOCS;

    const builder = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: any) => {
        if (data?.action === google.picker.Action.PICKED && data.docs?.length > 0) {
          const docItem = data.docs[0];
          resolve({
            id: String(docItem.id),
            name: String(docItem.name || 'Selected File'),
            mimeType: String(docItem.mimeType || ''),
            url: docItem.url ? String(docItem.url) : undefined,
          });
        } else if (data?.action === google.picker.Action.CANCEL) {
          resolve(null);
        }
      });

    const picker = builder.build();
    picker.setVisible(true);
  });
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return dt.toISOString().slice(0, 10);
}

function normalizeIsoDate(raw: string | undefined): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return new Date().toISOString().slice(0, 10);
}

export async function listUserCalendars(accessToken: string): Promise<CalendarSummary[]> {
  ensureOnline('load Google Calendars');
  const res = await fetch(`${CALENDAR_API}/users/me/calendarList?minAccessRole=writer`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to list Google Calendars'));
  }
  const data = (await res.json()) as { items?: CalendarSummary[] };
  const items = data.items ?? [];
  return [...items].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  calendarId = 'primary',
  timeMinIso?: string
): Promise<CalendarEventSummary[]> {
  ensureOnline('load Google Calendar events');
  const fromDate = timeMinIso || new Date(Date.now() - 7 * 86400 * 1000).toISOString();
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: fromDate,
    maxResults: '40',
  });
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res, 'Failed to load Google Calendar events'));
  }
  const data = (await res.json()) as { items?: CalendarEventSummary[] };
  return (data.items ?? []).filter((ev) => ev.status !== 'cancelled');
}

function buildOrderEventPayload(order: SavedOrder) {
  const dueDate = normalizeIsoDate(order.customer.dueDate || order.customer.orderDate);
  const nextDay = addDaysToIsoDate(dueDate, 1);
  const payments = resolveOrderPayments({
    grandTotal: order.totals.grandTotal,
    requiredDownpayment: order.totals.requiredDownpayment,
    dpPaidAmount: order.dpPaidAmount,
    downpaymentPaid: order.downpaymentPaid,
    deliveryPaidAmount: order.deliveryPaidAmount,
    status: order.status,
  });
  const client = order.customer.name || 'Walk-in / Online Client';
  const itemsSummary =
    order.totals.lines.map((l) => `${l.qty}x ${l.item.name}`).join(', ') || 'Custom Fee Only';
  const rushPrefix = order.pricing.rushEnabled ? '[RUSH] ' : '';

  const descriptionLines = [
    `Order Ref: #${order.invoiceNumber}`,
    `Customer: ${client}${order.customer.contact ? ` (${order.customer.contact})` : ''}`,
    `Status: ${order.status}`,
    `Fulfillment: ${order.customer.deliveryMethod}`,
    `Items: ${itemsSummary}`,
    `Grand Total: ${formatPHP(order.totals.grandTotal)}`,
    `Received: ${formatPHP(payments.totalReceived)} · Balance Due: ${formatPHP(payments.remainingBalance)}`,
  ];
  if (order.customer.notes) {
    descriptionLines.push(`Notes: ${order.customer.notes}`);
  }

  return {
    summary: `${rushPrefix}${order.invoiceNumber} — ${client} (Due)`,
    location: order.customer.deliveryMethod,
    description: descriptionLines.join('\n'),
    start: { date: dueDate },
    end: { date: nextDay },
    extendedProperties: {
      private: {
        ppcOrderId: order.id,
        ppcInvoiceNumber: order.invoiceNumber,
      },
    },
    reminders: {
      useDefault: true,
    },
  };
}

export async function upsertOrderCalendarEvent(
  accessToken: string,
  order: SavedOrder,
  calendarId = 'primary'
): Promise<{ event: CalendarEventSummary; action: 'created' | 'updated' }> {
  ensureOnline('sync order due date to Google Calendar');
  const searchParams = new URLSearchParams({
    privateExtendedProperty: `ppcOrderId=${order.id}`,
    maxResults: '5',
  });
  const searchRes = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${searchParams.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    throw new Error(await parseGoogleError(searchRes, 'Failed to check existing Calendar event'));
  }
  const existingData = (await searchRes.json()) as { items?: CalendarEventSummary[] };
  const existing = (existingData.items ?? []).find((ev) => ev.status !== 'cancelled');
  const payload = buildOrderEventPayload(order);

  if (existing) {
    const updateRes = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existing.id)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    if (!updateRes.ok) {
      throw new Error(await parseGoogleError(updateRes, 'Failed to update Google Calendar event'));
    }
    return { event: (await updateRes.json()) as CalendarEventSummary, action: 'updated' };
  }

  const createRes = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!createRes.ok) {
    throw new Error(await parseGoogleError(createRes, 'Failed to create Google Calendar event'));
  }
  return { event: (await createRes.json()) as CalendarEventSummary, action: 'created' };
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string,
  calendarId = 'primary'
): Promise<void> {
  ensureOnline('delete Google Calendar event');
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 204 && res.status !== 410) {
    throw new Error(await parseGoogleError(res, 'Failed to delete Google Calendar event'));
  }
}

export function formatOrdersCountSummary(orders: SavedOrder[]): string {
  const total = orders.reduce((acc, o) => acc + (o.totals?.grandTotal || 0), 0);
  return `${orders.length} order(s) totaling ${formatPHP(total)}`;
}
