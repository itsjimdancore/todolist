'use client';
import { Turning } from './NewYearShow';

// The New Year page: Nairobi and the countdown until midnight, and from then until 6 January the fireworks and the card.
// api: useNewYear() · name: what I call my partner · covered: it's already playing full screen over the page
export default function NewYearPage({ api, name, covered = false, onOpened, onSeen, onWrite }) {
  const { year, mine, theirs } = api;
  return (
    <section className="xm-show page ny-show" aria-label={`Welcoming ${year}`}>
      {!covered && (
        <Turning card={theirs} own={mine && { card: mine, label: `See your card to ${mine.toName || name || 'your partner'}` }} onOpened={onOpened} onSeen={onSeen}>
          {mine !== undefined && !mine?.openedAt && <button type="button" className="xm-btn gold" onClick={onWrite}>{mine ? 'Change your card' : name ? `Write ${name}'s card` : 'Write a card'}</button>}
        </Turning>
      )}
    </section>
  );
}
