import { expect, test } from 'vitest';
import { canManageTendik } from './tendik-schema';
test('Admin can manage tendik profiles', () => expect(canManageTendik(['admin'])).toBe(true));
test('Super Admin can manage tendik profiles', () => expect(canManageTendik(['super_admin'])).toBe(true));
test.each(['lecturer', 'student', 'tendik'])('%s cannot manage tendik profiles', role => expect(canManageTendik([role])).toBe(false));
test('visitors cannot manage tendik profiles', () => expect(canManageTendik([])).toBe(false));
