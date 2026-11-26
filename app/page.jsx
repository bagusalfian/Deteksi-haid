'use client';

import { useEffect, useMemo, useState } from 'react';

const LS_KEY = 'deteksi-haid-v1';
const PRAYERS = [
  { name: 'Subuh', time: '04:30' },
  { name: 'Dzuhur', time: '11:50' },
  { name: 'Ashar', time: '15:10' },
  { name: 'Maghrib', time: '17:45' },
  { name: 'Isya', time: '19:00' },
];
const SYMPTOMS = ['Kram perut', 'Sakit kepala', 'Mood berubah', 'Lelah', 'Mual', 'Nyeri punggung', 'Jerawat', 'Nafsu makan naik'];
const FLOWS = ['Ringan', 'Sedang', 'Deras'];

function dstr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parseLocal(s) {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d) ? null : d;
}
function fmtDate(d) {
  if (!d) return '—';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}
function fmtDateTime(d) {
  if (!d) return '—';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ' ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}
function addDays(d, n) {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}
function dayDiff(a, b) {
  const x = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const y = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((y - x) / 86400000);
}

/** Hitung sholat yang terlewat antara jam mulai haid dan jam suci. */
function calcMissed(start, end) {
  const counts = {};
  PRAYERS.forEach((p) => { counts[p.name] = 0; });
  if (!start || !end || end <= start) return counts;
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (cur <= last) {
    PRAYERS.forEach((p) => {
      const [h, m] = p.time.split(':').map(Number);
      const t = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), h, m);
      if (t >= start && t < end) counts[p.name] += 1;
    });
    cur.setDate(cur.getDate() + 1);
  }
  return counts;
}

const defaultState = {
  cycleLength: 28,
  periodLength: 5,
  records: [],
  debts: {},
  puasaTotal: 0,
  puasaPaid: 0,
};

export default function Page() {
  const [state, setState] = useState(defaultState);
  const [loaded, setLoaded] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [flow, setFlow] = useState('Sedang');
  const [symptoms, setSymptoms] = useState([]);
  const [toast, setToast] = useState('');
  const [notif, setNotif] = useState('default');
  const [calMonth, setCalMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setState({ ...defaultState, ...JSON.parse(raw) });
    } catch (e) {}
    setLoaded(true);
    if ('Notification' in window) setNotif(Notification.permission);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (loaded) {
      try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
    }
  }, [state, loaded]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const sorted = useMemo(
    () => [...state.records].sort((a, b) => new Date(b.start) - new Date(a.start)),
    [state.records],
  );
  const last = sorted[0] || null;
  const lastStart = last ? parseLocal(last.start) : null;

  const nextPeriod = useMemo(
    () => (lastStart ? addDays(lastStart, state.cycleLength) : null),
    [lastStart, state.cycleLength],
  );
  const ovulation = useMemo(() => (nextPeriod ? addDays(nextPeriod, -14) : null), [nextPeriod]);
  const fertileStart = useMemo(() => (ovulation ? addDays(ovulation, -5) : null), [ovulation]);
  const fertileEnd = useMemo(() => (ovulation ? addDays(ovulation, 1) : null), [ovulation]);

  const today = new Date();
  const daysToNext = nextPeriod ? dayDiff(today, nextPeriod) : null;
  const phase = useMemo(() => {
    if (!lastStart) return { label: 'Belum ada data', cls: '', desc: 'Catat haid pertamamu di bawah supaya prediksi bisa jalan.' };
    const sinceStart = dayDiff(lastStart, today);
    if (sinceStart >= 0 && sinceStart < state.periodLength) {
      return { label: 'Sedang Haid', cls: 'red', desc: `Hari ke-${sinceStart + 1} dari perkiraan ${state.periodLength} hari haid.` };
    }
    if (fertileStart && fertileEnd && today >= fertileStart && today <= fertileEnd) {
      return { label: 'Masa Subur', cls: 'green', desc: 'Jendela subur sedang berlangsung — ovulasi diperkirakan ' + fmtDate(ovulation) + '.' };
    }
    if (ovulation && dayDiff(today, ovulation) === 0) {
      return { label: 'Hari Ovulasi', cls: 'green', desc: 'Hari ini diperkirakan ovulasi.' };
    }
    if (daysToNext !== null && daysToNext > 0) {
      return { label: 'Fase Normal', cls: '', desc: `Haid berikutnya diperkirakan ${fmtDate(nextPeriod)}.` };
    }
    return { label: 'Fase Normal', cls: '', desc: 'Perkiraan haid berikutnya sudah lewat — catat haid terbaru.' };
  }, [lastStart, today, state.periodLength, fertileStart, fertileEnd, ovulation, daysToNext, nextPeriod]);

  const ringPct = daysToNext === null ? 0 : Math.max(0, Math.min(100, Math.round(((state.cycleLength - daysToNext) / state.cycleLength) * 100)));

  // Kalender bulan ini
  const calDays = useMemo(() => {
    const first = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
    const startOffset = (first.getDay() + 6) % 7; // Senin = 0
    const daysInMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(calMonth.getFullYear(), calMonth.getMonth(), d);
      let cls = '';
      if (nextPeriod && dayDiff(nextPeriod, date) >= 0 && dayDiff(nextPeriod, date) < state.periodLength) cls = 'period';
      else if (ovulation && dstr(date) === dstr(ovulation)) cls = 'ovul';
      else if (fertileStart && fertileEnd && date >= fertileStart && date <= fertileEnd) cls = 'fertile';
      const inRecord = state.records.some((r) => {
        const s = parseLocal(r.start);
        const e = r.end ? parseLocal(r.end) : addDays(s, state.periodLength);
        return s && date >= new Date(s.getFullYear(), s.getMonth(), s.getDate()) && date < new Date(e.getFullYear(), e.getMonth(), e.getDate());
      });
      if (inRecord) cls = 'period';
      cells.push({ day: d, cls, isToday: dstr(date) === dstr(today) });
    }
    return cells;
  }, [calMonth, nextPeriod, ovulation, fertileStart, fertileEnd, state.records, state.periodLength, today]);

  // Total hutang sholat dari semua catatan
  const debtSummary = useMemo(() => {
    const total = {};
    const paid = {};
    PRAYERS.forEach((p) => { total[p.name] = 0; paid[p.name] = 0; });
    Object.values(state.debts).forEach((d) => {
      PRAYERS.forEach((p) => {
        total[p.name] += d[p.name]?.total || 0;
        paid[p.name] += d[p.name]?.paid || 0;
      });
    });
    const tSum = Object.values(total).reduce((a, b) => a + b, 0);
    const pSum = Object.values(paid).reduce((a, b) => a + b, 0);
    return { total, paid, tSum, pSum };
  }, [state.debts]);

  const saveRecord = () => {
    const s = parseLocal(start);
    const e = parseLocal(end);
    if (!s) { showToast('Isi tanggal & jam mulai haid dulu ya'); return; }
    if (e && e <= s) { showToast('Jam suci harus setelah jam mulai haid'); return; }
    const id = Date.now().toString();
    const rec = { id, start, end: end || '', flow, symptoms };
    const debts = { ...state.debts };
    if (e) {
      const missed = calcMissed(s, e);
      const entry = {};
      PRAYERS.forEach((p) => { entry[p.name] = { total: missed[p.name], paid: 0 }; });
      debts[id] = entry;
    }
    setState({ ...state, records: [...state.records, rec], debts });
    setStart(''); setEnd(''); setSymptoms([]);
    showToast(e ? 'Tersimpan! Hutang sholat sudah dihitung ✓' : 'Tersimpan! Isi jam suci nanti ya');
  };

  const deleteRecord = (id) => {
    const debts = { ...state.debts };
    delete debts[id];
    setState({ ...state, records: state.records.filter((r) => r.id !== id), debts });
    showToast('Catatan dihapus');
  };

  const qadhaOnce = (prayer) => {
    const debts = JSON.parse(JSON.stringify(state.debts));
    // cari catatan pertama yang masih punya sisa untuk sholat ini
    for (const id of Object.keys(debts)) {
      const d = debts[id][prayer];
      if (d && d.paid < d.total) { d.paid += 1; break; }
    }
    setState({ ...state, debts });
  };

  const requestNotif = async () => {
    if (!('Notification' in window)) { showToast('Browser ini tidak mendukung notifikasi'); return; }
    const perm = await Notification.requestPermission();
    setNotif(perm);
    showToast(perm === 'granted' ? 'Pengingat diaktifkan ✓' : 'Izin notifikasi ditolak');
  };

  useEffect(() => {
    if (!loaded || daysToNext === null) return;
    if ((daysToNext === 3 || daysToNext === 1) && notif === 'granted') {
      try { new Notification('Deteksi Haid', { body: `Haid diperkirakan ${daysToNext} hari lagi (${fmtDate(nextPeriod)}). Siap-siap ya!` }); } catch (e) {}
    }
  }, [loaded, daysToNext, notif, nextPeriod]);

  const exportTxt = () => {
    let txt = 'REKAP DETEKSI HAID\n====================\n\n';
    txt += `Panjang siklus: ${state.cycleLength} hari | Lama haid: ${state.periodLength} hari\n`;
    txt += `Haid berikutnya: ${fmtDate(nextPeriod)}\nOvulasi: ${fmtDate(ovulation)}\nMasa subur: ${fmtDate(fertileStart)} s/d ${fmtDate(fertileEnd)}\n\n`;
    txt += 'RIWAYAT HAID\n';
    sorted.forEach((r) => {
      txt += `- Mulai: ${fmtDateTime(parseLocal(r.start))} | Suci: ${r.end ? fmtDateTime(parseLocal(r.end)) : 'belum diisi'} | Deras: ${r.flow} | Gejala: ${r.symptoms.join(', ') || '-'}\n`;
    });
    txt += '\nHUTANG SHOLAT\n';
    PRAYERS.forEach((p) => {
      txt += `- ${p.name}: ${debtSummary.paid[p.name]}/${debtSummary.total[p.name]} sudah diqadha\n`;
    });
    txt += `Total: ${debtSummary.pSum}/${debtSummary.tSum} lunas\n\n`;
    txt += `PUASA QADA: ${state.puasaPaid}/${state.puasaTotal} hari lunas\n`;
    const blob = new Blob([txt], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rekap-deteksi-haid.txt';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Rekap berhasil diunduh ✓');
  };

  const toggleSymptom = (s) => {
    setSymptoms(symptoms.includes(s) ? symptoms.filter((x) => x !== s) : [...symptoms, s]);
  };

  return (
    <div className="wrap">
      <header className="hero anim-pop">
        <span className="drop">🌸</span>
        <h1>Deteksi Haid</h1>
        <p>Prediksi siklus, catat jam mulai haid, dan pengingat hutang sholat &amp; puasa qada — datamu tersimpan di HP kamu.</p>
      </header>

      {daysToNext !== null && daysToNext <= 3 && daysToNext >= 0 && (
        <div className="banner anim-pop">
          🔔 <b>Pengingat:</b> Haid diperkirakan <b>{daysToNext === 0 ? 'hari ini' : `${daysToNext} hari lagi`}</b> ({fmtDate(nextPeriod)}). Siap-siap ya!
        </div>
      )}

      {/* Dashboard */}
      <section className="card anim-in">
        <h2>📊 Dashboard Siklus</h2>
        <p className="sub">Perkiraan berdasarkan catatan haid terakhir kamu.</p>
        <div className="ring-wrap">
          <div className="ring" style={{ '--p': ringPct }}>
            <div className="ring-inner">
              <span className="ring-num">{daysToNext === null ? '—' : daysToNext}</span>
              <span className="ring-lbl">hari lagi</span>
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <span className={`phase-badge ${phase.cls}`}>{phase.label}</span>
            <p style={{ margin: '8px 0 0', fontSize: 14 }}>{phase.desc}</p>
          </div>
        </div>
        <div className="stat-grid">
          <div className="stat red"><span>Haid berikutnya</span><b>{fmtDate(nextPeriod)}</b></div>
          <div className="stat"><span>Ovulasi</span><b>{fmtDate(ovulation)}</b></div>
          <div className="stat"><span>Masa subur</span><b>{fertileStart ? `${fmtDate(fertileStart)} — ${fmtDate(fertileEnd)}` : '—'}</b></div>
          <div className="stat red"><span>Hutang sholat</span><b>{debtSummary.tSum - debtSummary.pSum} dari {debtSummary.tSum} belum lunas</b></div>
        </div>
      </section>

      {/* Catat haid */}
      <section className="card anim-in">
        <h2>🩸 Catat Haid</h2>
        <p className="sub">Isi tanggal <b>dan jam</b> mulai haid — jamnya penting untuk menghitung sholat yang terlewat.</p>
        <label>Tanggal &amp; jam mulai haid *</label>
        <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        <label>Tanggal &amp; jam suci (selesai haid)</label>
        <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        <label>Derasnya darah</label>
        <div className="chips">
          {FLOWS.map((f) => (
            <button key={f} type="button" className={`chip ${flow === f ? 'red-on' : ''}`} onClick={() => setFlow(f)}>{f}</button>
          ))}
        </div>
        <label>Gejala yang dirasakan</label>
        <div className="chips">
          {SYMPTOMS.map((s) => (
            <button key={s} type="button" className={`chip ${symptoms.includes(s) ? 'on' : ''}`} onClick={() => toggleSymptom(s)}>{s}</button>
          ))}
        </div>
        <button className="btn red" onClick={saveRecord}>💾 Simpan Catatan &amp; Hitung Hutang Sholat</button>
      </section>

      {/* Hutang sholat */}
      <section className="card anim-in">
        <h2>🕌 Hutang Sholat</h2>
        <p className="sub">Dihitung otomatis dari jam mulai haid sampai jam suci, memakai perkiraan waktu sholat WIB (Subuh 04.30, Dzuhur 11.50, Ashar 15.10, Maghrib 17.45, Isya 19.00).</p>
        {debtSummary.tSum === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 14 }}>Belum ada hutang tercatat. Catat haid beserta jam sucinya di atas, nanti hitungannya muncul di sini.</p>
        ) : (
          <>
            <div className="progress"><div style={{ width: `${debtSummary.tSum ? Math.round((debtSummary.pSum / debtSummary.tSum) * 100) : 0}%` }} /></div>
            <p style={{ fontSize: 13, margin: '0 0 6px' }}><b>{debtSummary.pSum}/{debtSummary.tSum}</b> sholat sudah diqadha ({debtSummary.tSum ? Math.round((debtSummary.pSum / debtSummary.tSum) * 100) : 0}%)</p>
            {PRAYERS.map((p) => (
              <div className="debt-row" key={p.name}>
                <div>
                  <div className="debt-name">{p.name} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 12 }}>({p.time} WIB)</span></div>
                  <div className="debt-count">{debtSummary.paid[p.name]}/{debtSummary.total[p.name]} lunas</div>
                </div>
                <button className="btn small" disabled={debtSummary.paid[p.name] >= debtSummary.total[p.name]} onClick={() => qadhaOnce(p.name)}>
                  Qadha 1×
                </button>
              </div>
            ))}
          </>
        )}
        <div className="note">
          <b>Catatan fiqih:</b> sholat yang ditinggalkan saat haid <b>tidak wajib diqadha</b> menurut mayoritas ulama — yang <b>wajib diqadha adalah puasa Ramadhan</b>. Penghitung sholat di atas adalah catatan pribadi sesuai permintaan, bukan kewajiban.
        </div>
        <h3>🌙 Puasa Qada (Ramadhan)</h3>
        <div className="row">
          <div>
            <label>Hari puasa terlewat</label>
            <input type="number" min="0" value={state.puasaTotal} onChange={(e) => setState({ ...state, puasaTotal: Math.max(0, parseInt(e.target.value) || 0) })} />
          </div>
          <div>
            <label>Sudah dibayar</label>
            <input type="number" min="0" value={state.puasaPaid} onChange={(e) => setState({ ...state, puasaPaid: Math.max(0, parseInt(e.target.value) || 0) })} />
          </div>
        </div>
        <div className="progress"><div style={{ width: `${state.puasaTotal ? Math.round((Math.min(state.puasaPaid, state.puasaTotal) / state.puasaTotal) * 100) : 0}%` }} /></div>
        <p style={{ fontSize: 13, margin: 0 }}>{Math.min(state.puasaPaid, state.puasaTotal)}/{state.puasaTotal} hari puasa sudah diqadha.</p>
      </section>

      {/* Kalender */}
      <section className="card anim-in">
        <h2>📅 Kalender Siklus</h2>
        <p className="sub">{calMonth.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
          <button className="btn ghost small" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}>‹ Bulan lalu</button>
          <button className="btn ghost small" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}>Bulan depan ›</button>
        </div>
        <div className="cal">
          {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => <div key={d} className="cal-head">{d}</div>)}
          {calDays.map((c, i) => c === null
            ? <div key={i} />
            : <div key={i} className={`cal-day ${c.cls} ${c.isToday ? 'today' : ''}`}>{c.day}</div>)}
        </div>
        <div className="legend">
          <span><span className="dot" style={{ background: '#dc2626' }} />Haid</span>
          <span><span className="dot" style={{ background: '#2563eb' }} />Ovulasi</span>
          <span><span className="dot" style={{ background: '#bfdbfe' }} />Masa subur</span>
          <span><span className="dot" style={{ border: '2px solid #dc2626', background: '#fff' }} />Hari ini</span>
        </div>
      </section>

      {/* Pengaturan + pengingat */}
      <section className="card anim-in">
        <h2>⚙️ Pengaturan &amp; Pengingat</h2>
        <div className="row">
          <div>
            <label>Panjang siklus (hari)</label>
            <input type="number" min="21" max="45" value={state.cycleLength} onChange={(e) => setState({ ...state, cycleLength: parseInt(e.target.value) || 28 })} />
          </div>
          <div>
            <label>Lama haid (hari)</label>
            <input type="number" min="3" max="10" value={state.periodLength} onChange={(e) => setState({ ...state, periodLength: parseInt(e.target.value) || 5 })} />
          </div>
        </div>
        <button className="btn" onClick={requestNotif}>
          {notif === 'granted' ? '🔔 Pengingat H-3 & H-1 Aktif ✓' : '🔔 Aktifkan Pengingat H-3 & H-1'}
        </button>
        <p className="sub" style={{ marginTop: 8 }}>Pengingat muncul saat aplikasi dibuka, 3 hari dan 1 hari sebelum haid diperkirakan datang.</p>
        <button className="btn ghost" onClick={exportTxt}>⬇️ Unduh Rekap (.txt)</button>
      </section>

      {/* Riwayat */}
      <section className="card anim-in">
        <h2>📖 Riwayat Haid</h2>
        {sorted.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 14 }}>Belum ada catatan. Yuk catat haid pertamamu di atas.</p>
        ) : sorted.map((r) => (
          <div className="hist" key={r.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>🩸 {fmtDateTime(parseLocal(r.start))}</b>
              <button className="del" onClick={() => deleteRecord(r.id)}>Hapus</button>
            </div>
            <div className="meta">Suci: {r.end ? fmtDateTime(parseLocal(r.end)) : 'belum diisi'} • Deras: {r.flow}</div>
            {r.symptoms.length > 0 && (
              <div className="tags">{r.symptoms.map((s) => <span key={s} className="tag">{s}</span>)}</div>
            )}
            {state.debts[r.id] && (
              <div className="tags">
                {PRAYERS.map((p) => {
                  const d = state.debts[r.id][p.name];
                  return d && d.total > 0 ? <span key={p.name} className="tag red">{p.name} {d.paid}/{d.total}</span> : null;
                })}
              </div>
            )}
          </div>
        ))}
      </section>

      <p className="footer">Deteksi Haid • Data hanya tersimpan di perangkat kamu (localStorage) • Perkiraan waktu sholat WIB, cek jadwal setempat • Bukan pengganti nasihat medis</p>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
