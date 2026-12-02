import { createContext, useContext, useState } from 'react';
export type Me = { email: string; name: string; role: string; permissions: string[]; canExportSensitive: boolean };
export const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const can = (me: Me, ...p: string[]) => p.some((x) => me.permissions.includes(x));

export function Badge({ s, label }: { s: string; label: string }) { return <span className={'badge b-' + s}>{label}</span>; }

export function useToast() {
  const [msg, setMsg] = useState('');
  const show = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3500); };
  const el = msg ? <div className="toast" role="status">{msg}</div> : null;
  return { show, el };
}

export function Bars({ data }: { data: { label: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <div className="bars" role="list">
      {data.map((d) => (
        <div className="bar" role="listitem" key={d.label}>
          <span>{d.label}</span>
          <div className="track" aria-hidden><div className="fill" style={{ width: (d.n / max) * 100 + '%' }} /></div>
          <strong style={{ textAlign: 'right' }}>{d.n}</strong>
        </div>
      ))}
    </div>
  );
}
