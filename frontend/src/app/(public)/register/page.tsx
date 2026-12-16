'use client';

import { useAccountFeedback } from '@/hooks/useAccountFeedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import SeoHead from '@/components/SeoHead';
import { useI18n } from '@/i18n/I18nProvider';
import { passwordFeedback } from '@/lib/validators';

export default function RegisterPage() {
  const [form, setForm] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    realName: '',
    phone: '',
    code: '',
    email: '',
    companyName: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const { register, sendSmsCode } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const feedback = useAccountFeedback('register', form);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const handleSendCode = async () => {
    if (!feedback.validate('phone')) return;
    setError('');
    try {
      const devCode = await sendSmsCode(form.phone);
      setCountdown(60);
      if (devCode) {
        setError(t('publicPages.register.devCode', { code: devCode }));
      }
    } catch (err: any) {
      setError(err?.message || t('publicPages.register.sendCodeFail'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!feedback.validate()) return;
    setLoading(true);
    try {
      await register({
        username: form.username,
        password: form.password,
        phone: form.phone,
        code: form.code,
        realName: form.realName || undefined,
        email: form.email || undefined,
        companyName: form.companyName || undefined,
      });
      router.push('/login');
    } catch (err: any) {
      setError(err?.message || t('publicPages.register.registerFail'));
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field: string, value: string) => {
    setError('');
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <>
      <SeoHead title={t('auth.registerTitle')} description={t('publicPages.register.seoDescription')} path="/register" />
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-gray-50 to-white py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <Link href="/">
            <img src="/logo.png" alt="logo" className="h-12 w-auto mx-auto" />
          </Link>
          <h2 className="mt-6 text-3xl font-bold text-black">{t('auth.registerAccount')}</h2>
          <p className="mt-2 text-sm text-gray-500">
            {t('auth.haveAccount')}{' '}
            <Link href="/login" className="text-black font-medium hover:underline">
              {t('auth.goLogin')}
            </Link>
          </p>
        </div>
        <form noValidate className="mt-8 space-y-5" onSubmit={handleSubmit}>
          {error && (
            <div className="rounded-xl bg-red-50 p-3">
              <p role="alert" className="text-sm text-red-700">{error}</p>
            </div>
          )}
          <div className="space-y-3">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.username')} *</label>
              <input
                type="text"
                required
                {...feedback.input('username')}
                value={form.username}
                onChange={(e) => updateField('username', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('auth.enterUsername')}
              />
              {feedback.hint('username')}

            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.password')} *</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                {...feedback.input('password')}
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('auth.enterPassword')}
              />
              {feedback.hint('password')}
              {form.password && <p role="status" className="text-xs text-gray-600 mt-1">
                {t('publicPages.register.' + passwordFeedback(form.password))}
              </p>}
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.confirmPassword')} *</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                {...feedback.input('confirmPassword')}
                value={form.confirmPassword}
                onChange={(e) => updateField('confirmPassword', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('auth.enterConfirmPassword')}
              />
              {feedback.hint('confirmPassword')}

            </div>
            <div>
              <label htmlFor="realName" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.realName')}</label>
              <input
                type="text"
                {...feedback.input('realName')}
                value={form.realName}
                onChange={(e) => updateField('realName', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('publicPages.register.realNamePlaceholder')}
              />
              {feedback.hint('realName')}

            </div>
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.phone')} *</label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  required
                  {...feedback.input('phone')}
                value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  className="block flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                  placeholder={t('auth.enterPhone')}
                />
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={countdown > 0}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-black hover:bg-gray-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {countdown > 0 ? `${countdown}s` : t('auth.sendCode')}
                </button>
              </div>
              {feedback.hint('phone')}


            </div>
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.verificationCode')} *</label>
              <input
                type="text"
                required
                {...feedback.input('code')}
                value={form.code}
                onChange={(e) => updateField('code', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('auth.enterCode')}
              />
              {feedback.hint('code')}

            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.email')}</label>
              <input
                type="email"
                {...feedback.input('email')}
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('publicPages.register.emailPlaceholder')}
              />
              {feedback.hint('email')}

            </div>
            <div>
              <label htmlFor="companyName" className="block text-sm font-medium text-gray-700 mb-1.5">{t('auth.companyName')}</label>
              <input
                type="text"
                {...feedback.input('companyName')}
                value={form.companyName}
                onChange={(e) => updateField('companyName', e.target.value)}
                className="block w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all duration-200 text-sm"
                placeholder={t('auth.enterCompanyName')}
              />
              {feedback.hint('companyName')}

            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full flex justify-center py-2.5 px-4 rounded-xl text-sm font-medium text-white bg-black hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t('auth.registering') : t('auth.registerTitle')}
          </button>
        </form>
      </div>
    </div>
    </>
  );
}
