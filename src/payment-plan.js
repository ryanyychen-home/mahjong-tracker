import { isMainThread, parentPort, workerData } from 'node:worker_threads';

// A zero-sum group of k nonzero balances needs at least k-1 transfers.
// Maximizing disjoint zero-sum groups therefore gives the exact minimum.
export function minimumTransfers(input) {
  const entries = input
    .map((p) => ({ id: p.id, amount: BigInt(p.amount) }))
    .filter((p) => p.amount !== 0n)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (entries.reduce((sum, p) => sum + p.amount, 0n) !== 0n)
    throw new Error('Payment balances must sum to zero');
  const groups = [];
  // Isolating an exact opposite pair cannot increase the minimum transfer count.
  for (let i = 0; i < entries.length; i++) {
    const j = entries.findIndex((p, n) => n > i && p.amount === -entries[i].amount);
    if (j !== -1) {
      groups.push([entries[i], entries[j]]);
      entries.splice(j, 1);
      entries.splice(i--, 1);
    }
  }
  const n = entries.length;
  if (n && n <= 20) {
    const size = 2 ** n,
      sums = new Array(size),
      best = new Uint8Array(size),
      last = new Uint8Array(size);
    sums[0] = 0n;
    for (let mask = 1; mask < size; mask++) {
      const bit = mask & -mask,
        index = 31 - Math.clz32(bit);
      sums[mask] = sums[mask ^ bit] + entries[index].amount;
      let remaining = mask,
        score = -1;
      while (remaining) {
        const next = remaining & -remaining,
          i = 31 - Math.clz32(next);
        if (best[mask ^ next] > score) {
          score = best[mask ^ next];
          last[mask] = i;
        }
        remaining ^= next;
      }
      best[mask] = score + (sums[mask] === 0n ? 1 : 0);
    }
    const order = [];
    for (let mask = size - 1; mask; ) {
      const i = last[mask];
      order.push(entries[i]);
      mask ^= 2 ** i;
    }
    order.reverse();
    let group = [],
      sum = 0n;
    for (const p of order) {
      group.push(p);
      sum += p.amount;
      if (sum === 0n) {
        groups.push(group);
        group = [];
      }
    }
  } else if (n) {
    // Exact partition search for larger groups. Runs in a worker, never the HTTP thread.
    // Minimum-transfer optimization is exponential; no greedy approximation is substituted.
    const memo = new Map();
    const partition = (remaining) => {
      if (!remaining.length) return [];
      const key = remaining.map((p) => p.id).join('|');
      if (memo.has(key)) return memo.get(key);
      let best = [remaining];
      const anchor = remaining[0],
        rest = remaining.slice(1);
      const chosen = [anchor],
        used = new Set([anchor.id]);
      const search = (start, sum) => {
        if (sum === 0n && chosen.length < remaining.length) {
          const tail = partition(remaining.filter((p) => !used.has(p.id)));
          if (tail.length + 1 > best.length) best = [chosen.slice(), ...tail];
          return;
        }
        if (best.length === Math.floor(remaining.length / 3)) return;
        for (let i = start; i < rest.length; i++) {
          chosen.push(rest[i]);
          used.add(rest[i].id);
          search(i + 1, sum + rest[i].amount);
          chosen.pop();
          used.delete(rest[i].id);
        }
      };
      search(0, anchor.amount);
      memo.set(key, best);
      return best;
    };
    groups.push(...partition(entries));
  }
  const transfers = [];
  for (const group of groups) {
    const payers = group.filter((p) => p.amount < 0n).map((p) => ({ id: p.id, left: -p.amount }));
    const recipients = group
      .filter((p) => p.amount > 0n)
      .map((p) => ({ id: p.id, left: p.amount }));
    let i = 0,
      j = 0;
    while (i < payers.length && j < recipients.length) {
      const amount = payers[i].left < recipients[j].left ? payers[i].left : recipients[j].left;
      transfers.push({
        payerId: payers[i].id,
        payeeId: recipients[j].id,
        amountMicros: amount.toString(),
      });
      payers[i].left -= amount;
      recipients[j].left -= amount;
      if (payers[i].left === 0n) i++;
      if (recipients[j].left === 0n) j++;
    }
  }
  return transfers;
}

if (!isMainThread) parentPort.postMessage(minimumTransfers(workerData));
