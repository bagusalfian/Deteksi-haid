import './globals.css';

export const metadata = {
  title: 'Deteksi Haid — Prediksi Siklus & Pengingat Qadha',
  description:
    'Catat jam mulai haid, prediksi haid berikutnya dan masa subur, plus pengingat hutang sholat dan puasa qada. Data tersimpan di HP kamu.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport = {
  themeColor: '#f06292',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
