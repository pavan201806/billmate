import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRfc4180Csv, escapeCsvCell } from '../src/modules/reports/csvExport';
import { runReconciliation } from '../src/scripts/reconcile';

describe('Task 10 & 11 utilities: RFC-4180 CSV neutralization & reconcile export', () => {
  it('neutralizes formula-injection prefixes and escapes commas, quotes, and newlines', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
    assert.equal(escapeCsvCell('-100'), "'-100");
    assert.equal(escapeCsvCell('@evil'), "'@evil");
    assert.equal(escapeCsvCell('Normal, Text'), '"Normal, Text"');
    assert.equal(escapeCsvCell(null), '');

    const csv = buildRfc4180Csv(['Name', 'Amount'], [['=HACK', '100.00']]);
    assert.equal(csv, "Name,Amount\r\n'=HACK,100.00\r\n");
  });

  it('exports runReconciliation helper cleanly', () => {
    assert.equal(typeof runReconciliation, 'function');
  });
});
