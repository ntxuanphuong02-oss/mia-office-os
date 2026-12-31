import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMonthlyReport } from '../src/utils/monthlyReport.ts';
import { INITIAL_STATE } from '../src/data/seedData.ts';
import type { AppState, KocRecord } from '../src/types/booking.ts';

function cloneState(state: AppState = INITIAL_STATE): AppState {
  return JSON.parse(JSON.stringify(state)) as AppState;
}

function makeOctKoc(overrides: Partial<KocRecord> = {}): KocRecord {
  return {
    id: 'koc-oct-extra',
    year: 2026,
    name: 'Extra Oct KOC',
    handle: '@extra.oct',
    profileUrl: 'https://instagram.com/extra.oct',
    platform: 'Instagram',
    followers: 3000,
    region: 'OC',
    branch: 'Garden Grove',
    offer: '3 drinks + 1 food item',
    stage: 'completed',
    approvalStep: '4_approved',
    reminderCount: 0,
    chatboxStatus: 'Đồng ý hẹn',
    sourceFound: 'Test',
    dateFound: '15/10/2026',
    isBooked: true,
    visitOutcome: 'Đã đến',
    visitDate: '2026-10-18',
    kpiMonth: 'T10/2026',
    visitMonth: 'T10/2026',
    mailStatus: 'CONFIRMED',
    storeStatus: 'Đã báo',
    videoAirSaved: true,
    agreedRawSource: false,
    returnedRawSource: false,
    contentStorage: 'Không trả raw',
    ...overrides,
  };
}

test('computeMonthlyReport(INITIAL_STATE, "T10/2026"): exact PDF benchmark invariants', () => {
  const report = computeMonthlyReport(INITIAL_STATE, 'T10/2026');

  // Block 1: Store Visits & New Bookings
  assert.equal(report.kpis.storeVisitsTarget, 28);
  assert.equal(report.kpis.storeVisitsActual, 37);
  assert.equal(report.kpis.storeVisitsPct, 132.1);
  assert.equal(report.kpis.rescheduledExcluded, 4);
  assert.equal(report.kpis.newBookingsActual, 41);

  // Branch breakdown (Kent 12, MLK Seattle 10, Garden Grove 9, Fountain Valley 6)
  const branchActuals = Object.fromEntries(
    report.branchRows.map((r) => [r.branch, r.actualVisits])
  );
  assert.deepEqual(branchActuals, {
    Kent: 12,
    'MLK Seattle': 10,
    'Garden Grove': 9,
    'Fountain Valley': 6,
  });

  // Block 3: Aired Posts, Views, ER%, Raw Sources
  assert.equal(report.kpis.airPostsActual, 27);
  assert.equal(report.kpis.airPostsFromPrevMonth, 9);
  assert.equal(report.kpis.airPostsFromCurrentMonth, 18);
  assert.equal(report.kpis.totalViews, 42953);
  assert.equal(report.evaluationGroups.top3ViewsSum, 13358);
  assert.equal(report.evaluationGroups.top3ViewsPct, 31.1);
  assert.equal(report.kpis.sufficientErCount, 15);
  assert.equal(report.kpis.hiddenLikeCount, 12);
  assert.equal(report.kpis.avgErPct, 7.52);
  assert.equal(report.kpis.rawSourcesReturned, 7);
  assert.equal(report.rawSourceKocs.length, 7);

  // Block 4: Redeem cumulative subtraction
  assert.equal(report.kpis.redeemActual, 5);
  assert.equal(report.redeemTotal, 5);
  assert.equal(report.redeemByBranch['Kent'], 4);
  assert.equal(report.redeemByBranch['MLK Seattle'], 1);
  assert.equal(report.redeemByBranch['Garden Grove'], 0);
  assert.equal(report.redeemByBranch['Fountain Valley'], 0);
  assert.ok(report.redeemRows.some((r) => r.prevCumulative > 0 && r.monthlyActual === r.currentCumulative - r.prevCumulative));

  // 7 Next-month KPIs (Nov 2026) + 7 MoM comparison rows
  assert.equal(report.config.nextMonthKpis.length, 7);
  assert.equal(report.momRows.length, 7);
});

test('computeMonthlyReport: dynamic mutation of KOC visits & rescheduled exclusion', () => {
  const state = cloneState();
  // Add 1 visited KOC + 1 rescheduled KOC in T10/2026
  state.kocs.push(
    makeOctKoc({ id: 'koc-new-visit', branch: 'Fountain Valley', visitOutcome: 'Đã đến' }),
    makeOctKoc({
      id: 'koc-new-resched',
      branch: 'Garden Grove',
      visitOutcome: 'Hẹn lại',
    })
  );

  const report = computeMonthlyReport(state, 'T10/2026');
  assert.equal(report.kpis.storeVisitsActual, 38);
  assert.equal(report.kpis.rescheduledExcluded, 5);
  assert.equal(report.kpis.newBookingsActual, 43);

  const fvRow = report.branchRows.find((r) => r.branch === 'Fountain Valley');
  const ggRow = report.branchRows.find((r) => r.branch === 'Garden Grove');
  assert.equal(fvRow?.actualVisits, 7);
  assert.equal(ggRow?.actualVisits, 9);
  assert.equal(ggRow?.rescheduledExcluded, 2);
});

test('computeMonthlyReport: numeric vs "x" hidden-like post mutations never drag down avgErPct', () => {
  // 1) Adding a hidden-like ('x') aired post must NOT alter avgErPct (remains 7.52)
  const stateWithHidden = cloneState();
  stateWithHidden.kocs.push(
    makeOctKoc({
      id: 'koc-hidden-like-add',
      name: 'Hidden Like KOC',
      airDate: '2026-10-30',
      airMonth: 'T10/2026',
      postLink: 'https://instagram.com/reel/hidden-x',
      views: 5000,
      likes: 'x',
      comments: 20,
    })
  );

  const reportHidden = computeMonthlyReport(stateWithHidden, 'T10/2026');
  assert.equal(reportHidden.kpis.airPostsActual, 28);
  assert.equal(reportHidden.kpis.totalViews, 42953 + 5000);
  assert.equal(reportHidden.kpis.sufficientErCount, 15);
  assert.equal(reportHidden.kpis.hiddenLikeCount, 13);
  assert.equal(reportHidden.kpis.avgErPct, 7.52);

  const foundHidden = reportHidden.evaluationGroups.hiddenLikes.find(
    (r) => r.koc.id === 'koc-hidden-like-add'
  );
  assert.ok(foundHidden);
  assert.equal(foundHidden.isHiddenLike, true);
  assert.equal(foundHidden.erPct, null);

  // 2) Adding a numeric-like aired post (ER = (190+10)/1000 = 20%) increases sufficientErCount to 16 and updates avgErPct
  const stateWithNumeric = cloneState();
  stateWithNumeric.kocs.push(
    makeOctKoc({
      id: 'koc-numeric-like-add',
      name: 'Numeric Like KOC',
      airDate: '2026-10-30',
      airMonth: 'T10/2026',
      postLink: 'https://instagram.com/reel/numeric-20pct',
      views: 1000,
      likes: 190,
      comments: 10,
    })
  );

  const reportNumeric = computeMonthlyReport(stateWithNumeric, 'T10/2026');
  assert.equal(reportNumeric.kpis.sufficientErCount, 16);
  assert.equal(reportNumeric.kpis.hiddenLikeCount, 12);
  assert.ok(reportNumeric.kpis.avgErPct !== null && reportNumeric.kpis.avgErPct > 7.52);
});

test('computeMonthlyReport: updating KPI targets & Redeem cumulative counts', () => {
  const state = cloneState();
  state.monthlyConfigs['T10/2026'].targets.storeVisitsTarget = 37;
  state.monthlyConfigs['T10/2026'].targets.redeemTarget = 10;

  state.redeemRecords.push(
    {
      id: 'rd-extra-1',
      month: 'T10/2026',
      branch: 'Garden Grove',
      kocName: 'Serena Vo',
      discountCode: 'SERENA15',
      prevCumulative: 1,
      currentCumulative: 4, // +3
    },
    {
      id: 'rd-extra-clamp',
      month: 'T10/2026',
      branch: 'Fountain Valley',
      kocName: 'Clamp Check',
      discountCode: 'CLAMP15',
      prevCumulative: 5,
      currentCumulative: 2, // negative delta clamped to 0
    }
  );

  const report = computeMonthlyReport(state, 'T10/2026');
  assert.equal(report.kpis.storeVisitsTarget, 37);
  assert.equal(report.kpis.storeVisitsPct, 100);
  assert.equal(report.kpis.redeemTarget, 10);
  assert.equal(report.kpis.redeemActual, 8); // 5 + 3 + 0
  assert.equal(report.redeemByBranch['Garden Grove'], 3);
  assert.equal(report.redeemByBranch['Fountain Valley'], 0);
});

test('computeMonthlyReport: empty month division-by-zero safety (avgErPct: null, top3ViewsPct: 0)', () => {
  const state = cloneState();
  const report = computeMonthlyReport(state, 'T08/2026');

  assert.equal(report.month, 'T08/2026');
  assert.equal(report.kpis.storeVisitsActual, 0);
  assert.equal(report.kpis.newBookingsActual, 0);
  assert.equal(report.kpis.airPostsActual, 0);
  assert.equal(report.kpis.totalViews, 0);
  assert.equal(report.kpis.sufficientErCount, 0);
  assert.equal(report.kpis.hiddenLikeCount, 0);
  assert.equal(report.kpis.avgErPct, null);
  assert.equal(report.evaluationGroups.top3ViewsSum, 0);
  assert.equal(report.evaluationGroups.top3ViewsPct, 0);
  assert.equal(report.kpis.redeemActual, 0);

  // Also check storeVisitsTarget = 0 yields storeVisitsPct = 0 (no NaN/Infinity)
  state.monthlyConfigs['T08/2026'] = {
    ...report.config,
    targets: { ...report.config.targets, storeVisitsTarget: 0 },
  };
  const zeroTargetReport = computeMonthlyReport(state, 'T08/2026');
  assert.equal(zeroTargetReport.kpis.storeVisitsPct, 0);
});

test('computeMonthlyReport: all-"x" aired posts yield avgErPct: null and visitDate/airDate edits re-bucket months', () => {
  const state = cloneState();
  state.kocs = [
    makeOctKoc({
      id: 'all-x-1',
      visitDate: '2026-06-10',
      visitMonth: 'T06/2026',
      kpiMonth: 'T06/2026',
      airDate: '2026-06-15',
      airMonth: 'T06/2026',
      postLink: 'https://instagram.com/reel/x1',
      views: 5000,
      likes: 'x',
      comments: 20,
    }),
    makeOctKoc({
      id: 'all-x-2',
      visitDate: '2026-06-12',
      visitMonth: 'T06/2026',
      kpiMonth: 'T06/2026',
      airDate: '2026-06-18',
      airMonth: 'T06/2026',
      postLink: 'https://instagram.com/reel/x2',
      views: 3000,
      likes: 'x',
      comments: 10,
    }),
  ];

  const june = computeMonthlyReport(state, 'T06/2026');
  assert.equal(june.kpis.airPostsActual, 2);
  assert.equal(june.kpis.sufficientErCount, 0);
  assert.equal(june.kpis.hiddenLikeCount, 2);
  assert.equal(june.kpis.avgErPct, null);

  // Re-bucket visitDate & airDate from T10/2026 to T12/2026 on a fresh clone
  const rebucket = cloneState();
  const baseDec = computeMonthlyReport(rebucket, 'T12/2026');
  const octPost = rebucket.kocs.find((k) => k.visitMonth === 'T10/2026' && k.airMonth === 'T10/2026');
  assert.ok(octPost);
  octPost.visitDate = '2026-12-15';
  octPost.visitMonth = 'T12/2026';
  octPost.airDate = '2026-12-20';
  octPost.airMonth = 'T12/2026';

  const nextOct = computeMonthlyReport(rebucket, 'T10/2026');
  const nextDec = computeMonthlyReport(rebucket, 'T12/2026');
  assert.equal(nextOct.kpis.storeVisitsActual, 36);
  assert.equal(nextOct.kpis.airPostsActual, 26);
  assert.equal(nextDec.kpis.storeVisitsActual, baseDec.kpis.storeVisitsActual + 1);
  assert.equal(nextDec.kpis.airPostsActual, baseDec.kpis.airPostsActual + 1);
});
