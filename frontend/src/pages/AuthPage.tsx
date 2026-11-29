import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  Sun,
  Moon,
  Eye,
  EyeOff,
  Lock,
  Check,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  SlidersHorizontal,
  KeyRound,
  CheckCheck,
  HelpCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AuthHelpModal } from '../components/auth/AuthHelpModal';
import { AuthTermsModal } from '../components/auth/AuthTermsModal';
import logoDark from '../assets/logo dark.png';
import logoLight from '../assets/logo light.png';

interface AuthPageProps {
  defaultMode?: 'login' | 'register';
}

export function AuthPage({ defaultMode }: AuthPageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { login, register } = useAuth();

  // Mode: 'login' | 'register'
  const isRegisterPath = location.pathname.startsWith('/register');
  const [mode, setMode] = useState<'login' | 'register'>(
    defaultMode ? defaultMode : isRegisterPath ? 'register' : 'login'
  );

  // Sync mode with route if route changes externally
  useEffect(() => {
    if (defaultMode) {
      setMode(defaultMode);
    } else {
      setMode(location.pathname.startsWith('/register') ? 'register' : 'login');
    }
  }, [location.pathname, defaultMode]);

  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);

  // Validation & Error States
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessRedirect, setIsSuccessRedirect] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);

  // Rate Limiting on Login
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  // Modals
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Mini Looping Browser Demo in Left Panel
  const [miniDemoStep, setMiniDemoStep] = useState(0);

  // Load remembered email on mount
  useEffect(() => {
    const savedEmail = localStorage.getItem('govconnect_remember_email');
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
  }, []);

  // Countdown timer for rate limiting lockout
  useEffect(() => {
    if (lockoutTimer <= 0) return;
    const timer = setInterval(() => {
      setLockoutTimer((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutTimer]);

  // Mini Looping Demo Animation in Left Panel
  useEffect(() => {
    const interval = setInterval(() => {
      setMiniDemoStep((prev) => (prev >= 3 ? 0 : prev + 1));
    }, 2200);
    return () => clearInterval(interval);
  }, []);

  // Password Strength Calculation (4 Segments)
  const getPasswordStrength = (pwd: string) => {
    if (!pwd) return { score: 0, label: '', color: '' };
    let score = 0;
    if (pwd.length >= 8) score += 1;
    if (/[A-Z]/.test(pwd)) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd) || pwd.length >= 12) score += 1;

    switch (score) {
      case 1:
        return { score: 1, label: 'Lemah', color: 'bg-rose-500' };
      case 2:
        return { score: 2, label: 'Cukup', color: 'bg-amber-500' };
      case 3:
        return { score: 3, label: 'Kuat', color: 'bg-blue-500' };
      case 4:
        return { score: 4, label: 'Sangat Kuat', color: 'bg-emerald-500' };
      default:
        return { score: 1, label: 'Lemah', color: 'bg-rose-500' };
    }
  };

  const pwdStrength = getPasswordStrength(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  // Key modifier listener for Caps Lock
  const handleKeyModifier = (e: React.KeyboardEvent) => {
    if (e.getModifierState) {
      setCapsLockActive(e.getModifierState('CapsLock'));
    }
  };

  // Switch between Login and Register smoothly without layout shift
  const handleSwitchMode = (targetMode: 'login' | 'register') => {
    setMode(targetMode);
    setGeneralError('');
    setFieldErrors({});
    window.history.replaceState(null, '', targetMode === 'register' ? '/register' : '/login');
  };

  // Handle Login Submit
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError('');
    setFieldErrors({});

    if (lockoutTimer > 0) {
      setGeneralError(`Terlalu banyak percobaan gagal. Silakan tunggu ${lockoutTimer} detik.`);
      return;
    }

    // Client-side validations
    const errors: Record<string, string> = {};
    if (!email.trim()) errors.email = 'Alamat email wajib diisi.';
    if (!password) errors.password = 'Kata sandi wajib diisi.';

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsLoading(true);
    try {
      const loggedIn = await login(email.trim(), password);

      if (rememberMe) {
        localStorage.setItem('govconnect_remember_email', email.trim());
      } else {
        localStorage.removeItem('govconnect_remember_email');
      }

      setIsSuccessRedirect(true);
      setTimeout(() => {
        navigate(loggedIn.is_admin ? '/admin' : '/dashboard');
      }, 400);
    } catch {
      // Incremental rate limiting on failure
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);

      if (nextAttempts >= 4) {
        setLockoutTimer(30);
        setGeneralError('Terlalu banyak percobaan masuk yang salah. Akun ditangguhkan selama 30 detik.');
      } else {
        // Generic safe error message (do not leak which field is wrong)
        setGeneralError('Email atau kata sandi tidak sesuai. Harap periksa kembali kredensial Anda.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Register Submit
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError('');
    setFieldErrors({});

    const errors: Record<string, string> = {};
    if (!email.trim()) {
      errors.email = 'Alamat email wajib diisi.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Format alamat email tidak valid.';
    }

    if (!password) {
      errors.password = 'Kata sandi wajib diisi.';
    } else if (password.length < 8) {
      errors.password = 'Kata sandi harus minimal 8 karakter.';
    }

    if (password !== confirmPassword) {
      errors.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
    }

    if (!agreedTerms) {
      errors.agreedTerms = 'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsLoading(true);
    try {
      const registeredUser = await register(email.trim(), password);
      setIsSuccessRedirect(true);
      setTimeout(() => {
        navigate(registeredUser.is_admin ? '/admin' : '/welcome', { replace: true });
      }, 350);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: { detail?: string } } };
      const status = axiosErr?.response?.status;
      const detail = axiosErr?.response?.data?.detail;
      if (status === 400 || status === 409) {
        setGeneralError(detail || 'Alamat email ini sudah terdaftar atau data tidak valid. Silakan masuk.');
      } else if (detail) {
        setGeneralError(detail);
      } else {
        const errorMessage = err instanceof Error ? err.message : 'Pendaftaran gagal. Silakan coba lagi.';
        setGeneralError(errorMessage);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className={`h-screen min-h-screen lg:max-h-screen w-full font-sans flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden transition-colors duration-200 ${
        theme === 'dark' ? 'bg-[#050F1E] text-[#F2F6FB]' : 'bg-[#F8FAFC] text-[#0F172A]'
      }`}
    >
      {/* ===================================================================
          PANEL KIRI (48%): EDITORIAL, DEMO HIDUP BERULANG & BUKTI NYATA
          (Di bawah 1024px panel ini tersembunyi, diganti header ringkas)
          =================================================================== */}
      <aside
        className={`hidden lg:flex lg:w-[46%] xl:w-[48%] flex-col justify-between h-full border-r relative overflow-hidden select-none shrink-0 ${
          theme === 'dark'
            ? 'bg-[#07172D] border-white/[0.08]'
            : 'bg-slate-100/80 border-slate-200'
        }`}
      >
        {/* Subtle Ambient Mesh & Grid Background */}
        <div
          className="absolute inset-0 pointer-events-none opacity-40 -z-10"
          style={{
            backgroundImage: `radial-gradient(circle at 20% 30%, rgba(37,99,235,0.25) 0%, transparent 60%), radial-gradient(circle at 80% 80%, rgba(14,165,233,0.15) 0%, transparent 60%)`,
          }}
        />

        {/* Top Header: Logo Sejajar Sempurna dengan Header Kanan (h-14) */}
        <header className="h-14 px-6 sm:px-8 xl:px-10 flex items-center shrink-0 border-b border-transparent">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 group focus-visible:outline-2 focus-visible:outline-blue-500 rounded-lg p-0.5"
            title="Kembali ke Beranda"
          >
            <img
              src={theme === 'dark' ? logoDark : logoLight}
              alt="GovConnect Logo"
              className="w-7 h-7 object-contain transition-transform duration-200 group-hover:scale-105"
              width={28}
              height={28}
            />
            <span className="font-bold text-lg tracking-tight leading-none text-ink">
              GovConnect
            </span>
          </Link>
        </header>

        {/* Center Editorial + Demo Hidup (Vertically Centered & Symmetrical Padding) */}
        <div className="flex-1 flex flex-col justify-center px-6 sm:px-8 xl:px-10 py-2 sm:py-3 overflow-y-auto">
          <div className="max-w-[460px] xl:max-w-[480px] mx-auto w-full">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-blue-500/10 border border-blue-500/30 text-blue-400 mb-2 sm:mb-2.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Asisten Ekstensi Kependudukan</span>
            </div>

            <h2 className="text-xl sm:text-2xl xl:text-[26px] font-bold tracking-tight text-ink leading-tight mb-2">
              Satu identitas digital, semua layanan publik.
            </h2>

            <p className="text-xs sm:text-[13px] text-slate-400 dark:text-[#9DB0C8] leading-relaxed mb-3.5 sm:mb-4 font-normal">
              Data kependudukan Anda tersimpan terenkripsi di browser lokal, siap mengisi formulir instansi publik dalam 0,3 detik.
            </p>

            {/* MOCKUP MINI BROWSER DEMO HIDUP BERULANG */}
            <div
              className={`rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 mb-3.5 sm:mb-4 transition-all duration-300 relative ${
                theme === 'dark'
                  ? 'bg-[#091D38]/80 border-blue-500/30 shadow-[0_4px_30px_-6px_rgba(37,99,235,0.25)]'
                  : 'bg-white border-blue-200 shadow-md'
              }`}
            >
              <div className="flex items-center justify-between pb-1.5 sm:pb-2 mb-2 border-b border-white/[0.08] dark:border-white/[0.08] border-slate-200 text-[11px] font-mono text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                </div>
                <span className="truncate max-w-[240px] text-xs">https://layanan.kependudukan.go.id/form</span>
              </div>

              <div className="space-y-1.5 sm:space-y-2 text-xs font-mono">
                <div>
                  <span className="text-[10.5px] sm:text-[11px] text-slate-400 block mb-0.5">NIK (KTP)</span>
                  <div
                    className={`px-2.5 py-1 sm:py-1.5 rounded-lg border text-xs transition-all duration-300 ${
                      miniDemoStep >= 1
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400 font-semibold'
                        : 'bg-white/[0.02] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {miniDemoStep >= 1 ? '3500000000000000' : 'Mendeteksi kolom...'}
                  </div>
                </div>

                <div>
                  <span className="text-[10.5px] sm:text-[11px] text-slate-400 block mb-0.5">Nama Lengkap Sesuai Dokumen</span>
                  <div
                    className={`px-2.5 py-1 sm:py-1.5 rounded-lg border text-xs transition-all duration-300 ${
                      miniDemoStep >= 2
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400 font-semibold'
                        : 'bg-white/[0.02] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {miniDemoStep >= 2 ? 'Budi Contoh (Identitas Terverifikasi)' : 'Mendeteksi kolom...'}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono text-emerald-400">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Autofill Instan
                </span>
                <span className="text-slate-400 dark:text-slate-400">0,3 detik (simulasi)</span>
              </div>
            </div>

            {/* 3 Poin Bukti Ringan */}
            <div className="space-y-1.5 sm:space-y-2">
              <div className="flex items-start gap-3 p-1.5 sm:p-2 rounded-xl transition-colors hover:bg-white/[0.03]">
                <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="font-semibold text-ink text-xs sm:text-[13px] leading-tight">Brankas Data Terenkripsi</p>
                  <p className="text-[11px] text-slate-400 dark:text-[#A7BACF] leading-snug mt-0.5">Disimpan aman di penyimpanan lokal browser Anda.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-1.5 sm:p-2 rounded-xl transition-colors hover:bg-white/[0.03]">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="font-semibold text-ink text-xs sm:text-[13px] leading-tight">Pencocokan Semantik Cerdas</p>
                  <p className="text-[11px] text-slate-400 dark:text-[#A7BACF] leading-snug mt-0.5">Menyesuaikan beragam nama dan format kolom tiap instansi.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-1.5 sm:p-2 rounded-xl transition-colors hover:bg-white/[0.03]">
                <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center shrink-0 mt-0.5">
                  <CheckCheck className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="font-semibold text-ink text-xs sm:text-[13px] leading-tight">Tanpa Pengiriman Otomatis</p>
                  <p className="text-[11px] text-slate-400 dark:text-[#A7BACF] leading-snug mt-0.5">Setiap kolom Anda tinjau sebelum menyetujui pengisian.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Footer: Sejajar Sempurna dengan Footer Kanan (h-12 sm:h-14 & border-t) */}
        <footer className="h-12 sm:h-14 px-6 sm:px-8 xl:px-10 border-t border-white/[0.08] dark:border-white/[0.08] border-slate-200 flex items-center shrink-0 text-xs text-slate-400 dark:text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Akses terenkripsi — data tidak dibagikan tanpa izin</span>
          </div>
        </footer>
      </aside>

      {/* ===================================================================
          PANEL KANAN (52%): FORMULIR MASUK / DAFTAR / OTP VERIFIKASI
          =================================================================== */}
      <div className="flex-1 flex flex-col justify-between min-h-screen lg:min-h-0 lg:h-full overflow-y-auto lg:overflow-hidden">
        {/* Top Header: Merek Mobile & Theme Toggle */}
        <header className="h-14 px-6 sm:px-10 flex items-center justify-between shrink-0 border-b border-transparent lg:border-none">
          <Link to="/" className="inline-flex items-center gap-2 lg:hidden" title="Kembali ke Beranda">
            <img
              src={theme === 'dark' ? logoDark : logoLight}
              alt="GovConnect Logo"
              className="w-6 h-6 object-contain"
              width={24}
              height={24}
            />
            <span className="font-bold text-[15px] text-ink">GovConnect</span>
          </Link>
          <div className="hidden lg:block flex-1" />

          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={toggleTheme}
            className={`p-2 rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${
              theme === 'dark'
                ? 'border-white/[0.08] text-[#9DB0C8] hover:text-white hover:bg-white/[0.05]'
                : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title={theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            aria-label="Ganti mode tema"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-300" strokeWidth={1.5} />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" strokeWidth={1.5} />
            )}
          </button>
        </header>

        {/* Form Container (max-width: 480px, proporsional dan nyaman di desktop widescreen) */}
        <main className="w-full max-w-[460px] xl:max-w-[480px] mx-auto px-5 sm:px-8 py-2 sm:py-3.5 my-auto flex-1 flex flex-col justify-center overflow-y-auto shrink-0 lg:shrink">
            {/* ================= MODE MASUK & DAFTAR ================= */}
            <div>
              {/* Segmented Control di Atas Kartu */}
              <div
                className={`p-1 rounded-xl border mb-3 sm:mb-3.5 grid grid-cols-2 ${
                  theme === 'dark' ? 'bg-[#07162C] border-white/[0.08]' : 'bg-slate-100 border-slate-200'
                }`}
                role="tablist"
                aria-label="Pilih mode autentikasi"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => handleSwitchMode('login')}
                  className={`py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                    mode === 'login'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : theme === 'dark'
                      ? 'text-[#9DB0C8] hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => handleSwitchMode('register')}
                  className={`py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                    mode === 'register'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : theme === 'dark'
                      ? 'text-[#9DB0C8] hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar
                </button>
              </div>

              {/* Headline & Subtitle (Konsisten di Kedua Tab) */}
              <div className="mb-2.5 sm:mb-3">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                  {mode === 'login' ? 'Masuk ke Akun Anda' : 'Buat Akun GovConnect'}
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-400 dark:text-[#A7BACF] mt-0.5 leading-normal">
                  {mode === 'login'
                    ? 'Akses profil kependudukan terpadu dan asisten pengisian otomatis.'
                    : 'Mulai isi dokumen publik tanpa mengetik ulang NIK dan KK.'}
                </p>
              </div>

              {/* General Error Banner */}
              {generalError && (
                <div
                  role="alert"
                  className="mb-3 p-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs sm:text-sm flex items-start gap-2 leading-relaxed"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{generalError}</span>
                </div>
              )}

              {/* ================= FORM MODE MASUK ================= */}
              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-2.5 sm:space-y-3" noValidate>
                  {/* Field: Alamat Email */}
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs sm:text-[13px] font-semibold text-ink mb-1"
                    >
                      Alamat Email
                    </label>
                    <div className="relative">
                      <input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contoh@example.com"
                        autoComplete="username"
                        required
                        className={`w-full h-10 sm:h-10.5 px-3.5 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:shadow-[0_0_12px_rgba(37,99,235,0.25)] ${
                          fieldErrors.email
                            ? 'border-rose-500 bg-rose-500/[0.04]'
                            : theme === 'dark'
                            ? 'bg-[#0B1E38] border-white/[0.1] text-white placeholder:text-slate-400 dark:placeholder:text-slate-400'
                            : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                    {fieldErrors.email && (
                      <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{fieldErrors.email}</span>
                      </p>
                    )}
                  </div>

                  {/* Field: Kata Sandi */}
                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs sm:text-[13px] font-semibold text-ink mb-1"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onKeyDown={handleKeyModifier}
                        onKeyUp={handleKeyModifier}
                        placeholder="••••••••••••"
                        autoComplete="current-password"
                        required
                        className={`w-full h-10 sm:h-10.5 px-3.5 pr-11 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:shadow-[0_0_12px_rgba(37,99,235,0.25)] ${
                          fieldErrors.password
                            ? 'border-rose-500 bg-rose-500/[0.04]'
                            : theme === 'dark'
                            ? 'bg-[#0B1E38] border-white/[0.1] text-white placeholder:text-slate-400 dark:placeholder:text-slate-400'
                            : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors p-1"
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Caps Lock Detection Warning */}
                    {capsLockActive && (
                      <p className="text-xs text-amber-400 mt-1 flex items-center gap-1 font-mono">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Peringatan: Caps Lock sedang aktif</span>
                      </p>
                    )}

                    {fieldErrors.password && (
                      <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{fieldErrors.password}</span>
                      </p>
                    )}
                  </div>

                  {/* Ingat Saya & Lupa Kata Sandi Sebaris */}
                  <div className="flex items-center justify-between text-xs sm:text-[13px] pt-0.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                      />
                      <span className="text-slate-300 dark:text-slate-300">Ingat saya</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowForgotModal(true)}
                      className="text-blue-400 hover:underline font-semibold"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>

                  {/* Submit Button */}
                  <div className="pt-0.5">
                    <button
                      type="submit"
                      disabled={isLoading || lockoutTimer > 0}
                      className="w-full h-10 sm:h-10.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isLoading ? (
                        <span>Memproses Masuk...</span>
                      ) : isSuccessRedirect ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span>Berhasil Masuk!</span>
                        </>
                      ) : (
                        <>
                          <span>Masuk ke Akun</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    {/* Microcopy Kepercayaan di Bawah Tombol */}
                    <p className="text-[11px] sm:text-xs text-center text-slate-400 dark:text-slate-400 mt-2">
                      Dilindungi enkripsi data kependudukan • Tanpa pelacak pihak ketiga
                    </p>
                  </div>
                </form>
              ) : (
                /* ================= FORM MODE DAFTAR ================= */
                <form onSubmit={handleRegisterSubmit} className="space-y-2.5 sm:space-y-3" noValidate>
                  {/* Field: Alamat Email */}
                  <div>
                    <label
                      htmlFor="register-email"
                      className="block text-xs sm:text-[13px] font-semibold text-ink mb-1"
                    >
                      Alamat Email
                    </label>
                    <input
                      id="register-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="contoh@example.com"
                      autoComplete="username"
                      required
                      className={`w-full h-10 sm:h-10.5 px-3.5 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:shadow-[0_0_12px_rgba(37,99,235,0.25)] ${
                        fieldErrors.email
                          ? 'border-rose-500 bg-rose-500/[0.04]'
                          : theme === 'dark'
                          ? 'bg-[#0B1E38] border-white/[0.1] text-white placeholder:text-slate-400 dark:placeholder:text-slate-400'
                          : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{fieldErrors.email}</span>
                      </p>
                    )}
                  </div>

                  {/* Grid 2-Kolom: Kata Sandi & Konfirmasi Sandi */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    {/* Kolom Kiri: Kata Sandi */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="register-password"
                          className="text-xs sm:text-[13px] font-semibold text-ink"
                        >
                          Kata Sandi
                        </label>
                        {password && (
                          <span className="text-[11px] font-mono">
                            <span
                              className={
                                pwdStrength.score >= 3
                                  ? 'text-emerald-400 font-semibold'
                                  : pwdStrength.score === 2
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-rose-400 font-semibold'
                              }
                            >
                              {pwdStrength.label}
                            </span>
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="register-password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyDown={handleKeyModifier}
                          onKeyUp={handleKeyModifier}
                          placeholder="Min. 8 karakter"
                          autoComplete="new-password"
                          required
                          className={`w-full h-10 sm:h-10.5 px-3.5 pr-10 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:shadow-[0_0_12px_rgba(37,99,235,0.25)] ${
                            fieldErrors.password
                              ? 'border-rose-500 bg-rose-500/[0.04]'
                              : theme === 'dark'
                              ? 'bg-[#0B1E38] border-white/[0.1] text-white placeholder:text-slate-400 dark:placeholder:text-slate-400'
                              : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors p-1"
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {/* Bar Kekuatan Kata Sandi Ramping */}
                      {password && (
                        <div className="mt-1 grid grid-cols-4 gap-1 h-0.5 sm:h-1">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-full rounded-full transition-all ${
                                pwdStrength.score >= step
                                  ? pwdStrength.color
                                  : 'bg-white/[0.08] dark:bg-white/[0.08] bg-slate-200'
                              }`}
                            />
                          ))}
                        </div>
                      )}

                      {fieldErrors.password && (
                        <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldErrors.password}</span>
                        </p>
                      )}
                    </div>

                    {/* Kolom Kanan: Konfirmasi Kata Sandi */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="register-confirm-password"
                          className="text-xs sm:text-[13px] font-semibold text-ink"
                        >
                          Konfirmasi Sandi
                        </label>
                        {passwordsMatch && (
                          <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Cocok
                          </span>
                        )}
                        {passwordsMismatch && (
                          <span className="text-[11px] text-rose-400 font-medium">
                            Belum cocok
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="register-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Ulangi kata sandi"
                          autoComplete="new-password"
                          required
                          className={`w-full h-10 sm:h-10.5 px-3.5 pr-10 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:shadow-[0_0_12px_rgba(37,99,235,0.25)] ${
                            passwordsMatch
                              ? 'border-emerald-500 bg-emerald-500/[0.04]'
                              : passwordsMismatch
                              ? 'border-rose-500 bg-rose-500/[0.04]'
                              : theme === 'dark'
                              ? 'bg-[#0B1E38] border-white/[0.1] text-white placeholder:text-slate-400 dark:placeholder:text-slate-400'
                              : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors p-1"
                          aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi sandi' : 'Tampilkan konfirmasi sandi'}
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {fieldErrors.confirmPassword && (
                        <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldErrors.confirmPassword}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Checklist Aturan Kata Sandi Sebaris Ringkas */}
                  {password && (
                    <div className="flex items-center justify-between text-[10.5px] sm:text-[11px] pt-0 text-slate-400 dark:text-slate-300 font-mono px-0.5">
                      <span
                        className={
                          password.length >= 8
                            ? 'text-emerald-400 font-medium flex items-center gap-1'
                            : 'flex items-center gap-1 text-slate-400'
                        }
                      >
                        {password.length >= 8 ? '✓' : '○'} Min. 8 karakter
                      </span>
                      <span
                        className={
                          /[A-Z]/.test(password)
                            ? 'text-emerald-400 font-medium flex items-center gap-1'
                            : 'flex items-center gap-1 text-slate-400'
                        }
                      >
                        {/[A-Z]/.test(password) ? '✓' : '○'} Huruf besar
                      </span>
                      <span
                        className={
                          /[0-9]/.test(password)
                            ? 'text-emerald-400 font-medium flex items-center gap-1'
                            : 'flex items-center gap-1 text-slate-400'
                        }
                      >
                        {/[0-9]/.test(password) ? '✓' : '○'} Angka
                      </span>
                    </div>
                  )}

                  {/* Checkbox Persetujuan Syarat & Privasi (Ringkas) */}
                  <div className="pt-0.5">
                    <label className="flex items-start gap-2 cursor-pointer select-none text-[11px] sm:text-xs leading-snug text-slate-400 dark:text-[#A7BACF]">
                      <input
                        type="checkbox"
                        checked={agreedTerms}
                        onChange={(e) => setAgreedTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer shrink-0"
                      />
                      <span>
                        Saya menyetujui{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setShowTermsModal(true);
                          }}
                          className="text-blue-400 font-medium hover:underline"
                        >
                          Syarat &amp; Ketentuan serta Kebijakan Privasi
                        </button>{' '}
                        GovConnect.
                      </span>
                    </label>
                    {fieldErrors.agreedTerms && (
                      <p className="text-xs text-rose-400 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{fieldErrors.agreedTerms}</span>
                      </p>
                    )}
                  </div>

                  {/* Submit Button (Ringkas & Selaras) */}
                  <div className="pt-0.5">
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full h-10 sm:h-10.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isLoading ? (
                        <span>Membuat Akun...</span>
                      ) : isSuccessRedirect ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span>Akun Dibuat! Mengalihkan...</span>
                        </>
                      ) : (
                        <>
                          <span>Buat Akun</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <p className="text-[11px] sm:text-xs text-center text-slate-400 dark:text-slate-400 mt-2">
                      Data profil dienkripsi tingkat field di server &amp; dilindungi sesi HttpOnly
                    </p>
                  </div>
                </form>
              )}
            </div>
        </main>

        {/* Footer: Pusat Bantuan · Kebijakan Privasi · Syarat · Copyright */}
        <footer className="h-12 sm:h-14 px-6 sm:px-10 border-t border-white/[0.08] dark:border-white/[0.08] border-slate-200 flex items-center justify-between shrink-0 text-xs text-slate-400 dark:text-slate-300">
          <div className="flex items-center gap-4 sm:gap-5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              className="hover:text-ink transition-colors flex items-center gap-1.5 text-xs"
            >
              <HelpCircle className="w-4 h-4" />
              <span>Pusat Bantuan</span>
            </button>
            <Link
              to="/privacy"
              className="hover:text-ink transition-colors text-xs"
            >
              Kebijakan Privasi
            </Link>
            <button
              type="button"
              onClick={() => setShowTermsModal(true)}
              className="hover:text-ink transition-colors text-xs"
            >
              Syarat &amp; Ketentuan
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-slate-400 dark:text-slate-400">© 2026 GovConnect</span>
          </div>
        </footer>
      </div>

      {/* ================= MODAL LUPA KATA SANDI ================= */}
      {showForgotModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 dark:bg-[#030d18]/65 backdrop-blur-[3px] p-4 animate-fadeIn">
          <div
            className={`w-full max-w-[420px] rounded-2xl border p-6 shadow-2xl relative ${
              theme === 'dark' ? 'bg-[#0B1E38] border-white/[0.08]' : 'bg-white border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              className="absolute right-4 top-4 p-1 text-slate-400 hover:text-white"
              aria-label="Tutup modal pemulihan kata sandi"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">Pemulihan Kata Sandi</h3>
                <p className="text-xs text-slate-400 dark:text-slate-300">Bantuan akses akun melalui administrator</p>
              </div>
            </div>

            <div className="space-y-4">
              <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                Pemulihan kata sandi otomatis melalui email belum tersedia pada versi ini.
                Silakan ajukan tiket bantuan melalui <strong>Pusat Bantuan</strong> agar administrator dapat meninjau kendala akses akun Anda.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 h-10 rounded-xl border border-slate-300 dark:border-white/[0.1] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotModal(false);
                    setShowHelpModal(true);
                  }}
                  className="px-4 h-10 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-md"
                >
                  Buka Pusat Bantuan
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ================= MODAL SYARAT & KETENTUAN ================= */}
      <AuthTermsModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        onAccept={() => {
          setAgreedTerms(true);
          setShowTermsModal(false);
        }}
      />

      {/* ================= MODAL PUSAT BANTUAN ================= */}
      <AuthHelpModal
        isOpen={showHelpModal}
        onClose={() => setShowHelpModal(false)}
        defaultEmail={email}
      />
    </div>
  );
}
