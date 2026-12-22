import mongoose from 'mongoose';
import type { Collection } from 'mongodb';

const COUNTER_ID = 'packageId';

interface CounterDoc {
  _id: string;
  seq: number;
}

function counters(): Collection<CounterDoc> {
  return mongoose.connection.collection('counters') as unknown as Collection<CounterDoc>;
}

/** Allocate the next sequential Package ID atomically (starts at 1). */
export async function nextPackageId(): Promise<number> {
  const result = await counters().findOneAndUpdate(
    { _id: COUNTER_ID },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return Number(result?.seq ?? 1);
}

/** Reset the sequence (used when packages are cleared and reseeded). */
export async function resetPackageIdCounter(seq = 0): Promise<void> {
  await counters().updateOne({ _id: COUNTER_ID }, { $set: { seq } }, { upsert: true });
}

/** Return the last allocated ID if it belonged to the deleted package. */
export async function releasePackageId(packageId?: number | null): Promise<void> {
  if (typeof packageId !== 'number') return;
  await counters().updateOne({ _id: COUNTER_ID, seq: packageId }, { $inc: { seq: -1 } });
}
