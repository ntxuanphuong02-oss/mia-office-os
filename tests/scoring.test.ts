import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyTrelloReport,
  buildRawFolderName,
  calculateKocScore,
  canRecollab,
  canRequestRawSource,
  computeER,
  deriveMonthFromIsoDate,
  getAirMonth,
  getBookedMonth,
  getVisitMonth,
  gradeFromScore,
  isBranchPausedForNewBooking,
  isFollowerInRange,
  isOverduePost,
  needs7DayPerformanceShot,
  parseLikesInput,
} from '../src/utils/scoring.ts';
import { INITIAL_STATE } from '../src/data/seedData.ts';
import type { KocRecord, KocScoreInput } from '../src/types/booking.ts';

function makeBaseKoc(overrides: Partial<KocRecord> = {}): KocRecord {
  return {
    id: 'koc-test-1',
    year: 2026,
    name: 'Test Creator',
    handle: '@testcreator',
    profileUrl: 'https://instagram.com/testcreator',
    platform: 'Instagram',
    followers: 2500,
    region: 'OC',
    branch: 'Garden Grove',
    offer: '3 drinks + 1 food item',
    stage: 'sourcing',
    approvalStep: '4_approved',
    reminderCount: 0,
    chatboxStatus: 'Chưa liên hệ',
    sourceFound: 'Test',
    dateFound: '30/12/2026',
    isBooked: false,
    visitOutcome: 'Chờ visit',
    mailStatus: 'Chưa gửi',
    storeStatus: 'Chưa báo',
    videoAirSaved: false,
    agreedRawSource: false,
    returnedRawSource: false,
    contentStorage: 'Chưa yêu cầu',
    ...overrides,
  };
}

function makePerfectScoreInput(overrides: Partial<KocScoreInput> = {}): KocScoreInput {
  return {
    medianComments: 20, // 20
    meaningfulCommentPct: 50, // 10
    creatorReplyPosts: 8, // 15
    engagementRatePct: 5, // 10  => Group A = 55
    followers: 3000, // Group B = 3
    ocPostsIn12: 10, // 12
    fbPostsIn12: 8, // 10
    medianViews: 3000, // 10
    postsIn30Days: 8, // 5
    qualityClearVisual: true, // 2
    qualityDishOpinion: true, // 2
    qualityShopAddress: true, // 1  => Group C = 42
    notInOC: false,
    noPostIn60Days: false,
    botCommentsOver50Pct: false,
    repeatedCommenters8Of12: false,
    undisclosedSponsoredAd: false,
    ...overrides,
  };
}

test('calculateKocScore: full 100-pt breakdown (A=55, B=3, C=42) -> NÊN HỢP TÁC / Hạng A', () => {
  const res = calculateKocScore(makePerfectScoreInput());
  assert.equal(res.scoreA, 55);
  assert.equal(res.scoreB, 3);
  assert.equal(res.scoreC, 42);
  assert.equal(res.rawEarned, 100);
  assert.equal(res.maxAvailable, 100);
  assert.equal(res.missingMaxPoints, 0);
  assert.equal(res.finalScore, 100);
  assert.equal(res.verdict, 'NÊN HỢP TÁC');
  assert.equal(res.grade, 'Hạng A');
  assert.deepEqual(res.hardFailReasons, []);
});

test('calculateKocScore: pro-rata missing-data scaling when missingMaxPoints <= 10', () => {
  const res = calculateKocScore(
    makePerfectScoreInput({
      postsIn30Days: null, // 5 pts missing (<= 10)
    })
  );
  assert.equal(res.missingMaxPoints, 5);
  assert.equal(res.maxAvailable, 95);
  assert.equal(res.rawEarned, 95);
  assert.equal(res.finalScore, 100);
  assert.equal(res.verdict, 'NÊN HỢP TÁC');

  const partial = calculateKocScore(
    makePerfectScoreInput({
      medianComments: 10, // 15/20
      meaningfulCommentPct: 25, // 6/10
      creatorReplyPosts: 5, // 11/15
      engagementRatePct: 3, // 7/10 => A = 39
      followers: 6000, // outside 1K-5K => B = 0
      medianViews: null, // 10 pts missing (<= 10)
      postsIn30Days: 4, // 3/5
    })
  );
  // A=39, B=0, C=12+10+3+5=30 => rawEarned=69, maxAvailable=90 => 76.7
  assert.equal(partial.missingMaxPoints, 10);
  assert.equal(partial.maxAvailable, 90);
  assert.equal(partial.rawEarned, 69);
  assert.equal(partial.finalScore, 76.7);
  assert.equal(partial.verdict, 'NÊN HỢP TÁC');
});

test('calculateKocScore: CHƯA ĐỦ DỮ LIỆU when missingMaxPoints > 10 or medianComments === null', () => {
  const tooMuchMissing = calculateKocScore(
    makePerfectScoreInput({
      fbPostsIn12: null, // 10 pts
      postsIn30Days: null, // 5 pts => 15 > 10
    })
  );
  assert.equal(tooMuchMissing.missingMaxPoints, 15);
  assert.equal(tooMuchMissing.verdict, 'CHƯA ĐỦ DỮ LIỆU');

  const noComments = calculateKocScore(
    makePerfectScoreInput({
      medianComments: null,
    })
  );
  assert.equal(noComments.verdict, 'CHƯA ĐỦ DỮ LIỆU');
});

test('calculateKocScore: all 6 hard-reject rules produce KHÔNG NÊN HỢP TÁC and grade Loại', () => {
  const hardFailCases: Array<{ name: string; overrides: Partial<KocScoreInput> }> = [
    { name: '1. notInOC', overrides: { notInOC: true } },
    { name: '2. noPostIn60Days', overrides: { noPostIn60Days: true } },
    {
      name: '3. >=3000 followers & medianComments < 2',
      overrides: { followers: 3000, medianComments: 1 },
    },
    { name: '4. botCommentsOver50Pct', overrides: { botCommentsOver50Pct: true } },
    { name: '5. repeatedCommenters8Of12', overrides: { repeatedCommenters8Of12: true } },
    { name: '6. undisclosedSponsoredAd', overrides: { undisclosedSponsoredAd: true } },
  ];

  for (const tc of hardFailCases) {
    const res = calculateKocScore(makePerfectScoreInput(tc.overrides));
    assert.equal(res.verdict, 'KHÔNG NÊN HỢP TÁC', tc.name);
    assert.equal(res.grade, 'Loại', tc.name);
    assert.ok(res.hardFailReasons.length >= 1, tc.name);
  }

  // Verify boundary: followers = 2999 with medianComments = 1 does NOT trigger rule #3
  const under3k = calculateKocScore(
    makePerfectScoreInput({ followers: 2999, medianComments: 1 })
  );
  assert.equal(under3k.hardFailReasons.length, 0);
});

test('calculateKocScore: CÂN NHẮC and low-score KHÔNG NÊN HỢP TÁC thresholds & grade helpers', () => {
  // >=75 score but creatorReplyPosts < 2 => CÂN NHẮC
  const lowReply = calculateKocScore(
    makePerfectScoreInput({ creatorReplyPosts: 1 })
  );
  assert.ok(lowReply.finalScore >= 75);
  assert.equal(lowReply.verdict, 'CÂN NHẮC');

  // Score in [60, 75) => CÂN NHẮC
  const midScore = calculateKocScore(
    makePerfectScoreInput({
      medianComments: 5, // 10
      meaningfulCommentPct: 25, // 6
      creatorReplyPosts: 2, // 6
      engagementRatePct: 3, // 7 => A=29
      ocPostsIn12: 6, // 6
      fbPostsIn12: 5, // 6
      medianViews: 1500, // 7
      postsIn30Days: 4, // 3
      qualityShopAddress: false, // 4 => C=26; B=3 => total=58 wait bump one:
      followers: 2500, // 3
    })
  );
  // raw = 29 + 3 + 26 = 58 (<60) -> KHÔNG NÊN HỢP TÁC (grade C)
  assert.equal(midScore.finalScore, 58);
  assert.equal(midScore.verdict, 'KHÔNG NÊN HỢP TÁC');
  assert.equal(midScore.grade, 'Hạng C');

  const sixtyPlus = calculateKocScore(
    makePerfectScoreInput({
      medianComments: 5, // 10
      meaningfulCommentPct: 25, // 6
      creatorReplyPosts: 5, // 11
      engagementRatePct: 3, // 7 => A=34
      followers: 2500, // B=3
      ocPostsIn12: 6, // 6
      fbPostsIn12: 5, // 6
      medianViews: 1500, // 7
      postsIn30Days: 4, // 3
      qualityShopAddress: false, // 4 => C=26
    })
  );
  assert.equal(sixtyPlus.finalScore, 63);
  assert.equal(sixtyPlus.verdict, 'CÂN NHẮC');
  assert.equal(sixtyPlus.grade, 'Hạng C');

  assert.equal(gradeFromScore(80), 'Hạng A');
  assert.equal(gradeFromScore(65), 'Hạng B');
  assert.equal(gradeFromScore(50), 'Hạng C');
  assert.equal(gradeFromScore(49.9), 'Loại');

  assert.equal(isFollowerInRange(1000), true);
  assert.equal(isFollowerInRange(4999), true);
  assert.equal(isFollowerInRange(999), false);
  assert.equal(isFollowerInRange(5000), false);
});

test('computeER: numeric likes vs hidden "x" likes and missing/zero views', () => {
  const numericKoc = makeBaseKoc({ views: 1000, likes: 70, comments: 5 });
  assert.deepEqual(computeER(numericKoc), { erPct: 7.5, group: 'Top tương tác' });

  const reachKoc = makeBaseKoc({ views: 20000, likes: 300, comments: 20 });
  assert.deepEqual(computeER(reachKoc), { erPct: 1.6, group: 'Top reach' });

  const balancedKoc = makeBaseKoc({ views: 18400, likes: 812, comments: 64 });
  assert.deepEqual(computeER(balancedKoc), { erPct: 4.76, group: 'Top cân đối' });

  const lowKoc = makeBaseKoc({ views: 2000, likes: 20, comments: 2 });
  assert.deepEqual(computeER(lowKoc), { erPct: 1.1, group: 'Hiệu quả kém' });

  // Hidden like 'x' must NEVER coerce to 0
  const hiddenLikeKoc = makeBaseKoc({ views: 2090, likes: 'x', comments: 18 });
  assert.deepEqual(computeER(hiddenLikeKoc), { erPct: null, group: 'Thiếu data' });

  // views <= 0 or missing comments
  assert.deepEqual(computeER(makeBaseKoc({ views: 0, likes: 10, comments: 5 })), {
    erPct: null,
    group: 'Thiếu data',
  });
  assert.deepEqual(computeER(makeBaseKoc({ views: 1000, likes: 10, comments: undefined })), {
    erPct: null,
    group: 'Thiếu data',
  });
});

test('parseLikesInput: handles "x", "X", numeric strings, commas, empty and invalid strings', () => {
  assert.equal(parseLikesInput('x'), 'x');
  assert.equal(parseLikesInput('X'), 'x');
  assert.equal(parseLikesInput('  x  '), 'x');
  assert.equal(parseLikesInput('0'), 0);
  assert.equal(parseLikesInput('123'), 123);
  assert.equal(parseLikesInput('1,234'), 1234);
  assert.equal(parseLikesInput(''), undefined);
  assert.equal(parseLikesInput('   '), undefined);
  assert.equal(parseLikesInput('-10'), undefined);
  assert.equal(parseLikesInput('not-a-number'), undefined);
});

test('month derivation helpers: deriveMonthFromIsoDate, getVisitMonth, getAirMonth, getBookedMonth', () => {
  assert.equal(deriveMonthFromIsoDate('2026-10-03'), 'T10/2026');
  assert.equal(deriveMonthFromIsoDate('2027-01-02'), 'T01/2027');
  assert.equal(deriveMonthFromIsoDate('invalid'), '');
  assert.equal(deriveMonthFromIsoDate(undefined), '');

  assert.equal(
    getVisitMonth(makeBaseKoc({ visitMonth: 'T09/2026', visitDate: '2026-10-01', kpiMonth: 'T10/2026' })),
    'T09/2026'
  );
  assert.equal(
    getVisitMonth(makeBaseKoc({ visitDate: '2026-12-21', kpiMonth: 'T11/2026' })),
    'T12/2026'
  );
  assert.equal(getVisitMonth(makeBaseKoc({ kpiMonth: 'T10/2026' })), 'T10/2026');

  assert.equal(getAirMonth(makeBaseKoc({ airMonth: 'T10/2026', airDate: '2026-11-01' })), 'T10/2026');
  assert.equal(getAirMonth(makeBaseKoc({ airDate: '2026-10-15' })), 'T10/2026');
  assert.equal(getAirMonth(makeBaseKoc({})), '');

  assert.equal(
    getBookedMonth(makeBaseKoc({ kpiMonth: 'T09/2026', visitDate: '2026-10-02' })),
    'T09/2026'
  );
  assert.equal(getBookedMonth(makeBaseKoc({ visitDate: '2026-10-02' })), 'T10/2026');
});

test('isOverduePost: >7d active overdue vs <=7d, archive, aired, cancelled', () => {
  // 8 days overdue -> true
  assert.equal(
    isOverduePost(
      makeBaseKoc({ isBooked: true, visitOutcome: 'Đã đến', visitDate: '2026-12-22' }),
      '2026-12-30'
    ),
    true
  );
  // Exactly 7 days -> false
  assert.equal(
    isOverduePost(
      makeBaseKoc({ isBooked: true, visitOutcome: 'Đã đến', visitDate: '2026-12-23' }),
      '2026-12-30'
    ),
    false
  );
  // Historical archive -> false
  assert.equal(
    isOverduePost(
      makeBaseKoc({
        isBooked: true,
        visitOutcome: 'Đã đến',
        visitDate: '2026-10-20',
        isHistoricalArchive: true,
      }),
      '2026-12-30'
    ),
    false
  );
  // Already aired -> false
  assert.equal(
    isOverduePost(
      makeBaseKoc({
        isBooked: true,
        visitOutcome: 'Đã đến',
        visitDate: '2026-12-10',
        postLink: 'https://instagram.com/reel/123',
      }),
      '2026-12-30'
    ),
    false
  );
  // Cancelled -> false
  assert.equal(
    isOverduePost(
      makeBaseKoc({
        isBooked: true,
        visitOutcome: 'Hủy',
        visitDate: '2026-12-10',
      }),
      '2026-12-30'
    ),
    false
  );
});

test('isBranchPausedForNewBooking: Seattle & Kent paused, OC & Atlanta active', () => {
  assert.equal(isBranchPausedForNewBooking('MLK Seattle'), true);
  assert.equal(isBranchPausedForNewBooking('Kent'), true);
  assert.equal(isBranchPausedForNewBooking('Garden Grove'), false);
  assert.equal(isBranchPausedForNewBooking('Fountain Valley'), false);
  assert.equal(isBranchPausedForNewBooking('Atlanta'), false);
});

test('canRecollab: >=14d on OC vs <14d, already recollabed, and paused Seattle/Kent', () => {
  // 13 days -> false
  assert.equal(
    canRecollab(
      makeBaseKoc({ region: 'OC', branch: 'Garden Grove', airDate: '2026-12-17' }),
      '2026-12-30'
    ).eligible,
    false
  );
  // Exactly 14 days on OC -> true
  const ok = canRecollab(
    makeBaseKoc({ region: 'OC', branch: 'Fountain Valley', airDate: '2026-12-16' }),
    '2026-12-30'
  );
  assert.equal(ok.eligible, true);
  assert.equal(ok.daysSinceAir, 14);
  // Already has recollabDate -> false
  assert.equal(
    canRecollab(
      makeBaseKoc({
        region: 'OC',
        branch: 'Garden Grove',
        airDate: '2026-12-01',
        recollabDate: '2026-12-20',
      }),
      '2026-12-30'
    ).eligible,
    false
  );
  // Paused Seattle/Kent -> false even after 30 days
  assert.equal(
    canRecollab(
      makeBaseKoc({ region: 'SeattleKent', branch: 'Kent', airDate: '2026-11-01' }),
      '2026-12-30'
    ).eligible,
    false
  );
  assert.equal(
    canRecollab(
      makeBaseKoc({ region: 'SeattleKent', branch: 'MLK Seattle', airDate: '2026-11-01' }),
      '2026-12-30'
    ).eligible,
    false
  );
});

test('needs7DayPerformanceShot: <7d false, >=7d without screenshot true, collected false', () => {
  const lt7 = needs7DayPerformanceShot(
    makeBaseKoc({ postLink: 'https://ig.com/p/1', airDate: '2026-12-24' }),
    '2026-12-30'
  );
  assert.equal(lt7.due, false);
  assert.equal(lt7.daysSinceAir, 6);

  const eq7 = needs7DayPerformanceShot(
    makeBaseKoc({ postLink: 'https://ig.com/p/1', airDate: '2026-12-23' }),
    '2026-12-30'
  );
  assert.equal(eq7.due, true);
  assert.equal(eq7.daysSinceAir, 7);

  const collected = needs7DayPerformanceShot(
    makeBaseKoc({
      postLink: 'https://ig.com/p/1',
      airDate: '2026-12-20',
      performanceScreenshot7d: true,
    }),
    '2026-12-30'
  );
  assert.equal(collected.due, false);
});

test('canRequestRawSource & buildRawFolderName: Col R/S gate and folder format', () => {
  assert.equal(
    canRequestRawSource(makeBaseKoc({ agreedRawSource: true, returnedRawSource: false })),
    true
  );
  assert.equal(
    canRequestRawSource(makeBaseKoc({ agreedRawSource: false, returnedRawSource: false })),
    false
  );
  assert.equal(
    canRequestRawSource(makeBaseKoc({ agreedRawSource: true, returnedRawSource: true })),
    false
  );

  assert.equal(
    buildRawFolderName(
      makeBaseKoc({
        visitDate: '2026-12-21',
        handle: '@roanne.cravings',
        branch: 'Garden Grove',
      })
    ),
    '20261221 - roanne.cravings - Garden Grove'
  );
  assert.equal(
    buildRawFolderName(
      makeBaseKoc({
        visitDate: '2026-12-18',
        handle: 'nocturnina',
        branch: 'MLK Seattle',
      })
    ),
    '20261218 - nocturnina - MLK Seattle'
  );
});

test('buildDailyTrelloReport: 5 sections, natural names, zero internal codes, excludes historical archive unless updatedToday', () => {
  const kocsWithInjectedCode = [
    ...INITIAL_STATE.kocs,
    makeBaseKoc({
      id: 'koc-code-leak-test',
      kocCode: 'O-9999',
      name: 'Taylor O-9999 Pham',
      handle: '@taylor.oc',
      branch: 'Garden Grove',
      dateFound: '30/12/2026',
      isBooked: false,
      isHistoricalArchive: false,
    }),
    makeBaseKoc({
      id: 'koc-hist-updated-today',
      kocCode: 'S-7777',
      name: 'Updated Today Archive',
      handle: '@updated.arch',
      branch: 'Kent',
      chatboxStatus: 'Đồng ý hẹn',
      isBooked: true,
      storeStatus: 'Đã báo',
      visitDate: '2026-12-30',
      visitTime: '16:00',
      isHistoricalArchive: true,
      updatedToday: true,
    }),
  ];

  const report = buildDailyTrelloReport(kocsWithInjectedCode, '30/12');

  // All 5 sections present
  assert.ok(report.includes('1. Tìm contact'));
  assert.ok(report.includes('2. Tương tác KOC'));
  assert.ok(report.includes('3. KOC đã đăng bài'));
  assert.ok(report.includes('4. Báo KOC đến store'));
  assert.ok(report.includes('5. Trao đổi với Phương'));

  // Natural KOC names shown
  assert.ok(report.includes('Chloe Nguyen'));
  assert.ok(report.includes('Nina Hoang'));
  assert.ok(report.includes('Tina Dang'));

  // ZERO O-xxx / S-xxx / A-xxx codes anywhere in output
  assert.equal(/\b[OSA]-\d{3,5}\b/i.test(report), false);

  // Historical archive KOCs without updatedToday excluded
  assert.equal(report.includes('Maya Lin'), false);
  assert.equal(report.includes('Caleb Ngo'), false);

  // Historical archive KOC WITH updatedToday: true IS included
  assert.ok(report.includes('Updated Today Archive'));
});
