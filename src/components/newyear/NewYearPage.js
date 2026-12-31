'use client';
import { useEffect, useState } from 'react';
import { timeLeft } from '@/lib/christmas';
import { midnightOf } from '@/lib/newYear';
import { now } from '@/lib/serverClock';
import '../christmas/christmas.css';
import '../christmas/page.css';
import './card.css';

export default function NewYearPage({ api, name, onWrite }) {
  const [t, setT] = useState(() => now());
  useEffect(() => { const i = setInterval(() => setT(now()), 250); return () => clearInterval(i); }, []);
  const left = timeLeft(new Date(midnightOf(api.year)), t);
  return (
    <div className="xp xp-study ny-study">
      <div className="xp-note">
        <h1>{left.over ? 'Happy New Year' : `${left.days * 24 + left.hours}:${String(left.minutes).padStart(2, '0')}:${String(left.seconds).padStart(2, '0')} until ${api.year}`}</h1>
        <button type="button" className="xm-btn gold" onClick={onWrite}>{api.mine ? 'See your card' : name ? `Write ${name}'s card` : 'Write a card'}</button>
      </div>
    </div>
  );
}
