import React, { useState } from 'react';
import { Building2, Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react';
import { BrandLockup } from '../components/Logo';
import { useApp } from '../context/AppContext';

export function LoginPage() {
  const { login, register } = useApp();
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        if (!agreeTerms) {
          setError('Please agree to the workspace Terms & Conditions.');
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        await register({ fullName, companyName, email, password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#FAF9F4] flex flex-col items-center justify-center px-4 py-10">
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-56 bg-gradient-to-tr from-[#009966]/18 via-[#A7E9CF]/25 to-transparent"
        style={{ clipPath: 'polygon(0 55%, 100% 0%, 100% 100%, 0% 100%)' }}
      />

      <div className="relative z-10 w-full max-w-[420px]">
        <div className="rounded-3xl border border-[#0D1633]/12 bg-white px-7 py-8 shadow-[0_14px_40px_rgba(13,22,51,0.08)]">
          <div className="flex justify-center">
            <BrandLockup />
          </div>

          <h1 className="mt-6 text-center text-2xl font-extrabold tracking-tight text-[#0D1633]">
            {mode === 'login' ? 'Portal Login.' : 'Create Workspace Account'}
          </h1>
          <p className="mt-1.5 text-center text-xs text-slate-500">
            {mode === 'login'
              ? 'Enter your email and password to access your workspace'
              : 'Register a new account for your business workspace'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" autoComplete="off">
            {mode === 'signup' && (
              <>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4]/60 py-2.5 pl-10 pr-4 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966] focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company Name"
                    className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4]/60 py-2.5 pl-10 pr-4 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966] focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Work Email"
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4]/60 py-2.5 pl-10 pr-4 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4]/60 py-2.5 pl-10 pr-10 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {mode === 'signup' && (
              <>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm Password"
                    className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4]/60 py-2.5 pl-10 pr-4 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966] focus:bg-white focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[#009966]"
                  />
                  <span>I agree to the SupplySense AI Workspace Terms &amp; Conditions</span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-full bg-[#009966] py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#007F55] disabled:opacity-60 active:scale-[0.99] transition-all cursor-pointer"
            >
              {submitting ? 'Signing in...' : mode === 'login' ? 'Login' : 'Create Account'}
            </button>
          </form>

          <div className="mt-4 text-center text-xs text-slate-600">
            {mode === 'login' ? (
              <>
                Need an Account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setEmail('');
                    setPassword('');
                    setMode('signup');
                  }}
                  className="font-semibold text-[#009966] hover:underline cursor-pointer"
                >
                  Signup
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setEmail('');
                    setPassword('');
                    setMode('login');
                  }}
                  className="font-semibold text-[#009966] hover:underline cursor-pointer"
                >
                  Login
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
