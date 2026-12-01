import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getWhatsAppPhone,
  isValidLeadDate,
  isValidLeadPhone,
  normalizeLeadPhoneForDuplicate,
} from '../src/lib/leads.ts';

test('lead phone validation accepts formatted numbers and rejects malformed lengths', () => {
  assert.equal(isValidLeadPhone('+91 98765 43210'), true);
  assert.equal(isValidLeadPhone('9876543210'), true);
  assert.equal(isValidLeadPhone('+++++++'), false);
  assert.equal(isValidLeadPhone('123456'), false);
  assert.equal(isValidLeadPhone('1234567890123456'), false);
});

test('duplicate phone normalization recognizes a country-code variant', () => {
  assert.equal(
    normalizeLeadPhoneForDuplicate('+91 98765 43210'),
    normalizeLeadPhoneForDuplicate('98765-43210'),
  );
});

test('WhatsApp links use an explicit international number or the dealership country code for local numbers', () => {
  assert.equal(getWhatsAppPhone('+44 20 1234 5678'), '442012345678');
  assert.equal(getWhatsAppPhone('98765 43210'), '919876543210');
  assert.equal(getWhatsAppPhone('09876543210'), '919876543210');
  assert.equal(getWhatsAppPhone('12345'), null);
});

test('lead dates reject impossible calendar days', () => {
  assert.equal(isValidLeadDate('2028-02-29'), true);
  assert.equal(isValidLeadDate('2027-02-29'), false);
  assert.equal(isValidLeadDate('2027-13-01'), false);
});
