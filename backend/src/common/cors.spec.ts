import { corsOrigins } from './cors';

describe('corsOrigins', () => {
  it('prihvata više domena razdvojenih zarezom', () => {
    expect(
      corsOrigins('http://localhost:4200, https://table-flow.vercel.app'),
    ).toEqual(['http://localhost:4200', 'https://table-flow.vercel.app']);
  });

  it('zanemaruje kose crte na kraju i prazne stavke', () => {
    expect(corsOrigins(' https://a.rs/ ,, https://b.rs//,')).toEqual([
      'https://a.rs',
      'https://b.rs',
    ]);
    expect(corsOrigins('')).toEqual([]);
  });
});
