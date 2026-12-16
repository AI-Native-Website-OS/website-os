'use client';
import { operationToast } from '@/lib/toast';

import { publicPage } from '@/lib/transport';
import { DialogFrame } from './DialogFrame';
import { useId, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { X, Send, Sparkles } from 'lucide-react';
import api from '@/lib/api';
import { isValidPhone, isValidEmail } from '@/lib/validators';
import { useAuth } from '@/hooks/useAuth';
import { useI18n } from '@/i18n/I18nProvider';

interface CtaFormProps {
  title?: string;
  subtitle?: string;
  source?: string;
  sourcePage?: string;
  contentId?: number;
  open?: boolean;
  onClose?: () => void;
}

export default function CtaForm({ title, subtitle, source = 'cta-form', sourcePage, contentId, open, onClose }: CtaFormProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const id = useId();
  const formTitle = title ?? t('publicComp.ctaTitle');
  const formSubtitle = subtitle ?? t('publicComp.ctaSubtitle');
  const [form, setForm] = useState({ name: '', company: '', phone: '', email: '', requirement: '' });
  const locked = !!user;

  useEffect(() => {
    if (open && user) {
      setForm(prev => ({
        ...prev,
        name: user.realName || user.username || '',
        company: user.companyName || '',
        phone: user.phone || '',
        email: user.email || '',
      }));
    }
  }, [open, user]);
  const [loading, setLoading] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDuplicate(false);
    const invalid = (message: string) => {
      setError(message);
      operationToast(message, 'error');
    };
    if (!form.name.trim()) { invalid(t('publicComp.nameRequired')); return; }
    if (!isValidPhone(form.phone)) { invalid(t('publicComp.invalidPhone')); return; }
    if (form.email && !isValidEmail(form.email)) { invalid(t('publicComp.invalidEmail')); return; }
    setError('');
    setLoading(true);
    try {
      const res: any = await api.post('/leads', {
        name: form.name,
        company: form.company,
        phone: form.phone,
        email: form.email,
        requirement: form.requirement,
        source,
        contentId,
        sourcePage: sourcePage || publicPage(window.location.pathname, window.location.search),
      });
      if (res.code !== 200) {
        if (res.code === 400 && res.message === 'duplicate_submission') {
          setDuplicate(true);
          invalid(t('publicComp.duplicateSubmission'));
          setLoading(false);
          return;
        }
        invalid(t('publicComp.submitFailed'));
        return;
      }
      setSubmitted(true);
      operationToast(t('publicComp.submitSuccess'), 'success');
    } catch {
      invalid(t('publicComp.submitFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSubmitted(false);
    setDuplicate(false);
    setError('');
    if (onClose) onClose();
  };

  if (!open) return null;

  return (
    <DialogFrame label={formTitle} onClose={handleClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white/90 backdrop-blur-2xl rounded-2xl p-8 w-[min(28rem,92vw)] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {submitted ? (
          <div className="text-center py-6">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Sparkles className="w-8 h-8 text-green-600" />
            </div>
            <h3 className="text-xl font-semibold text-black mb-2">{t('publicComp.submitSuccess')}</h3>
            <p className="text-gray-500 mb-6">{t('publicComp.ctaThanks')}</p>
            <button onClick={handleClose} className="px-6 py-2 bg-black text-white rounded-full hover:bg-gray-800 transition-colors">{t('publicComp.close')}</button>
          </div>
        ) : (
          <>
<div className="flex justify-between items-center mb-6">
                <div>
                  <h3 className="text-xl font-semibold text-black">{formTitle}</h3>
                  <p className="text-sm text-gray-500 mt-1">{formSubtitle}</p>
                </div>
                <button aria-label={t('publicComp.close')} onClick={handleClose} className="p-1 hover:bg-gray-100 rounded-full transition-colors">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              {locked && (
                <p className="text-xs text-gray-400 mb-4 -mt-2">{t('publicComp.loggedInLockNote')}</p>
              )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={id + '-name'} className="block text-sm font-medium text-gray-700 mb-1">{t('publicComp.name')} <span className="text-red-400">*</span></label>
                  <input type="text" required id={id + '-name'} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={locked}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-50 disabled:text-gray-500" />
                </div>
                <div>
                  <label htmlFor={id + '-company'} className="block text-sm font-medium text-gray-700 mb-1">{t('publicComp.company')}</label>
                  <input type="text" id={id + '-company'} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} disabled={locked}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-50 disabled:text-gray-500" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={id + '-phone'} className="block text-sm font-medium text-gray-700 mb-1">{t('publicComp.phone')} <span className="text-red-400">*</span></label>
                  <input type="tel" required id={id + '-phone'} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} disabled={locked}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-50 disabled:text-gray-500" />
                  {form.phone && !isValidPhone(form.phone) && <p className="text-xs text-red-500 mt-1">{t('publicComp.invalidPhone')}</p>}
                </div>
                <div>
                  <label htmlFor={id + '-email'} className="block text-sm font-medium text-gray-700 mb-1">{t('publicComp.email')}</label>
                  <input type="email" id={id + '-email'} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={locked}
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black disabled:bg-gray-50 disabled:text-gray-500" />
                </div>
              </div>
              <div>
                <label htmlFor={id + '-requirement'} className="block text-sm font-medium text-gray-700 mb-1">{t('publicComp.requirement')}</label>
                <textarea rows={3} id={id + '-requirement'} value={form.requirement} onChange={(e) => setForm({ ...form, requirement: e.target.value })}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black resize-none" />
              </div>
              {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
              {duplicate && <a href="/about/#contact" className="block rounded-md border p-3 text-center font-medium underline">
                {t('publicComp.contactForUpdate')}
              </a>}
              <button type="submit" disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-black text-white rounded-full font-medium hover:bg-gray-800 transition-colors disabled:opacity-50">
                <Send className="w-4 h-4" />
                {loading ? t('publicComp.submitting') : t('publicComp.submitNow')}
              </button>
            </form>
          </>
        )}
      </motion.div>
    </DialogFrame>
  );
}
