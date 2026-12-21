import { hasSupportEmail } from './support-details';

describe('hasSupportEmail', () => {
  it('is true with a support email', () => {
    expect(hasSupportEmail({ email: 'soporte@tenant.example' })).toBe(true);
  });

  it.each([
    null,
    undefined,
    {},
    { response_time: '48 horas' },
    { email: '', phone: '', schedule: '' },
    { phone: '911 000 000', schedule: 'L-V 8:00-15:00' },
  ])('is false without a support email (%o)', (support) => {
    expect(hasSupportEmail(support)).toBe(false);
  });
});
