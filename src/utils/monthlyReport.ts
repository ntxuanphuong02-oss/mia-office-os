import {
  AppState,
  BranchName,
  KocRecord,
  MonthlyReportConfig,
  RedeemRecord,
} from '../types/booking';
import {
  getAirMonth,
  getBookedMonth,
  getVisitMonth,
  isBranchPausedForNewBooking,
} from './scoring';

export const REPORT_BRANCHES: BranchName[] = [
  'Kent',
  'MLK Seattle',
  'Garden Grove',
  'Fountain Valley',
];

export interface AiredPostReportRow {
  koc: KocRecord;
  erPct: number | null;
  isHiddenLike: boolean;
  visitMonth: string;
  airMonth: string;
}

export interface BranchReportRow {
  branch: BranchName;
  campaignStatus: 'active' | 'paused';
  scheduledCount: number;
  actualVisits: number;
  rescheduledExcluded: number;
  newBookings: number;
  airPosts: number;
  notes: string;
}

export interface MomComparisonRow {
  key:
    | 'storeVisits'
    | 'newBookings'
    | 'airPosts'
    | 'totalViews'
    | 'avgErPct'
    | 'rawSources'
    | 'redeems';
  label: string;
  unit: string;
  prevValue: number | null;
  currentValue: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export interface MonthlyReportResult {
  month: string;
  config: MonthlyReportConfig;
  kpis: {
    storeVisitsActual: number;
    storeVisitsTarget: number;
    storeVisitsPct: number;
    rescheduledExcluded: number;
    newBookingsActual: number;
    newBookingsTarget: number;
    airPostsActual: number;
    airPostsTarget: number;
    airPostsFromPrevMonth: number;
    airPostsFromCurrentMonth: number;
    totalViews: number;
    totalViewsTarget: number;
    avgErPct: number | null;
    avgErTargetPct: number;
    sufficientErCount: number;
    hiddenLikeCount: number;
    rawSourcesReturned: number;
    rawSourcesTarget: number;
    redeemActual: number;
    redeemTarget: number;
  };
  branchRows: BranchReportRow[];
  airedPosts: AiredPostReportRow[];
  evaluationGroups: {
    topLikes: AiredPostReportRow[];
    topComments: AiredPostReportRow[];
    hiddenLikes: AiredPostReportRow[];
    topViews: AiredPostReportRow[];
    top3ViewsSum: number;
    top3ViewsPct: number;
    topEr: AiredPostReportRow[];
  };
  rawSourceKocs: KocRecord[];
  redeemRows: Array<RedeemRecord & { monthlyActual: number }>;
  redeemByBranch: Record<BranchName, number>;
  redeemTotal: number;
  momRows: MomComparisonRow[];
}

export function createDefaultMonthlyConfig(monthKey: string): MonthlyReportConfig {
  return {
    month: monthKey,
    title: `BÁO CÁO MARKETING – PHẦN BOOKING KOC · ${monthKey}`,
    targets: {
      storeVisitsTarget: 28,
      newBookingsTarget: 30,
      airPostsTarget: 25,
      totalViewsTarget: 40000,
      avgErTargetPct: 5,
      rawSourcesTarget: 7,
      redeemTarget: 5,
    },
    pillars: [
      {
        id: 'pil-1',
        title: '1. Vận hành',
        summary: 'Theo dõi sát tiến độ mời, confirm email, báo store và kiểm tra preview.',
        highlight: 'Động bộ dữ liệu trực tiếp từ Booking Flow & Visit Calendar',
      },
      {
        id: 'pil-2',
        title: '2. Truyền thông',
        summary: 'Đo lường views, tương tác và tỷ lệ ER trung bình trên các bài đủ chỉ số.',
        highlight: 'Tách riêng bài ẩn like (x), không quy về 0',
      },
      {
        id: 'pil-3',
        title: '3. Tài nguyên',
        summary: 'Kiểm soát chặt Kho Video Air và Kho Raw Source theo Cột R = TRUE.',
        highlight: 'Đúng chuẩn tên thư mục YYYYMMDD - [user_ig] - [chi nhánh]',
      },
      {
        id: 'pil-4',
        title: '4. Chuyển đổi & Chi phí',
        summary: 'Đo lường lượt redeem mã 15% theo phép trừ lũy kế từng KOC.',
        highlight: 'Lũy kế kỳ này − Lũy kế kỳ trước = Thực nhận tháng',
      },
    ],
    prevMonthBaseline: {
      storeVisits: 0,
      newBookings: 0,
      airPosts: 0,
      totalViews: 0,
      avgErPct: 0,
      rawSources: 0,
      redeems: 0,
    },
    staffAssignments: [
      {
        name: 'Thi',
        role: 'Booking KOC/KOL',
        responsibilities: 'Tìm, chấm điểm 100đ, outbound DM/Email, báo store, nhắc preview & thu raw.',
      },
      {
        name: 'Nguyên',
        role: 'Content & Editor',
        responsibilities: 'Nhận Raw Source & Video Air từ Drive để dựng Reels/Ads.',
      },
      {
        name: 'Ms. Mi & Store Team',
        role: 'Store Operations',
        responsibilities: 'Tiếp đón KOC ghé quán & đối soát lượt Redeem mã 15%.',
      },
    ],
    operationalNotes: [
      'Không đếm trùng lịch Hẹn lại vào số KOC thực tế đến store.',
      'Các bài ẩn like ("x") được tách riêng khỏi mẫu số tính ER trung bình.',
    ],
    nextMonthKpis: [],
  };
}

function isSufficientForEr(koc: KocRecord): boolean {
  return (
    typeof koc.likes === 'number' &&
    Number.isFinite(koc.likes) &&
    koc.likes >= 0 &&
    typeof koc.comments === 'number' &&
    Number.isFinite(koc.comments) &&
    koc.comments >= 0 &&
    typeof koc.views === 'number' &&
    Number.isFinite(koc.views) &&
    koc.views > 0
  );
}

function computePreciseErPct(koc: KocRecord): number | null {
  if (!isSufficientForEr(koc)) return null;
  return ((koc.likes as number) + (koc.comments as number)) / (koc.views as number) * 100;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeMonthlyReport(state: AppState, monthKey: string): MonthlyReportResult {
  const config = state.monthlyConfigs[monthKey] ?? createDefaultMonthlyConfig(monthKey);

  // 1. Visits & New Bookings
  const visitMonthKocs = state.kocs.filter(
    (k) => k.isBooked && getVisitMonth(k) === monthKey
  );
  const actualVisitKocs = visitMonthKocs.filter((k) => k.visitOutcome === 'Đã đến');
  const rescheduledKocs = visitMonthKocs.filter((k) => k.visitOutcome === 'Hẹn lại');
  const newBookingKocs = state.kocs.filter(
    (k) => k.isBooked && getBookedMonth(k) === monthKey
  );

  const storeVisitsActual = actualVisitKocs.length;
  const storeVisitsTarget = config.targets.storeVisitsTarget;
  const storeVisitsPct =
    storeVisitsTarget > 0 ? round1((storeVisitsActual / storeVisitsTarget) * 100) : 0;
  const rescheduledExcluded = rescheduledKocs.length;
  const newBookingsActual = newBookingKocs.length;

  // 2. Aired Posts in monthKey
  const airedKocs = state.kocs
    .filter((k) => Boolean(k.postLink) && getAirMonth(k) === monthKey)
    .sort((a, b) => {
      const dateCmp = (a.airDate || '').localeCompare(b.airDate || '');
      if (dateCmp !== 0) return dateCmp;
      return a.name.localeCompare(b.name);
    });

  const airPostsFromPrevMonth = airedKocs.filter(
    (k) => getVisitMonth(k) !== monthKey
  ).length;
  const airPostsFromCurrentMonth = airedKocs.filter(
    (k) => getVisitMonth(k) === monthKey
  ).length;

  const airedPosts: AiredPostReportRow[] = airedKocs.map((k) => {
    const rawEr = computePreciseErPct(k);
    return {
      koc: k,
      erPct: rawEr !== null ? round2(rawEr) : null,
      isHiddenLike: k.likes === 'x',
      visitMonth: getVisitMonth(k),
      airMonth: getAirMonth(k),
    };
  });

  const totalViews = airedKocs.reduce(
    (sum, k) => sum + (typeof k.views === 'number' && Number.isFinite(k.views) ? k.views : 0),
    0
  );

  const sufficientRawErs = airedKocs
    .map((k) => computePreciseErPct(k))
    .filter((v): v is number => v !== null);
  const sufficientErCount = sufficientRawErs.length;
  const hiddenLikeCount = airedKocs.filter((k) => k.likes === 'x').length;
  const avgErPct =
    sufficientErCount > 0
      ? round2(sufficientRawErs.reduce((s, v) => s + v, 0) / sufficientErCount)
      : null;

  // 3. Raw Sources returned in monthKey
  const rawSourceKocs = state.kocs.filter(
    (k) =>
      k.isBooked &&
      k.returnedRawSource === true &&
      (getAirMonth(k) === monthKey || (!getAirMonth(k) && getVisitMonth(k) === monthKey))
  );
  const rawSourcesReturned = rawSourceKocs.length;

  // 4. Evaluation Groups (Top 5 with deterministic tie-breakers [metric desc, views desc, name asc])
  const tieBreak = (
    a: AiredPostReportRow,
    b: AiredPostReportRow,
    metricA: number,
    metricB: number
  ) => {
    if (metricB !== metricA) return metricB - metricA;
    const viewsA = typeof a.koc.views === 'number' ? a.koc.views : 0;
    const viewsB = typeof b.koc.views === 'number' ? b.koc.views : 0;
    if (viewsB !== viewsA) return viewsB - viewsA;
    return a.koc.name.localeCompare(b.koc.name);
  };

  const topLikes = airedPosts
    .filter((p) => typeof p.koc.likes === 'number' && Number.isFinite(p.koc.likes))
    .sort((a, b) => tieBreak(a, b, a.koc.likes as number, b.koc.likes as number))
    .slice(0, 5);

  const topComments = airedPosts
    .filter((p) => typeof p.koc.comments === 'number' && Number.isFinite(p.koc.comments))
    .sort((a, b) => tieBreak(a, b, a.koc.comments as number, b.koc.comments as number))
    .slice(0, 5);

  const hiddenLikes = airedPosts
    .filter((p) => p.isHiddenLike || p.erPct === null)
    .sort((a, b) => {
      const viewsA = typeof a.koc.views === 'number' ? a.koc.views : 0;
      const viewsB = typeof b.koc.views === 'number' ? b.koc.views : 0;
      if (viewsB !== viewsA) return viewsB - viewsA;
      return a.koc.name.localeCompare(b.koc.name);
    });

  const topViews = airedPosts
    .filter((p) => typeof p.koc.views === 'number' && p.koc.views > 0)
    .sort((a, b) => tieBreak(a, b, a.koc.views as number, b.koc.views as number))
    .slice(0, 5);

  const top3ViewsSum = topViews
    .slice(0, 3)
    .reduce((sum, p) => sum + (typeof p.koc.views === 'number' ? p.koc.views : 0), 0);
  const top3ViewsPct = totalViews > 0 ? round1((top3ViewsSum / totalViews) * 100) : 0;

  const topEr = airedPosts
    .filter((p) => p.erPct !== null)
    .sort((a, b) => {
      const rawA = computePreciseErPct(a.koc) ?? 0;
      const rawB = computePreciseErPct(b.koc) ?? 0;
      return tieBreak(a, b, rawA, rawB);
    })
    .slice(0, 5);

  // 5. Branch Rows (4 branches)
  const branchRows: BranchReportRow[] = REPORT_BRANCHES.map((branch) => {
    const branchVisits = visitMonthKocs.filter((k) => k.branch === branch);
    const scheduledCount = branchVisits.filter((k) => k.visitOutcome !== 'Hủy').length;
    const actualVisits = branchVisits.filter((k) => k.visitOutcome === 'Đã đến').length;
    const branchRescheduled = branchVisits.filter((k) => k.visitOutcome === 'Hẹn lại').length;
    const branchBookings = newBookingKocs.filter((k) => k.branch === branch).length;
    const branchAir = airedKocs.filter((k) => k.branch === branch).length;
    const paused = isBranchPausedForNewBooking(branch);

    let notes = '';
    if (paused) {
      notes =
        monthKey === 'T10/2026'
          ? `3 foods + 3 drinks + Code 15%${branchRescheduled > 0 ? ` (${branchRescheduled} ca hẹn lại không tính)` : ''}`
          : 'Tạm ngưng booking mới từ 16/12/2026 — chỉ xử lý hậu kỳ';
    } else {
      notes =
        branchRescheduled > 0
          ? `Loại trừ ${branchRescheduled} ca hẹn lại để tránh đếm trùng`
          : 'Đang chạy booking mới (3 drinks + 1 food item)';
    }

    return {
      branch,
      campaignStatus: paused ? 'paused' : 'active',
      scheduledCount,
      actualVisits,
      rescheduledExcluded: branchRescheduled,
      newBookings: branchBookings,
      airPosts: branchAir,
      notes,
    };
  });

  // 6. Redeem Records (cumulative subtraction)
  const redeemRows = state.redeemRecords
    .filter((r) => r.month === monthKey)
    .map((r) => ({
      ...r,
      monthlyActual: Math.max(0, r.currentCumulative - r.prevCumulative),
    }));

  const redeemByBranch: Record<BranchName, number> = {
    'Garden Grove': 0,
    'Fountain Valley': 0,
    'MLK Seattle': 0,
    Kent: 0,
    Atlanta: 0,
  };
  for (const row of redeemRows) {
    redeemByBranch[row.branch] = (redeemByBranch[row.branch] || 0) + row.monthlyActual;
  }
  const redeemTotal = redeemRows.reduce((s, r) => s + r.monthlyActual, 0);

  // 7. MoM Comparison Rows
  const prev = config.prevMonthBaseline;
  const makeMomRow = (
    key: MomComparisonRow['key'],
    label: string,
    unit: string,
    prevVal: number | null,
    currVal: number | null
  ): MomComparisonRow => {
    const delta =
      prevVal !== null && currVal !== null ? round2(currVal - prevVal) : null;
    const deltaPct =
      prevVal !== null && prevVal > 0 && currVal !== null
        ? round1(((currVal - prevVal) / prevVal) * 100)
        : null;
    return { key, label, unit, prevValue: prevVal, currentValue: currVal, delta, deltaPct };
  };

  const momRows: MomComparisonRow[] = [
    makeMomRow('storeVisits', 'KOC thực tế đến store', 'lượt', prev.storeVisits, storeVisitsActual),
    makeMomRow('newBookings', 'Booking chốt mới', 'KOC', prev.newBookings, newBookingsActual),
    makeMomRow('airPosts', 'Bài air trong tháng', 'bài', prev.airPosts, airedPosts.length),
    makeMomRow('totalViews', 'Tổng Views', 'views', prev.totalViews, totalViews),
    makeMomRow('avgErPct', 'ER trung bình (đủ chỉ số)', '%', prev.avgErPct, avgErPct),
    makeMomRow('rawSources', 'KOC trả Raw Sources', 'KOC', prev.rawSources, rawSourcesReturned),
    makeMomRow('redeems', 'Lượt Redeem mã 15%', 'lượt', prev.redeems, redeemTotal),
  ];

  return {
    month: monthKey,
    config,
    kpis: {
      storeVisitsActual,
      storeVisitsTarget,
      storeVisitsPct,
      rescheduledExcluded,
      newBookingsActual,
      newBookingsTarget: config.targets.newBookingsTarget,
      airPostsActual: airedPosts.length,
      airPostsTarget: config.targets.airPostsTarget,
      airPostsFromPrevMonth,
      airPostsFromCurrentMonth,
      totalViews,
      totalViewsTarget: config.targets.totalViewsTarget,
      avgErPct,
      avgErTargetPct: config.targets.avgErTargetPct,
      sufficientErCount,
      hiddenLikeCount,
      rawSourcesReturned,
      rawSourcesTarget: config.targets.rawSourcesTarget,
      redeemActual: redeemTotal,
      redeemTarget: config.targets.redeemTarget,
    },
    branchRows,
    airedPosts,
    evaluationGroups: {
      topLikes,
      topComments,
      hiddenLikes,
      topViews,
      top3ViewsSum,
      top3ViewsPct,
      topEr,
    },
    rawSourceKocs,
    redeemRows,
    redeemByBranch,
    redeemTotal,
    momRows,
  };
}
