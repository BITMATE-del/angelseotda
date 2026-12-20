/** Pure, integer-only settlement calculation. Does not touch member balances. */
export type SettlementPlayer = { member: string; contributed: number; winner: boolean };
export type SettlementEntry = { member: string; spent: number; received: number; net: number };
export type Settlement = { pot: number; fee: number; distributable: number; entries: SettlementEntry[] };

/** Apply the house fee only to a single-winner hand; tied hands refund stakes. */
export function calculateSettlement(players: SettlementPlayer[], rakeBps = 330): Settlement {
  if (!Array.isArray(players) || players.length < 2 || players.length > 5 || !Number.isSafeInteger(rakeBps) || rakeBps < 0 || rakeBps > 10000)
    throw new Error('INVALID_SETTLEMENT');
  const ids = new Set<string>();
  let pot = 0;
  for (const p of players) {
    if (typeof p.member !== 'string' || !p.member || ids.has(p.member) || typeof p.winner !== 'boolean' || !Number.isSafeInteger(p.contributed) || p.contributed < 0)
      throw new Error('INVALID_PLAYER');
    ids.add(p.member);
    pot += p.contributed;
    if (!Number.isSafeInteger(pot)) throw new Error('AMOUNT_OVERFLOW');
  }
  const winners = players.filter(p => p.winner);
  if (!winners.length) throw new Error('NO_WINNER');
  if (winners.length > 1)
    return {pot, fee: 0, distributable: pot, entries: players.map(p => ({member: p.member, spent: p.contributed, received: p.contributed, net: 0}))};
  const fee = Number(BigInt(pot) * BigInt(rakeBps) / 10000n);
  const distributable = pot - fee;
  const entries = players.map(p => ({member: p.member, spent: p.contributed, received: p.winner ? distributable : 0, net: (p.winner ? distributable : 0) - p.contributed}));
  if (entries.reduce((n, p) => n + p.net, 0) !== -fee) throw new Error('UNBALANCED_SETTLEMENT');
  return {pot, fee, distributable, entries};
}
