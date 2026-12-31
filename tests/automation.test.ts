import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STATE } from '../src/data/seedData';
import {
  auditCaptionAuto,
  buildCodexSkillPrompt,
  buildOverduePostDm,
  buildPostVisitCheckInDm,
  buildRawSourcePortalDm,
  computeDailyAutomationRadar,
  DM_MAX_PER_BATCH,
  DM_PACING_SECONDS,
  isSheetAutoQualified,
  parseLeadSheetPaste,
  SHEET_QUALIFY_THRESHOLD,
} from '../src/utils/automation';
import {
  buildConfirmEmailBody,
  buildConfirmEmailSubject,
  buildGmailComposeUrl,
} from '../src/utils/scoring';
import { KocRecord } from '../src/types/booking';

test('automation constants enforce >=45s pacing, max 20 DM/batch, and >=75 Sheet threshold', () => {
  assert.equal(DM_PACING_SECONDS, 45);
  assert.equal(DM_MAX_PER_BATCH, 20);
  assert.equal(SHEET_QUALIFY_THRESHOLD, 75);
});

test('computeDailyAutomationRadar: auto-qualifies >=75đ OC KOCs straight into DM batch without BKS approval and filters out <75đ & paused Seattle/Kent', () => {
  const radar = computeDailyAutomationRadar(INITIAL_STATE.kocs, INITIAL_STATE.approvals, '2026-12-30');
  // Chloe (86đ), Vivian (89đ), and Grace ATL (84đ) are >=75đ and uninvited -> straight into DM batch
  assert.ok(radar.readyForDmBatch.length >= 2, 'Expected >=75đ OC KOCs straight in DM batch');
  const handles = radar.readyForDmBatch.map((k) => k.handle);
  assert.ok(handles.includes('@chloeeats.oc'), 'Chloe (86đ) should auto-enter DM batch without BKS approval');
  assert.ok(handles.includes('@vivian.sipsoc'), 'Vivian (89đ) should auto-enter DM batch');
  assert.ok(!handles.includes('@marcus.bitesfv'), 'Marcus (72đ < 75đ) must be filtered out');
  assert.ok(!handles.includes('@glam.sophie.oc'), 'Unscored KOC must be filtered out');

  for (const k of radar.readyForDmBatch) {
    assert.equal(k.region, 'OC');
    assert.notEqual(k.branch, 'Kent');
    assert.notEqual(k.branch, 'MLK Seattle');
    assert.notEqual(k.branch, 'Atlanta');
    assert.ok(isSheetAutoQualified(k));
    assert.ok(!k.isHistoricalArchive);
  }

  assert.ok(
    radar.filteredOutBelowThreshold.some((k) => k.handle === '@marcus.bitesfv'),
    'Marcus (72đ) should appear in filteredOutBelowThreshold'
  );
  assert.ok(radar.overdue7Days.length >= 2, 'Expected overdue >7d KOCs detected');
  assert.ok(
    radar.rawEligiblePending.every((k) => k.agreedRawSource && !k.returnedRawSource),
    'Raw pending queue must strictly enforce Cột R = TRUE & Cột S = FALSE'
  );
});

test('parseLeadSheetPaste: pulls ONLY >=75đ active OC KOCs straight to 4_approved and filters out <75đ, rejected, paused Kent/Seattle, and duplicates', () => {
  const pastedFromGoogleSheets = [
    'Name\tHandle\tFollowers\tBranch\tScore\tVerdict',
    'Jenny Bui\t@jennybui.oceats\t3150\tGarden Grove\t88\tNÊN HỢP TÁC',
    'Dylan Nguyen\tdylan.fvboba\t2.4k\tFountain Valley\t75\tNÊN HỢP TÁC',
    'Kaitlyn Ho\t@kaitlyn.low\t1900\tGarden Grove\t74\tCÂN NHẮC',
    'Bot Account\t@bot.oc\t3000\tGarden Grove\t92\tKHÔNG NÊN HỢP TÁC',
    'Sammy Kent\t@sammy.kentfood\t3600\tKent\t90\tNÊN HỢP TÁC',
    'Existing Vivian\t@vivian.sipsoc\t3840\tGarden Grove\t89\tNÊN HỢP TÁC',
  ].join('\n');

  const res = parseLeadSheetPaste(pastedFromGoogleSheets, ['@vivian.sipsoc']);
  assert.equal(res.totalRowsParsed, 6);
  assert.equal(res.qualifiedKocs.length, 2);
  assert.equal(res.skippedBelowThreshold, 2); // Kaitlyn (74đ) + Bot Account (KHÔNG NÊN HỢP TÁC)
  assert.equal(res.skippedPausedBranch, 1); // Sammy Kent
  assert.equal(res.skippedDuplicates, 1); // @vivian.sipsoc

  assert.equal(res.qualifiedKocs[0].handle, '@jennybui.oceats');
  assert.equal(res.qualifiedKocs[0].approvalStep, '4_approved');
  assert.equal(res.qualifiedKocs[0].stage, 'outbound');
  assert.equal(res.qualifiedKocs[0].score, 88);

  assert.equal(res.qualifiedKocs[1].handle, '@dylan.fvboba');
  assert.equal(res.qualifiedKocs[1].followers, 2400);
  assert.equal(res.qualifiedKocs[1].branch, 'Fountain Valley');
  assert.equal(res.qualifiedKocs[1].approvalStep, '4_approved');
});

test('computeDailyAutomationRadar: caps readyForDmBatch strictly at 20 DM/batch', () => {
  const sampleBase = INITIAL_STATE.kocs.find((k) => k.id === 'koc-12')!;
  const manyUnlocked: KocRecord[] = Array.from({ length: 28 }, (_, i) => ({
    ...sampleBase,
    id: `bulk-${i}`,
    handle: `@oc_creator_${i}`,
    score: 85,
    approvalStep: '4_approved',
    dateInvited: undefined,
    isBooked: false,
    isHistoricalArchive: false,
  }));
  const radar = computeDailyAutomationRadar(manyUnlocked, [], '2026-12-30');
  assert.equal(radar.readyForDmBatch.length, 20);
});

test('auditCaptionAuto: detects missing tags on OC caption and passes when all 4 tags + location present', () => {
  const missingRes = auditCaptionAuto(
    'Loved Mía & More Garden Grove! @miaandmoreseattle @miaandmore.official @miaandmoreofficial',
    'Garden Grove',
    'Mina'
  );
  assert.equal(missingRes.passedAllRequired, false);
  assert.deepEqual(missingRes.missingLabels, ['Tag @collab.invite.bymiaandmore']);
  assert.ok(missingRes.suggestedRevisionDm.includes('@collab.invite.bymiaandmore'));

  const okRes = auditCaptionAuto(
    'Best sugarcane drinks at Mía & More Garden Grove! @miaandmoreseattle @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore',
    'Garden Grove',
    'Mina'
  );
  assert.equal(okRes.passedAllRequired, true);
  assert.equal(okRes.missingLabels.length, 0);
});

test('auditCaptionAuto: checks @miaandmorekent + code 15% + 30 days + branch scope for Kent', () => {
  const failKent = auditCaptionAuto(
    'Visiting Mía & More Kent! @miaandmorekent @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore',
    'Kent',
    'Nina',
    'Nina15'
  );
  assert.equal(failKent.passedAllRequired, false);
  assert.equal(failKent.missingLabels.length, 3);

  const passKent = auditCaptionAuto(
    'Visiting Mía & More Kent! Use code Nina15 valid for 30 days only at Kent! @miaandmorekent @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore',
    'Kent',
    'Nina',
    'Nina15'
  );
  assert.equal(passKent.passedAllRequired, true);
});

test('buildCodexSkillPrompt: includes target handles and guardrail rules', () => {
  const radar = computeDailyAutomationRadar(INITIAL_STATE.kocs, INITIAL_STATE.approvals);
  const prompt = buildCodexSkillPrompt('$oc-invite-collab', radar.readyForDmBatch, 'https://sheet');
  assert.ok(prompt.includes('$oc-invite-collab'));
  assert.ok(prompt.includes('≥45s'));
  assert.ok(prompt.includes('@vivian.sipsoc'));
  assert.ok(prompt.includes('@chloeeats.oc'));
});

test('inline stage DM builders: post-visit check-in, overdue >7d, and raw source Portal DM include portal links and tags', () => {
  const tina = INITIAL_STATE.kocs.find((k) => k.id === 'koc-6')!;
  const mina = INITIAL_STATE.kocs.find((k) => k.id === 'koc-7')!;
  const nina = INITIAL_STATE.kocs.find((k) => k.id === 'koc-8')!;

  const checkIn = buildPostVisitCheckInDm(tina);
  assert.ok(checkIn.includes('Tina Dang'));
  assert.ok(checkIn.includes('@collab.invite.bymiaandmore'));
  assert.ok(checkIn.includes('O-1111'));

  const overdueDm = buildOverduePostDm(mina, 9);
  assert.ok(overdueDm.includes('Mina Truong'));
  assert.ok(overdueDm.includes('9 days'));
  assert.ok(overdueDm.includes('O-1098'));

  const rawDm = buildRawSourcePortalDm(nina);
  assert.ok(rawDm.includes('Nina Hoang'));
  assert.ok(rawDm.includes('S-699'));
});

test('confirm email form helpers: pre-fills subject, body with Portal link & Raw note, and Gmail compose URL', () => {
  const linh = INITIAL_STATE.kocs.find((k) => k.id === 'koc-5')!;
  const subject = buildConfirmEmailSubject(linh);
  const body = buildConfirmEmailBody(linh);
  const url = buildGmailComposeUrl(linh.email || '', subject, body);

  assert.equal(subject, 'Mía & More x Linh Pham | Collaboration Garden Grove');
  assert.ok(body.includes('Dear Linh Pham,'));
  assert.ok(body.includes('2027-01-02 at 14:30'));
  assert.ok(body.includes('3 drinks + 1 food item'));
  assert.ok(body.includes('https://miaandmore.portal/?k=O-1114'));
  assert.ok(body.includes('Raw Files / Source Clips'));
  assert.ok(url.startsWith('https://mail.google.com/mail/?'));
  assert.ok(url.includes('linhpham.ocfood%40gmail.com'));
});
