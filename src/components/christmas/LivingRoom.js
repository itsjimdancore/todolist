'use client';
import LivePhoto from './LivePhoto';
import Snow from './Snow';
import './christmas.css';

// The sitting room of our dream home. on: the lights · letters: our two initials, on the present's tag
// onGift: the present can be opened (tapping it does the same as the button) · paused: something covers the room
export default function LivingRoom({ on = true, letters = ['', ''], onGift = null, giftLabel = 'Open the present', paused = false }) {
  const tag = letters.filter(Boolean).join(' & ');
  const present = (
    <>
      <span className="glow" />
      <img src="/christmas/present.webp" alt="" draggable={false} />
      {tag && <span className="xm-tag">{tag}</span>}
    </>
  );
  return (
    <div className={`xm-room ${on ? 'on' : 'off'}${paused ? ' paused' : ''}`} role="group"
      aria-label={`A sitting room with a decorated Christmas tree, a fire and presents. The lights are ${on ? 'on' : 'off'}.`}>
      <LivePhoto scene="room" on={on} paused={paused}>
        {onGift ? <button type="button" className="xm-gift" onClick={onGift} aria-label={giftLabel}>{present}</button> : <div className="xm-gift" aria-hidden="true">{present}</div>}
      </LivePhoto>
      {!paused && <Snow dust count={26} />}
    </div>
  );
}
