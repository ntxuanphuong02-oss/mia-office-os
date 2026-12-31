import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportMasterCsv,
  exportStateJson,
  importMasterCsv,
  normalizeBranchName,
  parseStateJson,
} from '../src/utils/backupCodec.ts';
import { computeMonthlyReport } from '../src/utils/monthlyReport.ts';
import { INITIAL_STATE } from '../src/data/seedData.ts';
import type { AppState } from '../src/types/booking.ts';

function cloneState(state: AppState = INITIAL_STATE): AppState {
  return JSON.parse(JSON.stringify(state)) as AppState;
}

test('exportStateJson + parseStateJson: lossless round-trip preserving "x" likes, monthlyConfigs, and redeemRecords', () => {
  const source = cloneState();
  source.monthlyConfigs['T10/2026'].targets.storeVisitsTarget = 30;
  source.redeemRecords[0].currentCumulative = 7;

  const json = exportStateJson(source);
  const parsed = parseStateJson(json, INITIAL_STATE);

  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.state.kocs.length, source.kocs.length);
  const hiddenBefore = source.kocs.filter((k) => k.likes === 'x').map((k) => k.id);
  const hiddenAfter = parsed.state.kocs.filter((k) => k.likes === 'x').map((k) => k.id);
  assert.deepEqual(hiddenAfter, hiddenBefore);
  assert.ok(hiddenAfter.length >= 12);

  assert.equal(parsed.state.monthlyConfigs['T10/2026'].targets.storeVisitsTarget, 30);
  assert.equal(parsed.state.monthlyConfigs['T10/2026'].nextMonthKpis.length, 7);
  assert.equal(parsed.state.redeemRecords[0].currentCumulative, 7);
  assert.deepEqual(
    parsed.state.kocs.find((k) => k.id === 'koc-7')?.previewChecklist,
    source.kocs.find((k) => k.id === 'koc-7')?.previewChecklist
  );
  assert.deepEqual(
    parsed.state.kocs.find((k) => k.id === 'koc-1')?.scoreBreakdown,
    source.kocs.find((k) => k.id === 'koc-1')?.scoreBreakdown
  );
});

test('parseStateJson: v4 -> v5 legacy JSON hydration produces valid AppState without crashing computeMonthlyReport', () => {
  const legacyV4Payload = JSON.stringify({
    theme: 'dark',
    mode: '2d',
    activeNav: 'overview',
    activeRole: 'thi',
    activeYear: 2026,
    kocs: INITIAL_STATE.kocs.map((k) => ({
      ...k,
      // Simulate older v4 record lacking visitMonth / airMonth / performanceScreenshot7d
      visitMonth: undefined,
      airMonth: undefined,
      performanceScreenshot7d: undefined,
    })),
    approvals: INITIAL_STATE.approvals,
    // Missing activeReportMonth, monthlyConfigs, redeemRecords
  });

  const hydrated = parseStateJson(legacyV4Payload, INITIAL_STATE);
  assert.equal(hydrated.ok, true);
  if (!hydrated.ok) return;

  assert.equal(hydrated.state.activeNav, 'monthly_report');
  assert.equal(hydrated.state.activeReportMonth, 'T10/2026');
  assert.equal(hydrated.state.monthlyConfigs['T10/2026'].nextMonthKpis.length, 7);
  assert.equal(hydrated.state.redeemRecords.length, INITIAL_STATE.redeemRecords.length);

  // Must compute Oct 2026 report cleanly from derived ISO dates without crashing
  const report = computeMonthlyReport(hydrated.state, 'T10/2026');
  assert.equal(report.kpis.storeVisitsActual, 37);
  assert.equal(report.kpis.airPostsActual, 27);
  assert.equal(report.kpis.avgErPct, 7.52);
  assert.equal(report.kpis.redeemActual, 5);
});

test('parseStateJson: invalid JSON and malformed structure return { ok: false }', () => {
  const badSyntax = parseStateJson('{not valid json', INITIAL_STATE);
  assert.equal(badSyntax.ok, false);

  const primitiveJson = parseStateJson('123', INITIAL_STATE);
  assert.equal(primitiveJson.ok, false);

  const missingArrays = parseStateJson(JSON.stringify({ theme: 'light' }), INITIAL_STATE);
  assert.equal(missingArrays.ok, false);
});

test('exportMasterCsv + importMasterCsv: full lossless round-trip preserving KOC fields, KPI_TARGET, 7 NEXT_KPI, and REDEEM', () => {
  const source = cloneState();
  // Add multiline & comma notes to verify RFC 4180 CSV escaping
  const mina = source.kocs.find((k) => k.id === 'koc-7');
  assert.ok(mina);
  mina.notes = 'Dòng 1, có dấu phẩy\nDòng 2, "quoted text"';
  mina.performanceScreenshot7d = false;

  const zeroLikeKoc = source.kocs.find((k) => k.id === 'koc-hist-air-1');
  assert.ok(zeroLikeKoc);
  zeroLikeKoc.performanceScreenshot7d = true;

  const csv = exportMasterCsv(source);
  assert.ok(csv.startsWith('\uFEFF'));

  // Import into a blank-ish currentState to prove all metadata comes from the CSV itself
  const blankState: AppState = {
    ...cloneState(),
    kocs: [],
    monthlyConfigs: {},
    redeemRecords: [],
  };

  const imported = importMasterCsv(csv, blankState);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  assert.equal(imported.kocs.length, source.kocs.length);

  // Verify 'x' likes preserved verbatim
  const importedHidden = imported.kocs.filter((k) => k.likes === 'x');
  assert.equal(importedHidden.length, 12);

  // Verify previewChecklist, scoreBreakdown, visitMonth, airMonth, performanceScreenshot7d, Cols R/S/T, RFC 4180 notes
  const importedMina = imported.kocs.find((k) => k.id === 'koc-7');
  assert.ok(importedMina);
  assert.deepEqual(importedMina.previewChecklist, mina.previewChecklist);
  assert.deepEqual(importedMina.scoreBreakdown, mina.scoreBreakdown);
  assert.equal(importedMina.notes, mina.notes);
  assert.equal(importedMina.agreedRawSource, true);
  assert.equal(importedMina.returnedRawSource, false);
  assert.equal(importedMina.contentStorage, 'Đang chờ raw');

  const importedChloe = imported.kocs.find((k) => k.id === 'koc-1');
  assert.deepEqual(importedChloe?.scoreBreakdown, { a: 46, b: 3, c: 37 });

  const importedAir1 = imported.kocs.find((k) => k.id === 'koc-hist-air-1');
  assert.ok(importedAir1);
  assert.equal(importedAir1.visitMonth, 'T09/2026');
  assert.equal(importedAir1.airMonth, 'T10/2026');
  assert.equal(importedAir1.performanceScreenshot7d, true);
  assert.equal(importedAir1.agreedRawSource, true);
  assert.equal(importedAir1.returnedRawSource, true);
  assert.equal(importedAir1.contentStorage, 'Đã lưu kho');

  // Verify KPI_TARGET & 7 NEXT_KPI (Nov 2026) & REDEEM restored
  assert.ok(imported.monthlyConfigs['T10/2026']);
  assert.equal(imported.monthlyConfigs['T10/2026'].targets.storeVisitsTarget, 28);
  assert.equal(imported.monthlyConfigs['T10/2026'].nextMonthKpis.length, 7);
  assert.equal(imported.redeemRecords.length, source.redeemRecords.length);

  // Verify computeMonthlyReport on imported state still yields exact Oct 2026 invariants
  const rehydratedState: AppState = {
    ...blankState,
    kocs: imported.kocs,
    monthlyConfigs: imported.monthlyConfigs,
    redeemRecords: imported.redeemRecords,
  };
  const report = computeMonthlyReport(rehydratedState, 'T10/2026');
  assert.equal(report.kpis.storeVisitsActual, 37);
  assert.equal(report.kpis.airPostsActual, 27);
  assert.equal(report.kpis.totalViews, 42953);
  assert.equal(report.kpis.avgErPct, 7.52);
  assert.equal(report.kpis.rawSourcesReturned, 7);
  assert.equal(report.kpis.redeemActual, 5);
});

test('importMasterCsv: KOC-only Master Sheet CSV normalizes "Seattle MLK" -> "MLK Seattle" and preserves "x" likes', () => {
  const masterSheetCsv = [
    'name,handle,branch,visit_date,air_date,post_link,views,likes,comments,agreed_raw_r,returned_raw_s,content_storage_t',
    'Liam Pham,@liam.pnw,Seattle MLK,2026-12-10,2026-12-18,https://instagram.com/reel/liam-1,3200,x,24,TRUE,FALSE,Đang chờ raw',
    'Mia Tran,mia.gg,Garden Grove,2026-12-12,2026-12-20,https://instagram.com/reel/mia-2,1500,95,12,FALSE,FALSE,Không trả raw',
  ].join('\n');

  const res = importMasterCsv(masterSheetCsv, INITIAL_STATE);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.kocs.length, 2);
  const liam = res.kocs[0];
  assert.equal(liam.branch, 'MLK Seattle');
  assert.equal(liam.region, 'SeattleKent');
  assert.equal(liam.likes, 'x');
  assert.equal(liam.isBooked, true);
  assert.equal(liam.agreedRawSource, true);
  assert.equal(liam.returnedRawSource, false);
  assert.equal(liam.visitMonth, 'T12/2026');
  assert.equal(liam.airMonth, 'T12/2026');

  const mia = res.kocs[1];
  assert.equal(mia.handle, '@mia.gg');
  assert.equal(mia.branch, 'Garden Grove');
  assert.equal(mia.likes, 95);

  // KOC-only export omits metadata rows & import preserves currentState configs/redeems
  const kocsOnlyCsv = exportMasterCsv(INITIAL_STATE, { kocsOnly: true });
  assert.equal(kocsOnlyCsv.includes('KPI_TARGET'), false);
  assert.equal(kocsOnlyCsv.includes('NEXT_KPI'), false);
  assert.equal(kocsOnlyCsv.includes('REDEEM'), false);

  const kocsOnlyImport = importMasterCsv(kocsOnlyCsv, INITIAL_STATE);
  assert.equal(kocsOnlyImport.ok, true);
  if (kocsOnlyImport.ok) {
    assert.equal(kocsOnlyImport.redeemRecords.length, INITIAL_STATE.redeemRecords.length);
    assert.equal(kocsOnlyImport.monthlyConfigs['T10/2026'].nextMonthKpis.length, 7);
  }

  assert.equal(normalizeBranchName('Seattle MLK'), 'MLK Seattle');
  assert.equal(normalizeBranchName('FV'), 'Fountain Valley');

  // Empty/invalid CSV returns ok: false
  assert.equal(importMasterCsv('name,handle\n', INITIAL_STATE).ok, false);
});

test('exportMasterCsv + importMasterCsv: preserves numeric 0 likes/comments, quotes, commas, Vietnamese diacritics, and newlines', () => {
  const source = cloneState();
  const target = source.kocs.find((k) => k.id === 'koc-hist-air-1');
  assert.ok(target);
  target.name = 'Nguyễn "Mía, More" Phương';
  target.likes = 0;
  target.comments = 0;
  target.notes = 'Dòng 1, dấu phẩy\nDòng 2 "ngoặc kép"\r\nDòng 3 =TEST()';

  const csv = exportMasterCsv(source);
  const imported = importMasterCsv(csv, INITIAL_STATE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  const got = imported.kocs.find((k) => k.id === 'koc-hist-air-1');
  assert.ok(got);
  assert.equal(got.name, 'Nguyễn "Mía, More" Phương');
  assert.equal(got.likes, 0);
  assert.equal(got.comments, 0);
  assert.equal(got.notes?.replace(/\r\n/g, '\n'), 'Dòng 1, dấu phẩy\nDòng 2 "ngoặc kép"\nDòng 3 =TEST()');
});

test('parseStateJson: partial monthlyConfigs entry must not crash computeMonthlyReport', () => {
  const partialJson = JSON.stringify({
    kocs: [],
    approvals: [],
    monthlyConfigs: {
      'T10/2026': { title: 'Custom Title Only' },
    },
  });

  const parsed = parseStateJson(partialJson, INITIAL_STATE);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  // Must hydrate missing targets/pillars/prevMonthBaseline/staffAssignments/operationalNotes/nextMonthKpis
  const report = computeMonthlyReport(parsed.state, 'T10/2026');
  assert.equal(typeof report.kpis.storeVisitsTarget, 'number');
  assert.ok(Array.isArray(report.config.pillars));
  assert.ok(Array.isArray(report.config.nextMonthKpis));
});
