import React, { useMemo, useState } from 'react';
import { X, Calculator, AlertTriangle, CheckCircle2, UserPlus } from 'lucide-react';
import { BranchName, KocRecord, KocScoreInput } from '../types/booking';
import { calculateKocScore, getBranchOffer } from '../utils/scoring';

interface KocScorerModalProps {
  onClose: () => void;
  onSaveKoc: (koc: Omit<KocRecord, 'id'>) => void;
}

export const KocScorerModal: React.FC<KocScorerModalProps> = ({ onClose, onSaveKoc }) => {
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [sourceFound, setSourceFound] = useState('Tagged quán Việt Garden Grove');
  const [branch, setBranch] = useState<BranchName>('Garden Grove');

  const [input, setInput] = useState<KocScoreInput>({
    medianComments: 12,
    meaningfulCommentPct: 45,
    creatorReplyPosts: 7,
    engagementRatePct: 4.2,
    followers: 3200,
    ocPostsIn12: 9,
    fbPostsIn12: 9,
    medianViews: 2600,
    postsIn30Days: 6,
    qualityClearVisual: true,
    qualityDishOpinion: true,
    qualityShopAddress: true,
    notInOC: false,
    noPostIn60Days: false,
    botCommentsOver50Pct: false,
    repeatedCommenters8Of12: false,
    undisclosedSponsoredAd: false,
    needsManualCheckNote: '',
  });

  const result = useMemo(() => calculateKocScore(input), [input]);

  const setNumOrNull = (key: keyof KocScoreInput, raw: string) => {
    setInput((prev) => ({
      ...prev,
      [key]: raw.trim() === '' ? null : Number(raw),
    }));
  };

  const verdictBadgeClass =
    result.verdict === 'NÊN HỢP TÁC'
      ? 'badge-green'
      : result.verdict === 'CÂN NHẮC'
        ? 'badge-amber'
        : result.verdict === 'CHƯA ĐỦ DỮ LIỆU'
          ? 'badge-gray'
          : 'badge-red';

  const handleSave = () => {
    const cleanHandle = handle.trim()
      ? handle.trim().startsWith('@')
        ? handle.trim()
        : `@${handle.trim()}`
      : '@new.oc.creator';
    const cleanName = name.trim() || cleanHandle.replace('@', '');
    const isOC = branch === 'Garden Grove' || branch === 'Fountain Valley';
    const autoPass = result.finalScore >= 75 && result.verdict === 'NÊN HỢP TÁC';
    onSaveKoc({
      year: branch === 'Atlanta' ? 2027 : 2026,
      name: cleanName,
      handle: cleanHandle,
      profileUrl: profileUrl.trim() || `https://instagram.com/${cleanHandle.replace('@', '')}`,
      platform: 'Instagram',
      followers: input.followers,
      region: branch === 'Atlanta' ? 'Atlanta' : isOC ? 'OC' : 'SeattleKent',
      branch,
      offer: getBranchOffer(branch),
      stage: autoPass ? 'outbound' : 'sourcing',
      approvalStep:
        result.verdict === 'KHÔNG NÊN HỢP TÁC'
          ? '5_rejected'
          : autoPass
            ? '4_approved'
            : '1_unscored',
      grade: result.grade,
      reminderCount: 0,
      chatboxStatus: 'Chưa liên hệ',
      sourceFound,
      evidenceUrl: evidenceUrl.trim() || undefined,
      dateFound: '30/12/2026',
      score: result.finalScore,
      verdict: result.verdict,
      scoreBreakdown: { a: result.scoreA, b: result.scoreB, c: result.scoreC },
      needsManualCheck: input.needsManualCheckNote?.trim() || undefined,
      isBooked: false,
      visitOutcome: 'Chờ visit',
      mailStatus: 'Chưa gửi',
      storeStatus: 'Chưa báo',
      videoAirSaved: false,
      agreedRawSource: true,
      returnedRawSource: false,
      contentStorage: 'Chưa yêu cầu',
      notes: result.summaryNote,
      updatedToday: true,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 900 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Calculator size={20} color="var(--brand-forest)" />
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>
                Giai đoạn 1 — Bảng Chấm điểm KOC Thang 100 điểm (screen-koc)
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Mở 12 bài gần nhất (bỏ bài ghim), lấy trung vị • Để trống ô số nếu "không xem được"
                để tự quy đổi về 100đ.
              </div>
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* Live Verdict Header */}
        <div
          className="card-subtle"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tabular" style={{ fontSize: 28, fontWeight: 800 }}>
                {result.finalScore}
                <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 600 }}>
                  /100đ
                </span>
              </span>
              <span className={`badge ${verdictBadgeClass}`} style={{ fontSize: 12.5, padding: '5px 12px' }}>
                {result.verdict}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              {result.summaryNote}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 12 }} className="tabular">
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Nhóm A (55đ)</div>
              <strong>{result.scoreA}đ</strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Nhóm B (3đ)</div>
              <strong>{result.scoreB}đ</strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Nhóm C (42đ)</div>
              <strong>{result.scoreC}đ</strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Thiếu tối đa</div>
              <strong style={{ color: result.missingMaxPoints > 10 ? 'var(--red-text)' : undefined }}>
                {result.missingMaxPoints}đ
              </strong>
            </div>
          </div>
        </div>

        {/* Identity Row */}
        <div className="grid-3" style={{ marginBottom: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Tên hiển thị thật (Display Name)
            </label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Chloe Nguyen"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Username IG / TikTok
            </label>
            <input
              className="input"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@chloeeats.oc"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Chi nhánh mục tiêu
            </label>
            <select
              className="select"
              value={branch}
              onChange={(e) => setBranch(e.target.value as BranchName)}
            >
              <option value="Garden Grove">Garden Grove (OC — Active)</option>
              <option value="Fountain Valley">Fountain Valley (OC — Active)</option>
              <option value="MLK Seattle">MLK Seattle (Tạm ngưng mời mới)</option>
              <option value="Kent">Kent (Tạm ngưng mời mới)</option>
            </select>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 16 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Link kênh
            </label>
            <input
              className="input"
              value={profileUrl}
              onChange={(e) => setProfileUrl(e.target.value)}
              placeholder="https://instagram.com/..."
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Link bài làm bằng chứng (Bắt buộc)
            </label>
            <input
              className="input"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder="https://instagram.com/p/..."
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Nguồn tìm thấy
            </label>
            <input
              className="input"
              value={sourceFound}
              onChange={(e) => setSourceFound(e.target.value)}
            />
          </div>
        </div>

        {/* Group A + B + C Inputs */}
        <div className="grid-2" style={{ marginBottom: 16 }}>
          <div className="card-subtle">
            <h4 style={{ margin: '0 0 10px', fontSize: 13.5 }}>
              A. Bình luận &amp; Tương tác follower (55đ) + B. Quy mô (3đ)
            </h4>
            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  1. Trung vị bình luận/bài (20đ)
                </label>
                <input
                  type="number"
                  className="input"
                  value={input.medianComments ?? ''}
                  onChange={(e) => setNumOrNull('medianComments', e.target.value)}
                  placeholder="Bỏ trống nếu ẩn"
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  2. % Bình luận có nội dung (10đ)
                </label>
                <input
                  type="number"
                  className="input"
                  value={input.meaningfulCommentPct ?? ''}
                  onChange={(e) => setNumOrNull('meaningfulCommentPct', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  3. Số bài chủ kênh reply / 12 (15đ)
                </label>
                <input
                  type="number"
                  max={12}
                  className="input"
                  value={input.creatorReplyPosts ?? ''}
                  onChange={(e) => setNumOrNull('creatorReplyPosts', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  4. ER% = (Like+Cmt+Share)/FL (10đ)
                </label>
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  value={input.engagementRatePct ?? ''}
                  onChange={(e) => setNumOrNull('engagementRatePct', e.target.value)}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  B. Số Follower (Chuẩn OC: 1.000 – dưới 5.000 = 3đ)
                </label>
                <input
                  type="number"
                  className="input"
                  value={input.followers}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, followers: Number(e.target.value) || 0 }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="card-subtle">
            <h4 style={{ margin: '0 0 10px', fontSize: 13.5 }}>
              C. Mức độ phù hợp OC &amp; Chất lượng (42đ)
            </h4>
            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  5. Số bài tại OC / 12 bài (12đ)
                </label>
                <input
                  type="number"
                  max={12}
                  className="input"
                  value={input.ocPostsIn12 ?? ''}
                  onChange={(e) => setNumOrNull('ocPostsIn12', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  6. Số bài đồ ăn/uống / 12 (10đ)
                </label>
                <input
                  type="number"
                  max={12}
                  className="input"
                  value={input.fbPostsIn12 ?? ''}
                  onChange={(e) => setNumOrNull('fbPostsIn12', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  7. Trung vị View video (10đ)
                </label>
                <input
                  type="number"
                  className="input"
                  value={input.medianViews ?? ''}
                  onChange={(e) => setNumOrNull('medianViews', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  8. Số bài trong 30 ngày (5đ)
                </label>
                <input
                  type="number"
                  className="input"
                  value={input.postsIn30Days ?? ''}
                  onChange={(e) => setNumOrNull('postsIn30Days', e.target.value)}
                />
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="checkbox"
                    checked={input.qualityClearVisual}
                    onChange={(e) =>
                      setInput((p) => ({ ...p, qualityClearVisual: e.target.checked }))
                    }
                  />
                  Hình rõ (+2đ)
                </label>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="checkbox"
                    checked={input.qualityDishOpinion}
                    onChange={(e) =>
                      setInput((p) => ({ ...p, qualityDishOpinion: e.target.checked }))
                    }
                  />
                  Nhận xét món riêng (+2đ)
                </label>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="checkbox"
                    checked={input.qualityShopAddress}
                    onChange={(e) =>
                      setInput((p) => ({ ...p, qualityShopAddress: e.target.checked }))
                    }
                  />
                  Rõ tên &amp; địa chỉ (+1đ)
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Hard Disqualification Gate (Bước 1.4) */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px solid rgba(150, 31, 31, 0.25)',
            background: 'var(--red-bg)',
            color: 'var(--red-text)',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, marginBottom: 8 }}>
            <AlertTriangle size={15} /> Cờ Loại cứng (Bước 1.4 — vi phạm 1 mục sẽ loại dù điểm cao)
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={input.notInOC}
                onChange={(e) => setInput((p) => ({ ...p, notInOC: e.target.checked }))}
              />
              Không hoạt động tại OC
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={input.noPostIn60Days}
                onChange={(e) => setInput((p) => ({ ...p, noPostIn60Days: e.target.checked }))}
              />
              Không có bài mới trong 60 ngày
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={input.botCommentsOver50Pct}
                onChange={(e) =>
                  setInput((p) => ({ ...p, botCommentsOver50Pct: e.target.checked }))
                }
              />
              ≥50% bình luận nghi bot
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={input.repeatedCommenters8Of12}
                onChange={(e) =>
                  setInput((p) => ({ ...p, repeatedCommenters8Of12: e.target.checked }))
                }
              />
              Nhóm cmt lặp ≥8/12 bài
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={input.undisclosedSponsoredAd}
                onChange={(e) =>
                  setInput((p) => ({ ...p, undisclosedSponsoredAd: e.target.checked }))
                }
              />
              QC không gắn nhãn
            </label>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
            Ghi chú "Cần kiểm tra lại" (nếu chỉ nghi ngờ chưa đủ bằng chứng)
          </label>
          <input
            className="input"
            value={input.needsManualCheckNote}
            onChange={(e) => setInput((p) => ({ ...p, needsManualCheckNote: e.target.value }))}
            placeholder="Để trống nếu đã xác minh rõ..."
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            <CheckCircle2 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
            Đủ ≥75đ (NÊN HỢP TÁC) sẽ tự vào thẳng Hàng đợi DM ≥45s — bỏ qua bước duyệt.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={onClose}>
              Đóng
            </button>
            <button className="btn btn-primary" onClick={handleSave}>
              <UserPlus size={15} />{' '}
              {result.finalScore >= 75 && result.verdict === 'NÊN HỢP TÁC'
                ? 'Lưu & Vào thẳng Hàng đợi DM'
                : 'Lưu vào danh sách lọc (GĐ 1)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
