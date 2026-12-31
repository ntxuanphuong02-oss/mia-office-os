import { KocRecord } from '../types/booking';

interface GasRunner {
  withSuccessHandler: <T>(fn: (res: T) => void) => GasRunner;
  withFailureHandler: (fn: (err: unknown) => void) => GasRunner;
  [fnName: string]: unknown;
}

declare global {
  interface Window {
    google?: {
      script?: {
        run?: GasRunner;
      };
    };
    __MIA_PORTAL_CODE__?: string;
  }
}

export interface GasSyncResult {
  ok: boolean;
  mode: 'gas_live' | 'local_offline';
  message: string;
  kocs?: Partial<KocRecord>[];
  qualifiedLeads?: Partial<KocRecord>[];
  skippedBelowThresholdCount?: number;
  confirmedUpdates?: { kocCode: string; email: string }[];
  driveFolderUrl?: string;
}

export function isGasEnvironment(): boolean {
  return typeof window !== 'undefined' && Boolean(window.google?.script?.run);
}

/**
 * Đọc mã KOC Portal từ URL (`?k=O-1114`) hoặc từ biến tiêm vào bởi Google Apps Script `doGet(e)`.
 */
export function detectPortalCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  if (window.__MIA_PORTAL_CODE__ && window.__MIA_PORTAL_CODE__.trim()) {
    return window.__MIA_PORTAL_CODE__.trim();
  }
  const params = new URLSearchParams(window.location.search);
  const k = params.get('k');
  return k ? k.trim() : null;
}

function callGas<T>(fnName: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const run = window.google?.script?.run;
    if (!run) {
      reject(new Error('Không ở trong môi trường Google Apps Script'));
      return;
    }
    const runner = run
      .withSuccessHandler<T>((res) => resolve(res))
      .withFailureHandler((err) => reject(err));
    const fn = runner[fnName] as ((...a: unknown[]) => void) | undefined;
    if (typeof fn !== 'function') {
      reject(new Error(`Không tìm thấy hàm GAS: ${fnName}`));
      return;
    }
    fn(...args);
  });
}

export async function syncSheetsFromGas(): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: false,
      mode: 'local_offline',
      message:
        'Đang chạy chế độ Local. Dùng nút "Dán nhanh từ Sheet" để tự lọc KOC ≥75đ ngay, hoặc deploy gas/Code.gs để kéo trực tiếp từ Google Sheets.',
    };
  }
  return callGas<GasSyncResult>('apiLoadStateFromSheets');
}

export async function pullQualifiedLeadsFromGas(): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: false,
      mode: 'local_offline',
      message:
        'Đang chạy chế độ Local — hãy dán trực tiếp các dòng từ Lead Sheet (Ctrl+C → Ctrl+V) vào khung bên dưới để tự lọc KOC ≥75đ vào thẳng Hàng đợi DM!',
    };
  }
  return callGas<GasSyncResult>('apiPullQualifiedLeadsFromSheet');
}

export async function pushKocToGasSheet(koc: KocRecord): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: true,
      mode: 'local_offline',
      message: `Đã lưu ${koc.name} vào localStorage (chưa nối GAS live).`,
    };
  }
  return callGas<GasSyncResult>('apiSyncKocToSheet', koc);
}

export async function sendConfirmEmailViaGas(
  koc: KocRecord,
  emailBody: string,
  emailSubject?: string
): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: true,
      mode: 'local_offline',
      message: `Đã lưu & đánh dấu gửi Confirm Email tới ${koc.email || koc.name} (trên GAS Live sẽ tự động gửi qua GmailApp từ booking.miaandmore@gmail.com).`,
    };
  }
  return callGas<GasSyncResult>('apiSendConfirmEmail', koc, emailBody, emailSubject || '');
}

export async function scanGmailRepliesViaGas(): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: false,
      mode: 'local_offline',
      message:
        'Chức năng tự quét Gmail phát hiện KOC reply CONFIRMED hoạt động tự động mỗi 15 phút sau khi deploy gas/Code.gs lên script.google.com.',
    };
  }
  return callGas<GasSyncResult>('cronCheckConfirmationReplies');
}

export async function submitKocPortalToGas(payload: {
  kocCode: string;
  handle: string;
  branch: string;
  visitDate: string;
  postLink: string;
  uploadKind: 'raw' | 'video_air';
  files: { name: string; mimeType: string; base64: string }[];
}): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: true,
      mode: 'local_offline',
      message: 'Đã ghi nhận nộp bài & đồng bộ trực tiếp vào trạng thái Office OS (chế độ Local).',
    };
  }
  return callGas<GasSyncResult>('apiSubmitKocPortal', payload);
}

export async function removeKocPortalItemOnGas(payload: {
  kocCode: string;
  handle: string;
  branch: string;
  visitDate: string;
  kind: 'post_link' | 'video_air' | 'raw';
  fileName?: string;
  remainingCount?: number;
}): Promise<GasSyncResult> {
  if (!isGasEnvironment()) {
    return {
      ok: true,
      mode: 'local_offline',
      message: 'Đã gỡ tệp/link khỏi hồ sơ Portal (chế độ Local).',
    };
  }
  return callGas<GasSyncResult>('apiRemoveKocPortalItem', payload);
}
