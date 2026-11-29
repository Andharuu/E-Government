import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldCheck,
  Database,
  Lock,
  Cpu,
  UserCheck,
  Ban,
  Sun,
  Moon,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import logoDark from '../assets/logo dark.png';
import logoLight from '../assets/logo light.png';

interface PolicySection {
  id: string;
  title: string;
  badge: string;
  icon: typeof ShieldCheck;
  points: string[];
}

const POLICY_SECTIONS: PolicySection[] = [
  {
    id: 'data-dikumpulkan',
    title: '1. Data yang Dikumpulkan',
    badge: 'Minimal & Sukarela',
    icon: Database,
    points: [
      'Data akun berupa alamat surel (email) yang Anda daftarkan untuk autentikasi dan pengelolaan sesi layanan GovConnect.',
      'Data profil kependudukan, identitas dokumen, serta berkas pendukung yang Anda isi secara sukarela pada halaman Profil untuk keperluan pengisian otomatis (autofill) formulir layanan publik.',
      'Catatan ringkas aktivitas autofill (domain situs, jumlah kolom terisi, dan status pengisian) yang Anda jalankan melalui ekstensi agar Anda dapat memantau dan menghapus riwayat tersebut kapan saja.',
    ],
  },
  {
    id: 'keamanan-penyimpanan',
    title: '2. Keamanan & Penyimpanan Data',
    badge: 'Fernet + HttpOnly + RAM',
    icon: Lock,
    points: [
      'Seluruh data profil pribadi (PII) di server dienkripsi pada tingkat field menggunakan standar kriptografi simetris Fernet dengan derivasi kunci PBKDF2-SHA256 sebelum disimpan ke basis data.',
      'Sesi web GovConnect dilindungi menggunakan cookie HttpOnly agar token sesi tidak dapat dibaca oleh skrip sisi klien.',
      'Ekstensi Chrome GovConnect hanya menyimpan cache profil sementara di memori kerja (RAM) selama sesi browser aktif dan tidak menuliskan data sensitif profil Anda ke penyimpanan lokal permanen.',
    ],
  },
  {
    id: 'privasi-autofill',
    title: '3. Privasi Autofill & Batasan Situs',
    badge: 'ONNX WASM Lokal',
    icon: Cpu,
    points: [
      'Ekstensi secara tegas mengecualikan kolom kata sandi (input bertipe type="password") dari proses pemindaian maupun pengisian otomatis.',
      'Ekstensi secara otomatis menolak atau menonaktifkan pengisian pada situs perbankan, dompet digital, dan gerbang pembayaran sensitif.',
      'Pemrosesan semantik berbasis AI (ONNX WASM) dijalankan 100% secara lokal di dalam peramban Anda untuk mencocokkan label formulir tanpa pernah mengirimkan isi halaman web eksternal ke server pihak ketiga.',
      'Setiap tindakan autofill memerlukan persetujuan atau pemicu eksplisit dari pengguna sebelum nilai diisikan ke formulir.',
    ],
  },
  {
    id: 'kontrol-penghapusan',
    title: '4. Kontrol Pengguna & Penghapusan Data',
    badge: 'Kendali Penuh',
    icon: UserCheck,
    points: [
      'Anda dapat meninjau, mengubah, maupun mengosongkan atribut profil dan dokumen Anda kapan saja melalui halaman Profil di dasbor GovConnect.',
      'Anda dapat menghapus satu per satu maupun seluruh catatan riwayat aktivitas autofill secara langsung dari halaman Riwayat Aktivitas atau menu Pengaturan.',
      'Untuk pengajuan bantuan akses, pertanyaan privasi, atau permohonan penghapusan akun permanen, Anda dapat mengirimkan tiket melalui halaman Pengaduan (/complaints) atau Pusat Bantuan di halaman Masuk.',
    ],
  },
  {
    id: 'tanpa-penjualan-data',
    title: '5. Komitmen Tidak Memperjualbelikan Data',
    badge: 'Zero Third-Party Sale',
    icon: Ban,
    points: [
      'GovConnect tidak pernah menjual, menyewakan, memperdagangkan, atau membagikan data pribadi maupun profil kependudukan Anda kepada pihak ketiga, pialang data, atau jaringan periklanan mana pun.',
      'Data pengguna hanya diproses semata-mata untuk menjalankan fungsi asisten pengisian formulir layanan publik yang diminta oleh pengguna.',
    ],
  },
];

export function PrivacyPolicy() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const isDark = theme === 'dark';

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  return (
    <div
      className={`min-h-screen font-sans transition-colors duration-300 selection:bg-blue-600 selection:text-white ${
        isDark ? 'bg-[#050F1E] text-[#F2F6FB]' : 'bg-[#F8FAFC] text-[#0F172A]'
      }`}
    >
      {/* Top Navbar */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
          isDark
            ? 'bg-[#050F1E]/85 border-white/[0.08]'
            : 'bg-white/85 border-slate-200/80'
        }`}
      >
        <div className="max-w-[1000px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 group">
              <img
                src={isDark ? logoDark : logoLight}
                alt="GovConnect"
                className="w-7 h-7 object-contain transition-transform group-hover:scale-105"
                width={28}
                height={28}
              />
              <span className="font-bold text-base tracking-tight">GovConnect</span>
            </Link>
            <span
              className={`hidden sm:inline-block text-xs px-2 py-0.5 rounded-full font-mono border ${
                isDark
                  ? 'border-white/[0.1] bg-white/[0.04] text-[#9DB0C8]'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              Kebijakan Privasi
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className={`p-2 rounded-xl border transition-colors ${
                isDark
                  ? 'border-white/[0.08] text-[#9DB0C8] hover:text-white hover:bg-white/[0.05]'
                  : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              aria-label="Ganti mode tema"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              to={user ? (user.is_admin ? '/admin' : '/dashboard') : '/login'}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors inline-flex items-center gap-1.5"
            >
              <span>{user ? 'Ke Dasbor' : 'Masuk'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1000px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="mb-8">
          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 text-xs font-medium mb-6 transition-colors ${
              isDark ? 'text-[#9DB0C8] hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div
            className={`rounded-2xl border p-6 sm:p-8 relative overflow-hidden ${
              isDark
                ? 'bg-[#07172D] border-white/[0.08]'
                : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-blue-500/10 border border-blue-500/30 text-blue-400 mb-4">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Transparansi Privasi &amp; Pelindungan Data</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mb-3">
              Kebijakan Privasi GovConnect
            </h1>

            <p
              className={`text-sm sm:text-[15px] leading-relaxed max-w-3xl ${
                isDark ? 'text-[#9DB0C8]' : 'text-slate-600'
              }`}
            >
              Dokumen ini menjelaskan secara faktual bagaimana aplikasi web dan ekstensi peramban
              GovConnect mengumpulkan, mengenkripsi, memproses secara lokal, serta melindungi
              data pribadi Anda saat menggunakan asisten pengisian formulir layanan publik.
            </p>

            <div
              className={`mt-5 pt-4 border-t flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono ${
                isDark ? 'border-white/[0.08] text-slate-400' : 'border-slate-200 text-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                Terakhir diperbarui: November 2026
              </span>
              <span>Berlaku untuk Web App &amp; Ekstensi Chrome Manifest V3</span>
            </div>
          </div>
        </div>

        {/* Policy Cards */}
        <div className="space-y-5">
          {POLICY_SECTIONS.map((section) => {
            const IconComp = section.icon;
            return (
              <section
                key={section.id}
                id={section.id}
                className={`rounded-2xl border p-6 sm:p-7 transition-colors ${
                  isDark
                    ? 'bg-[#07172D]/90 border-white/[0.08]'
                    : 'bg-white border-slate-200 shadow-xs'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                      <IconComp className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <h2 className="text-base sm:text-lg font-bold tracking-tight">
                      {section.title}
                    </h2>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-semibold px-2.5 py-1 rounded-full border ${
                      isDark
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {section.badge}
                  </span>
                </div>

                <ul
                  className={`space-y-2.5 text-sm leading-relaxed list-disc pl-5 ${
                    isDark ? 'text-[#B5C6DC]' : 'text-slate-600'
                  }`}
                >
                  {section.points.map((point, idx) => (
                    <li key={idx}>{point}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Contact & Account Deletion Action Box */}
        <div
          className={`mt-8 rounded-2xl border p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isDark
              ? 'bg-[#091D38] border-blue-500/25'
              : 'bg-blue-50/70 border-blue-200'
          }`}
        >
          <div>
            <h3 className="text-base font-bold mb-1">
              Pertanyaan Privasi atau Permohonan Penghapusan Akun
            </h3>
            <p className={`text-xs sm:text-sm ${isDark ? 'text-[#9DB0C8]' : 'text-slate-600'}`}>
              Ajukan permintaan penghapusan data akun atau laporkan kendala privasi melalui saluran resmi GovConnect.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to={user ? '/complaints' : '/login'}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              {user ? 'Buka Halaman Pengaduan' : 'Pusat Bantuan / Masuk'}
            </Link>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer
        className={`border-t py-8 mt-10 text-xs ${
          isDark
            ? 'bg-[#040C18] border-white/[0.08] text-[#9DB0C8]'
            : 'bg-slate-100 border-slate-200 text-slate-600'
        }`}
      >
        <div className="max-w-[1000px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© 2026 GovConnect Indonesia. Hak cipta dilindungi undang-undang.</span>
          <div className="flex items-center gap-4">
            <Link to="/" className="hover:underline">
              Beranda
            </Link>
            <Link to="/login" className="hover:underline">
              Masuk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default PrivacyPolicy;
