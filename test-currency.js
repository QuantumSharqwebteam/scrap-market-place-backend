import { formatINR, formatRate, formatINRCompact } from './src/utils/currency.js';

let passed = 0;
let failed = 0;
const assert = (condition, name) => {
  if (condition) {
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${name}`);
    failed++;
  }
};

console.log('\n🧪 INR Formatting Test Suite\n');

assert(formatINR(76800) === '₹76,800.00', 'formatINR: ₹76,800.00');
assert(formatINR(1240000) === '₹12,40,000.00', 'formatINR: Indian digit grouping (₹12,40,000.00)');
assert(formatINR(1240000, false) === '₹12,40,000', 'formatINR: without decimals');
assert(formatINR(undefined) === '₹0.00' && formatINR('abc', false) === '₹0', 'formatINR: empty / invalid values');
assert(!formatINR(1234.5).includes('$') && !formatINR(1234.5).includes('INR'), 'formatINR: never prints $ or the INR code');
assert(formatRate(1.95) === '₹1.95/kg' && formatRate(165000, 'MT') === '₹1,65,000.00/MT', 'formatRate: per-unit rates');
assert(formatINRCompact(12400000) === '₹1.24 Cr' && formatINRCompact(250000) === '₹2.50 L' && formatINRCompact(76800) === '₹76,800', 'formatINRCompact: crore / lakh / plain');

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);
