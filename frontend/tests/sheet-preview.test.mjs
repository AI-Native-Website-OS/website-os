import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';

for (const bookType of ['xlsx', 'xls', 'csv']) {
  test('sheet preview reads ' + bookType, () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['名称', '数量', '备注'], ['样品', 12, '']]);
    XLSX.utils.book_append_sheet(book, sheet, '数据');
    const type = bookType === 'csv' ? 'string' : 'array';
    const input = XLSX.write(book, { type, bookType });
    const parsed = XLSX.read(input, { type });
    assert.deepEqual(XLSX.utils.sheet_to_json(parsed.Sheets[parsed.SheetNames[0]], {
      header: 1, raw: false, defval: '', blankrows: false,
    }), [['名称', '数量', '备注'], ['样品', '12', '']]);
  });
}
