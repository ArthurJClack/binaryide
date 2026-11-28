const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/renderer/lc3.js');

const dec = (bits, addr = 0x3000) => L.decode(parseInt(bits.replace(/\s/g, ''), 2), addr);

test('decodes every opcode', () => {
  const cases = [
    ['0001 010 010 1 00101', 'ADD R2, R2, #5'],
    ['0001 001 010 0 00 011', 'ADD R1, R2, R3'],
    ['0101 010 010 1 00000', 'AND R2, R2, #0'],
    ['0101 011 011 1 11111', 'AND R3, R3, #-1'],
    ['1001 001 010 111111', 'NOT R1, R2'],
    ['0000 111 111111111', 'BRnzp x3000'],
    ['0000 010 000000011', 'BRz x3004'],
    ['1100 000 111 000000', 'RET'],
    ['1100 000 011 000000', 'JMP R3'],
    ['0100 1 00000000011', 'JSR x3004'],
    ['0100 0 00 101 000000', 'JSRR R5'],
    ['0010 000 000000010', 'LD R0, x3003'],
    ['1010 001 111111110', 'LDI R1, x2FFF'],
    ['0110 001 010 111111', 'LDR R1, R2, #-1'],
    ['1110 000 000000100', 'LEA R0, x3005'],
    ['0011 100 000000001', 'ST R4, x3002'],
    ['1011 100 000000001', 'STI R4, x3002'],
    ['0111 001 110 000010', 'STR R1, R6, #2'],
    ['1111 0000 00100101', 'HALT'],
    ['1111 0000 00100010', 'PUTS'],
    ['1111 0000 00110000', 'TRAP x30'],
    ['1000 000000000000', 'RTI'],
    ['0000 000 001101000', ".FILL x0068 'h'"],
  ];
  for (const [bits, asm] of cases) assert.equal(dec(bits).asm, asm, bits);
});

test('PC-relative targets count from the next instruction', () => {
  assert.equal(dec('0000 111 111111111', 0x3005).target, 0x3005);
  assert.equal(dec('0010 000 000000000', 0x30ff).target, 0x3100);
  assert.equal(dec('0100 1 11111111111', 0x3000).target, 0x3000);
});

test('flags bits that must be fixed', () => {
  assert.match(dec('0001 010 010 0 10 001').warn, /bits 4–3 should be 00/);
  assert.match(dec('1001 001 010 111110').warn, /bits 5–0 should be 111111/);
  assert.match(dec('1101 000000000000').warn, /reserved/);
  assert.equal(dec('0001 010 010 1 10001').warn, null); // imm5 has no fixed bits
});

test('segments into the right fields, including partial lines', () => {
  assert.equal(L.formatLine('0001010010100101', false), '0001 010 010 1 00101');
  assert.equal(L.formatLine('0001010010000011', false), '0001 010 010 0 00 011');
  assert.equal(L.formatLine('0100100000000011', false), '0100 1 00000000011');
  assert.equal(L.formatLine('0100000101000000', false), '0100 0 00 101 000000');
  assert.equal(L.formatLine('1111000000100101', false), '1111 0000 00100101');
  assert.equal(L.formatLine('0001010', false), '0001 010');
  assert.equal(L.formatLine('0011000000000000 ; start', true), '0011 0000 0000 0000 ; start');
  assert.equal(L.formatLine('x3000', true), 'x3000');
});

test('tracks addresses from the origin, skipping comments and blank lines', () => {
  const A = L.analyze([
    '; header comment',
    '0011 0000 0000 0000',
    '0101 010 010 1 00000',
    '',
    '; a comment',
    '1111 0000 00100101',
    'x0041',
  ]);
  assert.equal(A.origin, 0x3000);
  assert.equal(A.count, 3);
  const addrs = A.entries.filter((e) => e.role === 'ins').map((e) => e.addr);
  assert.deepEqual(addrs, [0x3000, 0x3001, 0x3002]);
  assert.equal(A.errs, 0);
});

test('reports incomplete and invalid lines', () => {
  const A = L.analyze(['0011000000000000', '0001 010', '0001 0102 0101 0101', '00010100101001011']);
  assert.equal(A.errs, 3);
  assert.match(A.entries[1].err, /7\/16 bits/);
  assert.match(A.entries[2].err, /only 0 and 1/);
  assert.match(A.entries[3].err, /17 bits/);
});
