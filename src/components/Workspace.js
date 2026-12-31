'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { signOut } from 'firebase/auth';
import { fb, friendlyError } from '@/lib/firebase';
import {
  archiveList,
  createLetter,
  createList,
  deleteList,
  emailOf,
  getLastListId,
  isUnplaced,
  leaveList,
  markActivitySeen,
  markInviteSeen,
  renameList,
  saveLastListId,
  saveListOrder,
  savePresence,
  readyToLeave,
  sendLeft,
  sendBack,
  previousVisit,
  saveProfile,
  setFavorite,
  watchFavorites,
  watchActivity,
  watchLog,
  watchInvites,
  watchListOrder,
  watchOwnedLists,
  watchSharedLists,
  markListKinds,
  MAX_NAME,
  nameOf,
  saveMyName,
  setChosenName,
  watchMyName,
  watchMusic,
  saveNick,
  watchNick,
  watchPartnerLists,
  watchSpotify,
  ungroupTask,
  startChat,
  watchNoteLog,
} from '@/lib/data';
import { usePartner } from '@/lib/partner';
import { forgetWelcomed } from '@/lib/onboarding';
import useAwayNotices from '@/lib/useAwayNotices';
import { canWrite, roleLabel } from '@/lib/permissions';
import { autoPush, pausePush, refreshPush } from '@/lib/push';
import { Avatar, colorFor, displayName, nickOf, setNickname, toDate } from '@/lib/people';
import Board from './Board';
import Unplaced from './Unplaced';
import NotMet from './NotMet';
import Chat, { NotebooksPage } from './Chat';
import { useChat } from '@/lib/useChat';
import { useAlarms } from '@/lib/useAlarms';
import { AlarmProvider, AlarmScreen } from './Alarm';
import dynamic from 'next/dynamic';
import { inSeason, isChristmas, markCardOpened, useChristmas } from '@/lib/christmas';
import { inNewYear, isNewYear, markNewYearOpened, midnightOf, useNewYear } from '@/lib/newYear';
import { now as serverNow, syncClock } from '@/lib/serverClock';
import { useCall } from '@/lib/useCall';
import CallScreen from './CallScreen';
import IncomingCall from './IncomingCall';
import { useCalendarsSharedWithMe, useMyCalendarShares } from '@/lib/useSharedCalendars';
import Calendar, { dueNowCount, taskEntries, useAllTasks } from './Calendar';
import Emblem from './Emblem';
import ListDialog from './ListDialogs';
import ShareModal from './ShareModal';
import ListMenu from './ListMenu';
import Notifications, { NotificationsPage, useNotifications } from './Notifications';
import NotifySettings from './NotifySettings';
import ListView from './ListView';
import Letters from './Letters';
import LetterView from './LetterView';
import Loading, { Splash, useSplash } from './Loading';
import Music from './Music';
import Partner, { PartnerPrompt } from './Partner';
import MusicPlayer from './MusicPlayer';
import { ToastProvider, useToast } from './Toast';
import { UpdateProvider } from './UpdateBanner';

export default function Workspace(props) {
  return (
    <ToastProvider>
      <UpdateProvider>
        <WorkspaceInner {...props} />
      </UpdateProvider>
    </ToastProvider>
  );
}

// Only fetched when there's something of Christmas to show
const ChristmasPage = dynamic(() => import('./christmas/ChristmasPage'), { ssr: false, loading: () => <Loading variant="page" /> });
const ChristmasCard = dynamic(() => import('./christmas/ChristmasCard'), { ssr: false, loading: () => <Loading variant="page" /> });
const NewYearPage = dynamic(() => import('./newyear/NewYearPage'), { ssr: false, loading: () => <Loading variant="page" /> });
const loadNewYearShow = () => import('./newyear/NewYearShow');
const NewYearShow = dynamic(loadNewYearShow, { ssr: false });
const NewYearLetter = dynamic(() => loadNewYearShow().then((m) => m.NewYearLetter), { ssr: false });
const NewYearCard = dynamic(() => import('./newyear/NewYearCard'), { ssr: false, loading: () => <Loading variant="page" /> });
const ChristmasShow = dynamic(() => import('./christmas/ChristmasShow'), { ssr: false });
// the surprise plays by itself once per card on this device; after that it's on the Christmas page
const playedKey = (c) => `christmas-played:${c.id}`;
const wasPlayed = (c) => { try { return localStorage.getItem(playedKey(c)) === '1'; } catch { return false; } };

// the year turning plays by itself once on this device, and again when a card has come that wasn't there then
const nyKey = (id) => `newyear-played:${id}`;
const nyPlayed = (id) => { try { return localStorage.getItem(nyKey(id)) === '1'; } catch { return false; } };
const nySeen = (id) => { try { localStorage.setItem(nyKey(id), '1'); } catch {} };

// Signing in lands on "My List" (the board), unless a shared link (?list=…) points at one list
function initialView() {
  const q = new URLSearchParams(window.location.search);
  if (q.get('chat') === '1') return 'chat'; // opened from a chat message's device notification
  // Notification settings: a page of their own, under Notifications (?view=notifications&page=settings)
  if (q.get('view') === 'notifications' && q.get('page') === 'settings') return 'notify-settings';
  // the Partner page's Settings tab (?view=partner&page=settings)
  if (q.get('view') === 'partner' && q.get('page') === 'settings') return 'partner-settings';
  // writing the Christmas card (?view=christmas&page=card)
  if (q.get('view') === 'christmas' && q.get('page') === 'card') return 'christmas-card';
  if (q.get('view') === 'newyear' && q.get('page') === 'card') return 'newyear-card';
  if (['calendar', 'notifications', 'letters', 'notebooks', 'music', 'chat', 'partner', 'christmas', 'newyear'].includes(q.get('view'))) return q.get('view');
  return q.get('view') === 'board' || !q.get('list') ? 'board' : 'list';
}

function WorkspaceInner({ user }) {
  const toast = useToast();
  const email = emailOf(user);
  const [owned, setOwned] = useState(null); // null = loading
  const [shared, setShared] = useState(null); // null = loading
  const [invites, setInvites] = useState([]);
  const [activity, setActivity] = useState([]); // "X commented on …"
  const [favList, setFavList] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [view, setView] = useState(initialView);
  const [dialog, setDialog] = useState(null); // { kind: 'rename' | 'members' | 'delete' | 'leave', id }
  const [creating, setCreating] = useState(false); // false | 'list' | 'letter'
  const [showArchived, setShowArchived] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [backFrom, setBackFrom] = useState(null); // the page Back returns to (names the ‹ back link)
  const [focusComments, setFocusComments] = useState(null); // { id, at }: open that list on its comments, box ready
  const restored = useRef(false);
  const goingAway = useRef(null); // list I'm deleting or leaving on purpose, so it doesn't count as "access removed"
  const menuBtn = useRef(null);
  const closeBtn = useRef(null);
  // Desktop sidebar collapsed to icons, remembered on this device (Workspace only renders in the browser, after sign-in)
  const [rail, setRail] = useState(() => {
    try { return localStorage.getItem('sidebar') === 'rail'; } catch { return false; }
  });
  function toggleRail() {
    setRail((r) => {
      try { localStorage.setItem('sidebar', r ? 'full' : 'rail'); } catch {}
      return !r;
    });
  }

  // ---- phone drawer: focus starts on its ✕; Escape closes it and hands focus back to the ☰ button
  useEffect(() => {
    if (!menuOpen) return;
    closeBtn.current?.focus();
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuBtn.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // ---- save my profile once per sign-in
  useEffect(() => {
    saveProfile(user).catch(() => {});
  }, [user]);

  // ---- the name I chose (users/{uid}.name, apart from the sign-in account's): everything I write from now on
  //      carries it (nameOf), and the card other people see follows it
  const [myName, setMyName] = useState(null); // null until loaded
  useEffect(() => watchMyName(user.uid, (n) => { setChosenName(user.uid, n); setMyName(n); }), [user.uid]);
  useEffect(() => { if (myName !== null) savePresence(user).catch(() => {}); }, [myName, user]);
  const myDisplay = myName ? nameOf(user) : user.displayName || email.split('@')[0];
  async function renameMe(v) {
    try {
      const saved = await saveMyName(user, v);
      setMyName(saved);
      toast(saved ? 'Name updated' : 'Back to your account name');
    } catch (e) {
      toast(`Name not saved: ${friendlyError(e)}`, 'err');
    }
  }

  // ---- "last active" for the people I share with: on opening the app, on coming back to it, every 5 minutes
  //      while it's on screen, and once more when I leave it (switch tab, close it, lock the phone), so the time
  //      people see is when I actually stopped. Signing out saves it too (onSignOut).
  //      Leaving goes by /api/presence too (sendLeft), which still arrives when the phone freezes or closes the app
  //      straight away, so "last active" is the moment I really left, not my last 5-minute check-in.
  useEffect(() => {
    let last = 0;
    let wasOnline = null;
    let again = null;
    let leftAt = null; // when this app last went off screen
    const save = (online, force = false) => {
      // going online or offline always saves; staying online saves at most every 5 minutes
      if (!force && online === wasOnline && Date.now() - last < 5 * 60 * 1000 - 1000) return;
      // coming (back) into the app: after a while away, my partner hears "… is back" (/api/presence decides)
      // Opening the app: read when I was last here BEFORE saying I'm here now, or the read can already see
      // "now" and my partner would never hear I'm back.
      const first = online && wasOnline !== true && !leftAt;
      if (online && wasOnline !== true && leftAt) sendBack(leftAt);
      last = Date.now();
      wasOnline = online;
      if (online) readyToLeave(); // a fresh token, ready for when I leave
      else { leftAt = new Date(); sendLeft(); }
      if (first) {
        previousVisit(user).catch(() => null).then((at) => {
          sendBack(at);
          if (wasOnline) savePresence(user, true).catch(() => {});
        });
        return;
      }
      savePresence(user, online).catch(() => {});
    };
    const onVis = () => {
      const online = document.visibilityState === 'visible';
      save(online);
      // back quickly: a late "I've left" could land after this, so say I'm here once more in a moment
      clearTimeout(again);
      if (online) again = setTimeout(() => document.visibilityState === 'visible' && save(true, true), 4000);
    };
    const onLeave = () => save(false);
    onVis();
    const every = setInterval(() => document.visibilityState === 'visible' && save(true), 5 * 60 * 1000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onLeave);
    return () => {
      clearInterval(every);
      clearTimeout(again);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [user]);

  // ---- device notifications: if they're on for this device, keep its token current
  // and they're on by default: turn them on here unless I switched them off myself
  useEffect(() => {
    refreshPush(user).catch(() => {});
    return autoPush(user, () => toast('Device notifications are on for this device. You can turn them off in Notification settings.'));
  }, [user, toast]);

  // ---- live list of everything I own
  useEffect(
    () => watchOwnedLists(user.uid, setOwned, (e) => { setOwned([]); toast(friendlyError(e), 'err'); }),
    [user.uid, toast],
  );

  // a shared calendar only finds lists marked as to-do lists; older lists of mine get the mark once
  useEffect(() => { if (owned?.length) markListKinds(owned).catch(() => {}); }, [owned]);

  // ---- the private chat, live everywhere (the sidebar shows how many messages are unread)
  const chatApi = useChat(user);
  // ---- voice and video calls: they ring on every page, and carry on while you move around the app
  const callApi = useCall(user, chatApi);
  // the app's helper (public/push-sw.js), also without notifications on: it receives stickers shared to the app
  // from Android's share sheet. The same file and options as lib/push.js, so it's one and the same registration.
  useEffect(() => { navigator.serviceWorker?.register('/push-sw.js', { updateViaCache: 'none' }).catch(() => {}); }, []);
  const callWith = chatApi.other;
  const callName = callWith ? nickOf(callWith) || chatApi.chat?.names?.[callWith] || callWith.split('@')[0] : '';

  // ---- calendars: who I've shared mine with, and the ones shared with me (with their lists)
  const calShares = useMyCalendarShares(user.uid);
  const calsWithMe = useCalendarsSharedWithMe(email);

  // ---- live list of everything shared with me
  useEffect(
    () => watchSharedLists(email, setShared, (e) => { setShared([]); toast(friendlyError(e), 'err'); }),
    [email, toast],
  );

  // ---- live notifications: "X shared a list with you"
  useEffect(() => watchInvites(email, setInvites, () => setInvites([])), [email]);

  // ---- live notifications: someone wrote, edited or deleted a comment on one of my lists or letters
  useEffect(() => watchActivity(email, setActivity, () => setActivity([])), [email]);

  // ---- my own activity ("You created …", "You added a song …"), shown with the rest
  const [log, setLog] = useState([]);
  useEffect(() => watchLog(user.uid, setLog), [user.uid]);
  const me = useMemo(() => ({ email, displayName: myDisplay }), [email, myDisplay]);

  // ---- my favourite lists (stored on my profile, so they follow me to any device)
  useEffect(() => watchFavorites(user.uid, setFavList), [user.uid]);
  const favorites = useMemo(() => new Set(favList), [favList]);

  // ---- the order I dragged my lists into (also on my profile)
  const [order, setOrder] = useState([]);
  useEffect(() => watchListOrder(user.uid, setOrder), [user.uid]);
  const rank = useMemo(() => new Map(order.map((id, i) => [id, i])), [order]);

  // ---- what the sidebar player is playing, and the songs I kept on the Music page (both on my profile)
  const [nowPlaying, setNowPlaying] = useState(null); // null = loading, '' = nothing
  useEffect(() => watchSpotify(user.uid, setNowPlaying), [user.uid]);
  const [music, setMusic] = useState([]);
  useEffect(() => watchMusic(user.uid, setMusic), [user.uid]);

  // ---- my partner (lib/partner.js): once linked, all their lists and letters, music and activity are mine to see too
  const partnerApi = usePartner(user);
  const christmas = useChristmas(user, [partnerApi.partner, ...partnerApi.others].filter(Boolean).map((p) => p.uid));
  const newYear = useNewYear(user, [partnerApi.partner, ...partnerApi.others].filter(Boolean).map((p) => p.uid));
  const partner = partnerApi.partner;
  const partnerUid = partner?.uid || null;
  // partners share notebooks (and chat) from the start: with a partner and no chat yet, start it, so neither of you has
  // to open Chat first. Once per session; if they start it at the same moment, theirs arrives and this one is refused.
  const partnerEmail = partnerApi.added || partner?.email || null;
  const chatStarted = useRef(false);
  useEffect(() => {
    if (chatStarted.current || chatApi.chat !== null || !partnerEmail || partnerEmail === emailOf(user)) return;
    chatStarted.current = true;
    startChat(user, partnerEmail).catch(() => { chatStarted.current = false; });
  }, [chatApi.chat, partnerEmail]); // eslint-disable-line react-hooks/exhaustive-deps
  const [partnerLists, setPartnerLists] = useState([]);
  useEffect(() => {
    setPartnerLists([]);
    if (!partnerUid) return undefined;
    return watchPartnerLists(partnerUid, setPartnerLists, () => setPartnerLists([]));
  }, [partnerUid]);
  const [partnerMusic, setPartnerMusic] = useState([]);
  useEffect(() => {
    setPartnerMusic([]);
    return partnerUid ? watchMusic(partnerUid, setPartnerMusic) : undefined;
  }, [partnerUid]);
  // what my partner's sidebar player is on (the Partner page shows it)
  const [partnerNow, setPartnerNow] = useState('');
  useEffect(() => {
    setPartnerNow('');
    return partnerUid ? watchSpotify(partnerUid, setPartnerNow) : undefined;
  }, [partnerUid]);
  const [partnerLog, setPartnerLog] = useState([]);
  useEffect(() => {
    setPartnerLog([]);
    return partnerUid ? watchLog(partnerUid, setPartnerLog) : undefined;
  }, [partnerUid]);
  // ---- nicknames: the one I saved my partner under (shown everywhere they appear, through displayName/shownName),
  //      and the one they saved me under (shown to me on the Partner page)
  const [myNick, setMyNick] = useState(null);
  useEffect(() => watchNick(user.uid, setMyNick), [user.uid]);
  const [theirNick, setTheirNick] = useState(undefined); // undefined while it loads; null once loaded with none
  useEffect(() => {
    setTheirNick(undefined);
    return partnerUid ? watchNick(partnerUid, setTheirNick) : undefined;
  }, [partnerUid]);
  const nickName = partner && myNick?.email === partner.email ? myNick.name : '';
  setNickname(nickName ? partner.email : '', nickName ? partner.uid : '', nickName); // before anything below renders a name
  const partnerApiNick = useMemo(() => ({
    mine: nickName,
    theirs: theirNick && theirNick.email === email ? theirNick.name : '',
    theirsReady: theirNick !== undefined, // what they call me has been read (the Partner page waits for it)
    save: (v) => saveNick(user, partner.email, v),
  }), [nickName, theirNick, email, user, partner]);

  const partnerPerson = useMemo(() => (partner ? { email: partner.email, displayName: partner.name } : null), [partner]);
  // a nickname is said whole ("My Love's lists"); a real name by its first word
  const partnerFirst = partner ? nickName || displayName(partnerPerson).split(' ')[0] : '';

  // ---- after 48 hours away: "It's been a minute" when I come back, and a word when my partner hasn't been here
  //      (my partner, or else the person I chat with)
  const awayEmail = partner?.email || chatApi.other || null;
  const awayName = partner ? partnerFirst
    : awayEmail ? (nickOf(awayEmail) || chatApi.chat?.names?.[awayEmail] || awayEmail.split('@')[0]).split(' ')[0] : '';
  const awayNow = useAwayNotices({
    user, toast, myFirst: myDisplay.split(' ')[0], partnerEmail: awayEmail, partnerName: awayName,
    onMessage: () => { setView('chat'); setMenuOpen(false); },
  });
  // ...and the same, every 6 hours, in the bell and on the Notifications page
  //    every time away this device has seen is kept (aways), so they stay after the partner comes back
  const partnerAway = useMemo(() => (awayEmail && awayNow.aways.length
    ? { email: awayEmail, aways: awayNow.aways, from: { email: awayEmail, displayName: partner?.email === awayEmail ? nickName || displayName(partnerPerson) : awayName } }
    : null), [awayNow.aways, awayEmail, awayName, partner, partnerPerson, nickName]);
  // ...and each time this device saw them come back, for the bell (in case the server's notice didn't come)
  const partnerBacks = useMemo(() => (awayEmail ? awayNow.backs.map((b) => ({
    ...b, from: { email: awayEmail, displayName: partner?.email === awayEmail ? nickName || displayName(partnerPerson) : awayName },
  })) : []), [awayNow.backs, awayEmail, awayName, partner, partnerPerson, nickName]);
  // what the other person did in our notebooks, for the bell
  const noteChatId = chatApi.chatId;
  const [noteLog, setNoteLog] = useState([]);
  useEffect(() => {
    setNoteLog([]);
    return noteChatId ? watchNoteLog(noteChatId, setNoteLog, () => setNoteLog([])) : undefined;
  }, [noteChatId]);

  const lists = useMemo(() => {
    // wait for both, so "where I left off" can be a list someone shared with me
    if (owned === null || shared === null) return null;
    const all = [
      ...owned.map((l) => ({ ...l, role: 'owner' })),
      ...shared.map((l) => ({ ...l, role: l.roles?.[email] })).filter((l) => l.role),
    ];
    // my partner's (unless it's also shared with me directly; then it's already here)
    const have = new Set(all.map((l) => l.id));
    if (partnerUid) all.push(...partnerLists.filter((l) => !have.has(l.id)).map((l) => ({ ...l, role: 'partner' })));
    return all.sort((a, b) => toDate(b.updatedAt) - toDate(a.updatedAt));
  }, [owned, shared, email, partnerLists, partnerUid]);

  // ---- first load: pick the list from the link, else the one I had open last
  useEffect(() => {
    if (lists === null || restored.current) return;
    restored.current = true;
    (async () => {
      const fromUrl = new URLSearchParams(window.location.search).get('list');
      const last = await getLastListId(user.uid).catch(() => null);
      const pick =
        lists.find((l) => l.id === fromUrl)?.id || lists.find((l) => l.id === last)?.id || lists.find((l) => l.kind !== 'letter' && !isUnplaced(l))?.id || null;
      if (fromUrl && !lists.some((l) => l.id === fromUrl)) {
        toast("That list isn't shared with this account. Sign in with the email it was sent to.", 'err');
        setView('board');
      }
      setActiveId(pick);
      // opened from a comment's device notification (its Reply button, or the notification itself):
      // go straight to the comments with the box ready
      if (pick && pick === fromUrl && new URLSearchParams(window.location.search).get('reply') === '1') {
        setFocusComments({ id: pick, at: Date.now() });
      }
    })();
  }, [lists, user.uid, toast]);

  // ---- opening a shared list (from the link, a notification or the sidebar) marks its notification as read,
  // once per visit, so "Mark as unread" while the list is open sticks
  const seenFor = useRef(null);
  useEffect(() => {
    if (view !== 'list') { seenFor.current = null; return; }
    if (seenFor.current === activeId) return;
    const inv = invites.find((i) => i.listId === activeId && !i.seen);
    if (!inv) return;
    seenFor.current = activeId;
    markInviteSeen(inv.id).catch(() => {});
  }, [invites, activeId, view]);

  // ---- comment notifications for the list I have open: I'm already looking at it, so they count as read.
  // Each one only once, so "Mark as unread" sticks.
  const autoSeen = useRef(new Set());
  useEffect(() => {
    if (view !== 'list' || !activeId) return;
    for (const a of activity) {
      if (a.listId !== activeId || a.seen || autoSeen.current.has(a.id)) continue;
      autoSeen.current.add(a.id);
      markActivitySeen(a.id).catch(() => {});
    }
  }, [activity, activeId, view]);

  // ---- remember the open list and view in the address bar, and the list in the database.
  // Going to another page (or opening a different list) adds a step to the browser history, so the phone's
  // Back button / swipe-back, and the ‹ back button in the top bar, return to where you were instead of
  // leaving the app. Other changes (the list being picked on first load, Back itself) just update the address.
  const nav = useRef({ ready: false, popping: false, view: null, list: null });
  useEffect(() => {
    const url = new URL(window.location.href);
    if (activeId) url.searchParams.set('list', activeId);
    url.searchParams.delete('reply'); // used once, on arrival from a comment's device notification
    url.searchParams.delete('chat'); // likewise, from a chat message's
    url.searchParams.delete('call'); // a call's notification (useCall reads them on the first render)
    url.searchParams.delete('answer');
    url.searchParams.delete('alarm'); // an alarm's notification (useAlarms reads them on the first render)
    url.searchParams.delete('alarmDo');
    if (['board', 'calendar', 'notifications', 'letters', 'notebooks', 'music', 'chat', 'partner', 'christmas', 'newyear'].includes(view)) url.searchParams.set('view', view);
    else if (view === 'notify-settings') url.searchParams.set('view', 'notifications');
    else if (view === 'partner-settings') url.searchParams.set('view', 'partner');
    else if (view === 'christmas-card') url.searchParams.set('view', 'christmas');
    else if (view === 'newyear-card') url.searchParams.set('view', 'newyear');
    else url.searchParams.delete('view');
    if (view === 'notify-settings' || view === 'partner-settings') url.searchParams.set('page', 'settings');
    else if (view === 'christmas-card' || view === 'newyear-card') url.searchParams.set('page', 'card');
    else url.searchParams.delete('page');
    const n = nav.current;
    const moved = n.ready && !n.popping && (view !== n.view || (view === 'list' && activeId !== n.list && n.list));
    const st = window.history.state || {};
    const from = moved ? n.view : st.from || null;
    if (moved) window.history.pushState({ app: true, depth: (st.depth || 0) + 1, from }, '', url);
    else window.history.replaceState({ app: true, depth: st.depth || 0, from }, '', url);
    setBackFrom(from);
    n.ready = true; n.popping = false; n.view = view; n.list = activeId;
    if (activeId) saveLastListId(user.uid, activeId).catch(() => {});
  }, [activeId, view, user.uid]);

  // Back (phone button, swipe, or the browser's): show the page the address now points at
  useEffect(() => {
    const onPop = () => {
      const list = new URLSearchParams(window.location.search).get('list');
      const to = initialView();
      const n = nav.current;
      // only mark it as Back if something will change (otherwise the next real move would be mistaken for it)
      if (to !== n.view || (list && list !== n.list)) n.popping = true;
      setMenuOpen(false);
      setView(to);
      if (list) setActiveId(list);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // the ‹ back button in the phone top bar: one step back if we came from somewhere in the app,
  // otherwise (opened from a link) up to the page this one belongs to
  // A love letter always goes back to the Love letters page: one step back if that's where I came from,
  // otherwise straight there (as a new step, so the phone's Back still returns to the letter).
  function goBack() {
    const depth = window.history.state?.depth || 0;
    if (active?.kind === 'letter') {
      if (backFrom === 'letters' && depth > 0) return window.history.back();
      if (depth === 0) nav.current.popping = true; // opened from a link: replace, so Back from there leaves the app
      return setView('letters');
    }
    if (depth > 0) return window.history.back();
    nav.current.popping = true; // replace, so Back from there leaves the app as expected
    setView('board');
  }

  // ---- if the open list disappears (deleted, or my access was removed), move on.
  // A letter that disappears goes back to the Love letters page rather than into some to-do list.
  const activeWasLetter = useRef(false);
  useEffect(() => {
    if (!lists || !activeId || !restored.current) return;
    const now = lists.find((l) => l.id === activeId);
    if (now) { activeWasLetter.current = now.kind === 'letter'; return; }
    const letter = activeWasLetter.current;
    if (goingAway.current !== activeId) toast(`You no longer have access to that ${letter ? 'letter' : 'list'}.`);
    if (letter && view === 'list') setView('letters');
    setActiveId(lists.find((l) => l.kind !== 'letter' && !isUnplaced(l))?.id ?? null);
  }, [lists, activeId, toast, view]);

  // Step off the list first, so its tasks and comments stop listening before it goes away
  async function stepAway(list, work, okMsg, failMsg) {
    goingAway.current = list.id;
    const wasActive = activeId === list.id;
    const wasView = view;
    if (wasActive && list.kind === 'letter' && view === 'list') setView('letters');
    if (wasActive) setActiveId(lists.find((l) => l.id !== list.id && l.kind !== 'letter' && !isUnplaced(l))?.id ?? null);
    try {
      await work();
      toast(okMsg);
    } catch (err) {
      goingAway.current = null;
      if (wasActive) { setActiveId(list.id); setView(wasView); }
      toast(`${failMsg}: ${friendlyError(err)}`, 'err');
    }
  }

  const onLeave = (list) =>
    stepAway(list, () => leaveList(list, user), `You left “${list.title}”`, "Couldn't leave the list");
  const onDelete = (list) =>
    stepAway(list, () => deleteList(list, user), `“${list.title}” deleted`, "Couldn't delete the list");

  const report = (promise, okMsg) =>
    promise.then(() => okMsg && toast(okMsg)).catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));

  // What the ⋮ menu on a list can do
  const actions = {
    // a task grouped into list l (from another list): back to the list it came from, or, if that list isn't
    // there to change anymore, it stays in l, no longer marked as grouped
    ungroup: (l, t) => {
      const origin = (lists || []).find((x) => x.id === t.fromListId && canWrite(x.role) && !x.archived) || null;
      report(ungroupTask(l, t, origin, user), origin
        ? { title: 'Ungrouped', description: `“${t.text}” is back in “${origin.title}”` }
        : { title: 'Ungrouped', description: `“${t.text}” stays in “${l.title}”: the list it came from isn't there anymore` });
    },
    rename: (l) => setDialog({ kind: 'rename', id: l.id }),
    favorite: (l) => {
      const on = !favorites.has(l.id);
      report(setFavorite(user.uid, l.id, on), on ? `“${l.title}” added to favourites` : 'Removed from favourites');
    },
    members: (l) => setDialog({ kind: 'members', id: l.id }),
    // the Share button on a My List row (phones): the same Share window as inside the list
    share: (l) => setDialog({ kind: 'share', id: l.id }),
    archive: (l) => report(archiveList(l, user, !l.archived), l.archived ? `“${l.title}” is back in your lists` : `“${l.title}” archived`),
    remove: (l) => setDialog({ kind: 'delete', id: l.id }),
    leave: (l) => setDialog({ kind: 'leave', id: l.id }),
  };

  // From the "+" on My List: create, then go straight to the new list. Returns a problem to show, or nothing.
  async function onCreate(title) {
    try {
      const letter = creating === 'letter';
      const id = await (letter ? createLetter : createList)(user, title);
      pick(id);
      // linked to a partner (I added them): they already have it, no sharing needed, so say so
      const sharedTo = partnerApi.added;
      const sharedName = sharedTo ? nickOf(sharedTo) || (partner?.email === sharedTo && partner.name) || sharedTo.split('@')[0] : '';
      toast(sharedTo
        ? { title: `“${title}” ${letter ? 'started' : 'created'}`, description: `Shared with ${sharedName} automatically, as your partner.` }
        : letter ? `“${title}” started. Write from the heart.` : `“${title}” created. Add your first task.`);
      return null;
    } catch (err) {
      return friendlyError(err);
    }
  }

  // Clear ?list= and ?view= so the next person to sign in here starts on My List
  // This device stops getting my notifications until I sign in again (so the next person on it doesn't get mine),
  // but my Device notifications setting stays as I left it
  async function onSignOut() {
    window.history.replaceState(null, '', window.location.pathname);
    await pausePush().catch(() => {});
    // the moment I signed out is my "last active" (must be saved while still signed in)
    await savePresence(user, false).catch(() => {});
    forgetWelcomed(); // on a phone, land on the welcome screen, not the sign-in page
    signOut(fb().auth);
  }

  const active = lists?.find((l) => l.id === activeId) || null;
  // the ‹ back link above an open list's (or letter's) name: named after the page Back returns to,
  // or the page it belongs to when it was opened straight from a link
  const PAGE_NAMES = { board: 'My List', calendar: 'Calendar', letters: 'Love letters', notebooks: 'Notebooks', chat: 'Chat', music: 'Music', notifications: 'Notifications', 'notify-settings': 'Notification settings', partner: 'Partner', christmas: 'Christmas', 'christmas-card': 'Christmas card', newyear: 'New Year', 'newyear-card': 'New Year card', 'partner-settings': 'Partner settings' };
  const backLabel = active?.kind === 'letter' ? 'Love letters' // a letter always goes back to the Love letters page
    : PAGE_NAMES[backFrom] || (backFrom === 'list' ? 'Back' : 'My List');
  const back = { label: backLabel, onClick: goBack };
  // Notification settings › back to Notifications: one step back if that's where I came from, else straight there
  const settingsBack = () => {
    if (backFrom === 'notifications' && (window.history.state?.depth || 0) > 0) return window.history.back();
    setView('notifications');
  };
  const dialogList = dialog && lists?.find((l) => l.id === dialog.id);
  // My own drag order once I've set one, with lists that aren't in it yet first (a new list of mine or my partner's
  // shows at the top straight away, newest first), else favourites first; most recently changed breaks ties
  const arrange = (arr) =>
    order.length
      ? [...arr].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1) || 0)
      : [...arr].sort((a, b) => favorites.has(b.id) - favorites.has(a.id));
  // Love letters live on their own page; every to-do view (My List, Calendar, the sidebar) leaves them out
  // Unplaced (tasks added from the Calendar without a list) is a list of its own behind the scenes: it shows as its
  // own section on My List and in the Calendar, never as a list card or in the sidebar
  const todoLists = useMemo(() => (lists || []).filter((l) => l.kind !== 'letter' && !isUnplaced(l)), [lists]);
  const unplaced = useMemo(() => (lists || []).find((l) => isUnplaced(l) && l.ownerId === user.uid) || null, [lists, user.uid]);
  // my partner's Unplaced tasks show on the Calendar with mine
  const partnerUnplaced = useMemo(() => (lists || []).find((l) => isUnplaced(l) && l.role === 'partner') || null, [lists]);
  const unplacedAll = [unplaced, partnerUnplaced].filter(Boolean);
  const letters = useMemo(() => (lists || []).filter((l) => l.kind === 'letter'), [lists]);
  const arranged = arrange(todoLists);
  // Tasks of every open list, live: the calendar shows them, the sidebar counts what's due
  const openLists = arranged.filter((l) => !l.archived);
  // lists on calendars shared with me: I can see and change them like a list shared with me to edit
  // (not the ones that are also shared with me directly; those are already in my lists)
  const mineIds = new Set((lists || []).map((l) => l.id));
  const sharedCalLists = calsWithMe.flatMap(({ share, lists: ls }) => ls
    .filter((l) => !l.archived && !mineIds.has(l.id))
    .map((l) => ({ ...l, role: 'write', calOwner: nickOf(share.ownerEmail) || (share.ownerName || share.ownerEmail).split(' ')[0], calOwnerUid: share.ownerUid })));
  const calLists = [...openLists, ...unplacedAll, ...sharedCalLists];
  // every list's tasks (archived too, so My List can search them); the calendar only uses the open lists'
  const allTasks = useAllTasks([...arranged, ...unplacedAll, ...sharedCalLists]);
  // the startup splash stays up until my lists and their tasks are in (and at least ~5 s), then fades
  const tasksIn = lists !== null && [...arranged, ...unplacedAll].every((l) => l.id in allTasks);
  const splash = useSplash(tasksIn);
  const splashHint = lists === null ? 'Getting your lists ready' : !tasksIn ? 'Loading your tasks' : 'Almost there';
  // the sidebar's count is for my own lists only
  // ---- task alarms I've turned on: they ring on every page while the app is open
  const alarmApi = useAlarms(user, taskEntries(calLists, allTasks));

  // Christmas: their card to me plays full screen the first time I'm here once it may be opened, unless a call or alarm is on
  const [show, setShow] = useState(null); // { card, start }
  const nyShowing = useRef(false); // the New Year is on screen: Christmas waits
  // "Merry Christmas" to us both, as we've saved each other: me by what my partner calls me, then them by what I call them
  const greet = partnerApi.loading || (partner && !partnerApiNick.theirsReady) ? [] : [partnerApiNick.theirs || nameOf(user).split(' ')[0], partnerFirst].filter(Boolean);
  const cardWaiting = christmas.theirs && !christmas.theirs.openedAt && isChristmas() ? christmas.theirs : null;
  const nyWaiting = newYear.theirs && !newYear.theirs.openedAt && isNewYear() ? newYear.theirs : null;
  const quiet = splash === 'off' && lists !== null && !callApi.incoming && !callApi.state && !alarmApi.ringing;
  useEffect(() => {
    if (!cardWaiting || !quiet || show || nyShowing.current || view === 'christmas' || wasPlayed(cardWaiting)) return; // the Christmas page plays it itself
    setShow({ card: cardWaiting });
  }, [cardWaiting, quiet, show, view]);
  // New Year: the last minute of the year fills the screen wherever I am in the app; opened later, it plays once
  const [nyShow, setNyShow] = useState(false);
  const nyClosed = useRef(false); // I closed it: it doesn't come back by itself
  nyShowing.current = nyShow;
  const nyCard = nyWaiting?.id;
  const nyYear = newYear.year;
  useEffect(() => {
    if (!inNewYear()) return undefined;
    const sync = () => { if (!document.hidden && Math.abs(midnightOf(nyYear) - serverNow()) > 20000) syncClock(); };
    sync();
    if (midnightOf(nyYear) - serverNow() < 6 * 3600 * 1000) { // here already, even if the network is slow at midnight
      loadNewYearShow().catch(() => {});
      new Image().src = 'https://commons.wikimedia.org/wiki/Special:FilePath/Nairobi_night_skyline_at_dusk_.jpg?width=1920'; // the photo midnight happens over
    }
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [nyYear]);
  useEffect(() => {
    const other = show && show.card.kind !== 'newyear'; // (a New Year card being looked at makes way for midnight)
    if (!quiet || other || nyShow || view === 'newyear' || !inNewYear()) return undefined;
    const look = () => {
      const t = serverNow() - midnightOf(nyYear);
      if (nyClosed.current || t < -60000 || !inNewYear(new Date(serverNow()))) return;
      if (t < 0 || !nyPlayed(nyYear) || (nyCard && !nyPlayed(nyCard))) { setShow(null); setNyShow(true); }
    };
    look();
    const i = setInterval(look, 1000);
    return () => clearInterval(i);
  }, [quiet, show, nyShow, view, nyYear, nyCard]);
  const nyRing = !!(callApi.incoming || callApi.state || alarmApi.ringing); // a call or an alarm comes first
  const nyWatched = () => { nySeen(nyYear); if (newYear.theirs) nySeen(newYear.theirs.id); };
  const nyOpened = (c) => { nySeen(c.id); if (c.id === newYear.theirs?.id && !c.openedAt) markNewYearOpened(c).catch(() => {}); };
  const closeNy = () => { nyClosed.current = true; if (isNewYear(new Date(serverNow()))) nyWatched(); setNyShow(false); };
  const closeShow = () => { // seen: it doesn't start by itself again
    if (show.card.id) { try { localStorage.setItem(playedKey(show.card), '1'); } catch {} }
    setShow(null);
  };
  const cardOpened = () => {
    if (cardWaiting && show && show.card.id === cardWaiting.id) markCardOpened(show.card).catch(() => {});
  };
  const dueNow = dueNowCount(taskEntries(unplaced ? [...openLists, unplaced] : openLists, allTasks));
  // Shares + due / overdue reminders, for the bell and the Notifications page
  const notif = useNotifications({ invites, activity, log, me, user, lists, tasksByList: allTasks, uid: user.uid, openListId: view === 'list' ? activeId : null,
    partnerLog, partner: partnerPerson && { ...partnerPerson, nick: nickName }, partnerAway, partnerBacks, noteLog, onMessage: () => { setView('chat'); setMenuOpen(false); },
    partnerAdded: partner ? { ...partnerPerson, uid: partner.uid, at: partner.at, both: partnerApi.both } : null });
  const [notifFilter, setNotifFilter] = useState(null); // a tab to open the Notifications page on, once
  const showNotifications = () => { setNotifFilter(null); setView('notifications'); setMenuOpen(false); };
  const showNotifySettings = () => { setView('notify-settings'); setMenuOpen(false); };
  const mine = arranged.filter((l) => l.role === 'owner' && !l.archived);
  const others = arranged.filter((l) => l.role !== 'owner' && l.role !== 'partner' && !l.archived);
  const partners = arranged.filter((l) => l.role === 'partner' && !l.archived);
  // From dragging on My List: the cards I moved, then everything else in its current place
  const onReorder = (ids) => {
    const moved = new Set(ids);
    report(saveListOrder(user.uid, [...ids, ...arranged.map((l) => l.id).filter((id) => !moved.has(id))]));
  };
  const archived = todoLists.filter((l) => l.archived);
  const pick = (id) => { setActiveId(id); setView('list'); setMenuOpen(false); };
  // a notification: its list, or (null) the Music page for music ones. A comment one opens the list on its
  // Comments, with the box ready to type a reply.
  const openNote = (id, o) => {
    if (!id) { setView(o?.partner ? 'partner' : o?.chat ? 'chat' : o?.notebooks ? 'notebooks' : 'music'); setMenuOpen(false); return; }
    pick(id);
    setFocusComments(o?.comments ? { id, at: Date.now() } : null);
  };
  const group = { activeId: view === 'list' ? activeId : null, onPick: pick, favorites, actions };

  // Everyone I've shared with or who has shared with me: the contacts in the share window
  const contacts = useMemo(() => {
    const m = new Map();
    for (const l of lists || []) {
      if (l.ownerEmail && l.ownerEmail !== email) m.set(l.ownerEmail, { email: l.ownerEmail, displayName: l.ownerName });
      for (const e of l.memberEmails || []) if (e !== email && !m.has(e)) m.set(e, { email: e });
    }
    if (partnerPerson && !m.has(partnerPerson.email)) m.set(partnerPerson.email, partnerPerson);
    return [...m.values()].sort((a, b) => displayName(a).localeCompare(displayName(b)));
  }, [lists, email, partnerPerson]);

  return (
    <AlarmProvider api={alarmApi}>
    <div className={rail ? 'shell rail' : 'shell'}>
      <aside className={menuOpen ? 'side open' : 'side'}>
        <div className="side-top">
          <button ref={menuBtn} className="burger only-mobile" type="button" onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen} aria-controls="side-body" aria-label="Open menu">
            <span aria-hidden="true" />
          </button>
          <div className="brand"><Emblem size={28} /><span className="brand-name">Shared To-Do</span></div>
          <Notifications api={notif} user={user} onOpen={openNote} onViewAll={showNotifications} onSettings={showNotifySettings} />
          <button className="side-btn collapse only-desktop" type="button" onClick={toggleRail}
            aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'} title={rail ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Icon name="sidebar" />
          </button>
        </div>

        <div className="side-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />

        <div className="side-body" id="side-body">
          <div className="drawer-head">
            <div className="brand"><Emblem size={26} /><span className="brand-name">Shared To-Do</span></div>
            <button ref={closeBtn} className="side-btn" type="button" onClick={() => { setMenuOpen(false); menuBtn.current?.focus(); }}
              aria-label="Close menu">
              <Icon name="close" />
            </button>
          </div>

          {/* only this middle part scrolls, so the header and my account card always stay on screen */}
          <div className="side-scroll">
            <button type="button" className="new-list" title="New list"
              onClick={() => { setView('board'); setCreating('list'); setMenuOpen(false); }}>
              <Icon name="plus" /><span className="lbl">New list</span>
            </button>

            <nav className="group" aria-label="Main">
              <button type="button" className={view === 'board' ? 'nav-i on' : 'nav-i'} title="My List"
                aria-current={view === 'board' ? 'page' : undefined}
                onClick={() => { setView('board'); setMenuOpen(false); }}>
                <Icon name="grid" /><span className="lbl">My List</span>
                <span className="count">{todoLists.filter((l) => !l.archived).length}</span>
              </button>
              <button type="button" className={view === 'calendar' ? 'nav-i on' : 'nav-i'} title="Calendar"
                aria-current={view === 'calendar' ? 'page' : undefined}
                onClick={() => { setView('calendar'); setMenuOpen(false); }}>
                <Icon name="calendar" /><span className="lbl">Calendar</span>
                {dueNow > 0 && (
                  <span className="due-badge" title={`${dueNow} task${dueNow > 1 ? 's' : ''} due today or not met`}
                    aria-label={`${dueNow} due today or not met`}>{dueNow}</span>
                )}
              </button>
              <button type="button" className={view === 'letters' ? 'nav-i on' : 'nav-i'} title="Love letters"
                aria-current={view === 'letters' ? 'page' : undefined}
                onClick={() => { setView('letters'); setMenuOpen(false); }}>
                <Icon name="heart" /><span className="lbl">Love letters</span>
                {letters.length > 0 && <span className="count">{letters.filter((l) => !l.archived).length}</span>}
              </button>
              <button type="button" className={view === 'notebooks' ? 'nav-i on' : 'nav-i'} title="Notebooks"
                aria-current={view === 'notebooks' ? 'page' : undefined}
                onClick={() => { setView('notebooks'); setMenuOpen(false); }}>
                <Icon name="book" /><span className="lbl">Notebooks</span>
              </button>
              <button type="button" className={view === 'chat' ? 'nav-i on' : 'nav-i'} title="Chat"
                aria-current={view === 'chat' ? 'page' : undefined}
                onClick={() => { setView('chat'); setMenuOpen(false); }}>
                <Icon name="chat" /><span className="lbl">Chat</span>
                {chatApi.unread > 0 && <span className="count unread-count" aria-label={`${chatApi.unread} unread`}>{chatApi.unread}</span>}
              </button>
              <button type="button" className={view === 'music' ? 'nav-i on' : 'nav-i'} title="Music"
                aria-current={view === 'music' ? 'page' : undefined}
                onClick={() => { setView('music'); setMenuOpen(false); }}>
                <Icon name="music" /><span className="lbl">Music</span>
                {music.length > 0 && <span className="count">{music.length}</span>}
              </button>
              <button type="button" className={view === 'partner' || view === 'partner-settings' ? 'nav-i on' : 'nav-i'} title="Partner"
                aria-current={view === 'partner' || view === 'partner-settings' ? 'page' : undefined}
                onClick={() => { setView('partner'); setMenuOpen(false); }}>
                <Icon name="partner" /><span className="lbl">{partner ? `Partner · ${partnerFirst}` : 'Partner'}</span>
                {/* someone added me and I haven't shared mine back yet */}
                {partner && !partnerApi.both && (
                  <span className="count unread-count" aria-label={`${partnerFirst} added you as their partner`}>1</span>
                )}
              </button>
              {(inNewYear() || view.startsWith('newyear')) && (
                <button type="button" className={view.startsWith('newyear') ? 'nav-i on' : 'nav-i'} title="New Year"
                  aria-current={view.startsWith('newyear') ? 'page' : undefined}
                  onClick={() => { setView('newyear'); setMenuOpen(false); }}>
                  <Icon name="firework" /><span className="lbl">New Year</span>
                  {nyWaiting && <span className="count unread-count" aria-label="A card is waiting">1</span>}
                </button>
              )}
              {(inSeason() || view === 'christmas') && (
                <button type="button" className={view === 'christmas' ? 'nav-i on' : 'nav-i'} title="Christmas"
                  aria-current={view === 'christmas' ? 'page' : undefined}
                  onClick={() => { setView('christmas'); setMenuOpen(false); }}>
                  <Icon name="tree" /><span className="lbl">Christmas</span>
                  {cardWaiting && <span className="count unread-count" aria-label="A card is waiting">1</span>}
                </button>
              )}
              {(inSeason() || view === 'christmas-card') && (
                <button type="button" className={view === 'christmas-card' ? 'nav-i on' : 'nav-i'} title="Write a card"
                  aria-current={view === 'christmas-card' ? 'page' : undefined}
                  onClick={() => { setView('christmas-card'); setMenuOpen(false); }}>
                  <Icon name="card" /><span className="lbl">Write a card</span>
                </button>
              )}
              <button type="button" className={view === 'notifications' || view === 'notify-settings' ? 'nav-i on' : 'nav-i'} title="Notifications"
                aria-current={view === 'notifications' || view === 'notify-settings' ? 'page' : undefined} onClick={showNotifications}>
                <Icon name="bell" /><span className="lbl">Notifications</span>
                {notif.unread > 0 && <span className="count unread-count" aria-label={`${notif.unread} unread`}>{notif.unread}</span>}
              </button>
            </nav>

            <ListGroup title="Owned by me" lists={mine} {...group}
              empty={lists === null ? <Loading variant="inline" /> : 'Press “New list” to create your first one.'} />
            <ListGroup title="Shared with me" lists={others} {...group}
              empty={lists === null ? '' : 'Lists people share with you appear here.'} />
            {partner && (
              <ListGroup title={`${partnerFirst}'s lists`} lists={partners} {...group}
                empty={`${partnerFirst} hasn't made any lists yet.`} />
            )}

            {archived.length > 0 && (
              <div className="group">
                <button className="nav-i" type="button" title="Archived" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
                  <Icon name="archive" /><span className="lbl">Archived</span>
                  <span className="count">{archived.length}</span>
                </button>
                {showArchived && <ListGroup lists={archived} {...group} />}
              </div>
            )}
          </div>

          <MusicPlayer user={user} link={nowPlaying} music={music} onOpenMusic={() => { setView('music'); setMenuOpen(false); }}
            icon={<Icon name="music" />} />

          <div className="me">
            <Avatar person={{ email, displayName: myDisplay }} size={32} />
            <div className="me-txt">
              <MyName name={myDisplay} chosen={myName || ''} accountName={user.displayName || email.split('@')[0]} onSave={renameMe} />
              <div className="me-email">{user.email}</div>
            </div>
            <button className="side-btn signout" type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out">
              <Icon name="logout" /><span className="signout-lbl">Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        {lists === null ? (
          <Loading variant="page" hint="Getting your lists ready" />
        ) : view === 'notifications' ? (
          <NotificationsPage key={notifFilter || 'all'} api={notif} user={user} onOpen={openNote} onSettings={showNotifySettings} initialFilter={notifFilter || 'all'} />
        ) : view === 'notify-settings' ? (
          <NotifySettings user={user} page onClose={settingsBack} />
        ) : view === 'calendar' ? (
          <Calendar lists={calLists} byList={allTasks} user={user} onOpen={pick}
            shares={calShares} withMe={calsWithMe} contacts={contacts} />
        ) : view === 'chat' ? (
          <Chat api={chatApi} calls={callApi} user={user} contacts={contacts} back={back} lists={lists || []} onOpenList={pick}
            activity={activity} myLog={log} nicks={partner && chatApi.other === partner.email ? partnerApiNick : null} />
        ) : view === 'music' ? (
          <Music user={user} music={music} nowPlaying={nowPlaying || ''}
            partner={partner ? { name: partnerFirst, music: partnerMusic } : null} />
        ) : view === 'partner' || view === 'partner-settings' ? (
          <Partner user={user} api={partnerApi} contacts={contacts} nick={partnerApiNick}
            cards={[newYear.theirs, newYear.mine, ...newYear.past, christmas.theirs, christmas.mine, ...christmas.past].filter((c) => c?.openedAt)} onCard={(card) => setShow({ card, start: 'room' })}
            onChristmas={inSeason() ? () => setView('christmas') : null}
            tab={view === 'partner-settings' ? 'settings' : 'together'} onTab={(k) => setView(k === 'settings' ? 'partner-settings' : 'partner')}
            live={{
              lists: [...openLists, ...unplacedAll], tasksByList: allTasks, items: notif.items, letters, chat: chatApi, partnerMusic, partnerNow,
              onOpenList: pick, onMessage: () => setView('chat'), onNewLetter: () => setCreating('letter'), onMusic: () => setView('music'),
              onAllActivity: () => { setNotifFilter('partner'); setView('notifications'); },
            }} />
        ) : view === 'newyear' ? (
          <NewYearPage api={newYear} name={partnerFirst} covered={nyShow || nyRing || !!show} onOpened={nyOpened} onSeen={nyWatched} onWrite={() => setView('newyear-card')} />
        ) : view === 'newyear-card' ? (
          <NewYearCard user={user} api={newYear} calledMe={partnerApiNick.theirs || ''} onShow={setShow} to={partnerApi.added || ''} onPartner={() => setView('partner')} onBack={() => setView('newyear')}
            name={partner && partner.email === partnerApi.added ? partnerFirst : ''} />
        ) : view === 'christmas' ? (
          <ChristmasPage user={user} api={christmas} canMusic={!nowPlaying} covered={!!show} onShow={setShow} greet={greet} onOpened={(c) => { if (c.id === christmas.theirs?.id && !c.openedAt) markCardOpened(c).catch(() => {}); }} onWrite={() => setView('christmas-card')} name={partnerFirst} />
        ) : view === 'christmas-card' ? (
          <ChristmasCard user={user} api={christmas} to={partnerApi.added || ''} onShow={setShow} onPartner={() => setView('partner')} onBack={() => setView('christmas')}
            name={partner && partner.email === partnerApi.added ? partnerFirst : ''} />
        ) : view === 'notebooks' ? (
          <NotebooksPage api={chatApi} user={user} lists={lists || []} onOpenList={pick} onOpenChat={() => setView('chat')} withPartner={!!partnerEmail}
            nicks={partner && chatApi.other === partner.email ? partnerApiNick : null} />
        ) : view === 'letters' ? (
          <Letters letters={letters} contacts={contacts} favorites={favorites} actions={actions} onOpen={pick} me={email}
            onNew={() => setCreating('letter')} />
        ) : view === 'board' ? (
          <Board lists={arranged} tasksByList={allTasks} favorites={favorites} actions={actions} onOpen={pick} onNew={() => setCreating('list')}
            onReorder={onReorder} user={user}
            top={(
              <>
                <NotMet lists={lists} tasksByList={allTasks} user={user} onOpen={(id) => pick(id)} unplacedId={unplaced?.id} />
                <Unplaced list={unplaced} tasks={unplaced && allTasks[unplaced.id]} lists={openLists} user={user} />
              </>
            )} />
        ) : active?.kind === 'letter' ? (
          <LetterView key={active.id} list={active} role={active.role} user={user} contacts={contacts} back={back}
            focusComments={focusComments?.id === active.id ? focusComments.at : null}
            onLeave={actions.leave} onDelete={actions.remove} onArchive={actions.archive}
            menu={<ListMenu list={active} favorite={favorites.has(active.id)} actions={actions} />} />
        ) : active ? (
          <ListView key={active.id} list={active} role={active.role} user={user} contacts={contacts} back={back}
            meAs={partner && partnerApiNick.theirs ? { by: partner.email, name: partnerApiNick.theirs } : null}
            lists={openLists} unplacedExists={!!unplaced}
            focusComments={focusComments?.id === active.id ? focusComments.at : null}
            onLeave={actions.leave} onDelete={actions.remove} onArchive={actions.archive}
            menu={<ListMenu list={active} favorite={favorites.has(active.id)} actions={actions} />} />
        ) : (
          <div className="center">
            <div className="card narrow">
              <h2>No lists yet</h2>
              <p className="muted">
                Create your first list from My List. When someone shares a list with {user.email}, it shows up under
                “Shared with me”.
              </p>
              <button className="btn primary" type="button" onClick={() => { setView('board'); setCreating('list'); }}>
                + New list
              </button>
            </div>
          </div>
        )}
      </main>

      {callApi.incoming && (
        <IncomingCall call={callApi.incoming} name={callName} onAnswer={callApi.answer} onDecline={callApi.decline} />
      )}
      {callApi.state && (
        <CallScreen state={callApi.state} session={callApi.session} name={callName} other={callWith}
          onHangUp={callApi.hangUp} onDismiss={callApi.dismiss} />
      )}

      {/* someone added me as their partner: offer to share mine back in one tap (not on the Partner page itself) */}
      {lists !== null && view !== 'partner' && view !== 'partner-settings' && <PartnerPrompt user={user} api={partnerApi} />}

      {creating && (
        <ListDialog dialog={{ kind: 'create', letter: creating === 'letter' }} contacts={contacts} onCreate={onCreate}
          onClose={() => setCreating(false)} />
      )}

      {dialogList && dialog.kind === 'share' && (
        <ShareModal list={dialogList} contacts={contacts} user={user} onClose={() => setDialog(null)}
          members={Object.entries(dialogList.roles || {}).map(([email, permission]) => ({ email, permission })).sort((a, b) => a.email.localeCompare(b.email))} />
      )}
      {dialogList && dialog.kind !== 'share' && (
        <ListDialog dialog={{ kind: dialog.kind, list: dialogList }} contacts={contacts}
          onRename={(l, t) => report(renameList(l, user, t), 'Name saved')}
          onDelete={onDelete} onLeave={onLeave} onClose={() => setDialog(null)} />
      )}

      {nyShow && !nyRing && (
        <NewYearShow year={nyYear} card={newYear.theirs} onOpened={nyOpened} onSeen={nyWatched} onClose={closeNy}
          own={newYear.mine && { card: newYear.mine, label: `See your card to ${newYear.mine.toName || partnerFirst || 'your partner'}` }} />
      )}
      {show?.card.kind === 'newyear' && <NewYearLetter card={show.card} onClose={() => setShow(null)} />}
      {show && show.card.kind !== 'newyear' && <ChristmasShow greet={greet} card={show.card} start={show.start} music={!nowPlaying} onOpened={cardOpened} onClose={closeShow} />}

      {/* a task's alarm ringing (over everything, a call included) */}
      {alarmApi.ringing && splash === 'off' && <AlarmScreen api={alarmApi} />}

      {splash !== 'off' && <Splash fading={splash === 'fading'} hint={splashHint} />}
    </div>
    </AlarmProvider>
  );
}

function ListGroup({ title, lists, activeId, onPick, favorites, actions, empty }) {
  const [open, setOpen] = useState(true);
  return (
    <nav className="group" aria-label={title}>
      {title && (
        <button type="button" className="sec-h" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <Icon name="chevron" /><span>{title}</span>
          {lists.length > 0 && <span className="count">{lists.length}</span>}
        </button>
      )}
      {open && lists.length === 0 && empty && <div className="side-empty">{empty}</div>}
      {open && lists.map((l) => (
        <div key={l.id} className={l.id === activeId ? 'list-item on' : 'list-item'}>
          <button type="button" className="list-link" title={l.title} onClick={() => onPick(l.id)}
            aria-current={l.id === activeId ? 'page' : undefined}>
            <span className="li-mark" style={{ background: colorFor(l.id) }} aria-hidden="true">
              {(l.title || '?').trim()[0]?.toUpperCase()}
            </span>
            <span className="ll-title">{l.title}</span>
            {favorites.has(l.id) && <span className="star" aria-label="Favourite">★</span>}
            {l.role !== 'owner' && <span className={`pill ${l.role}`}>{roleLabel(l.role)}</span>}
          </button>
          <ListMenu list={l} favorite={favorites.has(l.id)} actions={actions} />
        </div>
      ))}
    </nav>
  );
}

// My name in the sidebar card: tap it (or the pencil) to change it, Enter or leaving the box saves, Esc cancels.
// Empty goes back to the sign-in account's name.
function MyName({ name, chosen, accountName, onSave }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState('');
  const done = useRef(false);
  const start = () => { done.current = false; setV(chosen || name); setEditing(true); };
  const finish = (save) => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    const next = v.replace(/s+/g, ' ').trim();
    if (save && next !== (chosen || '') && !(next === accountName && !chosen)) onSave(next === accountName ? '' : next);
  };
  if (editing) {
    return (
      <input className="me-name-in" autoFocus value={v} maxLength={MAX_NAME} aria-label="Your name"
        placeholder={`Empty uses ${accountName}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
        }} />
    );
  }
  return (
    <button type="button" className="me-name" onClick={start} title="Change your name" aria-label={`${name}. Change your name`}>
      <span>{name}</span><Icon name="pencil" />
    </button>
  );
}

// Small line icons for the sidebar
const ICONS = {
  plus: <path d="M12 5v14M5 12h14" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></>,
  chevron: <path d="m9 6 6 6-6 6" />,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 10l-2 2 2 2" /></>,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  firework: <path d="M12 9V3M12 15v6M9 12H3M15 12h6M9.9 9.9 6 6M14.1 9.9 18 6M9.9 14.1 6 18M14.1 14.1 18 18" />,
  tree: <path d="M12 3 7 9h2.5L5.5 14.5h3L4.5 19h15l-4-4.5h3L14.5 9H17zM12 19v3" />,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></>,
  heart: <path d="M12 20s-7-4.4-9-8.8C1.6 8 3.6 4.5 7 4.5c2 0 3.4 1.1 5 2.8 1.6-1.7 3-2.8 5-2.8 3.4 0 5.4 3.5 4 6.7C19 15.6 12 20 12 20z" />,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  chat: <><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" /></>,
  book: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6M9 10.5h6" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  pencil: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  partner: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><path d="M2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0" /></>,
};

function Icon({ name }) {
  return (
    <svg className={`icon i-${name}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
