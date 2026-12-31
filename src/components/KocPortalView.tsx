import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Link2,
  Video,
  ArrowLeft,
  MapPin,
  CalendarDays,
  Gift,
  Sparkles,
  Lock,
  Trash2,
  FileVideo,
} from 'lucide-react';
import { KocRecord } from '../types/booking';
import { buildRawFolderName } from '../utils/scoring';
import { removeKocPortalItemOnGas, submitKocPortalToGas } from '../utils/gasBridge';

interface PortalUploadedFile {
  id: string;
  name: string;
  sizeLabel?: string;
}

interface KocPortalViewProps {
  koc: KocRecord | null;
  portalCode: string;
  onOpenedPortal: (kocId: string) => void;
  onSubmitPostAndFiles: (
    kocId: string,
    payload: {
      postLink?: string | null;
      videoAirSaved?: boolean;
      uploadedAirFiles?: PortalUploadedFile[];
      rawFilesCount?: number;
      returnedRawSource?: boolean;
      uploadedRawFiles?: PortalUploadedFile[];
      driveFolderUrl?: string;
    }
  ) => void;
  onExitPreview?: () => void;
  onNotify: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsBase64(file: File): Promise<{ name: string; mimeType: string; base64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', base64 });
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const KocPortalView: React.FC<KocPortalViewProps> = ({
  koc,
  portalCode,
  onOpenedPortal,
  onSubmitPostAndFiles,
  onExitPreview,
  onNotify,
}) => {
  const [postLink, setPostLink] = useState(koc?.postLink || '');
  const [uploadingRaw, setUploadingRaw] = useState(false);
  const [uploadingAir, setUploadingAir] = useState(false);

  useEffect(() => {
    setPostLink(koc?.postLink || '');
  }, [koc?.id, koc?.postLink]);

  useEffect(() => {
    if (koc && !koc.portalOpenedAt) {
      onOpenedPortal(koc.id);
    }
  }, [koc, onOpenedPortal]);

  if (!koc) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#faf9f5',
          padding: 24,
        }}
      >
        <div className="card" style={{ maxWidth: 460, textAlign: 'center', padding: 32 }}>
          <h2 style={{ margin: '0 0 8px' }}>Mía &amp; More · Creator Portal</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Không tìm thấy hồ sơ booking ứng với mã <code>{portalCode}</code>.
          </p>
          {onExitPreview && (
            <button className="btn btn-primary" onClick={onExitPreview}>
              <ArrowLeft size={14} /> Quay lại Văn phòng Office OS
            </button>
          )}
        </div>
      </div>
    );
  }

  const requiredTags =
    koc.branch === 'Kent'
      ? '@miaandmorekent @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore'
      : '@miaandmoreseattle @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore';

  const folderName = buildRawFolderName(koc);

  // Danh sách file hiển thị có nút Xóa riêng cho từng file (hỗ trợ cả bản đã lưu trước đó)
  const airFiles: PortalUploadedFile[] =
    koc.uploadedAirFiles && koc.uploadedAirFiles.length > 0
      ? koc.uploadedAirFiles
      : koc.videoAirSaved
        ? [{ id: 'legacy-air', name: 'Final Video (Archived in Video Air)' }]
        : [];

  const rawFiles: PortalUploadedFile[] =
    koc.uploadedRawFiles && koc.uploadedRawFiles.length > 0
      ? koc.uploadedRawFiles
      : koc.returnedRawSource && (koc.rawFilesCount || 0) > 0
        ? Array.from({ length: koc.rawFilesCount || 1 }, (_, i) => ({
            id: `legacy-raw-${i}`,
            name: `Raw Clip #${i + 1} (${folderName})`,
          }))
        : [];

  const handleSavePostLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postLink.trim()) return;
    await submitKocPortalToGas({
      kocCode: koc.kocCode || koc.id,
      handle: koc.handle,
      branch: koc.branch,
      visitDate: koc.visitDate || '2026-12-30',
      postLink: postLink.trim(),
      uploadKind: 'video_air',
      files: [],
    });
    onSubmitPostAndFiles(koc.id, { postLink: postLink.trim() });
    onNotify('Thank you! Đã lưu Post Link bài đăng & cập nhật tự động về hệ thống Mía & More.');
  };

  const handleRemovePostLink = async () => {
    await removeKocPortalItemOnGas({
      kocCode: koc.kocCode || koc.id,
      handle: koc.handle,
      branch: koc.branch,
      visitDate: koc.visitDate || '2026-12-30',
      kind: 'post_link',
    });
    setPostLink('');
    onSubmitPostAndFiles(koc.id, { postLink: null });
    onNotify('Đã xóa Post Link — bạn có thể dán lại link mới bên dưới.');
  };

  const handleVideoAirSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAir(true);
    try {
      const encoded = await readFileAsBase64(file);
      await submitKocPortalToGas({
        kocCode: koc.kocCode || koc.id,
        handle: koc.handle,
        branch: koc.branch,
        visitDate: koc.visitDate || '2026-12-30',
        postLink: postLink.trim() || koc.postLink || '',
        uploadKind: 'video_air',
        files: [encoded],
      });
      const newEntry: PortalUploadedFile = {
        id: `air-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        sizeLabel: formatBytes(file.size),
      };
      const nextAir = [...airFiles.filter((f) => f.id !== 'legacy-air'), newEntry];
      onSubmitPostAndFiles(koc.id, {
        videoAirSaved: true,
        uploadedAirFiles: nextAir,
      });
      onNotify(`Đã tải lên "${file.name}" vào Kho Video Air!`);
    } finally {
      setUploadingAir(false);
    }
  };

  const handleRemoveAirFile = async (file: PortalUploadedFile) => {
    const nextAir = airFiles.filter((f) => f.id !== file.id);
    await removeKocPortalItemOnGas({
      kocCode: koc.kocCode || koc.id,
      handle: koc.handle,
      branch: koc.branch,
      visitDate: koc.visitDate || '2026-12-30',
      kind: 'video_air',
      fileName: file.name,
      remainingCount: nextAir.length,
    });
    onSubmitPostAndFiles(koc.id, {
      videoAirSaved: nextAir.length > 0,
      uploadedAirFiles: nextAir,
    });
    onNotify(`Đã xóa video "${file.name}" — bạn có thể chọn lại video đúng.`);
  };

  const handleRawFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;
    setUploadingRaw(true);
    try {
      const batch = fileList.slice(0, 8);
      const encoded = await Promise.all(batch.map(readFileAsBase64));
      const res = await submitKocPortalToGas({
        kocCode: koc.kocCode || koc.id,
        handle: koc.handle,
        branch: koc.branch,
        visitDate: koc.visitDate || '2026-12-30',
        postLink: postLink.trim() || koc.postLink || '',
        uploadKind: 'raw',
        files: encoded,
      });
      const added: PortalUploadedFile[] = batch.map((f, idx) => ({
        id: `raw-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: f.name,
        sizeLabel: formatBytes(f.size),
      }));
      const nextRaw = [...rawFiles.filter((f) => !f.id.startsWith('legacy-raw-')), ...added];
      onSubmitPostAndFiles(koc.id, {
        returnedRawSource: true,
        rawFilesCount: nextRaw.length,
        uploadedRawFiles: nextRaw,
        driveFolderUrl: res.driveFolderUrl,
      });
      onNotify(
        `Đã tự động lưu ${added.length} file vào folder "${folderName}" & cập nhật Cột S = TRUE!`
      );
    } finally {
      setUploadingRaw(false);
    }
  };

  const handleRemoveRawFile = async (file: PortalUploadedFile) => {
    const nextRaw = rawFiles.filter((f) => f.id !== file.id);
    await removeKocPortalItemOnGas({
      kocCode: koc.kocCode || koc.id,
      handle: koc.handle,
      branch: koc.branch,
      visitDate: koc.visitDate || '2026-12-30',
      kind: 'raw',
      fileName: file.name,
      remainingCount: nextRaw.length,
    });
    onSubmitPostAndFiles(koc.id, {
      returnedRawSource: nextRaw.length > 0,
      rawFilesCount: nextRaw.length,
      uploadedRawFiles: nextRaw,
    });
    onNotify(`Đã xóa tệp "${file.name}" khỏi danh sách Raw Clips.`);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-page)',
        padding: '24px 16px 48px',
      }}
    >
      <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {onExitPreview && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button className="btn btn-sm" onClick={onExitPreview}>
              <ArrowLeft size={14} /> Quay lại Văn phòng Office OS (Thi)
            </button>
            <span className="badge badge-blue">Chế độ xem thử KOC Portal · ?k={koc.kocCode || koc.id}</span>
          </div>
        )}

        {/* Brand Welcome Card */}
        <div className="overview-hero" style={{ marginBottom: 0, padding: '24px 26px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div className="brand-logo" style={{ width: 38, height: 38 }}>
              M
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Mía &amp; More · Creator Portal</div>
              <div style={{ fontSize: 12, color: '#b4c5b6' }}>
                Collaboration Hub · Code {koc.kocCode || koc.id}
              </div>
            </div>
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800 }}>
            Welcome, {koc.name}! 🌿✨
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: '#c4d4c6' }}>
            Thank you for visiting Mía &amp; More! Use this page to check your collaboration details
            and submit your live reel link{koc.agreedRawSource ? ' & raw clips' : ''} in one step.
          </p>
        </div>

        {/* Visit Details & 4 Required Tags */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>Your Collaboration Summary</h3>
          <div className="grid-2" style={{ gap: 10, marginBottom: 14 }}>
            <div className="card-subtle" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                <MapPin size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                Branch Location
              </div>
              <strong style={{ fontSize: 14 }}>Mía &amp; More — {koc.branch}</strong>
            </div>
            <div className="card-subtle" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                <CalendarDays size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                Visit Date &amp; Time
              </div>
              <strong style={{ fontSize: 14 }}>
                {koc.visitDate || 'Confirmed'} · {koc.visitTime || 'TBD'}
              </strong>
            </div>
            <div className="card-subtle" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                <Gift size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                Hosted Offer
              </div>
              <strong style={{ fontSize: 14 }}>{koc.offer}</strong>
            </div>
            {koc.discountCode && (
              <div className="card-subtle" style={{ padding: '10px 12px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <Sparkles size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Exclusive 15% Code (Valid 30 days)
                </div>
                <strong style={{ fontSize: 14, color: 'var(--brand-forest)' }}>
                  {koc.discountCode} ({koc.branch} only)
                </strong>
              </div>
            )}
          </div>

          <div
            className="card-subtle"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 3 }}>
                REQUIRED TAGS &amp; COLLABORATOR INVITE (+ LOCATION TAG)
              </div>
              <code style={{ fontSize: 12 }}>{requiredTags}</code>
            </div>
            <button
              className="btn btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(requiredTags);
                onNotify('Copied all 4 required tags!');
              }}
            >
              <Copy size={12} /> Copy 4 Tags
            </button>
          </div>
        </div>

        {/* Step 1: Submit Live Post Link (with Remove button if mistaken) */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15.5 }}>
              <Link2 size={16} style={{ verticalAlign: -3, marginRight: 6 }} />
              1. Submit Your Live Post / Reel Link
            </h3>
            {koc.postLink && <span className="badge badge-green">✓ Submitted</span>}
          </div>
          <form onSubmit={handleSavePostLink} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              value={postLink}
              onChange={(e) => setPostLink(e.target.value)}
              placeholder="Paste your Instagram Reel or TikTok URL..."
            />
            <button type="submit" className="btn btn-primary">
              <CheckCircle2 size={15} /> Save Post Link
            </button>
            {koc.postLink && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleRemovePostLink}
                title="Xóa link bài đăng nếu dán nhầm"
              >
                <Trash2 size={13} /> Remove
              </button>
            )}
          </form>
        </div>

        {/* Step 2: Upload Final Video Air (with per-file Remove button!) */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15.5 }}>
              <Video size={16} style={{ verticalAlign: -3, marginRight: 6 }} />
              2. Upload Final Video (Optional Archive)
            </h3>
            {koc.videoAirSaved && <span className="badge badge-green">✓ Saved to Video Air</span>}
          </div>

          <label
            className="card-subtle"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              gap: 10,
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {uploadingAir
                ? 'Uploading video...'
                : 'Choose final edited video (.mp4 / .mov) to archive in Mía & More Video Air'}
            </span>
            <span className="btn btn-sm">Choose Video</span>
            <input
              type="file"
              accept="video/*"
              style={{ display: 'none' }}
              onChange={handleVideoAirSelected}
            />
          </label>

          {airFiles.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
              {airFiles.map((file) => (
                <div
                  key={file.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 11px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <FileVideo size={15} color="var(--brand-forest)" style={{ flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {file.name}
                    </span>
                    {file.sizeLabel && (
                      <span style={{ color: 'var(--text-muted)', fontSize: 11.5, flexShrink: 0 }}>
                        ({file.sizeLabel})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ padding: '4px 9px', fontSize: 11.5, flexShrink: 0 }}
                    onClick={() => handleRemoveAirFile(file)}
                    title="Xóa file nếu tải nhầm"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step 3: Raw Source Camera Upload — STRICTLY GUARDED BY COLUMN R (with per-file Remove!) */}
        {koc.agreedRawSource ? (
          <div className="card" style={{ borderColor: 'rgba(46, 90, 66, 0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 15.5 }}>
                <Camera size={16} style={{ verticalAlign: -3, marginRight: 6 }} />
                3. Upload Raw Photo / Video Clips
              </h3>
              {koc.returnedRawSource ? (
                <span className="badge badge-green">
                  ✓ Received ({rawFiles.length || koc.rawFilesCount || 1} files)
                </span>
              ) : (
                <span className="badge badge-amber">Pending Raw Clips</span>
              )}
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Files are automatically organized into Drive folder <code>{folderName}</code> and our
              content team (Nguyên) is notified automatically.
            </p>
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '24px 16px',
                borderRadius: 14,
                border: '2px dashed var(--brand-forest)',
                background: 'var(--green-bg)',
                color: 'var(--green-text)',
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: 'var(--brand-forest)',
                  color: '#c5e063',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Camera size={24} />
              </div>
              <strong style={{ fontSize: 14 }}>
                {uploadingRaw ? 'Uploading to Google Drive...' : 'Tap to Upload Raw Photos / Videos'}
              </strong>
              <span style={{ fontSize: 12 }}>
                Supports multiple .mp4, .mov, .jpg, .png clips at once
              </span>
              <input
                type="file"
                multiple
                accept="video/*,image/*"
                style={{ display: 'none' }}
                onChange={handleRawFilesSelected}
              />
            </label>

            {rawFiles.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Uploaded Raw Clips ({rawFiles.length}) — bấm Remove nếu tải nhầm:
                </div>
                {rawFiles.map((file) => (
                  <div
                    key={file.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 11px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <FileVideo size={15} color="var(--brand-forest)" style={{ flexShrink: 0 }} />
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {file.name}
                      </span>
                      {file.sizeLabel && (
                        <span style={{ color: 'var(--text-muted)', fontSize: 11.5, flexShrink: 0 }}>
                          ({file.sizeLabel})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ padding: '4px 9px', fontSize: 11.5, flexShrink: 0 }}
                      onClick={() => handleRemoveRawFile(file)}
                      title="Xóa file raw nếu tải nhầm"
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="card-subtle" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <Lock size={15} color="var(--text-muted)" />
            <span>
              Raw source upload is not required for this collaboration — thank you so much for
              sharing your lovely experience with Mía &amp; More! 💚
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
