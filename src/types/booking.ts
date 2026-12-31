export type WorkspaceMode = '2d' | '3d';
export type ThemeMode = 'light' | 'dark';
export type ActiveRole = 'thi' | 'phuong' | 'bks';
export type ActiveYear = 2026 | 2027;

export type NavSection =
  | 'monthly_report'
  | 'overview'
  | 'flow'
  | 'calendar'
  | 'reports'
  | 'team';

export type BookingStepId = 1 | 2 | 3 | 4 | 5;

export type LikesMetric = number | 'x';

export type BranchName =
  | 'Garden Grove'
  | 'Fountain Valley'
  | 'MLK Seattle'
  | 'Kent'
  | 'Atlanta';

export type RegionKey = 'OC' | 'SeattleKent' | 'Atlanta';

export type BookingStage =
  | 'sourcing'
  | 'outbound'
  | 'deal'
  | 'visit_preview'
  | 'live_raw'
  | 'completed';

/**
 * 4-step BKS -> Lead Governance Gate (từ Mía & More Team Portal)
 * Khóa nút Mời cho tới khi đạt `4_approved`
 */
export type LeadApprovalStep =
  | '1_unscored'
  | '2_wait_bks'
  | '3_wait_lead'
  | '4_approved'
  | '5_rejected';

export type LeadGrade = 'Hạng A' | 'Hạng B' | 'Hạng C' | 'Loại' | 'Chưa chấm';

export type VisitOutcome = 'Chờ visit' | 'Đã đến' | 'Hẹn lại' | 'Hủy';

export type ChatboxStatus =
  | 'Chưa liên hệ'
  | 'Chưa phản hồi'
  | 'Đã phản hồi'
  | 'Đồng ý hẹn'
  | 'Yêu cầu paid'
  | 'Ở vùng khác'
  | 'Từ chối'
  | 'Hẹn lại vào tháng sau';

export type MailStatus = 'Chưa gửi' | 'Đã gửi - Chờ reply' | 'CONFIRMED';
export type StoreStatus = 'Chưa báo' | 'Đã báo';
export type RawStorageStatus = 'Chưa yêu cầu' | 'Đang chờ raw' | 'Đã lưu kho' | 'Không trả raw';

export type ScoreVerdict =
  | 'NÊN HỢP TÁC'
  | 'CÂN NHẮC'
  | 'KHÔNG NÊN HỢP TÁC'
  | 'CHƯA ĐỦ DỮ LIỆU';

export interface KocScoreInput {
  medianComments: number | null;
  meaningfulCommentPct: number | null;
  creatorReplyPosts: number | null;
  engagementRatePct: number | null;
  followers: number;
  ocPostsIn12: number | null;
  fbPostsIn12: number | null;
  medianViews: number | null;
  postsIn30Days: number | null;
  qualityClearVisual: boolean;
  qualityDishOpinion: boolean;
  qualityShopAddress: boolean;
  notInOC: boolean;
  noPostIn60Days: boolean;
  botCommentsOver50Pct: boolean;
  repeatedCommenters8Of12: boolean;
  undisclosedSponsoredAd: boolean;
  needsManualCheckNote?: string;
}

export interface KocScoreResult {
  scoreA: number;
  scoreB: number;
  scoreC: number;
  rawEarned: number;
  maxAvailable: number;
  missingMaxPoints: number;
  finalScore: number;
  verdict: ScoreVerdict;
  grade: LeadGrade;
  hardFailReasons: string[];
  summaryNote: string;
}

export interface PreviewChecklist {
  videoClearBright: boolean;
  foodDrinkVisible: boolean;
  branchCorrect: boolean;
  audioClear: boolean;
  fourTagsPresent: boolean;
  locationTagPresent: boolean;
  code15Valid30Days: boolean;
}

export interface KocRecord {
  id: string;
  kocCode?: string; // O-1111, S-699 (dùng nội bộ Work/Sheet; không dùng trong Báo cáo Ngày Trello)
  year: ActiveYear;
  name: string; // Natural display name
  handle: string; // @handle
  niche?: string; // Food & Drink / OC Lifestyle...
  profileUrl: string;
  platform: 'Instagram' | 'TikTok';
  followers: number;
  region: RegionKey;
  branch: BranchName;
  offer: string;
  discountCode?: string;
  stage: BookingStage;
  // Luồng Tìm & Mời (Team Portal)
  approvalStep: LeadApprovalStep;
  grade?: LeadGrade;
  verifiedStatsNote?: string; // VD: Verified OC/SoCal (avg 8,018 views, min 1,884, 0.8d ago)
  reminderCount: number; // 0, 1, 2 (tối đa 2 lần cho KOC điểm cao)
  reminderDue?: boolean;
  chatboxStatus: ChatboxStatus;
  paidFeeAsk?: string;
  sourceFound: string;
  evidenceUrl?: string;
  dateFound: string; // dd/mm/yyyy
  dateInvited?: string; // dd/mm/yyyy
  recollabDate?: string;
  score?: number;
  verdict?: ScoreVerdict;
  scoreBreakdown?: { a: number; b: number; c: number };
  needsManualCheck?: string;
  // Luồng Work (Sau khi Chốt lịch)
  isBooked: boolean; // Đã chốt lịch & nằm trong Work
  visitOutcome: VisitOutcome;
  email?: string;
  phone?: string;
  visitDate?: string; // YYYY-MM-DD
  visitTime?: string; // e.g. "14:30"
  kpiWeek?: string; // e.g. "W4-Dec (T12/2026)"
  kpiMonth?: string; // e.g. "T12/2026"
  visitMonth?: string; // e.g. "T10/2026"
  airMonth?: string; // e.g. "T10/2026"
  mailStatus: MailStatus;
  storeStatus: StoreStatus;
  portalLink?: string; // ?k=O-1111
  portalOpenedAt?: string; // e.g. "26/12/2026 16:56"
  dmReminded?: boolean;
  followUpDone?: boolean;
  // Content, Preview & Video Air
  previewReceived?: boolean;
  previewApproved?: boolean;
  previewChecklist?: PreviewChecklist;
  airDate?: string; // YYYY-MM-DD
  postLink?: string;
  videoAirSaved: boolean; // Đã lưu Kho Drive Video Air
  uploadedAirFiles?: { id: string; name: string; sizeLabel?: string }[];
  views?: number;
  likes?: LikesMetric;
  comments?: number;
  kocReplyUniqueCount?: number; // KOC Reply Cmt (1 tk = 1 lượt)
  performanceScreenshot7d?: boolean;
  // Raw Source (Column R / S / T)
  agreedRawSource: boolean; // Cột R: Có trả sources
  returnedRawSource: boolean; // Cột S: Đã trả sources
  rawFilesCount?: number;
  uploadedRawFiles?: { id: string; name: string; sizeLabel?: string }[];
  contentStorage: RawStorageStatus; // Cột T
  driveFolderLink?: string;
  isHistoricalArchive?: boolean;
  notes?: string;
  updatedToday?: boolean;
}

export type ApprovalType =
  | 'bks_lead_koc'
  | 'outbound_dm'
  | 'recollab'
  | 'confirm_email'
  | 'preview_review'
  | 'exception_request';

export type ApprovalStatus = 'pending' | 'approved' | 'revision_requested';

export interface ApprovalItem {
  id: string;
  type: ApprovalType;
  title: string;
  subtitle: string;
  roomLabel: string;
  submittedBy: string;
  submittedAt: string;
  region: RegionKey;
  branch?: BranchName;
  kocId?: string;
  status: ApprovalStatus;
  guardrailNote: string;
  draftContent: string;
  metadata?: {
    batchCount?: number;
    pacingSeconds?: number;
    channelAccount?: string;
    checklist?: PreviewChecklist;
    targetApprovalStep?: LeadApprovalStep;
  };
  reviewerFeedback?: string;
  decidedAt?: string;
}

export interface MyTaskItem {
  id: string;
  title: string;
  phase: BookingStage;
  cycle: 'Đầu ca' | 'Trong ca' | 'Cuối ca' | 'Tuần' | 'Tháng';
  dueLabel: string;
  urgent: boolean;
  done: boolean;
  assignee: string;
}

export interface BrainRule {
  id: string;
  fileTag: string;
  category: 'Guardrail' | 'Campaign' | 'Scoring' | 'Approval' | 'Raw Source' | 'Report';
  title: string;
  content: string;
  strict: boolean;
}

export interface RoomTool {
  id: string;
  code: string;
  name: string;
  detail: string;
  connected: boolean;
  url?: string;
}

export interface RoomSkill {
  id: string;
  command: string;
  description: string;
  targetApprovalType: ApprovalType;
  paused?: boolean;
  pausedReason?: string;
}

export interface RoomAgent {
  id: string;
  initials: string;
  name: string;
  role: string;
  isLead?: boolean;
  isHuman?: boolean;
  engine: string;
  status: 'Active' | 'Idle' | 'Standby';
  avatarColor: string;
}

export interface RoomSchedule {
  id: string;
  time: string;
  label: string;
  skill: string;
}

export interface OfficeRoom {
  id: string;
  code: string;
  name: string;
  shortName: string;
  status: 'active' | 'expandable';
  accentColor: string;
  floorColor: string;
  wallColor: string;
  leadName: string;
  leadRole: string;
  description: string;
  position: { x: number; y: number };
  kpis: { label: string; value: string }[];
  tools: RoomTool[];
  skills: RoomSkill[];
  agents: RoomAgent[];
  schedules: RoomSchedule[];
  permissions: { doc: string; mode: string }[];
}

export interface TeamMember {
  id: string;
  initials: string;
  name: string;
  role: string;
  department: 'Booking & Growth' | 'Leadership & BKS' | 'Content & Storage' | 'Store Operations';
  avatarColor: string;
  isPrimaryBooking?: boolean;
  workMode: ('Onsite' | 'Remote' | 'Off')[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorType: 'thi' | 'phuong' | 'bks' | 'ai_skill';
  action: string;
}

export interface RedeemRecord {
  id: string;
  month: string;
  branch: BranchName;
  kocName: string;
  discountCode: string;
  prevCumulative: number;
  currentCumulative: number;
  note?: string;
}

export interface MonthlyKpiTargets {
  storeVisitsTarget: number;
  newBookingsTarget: number;
  airPostsTarget: number;
  totalViewsTarget: number;
  avgErTargetPct: number;
  rawSourcesTarget: number;
  redeemTarget: number;
}

export interface MonthlyPillar {
  id: string;
  title: string;
  summary: string;
  highlight: string;
}

export interface NextMonthKpiItem {
  id: string;
  label: string;
  target: string;
  owner: string;
  note: string;
}

export interface StaffAssignmentItem {
  name: string;
  role: string;
  responsibilities: string;
}

export interface MonthlyReportConfig {
  month: string;
  title: string;
  targets: MonthlyKpiTargets;
  pillars: MonthlyPillar[];
  prevMonthBaseline: {
    storeVisits: number;
    newBookings: number;
    airPosts: number;
    totalViews: number;
    avgErPct: number;
    rawSources: number;
    redeems: number;
  };
  staffAssignments: StaffAssignmentItem[];
  operationalNotes: string[];
  nextMonthKpis: NextMonthKpiItem[];
}

export interface AppState {
  theme: ThemeMode;
  mode: WorkspaceMode;
  activeNav: NavSection;
  activeRole: ActiveRole;
  activeYear: ActiveYear;
  activeReportMonth: string;
  autoReplyEnabled: boolean;
  kocs: KocRecord[];
  approvals: ApprovalItem[];
  tasks: MyTaskItem[];
  brainRules: BrainRule[];
  rooms: OfficeRoom[];
  team: TeamMember[];
  auditLog: AuditEntry[];
  monthlyConfigs: Record<string, MonthlyReportConfig>;
  redeemRecords: RedeemRecord[];
}
