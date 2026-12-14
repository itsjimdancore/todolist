'use client';
import { useEffect, useState } from 'react';
import { playSong, updateTask, watchPerson } from '@/lib/data';
import { isOverdue, isRanged, todayKey } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { canWrite } from '@/lib/permissions';
import { Avatar, colorFor, displayName, toDate } from '@/lib/people';
import { askToPlay, kindOf, spotifyEmbed, spotifyInfo, spotifyLink } from '@/lib/spotify';
import { AWAY_MS, awayFor, lastActiveAt } from '@/lib/useAwayNotices';
import { Headline, KindIcon, ago } from './Notifications';
import { useToast } from './Toast';

const DAY = 86400000;

// Due today: dated today, or a span of days that takes in today. Not done ones first.
function dueToday(lists, tasksByList) {
  const today = todayKey();
  const rows = [];
  let notMet = 0;
  for (const l of lists) {
    if (l.kind === 'letter' || l.archived) continue;
    for (const t of tasksByList?.[l.id] || []) {
      if (t.archived) continue;
      if (isOverdue(t)) notMet += 1;
      const on = t.due === today || (isRanged(t) && t.due <= today && t.until >= today);
      if (on) rows.push({ t, l });
    }
  }
  rows.sort((a, b) => Number(!!a.t.done) - Number(!!b.t.done) || (a.t.start || '99').localeCompare(b.t.start || '99'));
  return { rows, done: rows.filter((r) => r.t.done).length, notMet };
}

// Where my partner is: here now, last here …, or away for days
function usePresence(email) {
  const [p, setP] = useState(undefined);
  const [, tick] = useState(0);
  useEffect(() => (email ? watchPerson(email, setP) : undefined), [email]);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(i); }, []);
  if (p === undefined) return null;
  if (!p?.lastSeen) return { kind: 'never', text: "Hasn't opened the app yet" };
  if (p.online) return { kind: 'here', text: 'Here now' };
  const last = toDate(p.lastSeen);
  const gap = Date.now() - last.getTime();
  if (gap >= AWAY_MS) return { kind: 'away', text: `Away ${awayFor(gap)} · last here ${lastActiveAt(last)}` };
  return { kind: 'gone', text: `Last here ${lastActiveAt(last)}` };
}

// The Partner page's Together tab: a live look at the two of you
export default function PartnerTogether({
  user, me, partner, name, both, nick, lists, tasksByList, items, letters, chat, partnerMusic, partnerNow,
  onOpenList, onMessage, onNewLetter, onAllActivity, onMusic, onAddBack, busy,
}) {
  const toast = useToast();
  const presence = usePresence(partner.email);
  const [side, setSide] = useState('me'); // phones: whose Today is showing
  const days = both && partner.at ? Math.max(1, Math.floor((Date.now() - partner.at.getTime()) / DAY)) : 0;

  const mineLists = lists.filter((l) => l.role !== 'partner');
  const theirLists = lists.filter((l) => l.role === 'partner');
  const mine = dueToday(mineLists, tasksByList);
  const theirs = dueToday(theirLists, tasksByList);
  const tick = (l, t) => updateTask(l, t, user, { done: !t.done })
    .then(() => !t.done && toast(`“${t.text}” done`))
    .catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));

  const feed = items.filter((n) => n.partner).slice(0, 6);
  const isOpenable = (id) => !!id && lists.some((l) => l.id === id);

  // the newest letter between us: one I wrote to them, or one they wrote to me
  const letter = letters
    .filter((l) => !l.archived && ((l.role === 'owner' && (l.memberEmails || []).includes(partner.email))
      || (l.ownerEmail === partner.email && (l.memberEmails || []).includes(me.email))))
    .sort((a, b) => (toDate(b.updatedAt)?.getTime() || 0) - (toDate(a.updatedAt)?.getTime() || 0))[0];

  const last = chat?.chat?.last;
  const lastText = last && (last.text || 'Sent a message');

  return (
    <div className="pd">
      {!both && (
        <div className="pd-banner">
          <span>{name} can&apos;t see your things yet. Add {name} back to share yours too.</span>
          <button type="button" className="btn primary small" disabled={busy} onClick={onAddBack}>Add {name} back</button>
        </div>
      )}

      <section className="pd-hero" aria-label={`You and ${name}`}>
        <div className="pd-avs" aria-hidden="true">
          <Avatar person={me} size={56} title={false} />
          <Avatar person={{ email: partner.email, displayName: partner.name }} size={56} title={false} />
          {presence?.kind === 'here' && <i className="pd-live" />}
        </div>
        <div className="pd-who">
          <h2>{name}</h2>
          <p className={`pd-status is-${presence?.kind || 'wait'}`}>{presence ? presence.text : '…'}</p>
          <ul className="pd-facts">
            {days > 0 && <li>Partners for {days} day{days === 1 ? '' : 's'}</li>}
            {nick?.theirs && <li>Calls you {nick.theirs}</li>}
          </ul>
        </div>
        <div className="pd-acts">
          <button type="button" className="btn primary" onClick={onMessage}>
            Message{chat?.unread > 0 && <span className="pd-n">{chat.unread}</span>}
          </button>
          <button type="button" className="btn" onClick={onNewLetter}>Write a letter</button>
        </div>
      </section>

      <div className="pd-grid">
        <div className="pd-main">
          <section className="pd-sec" aria-labelledby="pd-today">
            <div className="pd-sec-h">
              <h3 id="pd-today">Today</h3>
              <div className="pd-seg" role="tablist" aria-label="Whose day">
                <button type="button" role="tab" aria-selected={side === 'me'} className={side === 'me' ? 'on' : ''} onClick={() => setSide('me')}>You</button>
                <button type="button" role="tab" aria-selected={side === 'them'} className={side === 'them' ? 'on' : ''} onClick={() => setSide('them')}>{name}</button>
              </div>
            </div>
            <div className={`pd-days show-${side}`}>
              <Day title="You" day={mine} tick={tick} onOpenList={onOpenList} cls="is-me" />
              <Day title={name} day={theirs} tick={tick} onOpenList={onOpenList} cls="is-them" />
            </div>
          </section>

          <section className="pd-sec" aria-labelledby="pd-act">
            <div className="pd-sec-h">
              <h3 id="pd-act">What {name} has been doing</h3>
              {feed.length > 0 && <button type="button" className="link small" onClick={onAllActivity}>See all</button>}
            </div>
            {feed.length === 0 ? <p className="pd-empty">Nothing yet. What {name} adds, ticks off or comments on shows here.</p> : (
              <ul className="pd-feed">
                {feed.map((n) => {
                  const go = isOpenable(n.listId) ? () => onOpenList(n.listId) : null;
                  const Tag = go ? 'button' : 'div';
                  return (
                    <li key={n.id}>
                      <Tag {...(go ? { type: 'button', onClick: go } : {})} className="pd-feed-r">
                        <KindIcon n={n} size={32} />
                        <span className="pd-feed-t"><Headline n={n} /></span>
                        <time dateTime={n.at.toISOString()}>{ago(n.at)}</time>
                      </Tag>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="pd-side">
          <section className="pd-sec pd-card" aria-labelledby="pd-chat">
            <div className="pd-sec-h"><h3 id="pd-chat">Chat</h3>{chat?.unread > 0 && <span className="pd-n">{chat.unread} new</span>}</div>
            {lastText ? (
              <p className="pd-line"><b>{last.from === me.email ? 'You' : name}:</b> {lastText}</p>
            ) : <p className="pd-empty">No messages yet.</p>}
            <button type="button" className="link small" onClick={onMessage}>Open chat</button>
          </section>

          <section className="pd-sec pd-card" aria-labelledby="pd-letter">
            <div className="pd-sec-h"><h3 id="pd-letter">Latest letter</h3></div>
            {letter ? (
              <button type="button" className="pd-letter" onClick={() => onOpenList(letter.id)}>
                <b>{letter.title || 'Untitled letter'}</b>
                <span>{letter.role === 'owner' ? `You to ${name}` : `${name} to you`}{toDate(letter.updatedAt) ? ` · ${ago(toDate(letter.updatedAt))}` : ''}</span>
              </button>
            ) : <p className="pd-empty">No letters between you yet.</p>}
            <button type="button" className="link small" onClick={onNewLetter}>Write one</button>
          </section>

          <NowPlaying user={user} name={name} link={partnerNow} music={partnerMusic} onMusic={onMusic} />
        </aside>
      </div>
    </div>
  );
}

function Day({ title, day, tick, onOpenList, cls }) {
  const { rows, done, notMet } = day;
  return (
    <div className={`pd-day ${cls}`}>
      <div className="pd-day-h">
        <b>{title}</b>
        <span>{rows.length ? `${done} of ${rows.length} done` : 'Nothing due'}</span>
        {notMet > 0 && <span className="pd-late">{notMet} not met</span>}
      </div>
      {rows.length > 0 && <div className="pd-bar" aria-hidden="true"><i style={{ width: `${(done / rows.length) * 100}%` }} /></div>}
      {rows.length === 0 ? <p className="pd-empty">Nothing due today.</p> : (
        <ul className="pd-tasks">
          {rows.map(({ t, l }) => (
            <li key={`${l.id}/${t.id}`} className={t.done ? 'done' : ''}>
              <input type="checkbox" checked={!!t.done} disabled={!canWrite(l.role)} onChange={() => tick(l, t)}
                aria-label={t.done ? `Mark “${t.text}” as not done` : `Mark “${t.text}” as done`} />
              <span className="pd-task-t">{t.text}</span>
              <button type="button" className="pd-lname" onClick={() => onOpenList(l.id)} title={`Open “${l.title}”`}>
                <i style={{ background: colorFor(l.id) }} />{l.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// What my partner's playing now (their sidebar player), else the last song they kept
function NowPlaying({ user, name, link, music, onMusic }) {
  const toast = useToast();
  const found = link ? spotifyEmbed(link) : null;
  const kept = found && music.find((m) => m.type === found.type && m.id === found.id);
  const [info, setInfo] = useState(null);
  useEffect(() => {
    setInfo(null);
    if (!found || kept) return undefined;
    let live = true;
    spotifyInfo(found).then((x) => live && setInfo(x));
    return () => { live = false; };
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps
  const song = kept || (found && info && { ...found, title: info.title, image: info.image }) || null;
  const latest = !found && music.length ? music[music.length - 1] : null;
  const show = song || latest;
  if (!show && !found) return null;
  const play = () => { askToPlay(); playSong(user, show, spotifyLink(show), 'pick').catch((e) => toast(friendlyError(e), 'err')); };
  return (
    <section className="pd-sec pd-card" aria-labelledby="pd-music">
      <div className="pd-sec-h"><h3 id="pd-music">{found ? `${name} is listening to` : `${name}'s latest song`}</h3></div>
      {show ? (
        <div className="pd-song">
          {show.image ? <img src={show.image} alt="" width="44" height="44" loading="lazy" /> : <span className="pd-cover" aria-hidden="true">♪</span>}
          <span className="pd-song-t"><b>{show.title}</b><span>{show.artist || kindOf(show.type)}</span></span>
          <button type="button" className="btn small" onClick={play}>Play</button>
        </div>
      ) : <p className="pd-empty">Loading…</p>}
      <button type="button" className="link small" onClick={onMusic}>Open Music</button>
    </section>
  );
}
