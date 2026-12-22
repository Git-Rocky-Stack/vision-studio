import { describe, expect, it } from 'vitest';
import { diskCheck } from './diskCheck';

const GB = 1024 ** 3;

// One pre-flight for every install button: the first-run screen and the
// Model Library card both read their verdict from here.
describe('diskCheck', () => {
  it('unknown without a profile', () => {
    expect(diskCheck(null, 10 * GB).level).toBe('unknown');
  });
  it('ok with ample headroom', () => {
    expect(diskCheck(100 * GB, 10 * GB).level).toBe('ok');
  });
  it('tight under 10 percent headroom', () => {
    expect(diskCheck(10.5 * GB, 10 * GB).level).toBe('tight');
  });
  it('insufficient below the requirement, message carries exact sizes', () => {
    const check = diskCheck(1 * GB, 10 * GB);
    expect(check.level).toBe('insufficient');
    expect(check.message).toContain('10.0 GB');
    expect(check.message).toContain('1.0 GB');
  });
});
