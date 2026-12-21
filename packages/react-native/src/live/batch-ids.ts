export type IdBatch = { key: string; ids: readonly string[] };

/**
 * The most ids one query asks for. React Native Firebase rejects an `in`
 * filter with more than 10 values, and security rules allow 10 document reads
 * per query, which rules that read another document per result run into.
 */
export const BATCH_SIZE = 10;

function keyIndex(key: string) {
  return Number(key.slice(key.indexOf(":") + 1));
}

/**
 * Spreads ids over batches so that adding or removing one id changes one batch.
 * Batches keep their ids and keys across calls; new ids fill the first batch
 * with room. Returns `previous` itself when nothing changed.
 */
export function batchIds(
  previous: readonly IdBatch[],
  ids: readonly string[],
  generation: number,
): readonly IdBatch[] {
  const requested = new Set(ids);
  const placed = new Set<string>();
  const batches: IdBatch[] = [];
  let isChanged = false;

  for (const batch of previous) {
    const kept = batch.ids.filter((id) => requested.has(id));
    for (const id of kept) placed.add(id);
    if (kept.length === batch.ids.length) {
      batches.push(batch);
    } else {
      isChanged = true;
      if (kept.length > 0) batches.push({ key: batch.key, ids: kept });
    }
  }

  let nextIndex =
    Math.max(-1, ...previous.map((batch) => keyIndex(batch.key))) + 1;
  for (const id of requested) {
    if (placed.has(id)) continue;
    placed.add(id);
    isChanged = true;
    const index = batches.findIndex((batch) => batch.ids.length < BATCH_SIZE);
    if (index === -1) {
      batches.push({ key: `${generation}:${nextIndex}`, ids: [id] });
      nextIndex += 1;
    } else {
      const batch = batches[index]!;
      batches[index] = { key: batch.key, ids: [...batch.ids, id] };
    }
  }

  return isChanged ? batches : previous;
}
