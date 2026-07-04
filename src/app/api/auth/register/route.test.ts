import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

import { prisma } from '@/lib/prisma';

const mockedFindUnique = vi.mocked(prisma.user.findUnique);
const mockedCreate = vi.mocked(prisma.user.create);

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 for invalid input', async () => {
    const res = await POST(makeRequest({ name: '', email: 'not-an-email', password: '123' }));
    expect(res.status).toBe(400);
  });

  it('returns 409 when email already exists', async () => {
    mockedFindUnique.mockResolvedValue({ id: 'existing-user' } as never);
    const res = await POST(
      makeRequest({ name: 'Jane Shooter', email: 'jane@example.com', password: 'password123' })
    );
    expect(res.status).toBe(409);
  });

  it('creates a shooter user and returns 201', async () => {
    mockedFindUnique.mockResolvedValue(null);
    mockedCreate.mockResolvedValue({
      id: 'new-user-id',
      name: 'Jane Shooter',
      email: 'jane@example.com',
    } as never);
    const res = await POST(
      makeRequest({ name: 'Jane Shooter', email: 'jane@example.com', password: 'password123' })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ id: 'new-user-id', name: 'Jane Shooter', email: 'jane@example.com' });
    expect(body).not.toHaveProperty('passwordHash');
  });
});
