/**
 * Wallet addresses the holder already opened from this browser (UX CGCOM, punto 3). The onboarding
 * address is single use: once opened, opening it again gives "Este enlace no es válido" in the
 * wallet. Kept in sessionStorage so a return from the wallet in the same tab (phone) still knows it.
 */
const KEY = 'issuance-portal.opened-wallet-addresses';
const MAX = 20;

function read(): string[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function wasOpened(address: string): boolean {
  return read().includes(address);
}

export function markOpened(address: string): void {
  try {
    const list = [...read().filter((a) => a !== address), address].slice(-MAX);
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Without storage the address is just not remembered: the next open renews nothing.
  }
}
