export type ProfileRead = { data: any; error: any };

type Waiter = {
  resolve: (value: ProfileRead) => void;
  reject: (reason: unknown) => void;
};

type Bucket = {
  columns: Set<string>;
  waiters: Waiter[];
  run: (select: string) => PromiseLike<ProfileRead>;
};

const buckets = new Map<string, Bucket>();

/**
 * Join profile reads that start in the same turn into one select.
 * The result is the live row, not a stored entitlement or balance.
 */
export function batchProfileRead(
  userId: string,
  columns: string,
  run: (select: string) => PromiseLike<ProfileRead>,
): Promise<ProfileRead> {
  const fields = columns.split(",").map(part => part.trim()).filter(Boolean);
  if (!userId || !fields.length) return Promise.reject(new Error("Profile read is missing an owner."));
  return new Promise((resolve, reject) => {
    let bucket = buckets.get(userId);
    if (!bucket) {
      bucket = { columns: new Set(), waiters: [], run };
      buckets.set(userId, bucket);
      queueMicrotask(() => { void flush(userId); });
    }
    for (const field of fields) bucket.columns.add(field);
    bucket.waiters.push({ resolve, reject });
  });
}

async function flush(userId: string) {
  const bucket = buckets.get(userId);
  buckets.delete(userId);
  if (!bucket) return;
  const select = [...bucket.columns].join(",");
  try {
    const result = await bucket.run(select);
    for (const waiter of bucket.waiters) waiter.resolve(result);
  } catch (error) {
    for (const waiter of bucket.waiters) waiter.reject(error);
  }
}
