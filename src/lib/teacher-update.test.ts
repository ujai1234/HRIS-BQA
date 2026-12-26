import test from 'node:test';
import assert from 'node:assert/strict';
import { profileChanges, teacherChanges } from './teacher-update';

test('profile updates only contain contact details and a raster avatar', () => {
  assert.deepEqual(profileChanges({ phone: ' 123 ', avatarUrl: null, role: 'ADMIN', id: 'other', baseSalary: 50 }),
    { phone: '123', avatarUrl: null });
  assert.equal(profileChanges({ phone: '', avatarUrl: 'https://example.org/avatar' }), null);
  assert.equal(profileChanges({ phone: '', avatarUrl: 'data:image/svg+xml;base64,AAAA' }), null);
  assert.ok(profileChanges({ phone: '', avatarUrl: 'data:image/jpeg;base64,AAAA' }));
});

test('admin changes never persist a raw password or replace the teacher ID', () => {
  assert.deepEqual(teacherChanges({ id: 'other', username: ' Teacher ', password: 'sample-only' }),
    { username: 'teacher', password: null });
  assert.deepEqual(teacherChanges({ baseSalary: 0, isActive: false }), { baseSalary: 0, isActive: false, password: null });
});

test('reject invalid teacher changes before saving', () => {
  for (const input of [{ password: 'short' }, { isActive: 'false' }, { name: ' ' }, { role: 'SYSTEM' }, { role: 'GURU SMP' },
    { hourlyRate: -1 }, { unit: 'ALL' }, { id: 'other' }]) assert.equal(teacherChanges(input), null);
});
