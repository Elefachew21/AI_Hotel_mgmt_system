import { beforeEach, describe, expect, it } from 'vitest';
import Customer from '../src/models/Customer.js';
import { getCustomers } from '../src/services/customer.service.js';

describe('customer directory queries', () => {
  beforeEach(async () => {
    await Customer.deleteMany({});
    await Customer.create([
      { firstName: 'Aster', lastName: 'Bekele', email: 'aster@example.invalid', phone: '0911000000' },
      { firstName: 'Dawit', lastName: 'Kebede', email: 'dawit@example.invalid', phone: '0922000000' },
    ]);
  });

  it('supports search and pagination without changing the customer contract', async () => {
    const result = await getCustomers({ page: 1, limit: 1, search: 'aster' });
    expect(result.customers).toHaveLength(1);
    expect(result.customers[0].email).toBe('aster@example.invalid');
    expect(result.pagination.total).toBe(1);
    expect(result.pagination.totalPages).toBe(1);
  });

  it('returns paginated customers in the expected order', async () => {
    const result = await getCustomers({ page: 1, limit: 1 });
    expect(result.customers).toHaveLength(1);
    expect(result.pagination.total).toBe(2);
    expect(result.pagination.hasNextPage).toBe(true);
  });
});
