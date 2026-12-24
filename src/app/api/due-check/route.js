// "Due today" on people's devices, with nobody's app open: Vercel runs this every 30 minutes (vercel.json,
// "schedules"). It's private: only Vercel's scheduler can call it, so there's no address or secret for it.
// On for everyone unless they turn "Due tasks and steps" off in Notification settings. The work is in lib/dueCheck.js.
import { handleSchedule } from '@vercel/schedules';
import { runDueCheck } from '@/lib/dueCheck';
import { admin } from '@/lib/pushAdmin';

export const runtime = 'nodejs';

export const POST = handleSchedule(async () => {
  const a = await admin();
  if (a.error) throw new Error(a.error);
  console.log('due-check', JSON.stringify(await runDueCheck(a)));
});
