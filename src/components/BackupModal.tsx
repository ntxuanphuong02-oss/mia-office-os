import React, { useRef, useState } from 'react';
import { X, Download, Upload, RotateCcw, FileSpreadsheet, FileJson, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AppState, KocRecord, MonthlyReportConfig, RedeemRecord } from '../types/booking';
import { INITIAL_STATE } from '../data/seedData';
import { exportMasterCsv, exportStateJson, importMasterCsv, parseStateJson } from '../utils/backupCodec';

interface BackupModalProps {
  state: AppState;
  onClose: () => void;
  onImportJson: (next: AppState) => void;
  onImportCsv: (payload: {
    kocs: KocRecord[];
    monthlyConfigs: Record<string, MonthlyReportConfig>;
    redeemRecords: RedeemRecord[];
    warnings: string[];
  }) => void;
  onReset: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  state,
  onClose,
  onImportJson,
  onImportCsv,
  onReset,
}) => {
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const todayStamp = new Date().toISOString().slice(0, 10);

  const handleDownloadJson = () => {
    downloadBlob(
      exportStateJson(state),
      `mia-office-os-backup-${todayStamp}.json`,
      'application/json'
    );
    setStatusMsg('Đã xuất file sao lưu JSON đầy đủ.');
  };

  const handleDownloadFullCsv = () => {
    downloadBlob(
      exportMasterCsv(state),
      `mia-master-roundtrip-${todayStamp}.csv`,
      'text/csv;charset=utf-8'
    );
    setStatusMsg('Đã xuất file CSV đầy đủ (KOC + KPI tháng + Redeem).');
  };

  const handleDownloadKocCsv = () => {
    downloadBlob(
      exportMasterCsv(state, { kocsOnly: true }),
      `mia-koc-master-sheet-${todayStamp}.csv`,
      'text/csv;charset=utf-8'
    );
    setStatusMsg('Đã xuất file CSV danh sách KOC tương thích Master Sheet.');
  };

  const processImportContent = (content: string, hintExt?: 'json' | 'csv') => {
    const trimmed = content.trim();
    if (!trimmed) {
      setError('Nội dung trống — vui lòng chọn file hoặc dán dữ liệu JSON / CSV.');
      return;
    }

    const looksJson = hintExt === 'json' || (!hintExt && (trimmed.startsWith('{') || trimmed.startsWith('[')));

    if (looksJson) {
      const res = parseStateJson(trimmed, INITIAL_STATE);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onImportJson(res.state);
      setWarnings([]);
      setStatusMsg(
        `Đã khôi phục JSON thành công (${res.state.kocs.length} KOC, ${Object.keys(res.state.monthlyConfigs).length} tháng KPI, ${res.state.redeemRecords.length} dòng Redeem).`
      );
      setError('');
      return;
    }

    const csvRes = importMasterCsv(trimmed, state);
    if (!csvRes.ok) {
      setError(csvRes.error);
      return;
    }

    onImportCsv({
      kocs: csvRes.kocs,
      monthlyConfigs: csvRes.monthlyConfigs,
      redeemRecords: csvRes.redeemRecords,
      warnings: csvRes.warnings,
    });
    setWarnings(csvRes.warnings);
    setStatusMsg(
      `Đã nhập CSV thành công: ${csvRes.kocs.length} KOC, ${Object.keys(csvRes.monthlyConfigs).length} cấu hình tháng, ${csvRes.redeemRecords.length} dòng Redeem.`
    );
    setError('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase().endsWith('.csv') ? 'csv' : file.name.toLowerCase().endsWith('.json') ? 'json' : undefined;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setRawText(text);
      processImportContent(text, ext);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16.5 }}>Sao lưu, Xuất &amp; Nhập dữ liệu (JSON / CSV)</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Tương thích Master Google Sheet, hỗ trợ round-trip đầy đủ KOC (kể cả Like = &apos;x&apos;), KPI tháng &amp; Redeem.
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
          Mọi thay đổi được lưu tự động vào <code>localStorage</code> trình duyệt. Bạn có thể xuất hoặc nạp lại bằng file <code>.json</code> hoặc <code>.csv</code> bất kỳ lúc nào.
        </p>

        {/* Export buttons */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <button className="btn btn-primary" onClick={handleDownloadJson}>
            <FileJson size={15} /> Xuất JSON (.json)
          </button>
          <button className="btn btn-lime" onClick={handleDownloadFullCsv}>
            <FileSpreadsheet size={15} /> Xuất CSV đầy đủ (Round-trip)
          </button>
          <button className="btn" onClick={handleDownloadKocCsv}>
            <Download size={14} /> Xuất CSV KOC (Master Sheet)
          </button>
          <button
            className="btn btn-danger"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            <RotateCcw size={14} /> Reset dữ liệu mẫu
          </button>
        </div>

        {/* Upload / Paste section */}
        <div className="card-subtle" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <label style={{ fontSize: 12.5, fontWeight: 700 }}>
              Nhập dữ liệu từ file (.json / .csv) hoặc dán trực tiếp:
            </label>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.csv,text/csv,application/json"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} /> Chọn file .json / .csv
              </button>
            </div>
          </div>

          <textarea
            className="textarea"
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setError('');
              setStatusMsg('');
            }}
            placeholder="Dán nội dung file JSON backup hoặc nội dung bảng CSV tại đây..."
          />

          {error && (
            <div style={{ color: 'var(--red-text)', fontSize: 12.5, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} /> {error}
            </div>
          )}

          {statusMsg && (
            <div style={{ color: 'var(--green-text)', fontSize: 12.5, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <CheckCircle2 size={14} /> {statusMsg}
            </div>
          )}

          {warnings.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--amber-text)', marginTop: 6 }}>
              {warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
            <button
              className="btn"
              onClick={() => processImportContent(rawText, 'csv')}
              disabled={!rawText.trim()}
            >
              <FileSpreadsheet size={14} /> Nhập dạng CSV
            </button>
            <button
              className="btn btn-primary"
              onClick={() => processImportContent(rawText)}
              disabled={!rawText.trim()}
            >
              <Upload size={14} /> Nhập tự động (JSON / CSV)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
