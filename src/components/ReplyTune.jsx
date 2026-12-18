// Façon de répondre, réglée depuis la Discussion : mode de conversation, style et niveau de détail.
import { useEffect, useRef } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { CHAT_MODES, REPLY_STYLES, DETAIL_LEVELS } from '../replyStyle.js';

const GROUPS = [
  { key: 'chatMode', title: 'Mode', list: CHAT_MODES, def: 'libre' },
  { key: 'replyStyle', title: 'Style', list: REPLY_STYLES, def: 'naturel' },
  { key: 'replyDetail', title: 'Détail', list: DETAIL_LEVELS, def: 'standard' },
];

/** @param {{ settings: object, setSettings: Function }} props */
export default function ReplyTune({ settings, setSettings }) {
  const box = useRef(null);
  // Un clic ailleurs ou Échap referme le menu.
  useEffect(() => {
    const close = (e) => { const d = box.current; if (d?.open && (e.key === 'Escape' || (e.type === 'mousedown' && !d.contains(e.target)))) d.open = false; };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, []);
  const mode = CHAT_MODES.find((m) => m.id === settings.chatMode) || CHAT_MODES[0];
  const valueOf = (g) => settings[g.key] || g.def;
  const changed = GROUPS.some((g) => valueOf(g) !== g.def);

  return (
    <details className="reply-tune" ref={box}>
      <summary className={'pill' + (changed ? ' web-on' : '')} title="Façon de répondre : mode, style et détail">
        <SlidersHorizontal size={13} /> <span className="th-t">{mode.label}</span>
      </summary>
      <div className="rt-panel">
        {GROUPS.map((g) => (
          <fieldset key={g.key}>
            <legend>{g.title}</legend>
            {g.list.map((x) => {
              const on = valueOf(g) === x.id;
              return (
                <label key={x.id} className={on ? 'on' : ''} title={x.hint}>
                  <input type="radio" name={g.key} checked={on}
                    onChange={() => setSettings((s) => ({ ...s, [g.key]: x.id }))} />
                  <b>{x.label}</b><small>{x.hint}</small>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
    </details>
  );
}
