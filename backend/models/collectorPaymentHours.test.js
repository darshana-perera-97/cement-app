const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isTimeWithinOpenHours,
  collectorMarkedOutsideOpenHours,
  normalizeCollectorPaymentHoursSettings,
} = require('./collectorPaymentHoursSettingsStore');
const {
  attachApprovalMetaToRow,
  isOutsideOpenHoursHold,
  isPaymentCreditActive,
} = require('./paymentOtherMethods');

test('open hours include the start and end minute', () => {
  assert.equal(isTimeWithinOpenHours('08:00', '08:00', '18:00'), true);
  assert.equal(isTimeWithinOpenHours('18:00', '08:00', '18:00'), true);
  assert.equal(isTimeWithinOpenHours('12:30', '08:00', '18:00'), true);
  assert.equal(isTimeWithinOpenHours('07:59', '08:00', '18:00'), false);
  assert.equal(isTimeWithinOpenHours('18:01', '08:00', '18:00'), false);
});

test('an earlier end time continues the window past midnight', () => {
  assert.equal(isTimeWithinOpenHours('23:00', '20:00', '06:00'), true);
  assert.equal(isTimeWithinOpenHours('05:00', '20:00', '06:00'), true);
  assert.equal(isTimeWithinOpenHours('06:00', '20:00', '06:00'), true);
  assert.equal(isTimeWithinOpenHours('12:00', '20:00', '06:00'), false);
  assert.equal(isTimeWithinOpenHours('19:59', '20:00', '06:00'), false);
});

test('disabled hours never hold a collector payment', () => {
  const settings = normalizeCollectorPaymentHoursSettings({
    enabled: false,
    start: '08:00',
    end: '18:00',
  });
  const result = collectorMarkedOutsideOpenHours(settings, new Date('2026-11-29T20:00:00+05:30'));
  assert.equal(result.outside, false);
  assert.equal(result.recordedTime, '20:00');
});

test('enabled hours use Colombo time', () => {
  const settings = normalizeCollectorPaymentHoursSettings({
    enabled: true,
    start: '08:00',
    end: '18:00',
  });
  const evening = collectorMarkedOutsideOpenHours(settings, new Date('2026-11-29T19:30:00+05:30'));
  assert.equal(evening.outside, true);
  assert.equal(evening.recordedTime, '19:30');
  const morning = collectorMarkedOutsideOpenHours(settings, new Date('2026-11-29T09:15:00+05:30'));
  assert.equal(morning.outside, false);
  assert.equal(morning.recordedTime, '09:15');
});

test('a cash payment outside open hours waits for approval and does not credit', () => {
  const row = { amount: 1000, cashAmount: 1000 };
  attachApprovalMetaToRow(row, { cdmAmount: 0, onlineTransferAmount: 0 }, null, {
    outsideOpenHours: true,
    recordedTime: '19:30',
    openHoursStart: '08:00',
    openHoursEnd: '18:00',
  });
  assert.equal(row.requiresApproval, true);
  assert.equal(row.approvalStatus, 'pending');
  assert.equal(row.outsideOpenHours, true);
  assert.equal(row.recordedTime, '19:30');
  assert.equal(isOutsideOpenHoursHold(row), true);
  assert.equal(isPaymentCreditActive(row), false);
});

test('a payment inside open hours is accepted immediately', () => {
  const row = { amount: 500, cashAmount: 500 };
  attachApprovalMetaToRow(row, { cdmAmount: 0, onlineTransferAmount: 0 }, null, {
    outsideOpenHours: false,
  });
  assert.equal(row.requiresApproval, undefined);
  assert.equal(isOutsideOpenHoursHold(row), false);
  assert.equal(isPaymentCreditActive(row), true);
});
