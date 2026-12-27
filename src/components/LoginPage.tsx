import React, { useState } from 'react';
import {
  User,
  Lock,
  LogIn,
  Loader2,
  Sun,
  Moon,
  AlertCircle
} from 'lucide-react';
import { useHRIS } from '../context/HRISContext';
import { authClient } from '../lib/auth-client';
import { RegisterPage } from './auth/RegisterPage';
import { ForgotPasswordPage } from './auth/ForgotPasswordPage';
import { Page404 } from './pages/Page404';
import { Page500 } from './pages/Page500';
import { BrandLogo } from './BrandLogo';

export const LoginPage: React.FC = () => {
  const { login, isDarkMode, toggleDarkMode } = useHRIS();
  const { data: session, isPending: sessionPending } = authClient.useSession();

  const [authView, setAuthView] = useState<'LOGIN' | 'REGISTER' | 'FORGOT' | 'PREVIEW_404' | 'PREVIEW_500'>('LOGIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connecting = React.useRef(false);
  const enterDashboard = async () => {
    if (connecting.current) return;
    connecting.current = true;
    try {
      let response = await fetch('/api/staff/me');
      if (response.status === 403) {
        const linked = await fetch('/api/staff/link-google-teacher', { method: 'POST' });
        if (linked.ok) response = await fetch('/api/staff/me');
      }
      if (!response.ok) {
        await authClient.signOut({ fetchOptions: {} });
        setError('Akun belum terhubung ke pegawai aktif. Hubungi administrator HRIS.');
        return;
      }
      const staff = await response.json();
      login(staff.role, staff.id, staff);
    } catch {
      setError('Tidak dapat memuat profil. Silakan coba lagi.');
    } finally {
      connecting.current = false;
    }
  };

  React.useEffect(() => {
    if (session && !loading) void enterDashboard();
  }, [session]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const identity = username.trim().toLowerCase();
      const loginEmail = identity.includes('@') ? identity : identity + '@bqa.local';
      const { data, error: authError } = await authClient.signIn.email({ email: loginEmail, password });

      if (authError) {
        let msg = authError.message || 'Identitas asatidz atau kata sandi salah';
        if (msg.toLowerCase().includes('invalid email or password')) {
          msg = 'Email/Username atau Kata Sandi salah. Hubungi Administrator jika Anda perlu mengatur ulang kata sandi.';
        }
        setError(msg);
      } else if (data?.user) {
        await enterDashboard();
      } else {
        setError('Login gagal. Terjadi kesalahan internal.');
      }
    } catch (err) {
      setError('Gangguan koneksi ke server pusat');
    } finally {
      setLoading(false);
    }
  };

  // Track initial loading so background refetches don't unmount the form
  const [initialLoadDone, setInitialLoadDone] = useState(false);

  React.useEffect(() => {
    if (!sessionPending) {
      setInitialLoadDone(true);
    }
  }, [sessionPending]);

  // Loading: identik dengan Tahfidz, tapi hanya tampil di render pertama
  if (!initialLoadDone) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#065f46] via-[#044e3a] to-[#0f1713] flex flex-col items-center justify-center p-4 font-sans antialiased bqa-bg-pattern">
        <div className="flex flex-col items-center gap-5 relative z-10 animate-fade-up">
          <div className="relative">
            <div className="w-14 h-14 border-2 border-emerald-800/50 rounded-full"></div>
            <div className="w-14 h-14 border-t-2 border-amber-400 rounded-full animate-spin absolute top-0 left-0"></div>
          </div>
          <div className="text-center space-y-1.5">
            <p className="font-arabic text-amber-300 text-sm tracking-widest">
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </p>
            <p className="text-emerald-100 font-display font-bold text-sm tracking-tight">Memverifikasi Sesi...</p>
            <p className="text-amber-300/70 text-[10px] uppercase tracking-widest font-bold">HRIS & Kafa'ah Asatidz</p>
          </div>
        </div>
      </div>
    );
  }

  if (authView === 'REGISTER') {
    return <RegisterPage onBackToLogin={() => setAuthView('LOGIN')} />;
  }

  if (authView === 'FORGOT') {
    return <ForgotPasswordPage onBackToLogin={() => setAuthView('LOGIN')} />;
  }

  if (authView === 'PREVIEW_404') {
    return (
      <div className="min-h-screen bg-[#faf9f6] dark:bg-[#0f1713] p-6 flex flex-col justify-between">
        <div className="flex justify-end">
          <button
            onClick={() => setAuthView('LOGIN')}
            className="text-xs font-semibold bg-white dark:bg-[#16201b] border border-[#e2e8f0] dark:border-emerald-900/40 px-3 py-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            &larr; Kembali ke Login
          </button>
        </div>
        <Page404 />
        <div />
      </div>
    );
  }

  if (authView === 'PREVIEW_500') {
    return (
      <div className="min-h-screen bg-[#faf9f6] dark:bg-[#0f1713] p-6 flex flex-col justify-between">
        <div className="flex justify-end">
          <button
            onClick={() => setAuthView('LOGIN')}
            className="text-xs font-semibold bg-white dark:bg-[#16201b] border border-[#e2e8f0] dark:border-emerald-900/40 px-3 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
          >
            &larr; Kembali ke Login
          </button>
        </div>
        <Page500 />
        <div />
      </div>
    );
  }

  return (
    <main className="hris-login min-h-screen flex flex-col items-center justify-center px-4 py-16 sm:px-6 font-sans relative">
      {/* Top Controls: Dark Mode */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-50">
        <button
          onClick={toggleDarkMode}
          className="hris-auth-secondary flex items-center gap-2 px-3 rounded-lg cursor-pointer"
          aria-label={isDarkMode ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
        >
          {isDarkMode ? <Sun className="w-4 h-4 " /> : <Moon className="w-4 h-4" />}
          <span className="hidden sm:inline">{isDarkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
        </button>
      </div>

      {/* Brand Section */}
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3">
            <BrandLogo size="xl" />
          </div>

          {/* Bismillah — identik Tahfidz */}
          <p lang="ar" dir="rtl" className="hris-login-motto font-arabic text-xl mb-1">
            بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
          </p>

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            Sistem HRIS & Kafa'ah
          </h1>
          <p className="hris-muted mt-1 text-sm">
            Baitul Qur'an Al-Ikhwan
          </p>
        </div>

        <div className="hris-auth-card rounded-2xl p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Masuk ke HRIS</h2>
            <p className="hris-muted mt-1 text-sm">Untuk guru dan staf Baitul Qur'an Al-Ikhwan</p>
          </div>

          {/* Error Alert — identik style Tahfidz */}
          {error && (
            <div role="alert" className="mb-4 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold py-2.5 px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/50 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              {error.includes('Portal Santri') && (
                <div className="flex items-center gap-3 pt-2 mt-1 border-t border-rose-200 dark:border-rose-900/40">
                  <a
                    href="https://portal.baitulquranalikhwan.cloud"
                    className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    Buka Portal Santri &rarr;
                  </a>
                  <button
                    type="button"
                    onClick={() => authClient.signOut({ fetchOptions: {} }).then(() => setError(null))}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Ganti Akun / Logout
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username */}
            <div>
              <label htmlFor="hris-account" className="block text-sm font-medium mb-2">
                Email, nama pengguna, atau NIP
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 text-[#94a3b8] dark:text-slate-500 pointer-events-none">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="hris-account"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan identitas akun Anda"
                  className="hris-auth-input w-full rounded-lg pl-10 pr-3"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label htmlFor="hris-password" className="block text-sm font-medium mb-2">
                Kata sandi
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 text-[#94a3b8] dark:text-slate-500 pointer-events-none">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="hris-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="hris-auth-input w-full rounded-lg pl-10 pr-3"
                />
              </div>
            </div>

            {/* Actions — identik layout Tahfidz */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="hris-auth-primary flex items-center gap-2 rounded-lg px-5 cursor-pointer disabled:opacity-50"
                aria-busy={loading}
              >
                {loading ? (
                  <><Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /><span>Memproses</span></>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Masuk</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAuthView('FORGOT')}
                className="hris-auth-link text-sm hover:underline cursor-pointer"
              >
                Lupa kata sandi?
              </button>
            </div>
          </form>

          {/* Divider */}
          <div className="relative mt-7 mb-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#e2e8f0] dark:border-slate-800"></div>
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="hris-auth-divider px-2 hris-muted font-medium">Atau</span>
            </div>
          </div>

          {/* Google OAuth Login Button */}
          <button
            type="button"
            onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: window.location.origin })}
            className="hris-auth-secondary w-full flex items-center justify-center gap-3 rounded-lg px-4 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            <span>Lanjutkan dengan Google</span>
          </button>

          {/* Register CTA */}
          <div className="mt-6 text-center">
            <p className="text-xs text-[#64748b] dark:text-slate-400">
              Belum punya akun?{' '}
              <button
                onClick={() => setAuthView('REGISTER')}
                className="hris-auth-link font-medium hover:underline cursor-pointer"
              >
                Daftar
              </button>
            </p>
          </div>
        </div>

        {/* Footer Note */}
        <p className="hris-muted text-center text-xs">
          &copy; 2026 Pondok Pesantren Baitul Qur'an Al-Ikhwan
        </p>
      </div>
    </main>
  );
};
