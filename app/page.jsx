'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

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
const MOOD_CHIPS = [
  { label: 'Payudara sensitif', icon: '💗' },
  { label: 'Kelelahan', icon: '🔋' },
  { label: 'Jerawat', icon: '🟤' },
  { label: 'Suasana hati berubah-ubah', icon: '😢' },
];
const INTIMACY = [
  'Tidak melakukan hubungan intim',
  'Hubungan intim dengan alat',
  'Hubungan intim tanpa alat kontrasepsi',
  'Seks oral',
  'Seks anal',
  'Masturbasi',
  'Sentuhan sensual',
];
const DAY_LETTERS = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/* ---------- Chatbot Tanya Haid (100% client-side, tanpa server) ---------- */
const CHAT_LS_KEY = 'deteksi-haid-chat-v1';
const CHAT_WELCOME = 'Halo! Aku asisten Deteksi Haid 💗 Tanya apa saja seputar haid berikutnya, ovulasi, masa subur, gejala, sampai hutang sholat — atau pilih pertanyaan cepat di bawah ya.';
const QUICK_QUESTIONS = [
  'Kapan haid berikutnya?',
  'Kapan ovulasi?',
  'Masa suburku kapan?',
  'Bagaimana cara catat haid?',
  'Apa itu hutang sholat?',
  'Haidku telat, kenapa?',
  'Kenapa punggungku sakit?',
];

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
  intimacy: [],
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
  const [tab, setTab] = useState('home');
  const [calView, setCalView] = useState('month');
  const [calMonth, setCalMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [showToday, setShowToday] = useState(false);
  const [search, setSearch] = useState('');
  const [editIntimacy, setEditIntimacy] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editDays, setEditDays] = useState([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoaded, setChatLoaded] = useState(false);
  const chatEndRef = useRef(null);
  const logRef = useRef(null);
  const todayRef = useRef(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setState({ ...defaultState, ...JSON.parse(raw) });
    } catch (e) {}
    try {
      const craw = localStorage.getItem(CHAT_LS_KEY);
      if (craw) {
        const parsed = JSON.parse(craw);
        setChatMsgs(Array.isArray(parsed) && parsed.length > 0 ? parsed.slice(-30) : [{ role: 'bot', text: CHAT_WELCOME }]);
      } else {
        setChatMsgs([{ role: 'bot', text: CHAT_WELCOME }]);
      }
    } catch (e) {
      setChatMsgs([{ role: 'bot', text: CHAT_WELCOME }]);
    }
    setChatLoaded(true);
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

  // Simpan riwayat chat (maks 30 pesan terakhir)
  useEffect(() => {
    if (chatLoaded) {
      try { localStorage.setItem(CHAT_LS_KEY, JSON.stringify(chatMsgs.slice(-30))); } catch (e) {}
    }
  }, [chatMsgs, chatLoaded]);

  // Scroll chat ke pesan terbaru
  useEffect(() => {
    if (chatOpen) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMsgs, chatOpen]);

  // Tutup popup Informasi dengan tombol Escape
  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setInfoOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen]);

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
  const cycleDay = lastStart ? dayDiff(lastStart, today) + 1 : null;

  const phase = useMemo(() => {
    if (!lastStart) return { label: 'Belum ada data', desc: 'Catat haid pertamamu di bawah supaya prediksi bisa jalan.' };
    const sinceStart = dayDiff(lastStart, today);
    if (sinceStart >= 0 && sinceStart < state.periodLength) {
      return { label: 'Sedang Haid', desc: `Hari ke-${sinceStart + 1} dari perkiraan ${state.periodLength} hari haid.` };
    }
    if (fertileStart && fertileEnd && today >= fertileStart && today <= fertileEnd) {
      return { label: 'Masa Subur', desc: 'Jendela subur sedang berlangsung — ovulasi diperkirakan ' + fmtDate(ovulation) + '.' };
    }
    if (ovulation && dayDiff(today, ovulation) === 0) {
      return { label: 'Hari Ovulasi', desc: 'Hari ini diperkirakan ovulasi.' };
    }
    if (daysToNext !== null && daysToNext > 0) {
      return { label: 'Fase Normal', desc: `Haid berikutnya diperkirakan ${fmtDate(nextPeriod)}.` };
    }
    return { label: 'Fase Normal', desc: 'Perkiraan haid berikutnya sudah lewat — catat haid terbaru.' };
  }, [lastStart, today, state.periodLength, fertileStart, fertileEnd, ovulation, daysToNext, nextPeriod]);

  const isFertileToday = fertileStart && fertileEnd && today >= fertileStart && today <= fertileEnd;
  const isPeriodToday = lastStart && dayDiff(lastStart, today) >= 0 && dayDiff(lastStart, today) < state.periodLength;
  const pregnancyChance = !lastStart ? 'Belum diketahui'
    : isPeriodToday ? 'Rendah'
    : isFertileToday ? 'Tinggi'
    : (fertileStart && dayDiff(today, fertileStart) >= -2 && dayDiff(today, fertileStart) < 0 ? 'Sedang' : 'Rendah');

  // Klasifikasi tanggal untuk kalender & strip minggu (gaya Flo)
  const classify = (date) => {
    const inRecord = state.records.some((r) => {
      const s = parseLocal(r.start);
      if (!s) return false;
      const e = r.end ? parseLocal(r.end) : addDays(s, state.periodLength);
      const ds = new Date(s.getFullYear(), s.getMonth(), s.getDate());
      const de = new Date(e.getFullYear(), e.getMonth(), e.getDate());
      return date >= ds && date < de;
    });
    if (inRecord) return 'period';
    if (nextPeriod && dayDiff(nextPeriod, date) >= 0 && dayDiff(nextPeriod, date) < state.periodLength) return 'period-pred';
    if (ovulation && dstr(date) === dstr(ovulation)) return 'ovul';
    if (fertileStart && fertileEnd && date >= fertileStart && date <= fertileEnd) return 'fertile';
    return '';
  };

  // Strip minggu (Senin–Minggu) yang berisi hari ini
  const weekDays = useMemo(() => {
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [today]);

  const monthCells = (monthDate) => {
    const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const startOffset = (first.getDay() + 6) % 7; // Senin = 0
    const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(monthDate.getFullYear(), monthDate.getMonth(), d);
      cells.push({ day: d, ds: dstr(date), cls: classify(date), isToday: dstr(date) === dstr(today), hasNote: state.records.some((r) => r.start && dstr(parseLocal(r.start)) === dstr(date)) });
    }
    return cells;
  };

  // Semua hari haid yang tercatat (semua bulan), untuk mode edit kalender.
  const recordedDays = useMemo(() => {
    const set = new Set();
    state.records.forEach((r) => {
      const s = parseLocal(r.start);
      if (!s) return;
      const e = r.end ? parseLocal(r.end) : addDays(s, state.periodLength);
      let cur = new Date(s.getFullYear(), s.getMonth(), s.getDate());
      const last = new Date(e.getFullYear(), e.getMonth(), e.getDate());
      while (cur < last) {
        set.add(dstr(cur));
        cur.setDate(cur.getDate() + 1);
      }
    });
    return set;
  }, [state.records, state.periodLength]);

  const editSet = useMemo(() => new Set(editDays), [editDays]);

  const enterEditMode = () => {
    setEditDays([...recordedDays]);
    setEditMode(true);
  };
  const cancelEdit = () => {
    setEditMode(false);
    setEditDays([]);
  };
  const toggleEditDay = (ds) => {
    setEditDays((prev) => (prev.includes(ds) ? prev.filter((x) => x !== ds) : [...prev, ds]));
  };
  // Simpan hasil edit kalender: kelompokkan hari yang dicentang jadi
  // rentang haid berurutan, simpan sebagai catatan (jam 00:00) + hitung
  // ulang hutang sholat. Catatan lama yang tidak disentuh edit dipertahankan.
  const saveEdit = () => {
    const days = [...editDays].sort();
    const runs = [];
    days.forEach((ds) => {
      const lastRun = runs[runs.length - 1];
      if (lastRun && dayDiff(parseLocal(lastRun[lastRun.length - 1] + 'T00:00'), parseLocal(ds + 'T00:00')) === 1) {
        lastRun.push(ds);
      } else {
        runs.push([ds]);
      }
    });
    const oldByStart = {};
    state.records.forEach((r) => {
      const s = parseLocal(r.start);
      if (s) oldByStart[dstr(s)] = r;
    });
    const newRecords = [];
    const newDebts = {};
    runs.forEach((run) => {
      const startStr = `${run[0]}T00:00`;
      const endStr = `${dstr(addDays(parseLocal(run[run.length - 1] + 'T00:00'), 1))}T00:00`;
      const old = oldByStart[run[0]];
      const id = old ? old.id : `edit-${run[0]}-${Date.now().toString(36)}`;
      const missed = calcMissed(parseLocal(startStr), parseLocal(endStr));
      const entry = {};
      PRAYERS.forEach((p) => {
        const oldPaid = old && state.debts[old.id] ? state.debts[old.id][p.name]?.paid || 0 : 0;
        entry[p.name] = { total: missed[p.name], paid: Math.min(oldPaid, missed[p.name]) };
      });
      newRecords.push({ id, start: startStr, end: endStr, flow: old ? old.flow : 'Sedang', symptoms: old ? old.symptoms : [] });
      newDebts[id] = entry;
    });
    setState({ ...state, records: newRecords, debts: newDebts });
    setEditMode(false);
    setEditDays([]);
    showToast('Tanggal haid disimpan ✓');
  };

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
  const toggleIntimacy = (s) => {
    const cur = state.intimacy || [];
    setState({ ...state, intimacy: cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s] });
  };
  const scrollToLog = () => {
    setTab('home');
    setTimeout(() => logRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const openTodayPanel = (focusIntimacy) => {
    setTab('home');
    setShowToday(true);
    setTimeout(() => todayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    if (focusIntimacy) setEditIntimacy(true);
  };

  /* ---------- Chatbot: jawab dari aturan kata kunci + data siklus user ---------- */
  const getBotReply = (raw) => {
    // Normalisasi: huruf kecil + huruf yang diulang 3x atau lebih jadi 1
    // ("bangettt" -> "banget", "sakittt" -> "sakit") supaya ketikan
    // santai tetap cocok dengan kata kunci. Huruf ganda 2x dibiarkan
    // ("Allah", "assalamu" tetap utuh).
    const q = raw.toLowerCase().replace(/(.)\1{2,}/g, '$1');
    const has = (...words) => words.some((w) => q.includes(w));
    // hasAll: semua kata harus ada, tapi boleh terpisah
    // ("darahnya keluarnya lebih banyak" -> "darah" + "banyak")
    const hasAll = (...words) => words.every((w) => q.includes(w));
    const isGreeting = /^(hai|hi|halo|hallo|hello)\b/.test(q) || q.includes('assalamu') || q.includes('selamat pagi') || q.includes('selamat siang') || q.includes('selamat sore') || q.includes('selamat malam');

    if (isGreeting) {
      return 'Halo! Senang bisa bantu 💗 Aku bisa jawab seputar haid berikutnya, ovulasi, masa subur, gejala, sampai hutang sholat dan puasa qada. Silakan tanya, atau pilih pertanyaan cepat di bawah ya.';
    }
    if (has('terima kasih', 'makasih', 'thanks', 'thank you')) {
      return 'Sama-sama! 💗 Semoga sehat selalu ya. Kalau ada yang mau ditanyakan lagi, aku di sini.';
    }
    if (has('siapa kamu', 'kamu siapa', 'kamu bot', 'kamu robot')) {
      return 'Aku chatbot Deteksi Haid — asisten otomatis di dalam aplikasi ini. Aku menjawab dari data siklus yang kamu catat di HP ini, jadi semua jawaban bersifat perkiraan dan tersimpan lokal, tanpa internet. Untuk hal medis serius, tetap konsultasi ke dokter atau bidan ya.';
    }
    // Ovulasi & masa subur — dicek dulu sebelum "haid" umum
    if (has('ovulasi', 'masa subur', 'subur')) {
      if (!ovulation) return 'Aku belum bisa memprediksi ovulasi karena belum ada data haid. Catat haid pertamamu dulu di beranda (tanggal & jam mulai haid), nanti aku hitungkan tanggal ovulasi dan masa suburnya.';
      return `Ovulasi diperkirakan ${fmtDate(ovulation)}. Masa suburmu ${fmtDate(fertileStart)} s/d ${fmtDate(fertileEnd)} — peluang hamil paling tinggi di rentang itu. Ingat ya, ini hanya perkiraan berdasarkan siklus ${state.cycleLength} hari, bukan alat kontrasepsi atau diagnosis.`;
    }
    // Haid berikutnya
    if (has('kapan haid', 'haid berikutnya', 'haid kapan', 'datang bulan', 'mens kapan', 'menstruasi kapan') || hasAll('haid', 'kapan') || hasAll('mens', 'kapan') || hasAll('haid', 'datang') || hasAll('mens', 'datang')) {
      if (!nextPeriod) return 'Aku belum bisa memprediksi karena belum ada data haid. Catat haid pertamamu dulu di beranda (tanggal & jam mulai haid), nanti aku hitungkan.';
      if (daysToNext === 0) return `Haid diperkirakan hari ini (${fmtDate(nextPeriod)}). Siap-siap ya! 💗`;
      if (daysToNext > 0) return `Haid berikutnya diperkirakan ${fmtDate(nextPeriod)} — ${daysToNext} hari lagi. Prediksi ini dihitung dari haid terakhirmu dengan panjang siklus ${state.cycleLength} hari.`;
      return `Perkiraan haid terakhirmu (${fmtDate(nextPeriod)}) sudah lewat. Kalau sudah haid, catat tanggal barunya di beranda supaya prediksi berikutnya akurat ya.`;
    }
    // Telat / tidak teratur
    if (has('telat', 'terlambat', 'tidak teratur', 'nggak teratur', 'gak teratur', 'tidak datang')) {
      return 'Haid telat bisa disebabkan banyak hal — stres, kelelahan, perubahan berat badan, atau perubahan hormon. Coba catat 2–3 siklus dulu di aplikasi ini supaya polanya kelihatan. Kalau telat lebih dari 2 minggu, siklus sangat tidak teratur, atau disertai nyeri hebat / pendarahan tidak biasa, sebaiknya konsultasi ke dokter atau bidan ya. Aku tidak bisa mendiagnosis penyakit.';
    }
    // Panjang siklus
    if (has('siklus')) {
      return `Panjang siklusmu saat ini ${state.cycleLength} hari dan lama haid ${state.periodLength} hari. Kalau mau diubah, buka tab Pengaturan di bawah, lalu isi angka yang sesuai. Siklus normal umumnya 21–35 hari.`;
    }
    // Gejala — sakit punggung/pinggang (paling sering ditanyakan)
    if (has('punggung', 'pinggang', 'punggung bawah', 'sakit pinggang', 'pegal punggung')) {
      return 'Sakit punggung bawah saat haid itu umum — rahim berkontraksi untuk meluruhkan dindingnya dan melepaskan prostaglandin, dan nyerinya bisa menjalar ke punggung bawah dan pinggang. Coba kompres hangat di punggung bawah atau perut, istirahat dengan posisi nyaman (misalnya berbaring miring dengan bantal di antara lutut), peregangan ringan, dan obat pereda nyeri bila perlu.\n\nTapi kalau sakitnya lebih parah dari biasanya, tidak membaik setelah istirahat atau obat, atau disertai demam, pendarahan sangat banyak, atau sampai pingsan — sebaiknya segera periksa ke dokter atau bidan ya. Catat juga "Nyeri punggung" di panel Hari Ini supaya polanya tercatat.';
    }
    // Gejala pencernaan
    if (has('mual', 'muntah', 'kembung', 'begah', 'diare', 'mencret', 'sembelit', 'susah bab', 'perut kembung')) {
      return 'Mual, perut kembung, atau BAB tidak lancar menjelang/saat haid itu umum karena perubahan hormon (prostaglandin juga memengaruhi usus). Coba makan sedikit tapi sering, hindari makanan terlalu pedas/berlemak, minum air hangat, dan gerak ringan. Kalau muntah terus, diare hebat sampai dehidrasi, atau sakit perutnya tidak tertahankan, segera periksa ke dokter ya.';
    }
    // Susah tidur
    if (has('susah tidur', 'tidak bisa tidur', 'nggak bisa tidur', 'gak bisa tidur', 'insomnia', 'sulit tidur', 'tidak nyenyak', 'tidur')) {
      return 'Susah tidur menjelang haid bisa karena nyeri, perubahan suhu tubuh, atau hormon. Coba kurangi kafein di sore hari, jauhkan HP sebelum tidur, dan buat kamar senyaman mungkin. Kalau nyerinya yang bikin tidak bisa tidur, kompres hangat dan istirahat cukup bisa membantu.';
    }
    // Nafsu makan
    if (has('nafsu makan', 'lapar terus', 'lapar', 'ngemil', 'pengen makan', 'ingin makan')) {
      return 'Nafsu makan naik menjelang haid itu wajar karena perubahan hormon. Tidak apa-apa ngemil, tapi coba pilih yang mengenyangkan seperti buah, kacang, atau yoghurt, dan tetap minum air yang cukup — kadang haus terasa seperti lapar. Kalau berat badan berubah drastis atau siklus jadi tidak teratur, konsultasikan ke dokter ya.';
    }
    // Keputihan
    if (has('keputihan', 'lendir', 'cairan')) {
      return 'Keputihan bening atau putih susu, tidak berbau menyengat dan tidak gatal, itu normal — jumlahnya bisa bertambah menjelang ovulasi. Jaga kebersihan area kewanitaan dan pakai celana dalam katun. Kalau keputihannya berbau tidak sedap, berwarna kehijauan/kekuningan, atau disertai gatal dan perih, sebaiknya periksa ke dokter ya.';
    }
    // Darah haid: banyak/sedikit, lama/pendek, flek (cocokkan kombinasi kata,
    // bukan frasa utuh — "darahnya keluarnya lebih banyak" tetap kena)
    if (has('darah banyak', 'banyak banget', 'darah sedikit', 'darah dikit', 'haid lama', 'haid sebentar', 'haid pendek', 'flek', 'bercak', 'pendarahan') || hasAll('darah', 'banyak') || hasAll('darah', 'deras') || hasAll('keluar', 'banyak') || hasAll('darah', 'sedikit') || hasAll('darah', 'dikit') || hasAll('darah', 'lama')) {
      return 'Volume dan lama haid bisa berbeda tiap orang dan tiap siklus. Haid normal umumnya 2–7 hari. Kalau darahnya sangat banyak sampai harus sering ganti pembalut, ada gumpalan besar, haid lebih dari 7 hari, atau flek muncul di luar jadwal terus-menerus, sebaiknya konsultasikan ke dokter atau bidan ya. Catat tanggal dan lama haidmu di aplikasi ini supaya polanya kelihatan.';
    }
    // Nyeri/kram umum (kata kunci diperluas: "sakit" saja pun dikenali)
    if (has('kram', 'nyeri', 'sakit perut', 'sakit kepala', 'pusing', 'sakit', 'pegal', 'pegal-pegal', 'linu', 'ngilu')) {
      return 'Untuk kram atau nyeri haid, coba kompres hangat di perut bawah, minum air hangat, istirahat cukup, dan olahraga ringan seperti jalan kaki. Kalau nyerinya sangat hebat sampai mengganggu aktivitas, lebih sakit dari biasanya, atau tidak membaik setelah istirahat dan obat, konsultasikan ke dokter ya. Jangan lupa catat gejalanya di panel Hari Ini supaya polanya tercatat.';
    }
    // Nyeri makin parah — tangkapan pengaman bila tidak ada gejala spesifik yang cocok
    if (has('lebih sakit', 'makin sakit', 'semakin sakit', 'sangat sakit', 'tidak tertahankan', 'tidak tahan', 'makin parah', 'parah')) {
      return 'Kalau nyerinya terasa lebih parah dari biasanya, tidak membaik setelah istirahat dan obat pereda nyeri, atau sampai mengganggu aktivitas sehari-hari, sebaiknya segera periksa ke dokter atau bidan — terutama bila disertai demam, pendarahan sangat banyak, atau pingsan. Sementara itu, kompres hangat, istirahat, dan minum air hangat bisa membantu meredakan.';
    }
    if (has('jerawat')) {
      return 'Jerawat menjelang haid umum terjadi karena perubahan hormon. Jaga kebersihan wajah, jangan dipencet, dan cukup tidur. Kalau jerawatnya parah atau tidak membaik, bisa konsultasi ke dokter kulit. Kamu bisa mencatat "Jerawat" di panel Hari Ini.';
    }
    if (has('lelah', 'capek', 'cape', 'lemas', 'lemes')) {
      return 'Rasa lelah saat haid itu wajar — tubuh kehilangan darah dan zat besi. Coba perbanyak makanan bergizi (sayur hijau, daging, kacang-kacangan), minum cukup air, dan tidur yang cukup. Kalau lemasnya berat atau sering pusing, konsultasikan ke dokter ya.';
    }
    if (has('mood', 'emosi', 'marah', 'sedih', 'sensitif', 'baper')) {
      return 'Perubahan mood menjelang haid itu umum karena fluktuasi hormon. Coba istirahat cukup, gerak ringan, dan cerita ke orang terdekat. Kamu bisa mencatat "Suasana hati berubah-ubah" di panel Hari Ini supaya polanya kelihatan tiap siklus.';
    }
    if (has('payudara')) {
      return 'Payudara sensitif atau nyeri menjelang haid umum terjadi karena perubahan hormon, biasanya membaik setelah haid selesai. Pakai bra yang nyaman dan kompres hangat bisa membantu. Kalau ada benjolan atau nyeri yang tidak hilang setelah haid, sebaiknya periksa ke dokter ya.';
    }
    if (has('gejala')) {
      return 'Gejala yang bisa kamu catat di aplikasi ini: kram perut, sakit kepala, mood berubah, lelah, mual, nyeri punggung, jerawat, nafsu makan naik, payudara sensitif, dan suasana hati berubah-ubah. Buka panel Hari Ini dari tombol "Gejala" di beranda, lalu pilih yang dirasakan — gejalanya ikut tersimpan saat kamu menyimpan catatan haid.';
    }
    // Hutang sholat — catat fiqih: tidak wajib diqadha
    if (has('hutang sholat', 'qadha sholat', 'qadha salat', 'hutang salat', 'sholat', 'salat', 'shalat')) {
      return 'Di aplikasi ini hutang sholat dihitung otomatis dari jam mulai haid sampai jam suci, memakai perkiraan waktu sholat WIB. Cek di tab "Hutang Sholat", lalu tekan "Qadha 1×" tiap kali sudah membayar satu sholat.\n\nCatatan fiqih: sholat yang ditinggalkan saat haid tidak wajib diqadha menurut mayoritas ulama — yang wajib diqadha adalah puasa Ramadhan. Penghitung sholat di aplikasi ini adalah catatan pribadi, bukan kewajiban.';
    }
    // Puasa qada
    if (has('puasa')) {
      return `Puasa Ramadhan yang terlewat saat haid wajib diqadha. Di tab "Hutang Sholat", bagian Puasa Qada, isi "Hari puasa terlewat" dan "Sudah dibayar" — sekarang tercatat ${Math.min(state.puasaPaid, state.puasaTotal)}/${state.puasaTotal} hari sudah diqadha.`;
    }
    // Peluang hamil
    if (has('hamil', 'peluang hamil', 'kesuburan')) {
      return `Peluang hamil hari ini: ${pregnancyChance.toLowerCase()}. ${phase.desc} Perkiraan ini dihitung dari siklusmu dan bukan alat kontrasepsi maupun diagnosis — kalau ada rencana kehamilan atau kekhawatiran, konsultasikan ke dokter atau bidan ya.`;
    }
    // Cara pakai aplikasi
    if (has('cara catat', 'catat haid', 'cara pakai', 'cara menggunakan', 'cara memakai', 'cara mencatat')) {
      return 'Cara mencatat haid: di beranda, isi "Tanggal & jam mulai haid" lalu tekan "Simpan Catatan & Hitung Hutang Sholat". Kalau sudah suci, isi juga "Tanggal & jam suci" supaya hutang sholat terhitung. Jam mulai haid itu penting untuk menghitung sholat yang terlewat.';
    }
    if (has('edit kalender', 'ubah tanggal', 'edit tanggal')) {
      return 'Untuk mengedit tanggal haid: buka tab Kalender, tekan "Edit tanggal periode haid" (atau ketuk tanggal mana pun). Ketuk lingkaran di bawah tanggal untuk menandai/menghapus hari haid, lalu tekan Simpan. Prediksi dan hutang sholat akan dihitung ulang otomatis.';
    }
    if (has('export', 'unduh', 'download', 'rekap')) {
      return 'Untuk mengunduh rekap: buka tab Pengaturan, tekan "Unduh Rekap (.txt)". Rekap berisi riwayat haid, prediksi, hutang sholat, dan puasa qada — tersimpan sebagai file teks di HP kamu.';
    }
    if (has('pengingat', 'notifikasi', 'reminder')) {
      return 'Pengingat H-3 & H-1 bisa diaktifkan di tab Pengaturan — tekan "Aktifkan Pengingat H-3 & H-1" dan izinkan notifikasi. Pengingat muncul saat aplikasi dibuka, 3 hari dan 1 hari sebelum haid diperkirakan datang.';
    }
    // Tangkapan umum: keluhan tidak enak badan tanpa kata kunci spesifik
    if (has('enak badan', 'tidak nyaman', 'nggak nyaman', 'gak nyaman', 'tidak enak', 'nggak enak', 'perih', 'tidak seperti biasa', 'nggak seperti biasa', 'tidak kaya biasa', 'nggak kaya biasa', 'beda dari biasa', 'beda dari biasanya', 'nggak kayak biasa', 'tidak kayak biasa')) {
      return 'Kalau badan terasa tidak enak atau berbeda dari biasanya saat haid, coba istirahat cukup, minum air hangat, dan kompres hangat di bagian yang terasa tidak nyaman. Kalau kamu ceritakan bagian mana yang sakit atau tidak nyaman — misalnya perut, punggung, kepala, atau payudara — aku bisa bantu lebih spesifik.\n\nKalau keluhannya makin parah, tidak membaik setelah istirahat, atau disertai demam dan pendarahan hebat, sebaiknya segera periksa ke dokter atau bidan ya.';
    }
    return 'Maaf, aku belum paham pertanyaan itu. Coba tanya dengan kata lain, atau pilih salah satu pertanyaan cepat di bawah ini ya. Aku bisa bantu seputar haid berikutnya, ovulasi, masa subur, gejala, hutang sholat, dan cara pakai aplikasi.';
  };

  const sendChat = (text) => {
    const msg = (text ?? chatInput).trim();
    if (!msg) return;
    setChatMsgs((prev) => [...prev, { role: 'user', text: msg }].slice(-30));
    setChatInput('');
    const reply = getBotReply(msg);
    setTimeout(() => {
      setChatMsgs((prev) => [...prev, { role: 'bot', text: reply }].slice(-30));
    }, 450);
  };

  const clearChat = () => {
    setChatMsgs([{ role: 'bot', text: CHAT_WELCOME }]);
  };

  const filteredSymptoms = SYMPTOMS.filter((s) => s.toLowerCase().includes(search.toLowerCase()));
  const filteredMood = MOOD_CHIPS.filter((m) => m.label.toLowerCase().includes(search.toLowerCase()));
  const moodToday = last && last.symptoms.length > 0 ? last.symptoms.join(', ') : 'Neutral';
  const nextMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1);

  return (
    <div className="wrap">
      <div className="cute-decor" aria-hidden="true">
        <span>💗</span><span>🌸</span><span>💜</span><span>🌷</span><span>💕</span><span>✨</span>
      </div>
      {/* Transisi halus saat pindah tab (fade) — key={tab} me-remount konten tiap ganti tab */}
      <div key={tab} className="tab-fade">
      {tab === 'home' && (
        <>
          {/* Header Flo */}
          <header className="flo-head anim-in" style={{ animationDelay: '0ms' }}>
            <span className="avatar">🐱</span>
            <span className="flo-date">{today.toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })}</span>
            <div className="head-actions">
              <button className="icon-btn" aria-label="Buka kalender" onClick={() => setTab('calendar')}>🗓️</button>
              <button className="icon-btn" aria-label="Informasi aplikasi" aria-expanded={infoOpen} onClick={() => setInfoOpen((v) => !v)}>⋮</button>
            </div>
          </header>

          {/* Popup Informasi */}
          {infoOpen && (
            <>
              <div className="info-overlay" onClick={() => setInfoOpen(false)} aria-hidden="true" />
              <div className="info-menu" role="dialog" aria-label="Informasi aplikasi">
                <button className="info-close" type="button" aria-label="Tutup informasi" onClick={() => setInfoOpen(false)}>✕</button>
                <h3>💗 Informasi</h3>
                <p className="info-app"><b>Deteksi Haid</b></p>
                <p className="info-desc">Prediksi siklus haid, ovulasi, dan masa subur — lengkap dengan penghitung hutang sholat, puasa qada, dan chatbot Tanya Haid.</p>
                <div className="info-row"><span>Versi</span><b>1.0</b></div>
                <div className="info-row"><span>Dibuat oleh</span><b>Nggu You (Bagus Alfiansyah)</b></div>
              </div>
            </>
          )}

          {/* Strip minggu */}
          <div className="week-strip anim-in" style={{ animationDelay: '80ms' }}>
            {weekDays.map((d, i) => {
              const isToday = dstr(d) === dstr(today);
              const cls = classify(d);
              return (
                <div key={i}>
                  <div className={`week-day ${isToday ? 'today-lbl' : ''}`}>{isToday ? 'HARI INI' : DAY_LETTERS[i]}</div>
                  <div className={`week-num ${isToday ? 'today' : ''} ${cls === 'period' ? 'period' : ''} ${cls === 'fertile' || cls === 'ovul' ? 'fertile' : ''}`}>{d.getDate()}</div>
                </div>
              );
            })}
          </div>

          {daysToNext !== null && daysToNext <= 3 && daysToNext >= 0 && (
            <div className="banner anim-pop">
              🔔 <b>Pengingat:</b> Haid diperkirakan <b>{daysToNext === 0 ? 'hari ini' : `${daysToNext} hari lagi`}</b> ({fmtDate(nextPeriod)}). Siap-siap ya!
            </div>
          )}

          {/* Hero tengah */}
          <section className="flo-hero" style={{ animationDelay: '160ms' }}>
            {lastStart ? (
              <>
                {isPeriodToday ? (
                  <>
                    <div className="big-label">Sedang haid</div>
                    <div className="big-num">hari <small>ke-{cycleDay}</small></div>
                  </>
                ) : (
                  <>
                    <div className="big-label">Periode haid dalam</div>
                    <div className="big-num">{daysToNext === null ? '—' : daysToNext} <small>hari</small></div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="big-label">Periode haid dalam</div>
                <div className="big-num">—</div>
                <p className="sub">Belum ada data — catat haid pertamamu di bawah.</p>
              </>
            )}
            <div className="chance">Peluang hamil {pregnancyChance.toLowerCase()} <i className="info-dot">i</i></div>
            <p className="sub" style={{ marginTop: 6 }}>{phase.label}{cycleDay ? ` · Siklus haid hari ke-${cycleDay}` : ''}</p>
          </section>

          {/* 3 tombol aksi */}
          <div className="actions anim-in" style={{ animationDelay: '240ms' }}>
            <button className="action" onClick={scrollToLog}>
              <span className="circle pink">🩸</span><span>Catat haid</span>
            </button>
            <button className="action" onClick={() => openTodayPanel(false)}>
              <span className="circle white">＋</span><span>Gejala</span>
            </button>
            <button className="action" onClick={() => openTodayPanel(true)}>
              <span className="circle white">♡</span><span>Seks</span>
            </button>
          </div>

          {/* Wawasan harian */}
          <h2 className="section-title anim-in" style={{ animationDelay: '320ms' }}>Wawasan harian saya · Hari Ini</h2>
          <div className="insights">
            <button className="insight-card" style={{ animationDelay: '340ms' }} onClick={() => setTab('calendar')}>
              <h3>Today&apos;s chance of pregnancy</h3>
              <div><div className="val">{pregnancyChance}</div><div className="check">✓</div><p>See update</p></div>
            </button>
            <button className="insight-card soft" style={{ animationDelay: '400ms' }} onClick={() => openTodayPanel(false)}>
              <h3>Fase siklus hari ini</h3>
              <div><div className="val" style={{ fontSize: 19 }}>{phase.label}</div><p>{phase.desc}</p></div>
            </button>
            <button className="insight-card illust" style={{ animationDelay: '460ms' }} onClick={() => openTodayPanel(true)}>
              <div className="heart-big">💗</div>
              <h3>Sex drive</h3>
              <p><b>{moodToday}</b></p>
              <p>Dari gejala terakhir yang dicatat.</p>
            </button>
            <button className="insight-card" style={{ animationDelay: '520ms' }} onClick={scrollToLog}>
              <h3>Haid berikutnya</h3>
              <div><div className="val" style={{ fontSize: 19 }}>{fmtDate(nextPeriod)}</div><p>{daysToNext === null ? 'Catat haid dulu ya' : `${daysToNext} hari lagi`}</p></div>
            </button>
            <button className="insight-card" style={{ animationDelay: '580ms' }} onClick={() => setTab('calendar')}>
              <h3><span className="dot dashed-teal" /> Ovulasi</h3>
              <div><div className="val" style={{ fontSize: 19 }}>{fmtDate(ovulation)}</div><p>{ovulation ? `Masa subur: ${fmtDate(fertileStart)} s/d ${fmtDate(fertileEnd)}` : 'Catat haid dulu supaya prediksi ovulasi muncul'}</p></div>
            </button>
          </div>

          {/* Panel Hari Ini / Gejala */}
          {showToday && (
            <section className="card anim-in" ref={todayRef}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ fontSize: 22 }}>Hari Ini</h2>
                  <p className="sub">{cycleDay ? `Siklus haid hari ke-${cycleDay}` : 'Belum ada data siklus'}</p>
                </div>
                <button className="icon-btn" aria-label="Tutup" onClick={() => setShowToday(false)}>✕</button>
              </div>
              <div className="search-wrap">
                <input className="search" placeholder="Cari" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <h3>Bagaimana kondisi Anda sekarang?</h3>
              <div className="mood-grid">
                {filteredMood.map((m) => (
                  <button key={m.label} className={`mood-item ${symptoms.includes(m.label) ? 'on' : ''}`} onClick={() => toggleSymptom(m.label)}>
                    <span className="mood-ico">{m.icon}</span><span>{m.label}</span>
                  </button>
                ))}
              </div>
              <div className="chips" style={{ marginTop: 12 }}>
                {filteredSymptoms.map((s) => (
                  <button key={s} type="button" className={`chip ${symptoms.includes(s) ? 'on' : ''}`} onClick={() => toggleSymptom(s)}>{s}</button>
                ))}
              </div>
              <p className="sub" style={{ marginTop: 10 }}>Gejala yang dipilih ikut tersimpan saat kamu menyimpan catatan haid di bawah.</p>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
                <h2 style={{ fontSize: 19, margin: 0 }}>Kategori</h2>
                <button className="edit-link" onClick={() => setEditIntimacy(!editIntimacy)}>{editIntimacy ? 'Selesai' : 'Edit'}</button>
              </div>
              <h3>Hubungan intim dan gairah seks</h3>
              <div className="chips">
                {INTIMACY.map((it) => (
                  <button key={it} type="button" className={`chip pink-soft ${editIntimacy ? '' : ''} ${(state.intimacy || []).includes(it) ? 'on' : ''}`} onClick={toggleIntimacy}>{it}</button>
                ))}
              </div>
              <p className="sub" style={{ marginTop: 10 }}>Pilihanmu tersimpan otomatis di HP ini dan bisa diubah kapan saja lewat tombol Edit.</p>
            </section>
          )}

          {/* Catat haid */}
          <section className="card anim-in" id="catat" ref={logRef}>
            <h2>🩸 Catat Haid</h2>
            <p className="sub">Isi tanggal <b>dan jam</b> mulai haid — jamnya penting untuk menghitung sholat yang terlewat.</p>
            <label>Tanggal &amp; jam mulai haid *</label>
            <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            <label>Tanggal &amp; jam suci (selesai haid)</label>
            <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
            <label>Derasnya darah</label>
            <div className="chips">
              {FLOWS.map((f) => (
                <button key={f} type="button" className={`chip ${flow === f ? 'on' : ''}`} onClick={() => setFlow(f)}>{f}</button>
              ))}
            </div>
            <label>Gejala yang dirasakan</label>
            <div className="chips">
              {SYMPTOMS.map((s) => (
                <button key={s} type="button" className={`chip ${symptoms.includes(s) ? 'on' : ''}`} onClick={() => toggleSymptom(s)}>{s}</button>
              ))}
            </div>
            <button className="btn pill" onClick={saveRecord}>💾 Simpan Catatan &amp; Hitung Hutang Sholat</button>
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
                      return d && d.total > 0 ? <span key={p.name} className="tag">{p.name} {d.paid}/{d.total}</span> : null;
                    })}
                  </div>
                )}
              </div>
            ))}
          </section>
        </>
      )}

      {tab === 'calendar' && (
        <>
          <div className="cal-head-row anim-in">
            <button className="icon-btn" aria-label="Tutup kalender" onClick={() => { setEditMode(false); setTab('home'); }}>✕</button>
            <div className="cal-toggle">
              <button className={calView === 'month' ? 'on' : ''} onClick={() => { setEditMode(false); setCalView('month'); }}>Bulan</button>
              <button className={calView === 'year' ? 'on' : ''} onClick={() => { setEditMode(false); setCalView('year'); }}>Tahun</button>
            </div>
            <button className="icon-btn" aria-label="Pengaturan" onClick={() => setTab('settings')}>⚙️</button>
          </div>

          {calView === 'month' ? (
            editMode ? (
              <>
                <p className="sub" style={{ textAlign: 'center', marginTop: 12 }}>Ketuk lingkaran di bawah tanggal untuk menandai / menghapus hari haid.</p>
                {[calMonth, nextMonth].map((mDate) => (
                  <div key={dstr(mDate)} className="anim-in">
                    <h2 className="cal-month-title">{MONTH_NAMES[mDate.getMonth()]}{mDate.getFullYear() !== today.getFullYear() ? ` ${mDate.getFullYear()}` : ''}</h2>
                    <div className="edit-cal-head">
                      {DAY_LETTERS.map((d, i) => <div key={i}>{d}</div>)}
                    </div>
                    <div className="edit-cal">
                      {monthCells(mDate).map((c, i) => {
                        if (c === null) return <div key={i} />;
                        const on = editSet.has(c.ds);
                        return (
                          <button key={i} type="button" className={`edit-day ${c.isToday ? 'is-today' : ''}`} onClick={() => toggleEditDay(c.ds)} aria-label={`${c.day} ${MONTH_NAMES[mDate.getMonth()]} ${on ? 'hari haid' : 'bukan haid'}`}>
                            {c.isToday && <span className="edit-today-lbl">HARI INI</span>}
                            <span className={`edit-num ${on ? 'on' : ''}`}>{c.day}</span>
                            <span className={`edit-circle ${on ? 'on' : ''}`}>{on ? '✓' : ''}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                  <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}>‹ Bulan lalu</button>
                  <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}>Bulan depan ›</button>
                </div>
                <div className="edit-actions">
                  <button type="button" onClick={cancelEdit}>Batal</button>
                  <button type="button" onClick={saveEdit}>Simpan</button>
                </div>
              </>
            ) : (
            <>
              {[calMonth, nextMonth].map((mDate) => (
                <div key={dstr(mDate)} className="anim-in">
                  <h2 className="cal-month-title">{MONTH_NAMES[mDate.getMonth()]}{mDate.getFullYear() !== today.getFullYear() ? ` ${mDate.getFullYear()}` : ''}</h2>
                  <div className="flo-cal">
                    {DAY_LETTERS.map((d, i) => <div key={i} className="flo-cal-head">{d}</div>)}
                    {monthCells(mDate).map((c, i) => c === null
                      ? <div key={i} />
                      : (
                        <button key={i} type="button" className={`flo-day ${c.cls} ${c.isToday ? 'today' : ''}`} onClick={enterEditMode} aria-label={`${c.day} ${MONTH_NAMES[mDate.getMonth()]}`}>
                          {c.day}
                          {c.hasNote && !c.isToday ? <span className="dot-below" /> : null}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}>‹ Bulan lalu</button>
                <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}>Bulan depan ›</button>
              </div>
              <div className="legend">
                <span><span className="dot" style={{ background: '#f06292' }} />Haid</span>
                <span><span className="dot dashed" />Prediksi haid</span>
                <span><span className="dot" style={{ background: '#26a69a' }} />Masa subur</span>
                <span><span className="dot dashed-teal" />Ovulasi</span>
              </div>
              <button className="btn pill" onClick={enterEditMode}>Edit tanggal periode haid</button>
              <p className="sub" style={{ textAlign: 'center', marginTop: 10 }}>Haid berikutnya: {fmtDate(nextPeriod)} • Ovulasi: {fmtDate(ovulation)}</p>
            </>
            )
          ) : (
            <>
              <h2 className="cal-month-title">{calMonth.getFullYear()}</h2>
              <div className="year-grid">
                {MONTH_NAMES.map((name, mi) => {
                  const mDate = new Date(calMonth.getFullYear(), mi, 1);
                  return (
                    <div className="mini-month" key={name}>
                      <h4>{name}</h4>
                      <div className="mini-cal">
                        {monthCells(mDate).map((c, i) => c === null
                          ? <span key={i} />
                          : <span key={i} className={c.cls === 'period' ? 'p' : c.cls === 'fertile' ? 'f' : c.cls === 'ovul' ? 'o' : ''}>{c.day}</span>)}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear() - 1, calMonth.getMonth(), 1))}>‹ Tahun lalu</button>
                <button className="btn ghost small" style={{ flex: 1 }} onClick={() => setCalMonth(new Date(calMonth.getFullYear() + 1, calMonth.getMonth(), 1))}>Tahun depan ›</button>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'debt' && (
        <section className="card anim-in">
          <h2>🕌 Hutang Sholat</h2>
          <p className="sub">Dihitung otomatis dari jam mulai haid sampai jam suci, memakai perkiraan waktu sholat WIB (Subuh 04.30, Dzuhur 11.50, Ashar 15.10, Maghrib 17.45, Isya 19.00).</p>
          {debtSummary.tSum === 0 ? (
            <p style={{ color: 'var(--muted)', fontSize: 14 }}>Belum ada hutang tercatat. Catat haid beserta jam sucinya di beranda, nanti hitungannya muncul di sini.</p>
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
      )}

      {tab === 'settings' && (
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
          <p className="footer">Deteksi Haid • Data hanya tersimpan di perangkat kamu (localStorage) • Perkiraan waktu sholat WIB, cek jadwal setempat • Bukan pengganti nasihat medis</p>
        </section>
      )}
      </div>

      {/* Bottom nav */}
      <nav className="bottom-nav">
        <button className={`nav-item ${tab === 'home' ? 'on' : ''}`} onClick={() => setTab('home')}>
          <span className="nav-ico">🗓️</span>Hari Ini
        </button>
        <button className={`nav-item ${tab === 'calendar' ? 'on' : ''}`} onClick={() => setTab('calendar')}>
          <span className="nav-ico">📅</span>Kalender
        </button>
        <button className={`nav-item ${tab === 'debt' ? 'on' : ''}`} onClick={() => setTab('debt')}>
          <span className="nav-ico">🕌</span>Hutang Sholat
          {debtSummary.tSum - debtSummary.pSum > 0 && <span className="nav-dot" />}
        </button>
        <button className={`nav-item ${tab === 'settings' ? 'on' : ''}`} onClick={() => setTab('settings')}>
          <span className="nav-ico">⚙️</span>Pengaturan
        </button>
      </nav>

      {/* Chatbot Tanya Haid */}
      <button className="chat-fab" aria-label={chatOpen ? 'Tutup chatbot' : 'Buka chatbot'} onClick={() => setChatOpen(!chatOpen)}>
        {chatOpen ? '✕' : '💬'}
      </button>
      {chatOpen && (
        <div className="chat-panel">
          <div className="chat-head">
            <div>
              <b>💗 Tanya Haid</b>
              <span>Chatbot otomatis — jawaban instan</span>
            </div>
            <div className="chat-head-btns">
              <button type="button" aria-label="Hapus riwayat chat" onClick={clearChat}>🗑️</button>
              <button type="button" aria-label="Tutup chat" onClick={() => setChatOpen(false)}>✕</button>
            </div>
          </div>
          <div className="chat-body">
            {chatMsgs.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role}`}>{m.text}</div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="chat-chips">
            {QUICK_QUESTIONS.map((qq) => (
              <button key={qq} type="button" onClick={() => sendChat(qq)}>{qq}</button>
            ))}
          </div>
          <div className="chat-input-row">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') sendChat(); }}
              placeholder="Tulis pertanyaanmu…"
              aria-label="Tulis pertanyaan"
            />
            <button type="button" onClick={() => sendChat()} aria-label="Kirim">➤</button>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
