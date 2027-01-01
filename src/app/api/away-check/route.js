// "My partner has been away", on the device, with nobody's app open: Vercel runs this every hour (vercel.json,
// "schedules"). It's private: only Vercel's scheduler can call it, so there's no address or secret for it.
// The work is in lib/awayCheck.js.
import { handleSchedule } from '@vercel/schedules';
import { runAwayCheck } from '@/lib/awayCheck';
import { admin } from '@/lib/pushAdmin';

export const runtime = 'nodejs';

export const POST = handleSchedule(async () => {
  const a = await admin();
  if (a.error) throw new Error(a.error);
  console.log('away-check', JSON.stringify(await runAwayCheck(a)));
});
