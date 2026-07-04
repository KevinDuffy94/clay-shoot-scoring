import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { POST } from './route';

describe('POST /api/auth/register (integration)', () => {
  const testEmail = `integration-test-${Date.now()}@example.com`;

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testEmail } });
    await prisma.$disconnect();
  });

  it('creates a real SHOOTER user in the database', async () => {
    const request = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Integration Tester', email: testEmail, password: 'password123' }),
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await POST(request);
    expect(res.status).toBe(201);

    const created = await prisma.user.findUnique({ where: { email: testEmail } });
    expect(created).not.toBeNull();
    expect(created?.role).toBe('SHOOTER');
    expect(created?.passwordHash).not.toBe('password123');
  });
});
