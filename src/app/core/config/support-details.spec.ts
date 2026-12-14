import { hasSupportDetails } from './support-details';

describe('hasSupportDetails', () => {
  it('is true with a support email', () => {
    expect(hasSupportDetails({ email: 'soporte@tenant.example' })).toBe(true);
  });

  it.each([
    null,
    undefined,
    {},
    { response_time: '48 horas' },
    { email: '', phone: '', schedule: '' },
    { phone: '911 000 000', schedule: 'L-V 8:00-15:00' },
  ])('is false without a support email (%o)', (support) => {
    expect(hasSupportDetails(support)).toBe(false);
  });
});
