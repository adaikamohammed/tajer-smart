'use client';

import { DEFAULT_LOCK_INFO } from '@/lib/access-control';
import { AlertTriangle, Phone, MessageCircle, Lock } from 'lucide-react';

// شاشة القفل الكاملة — تعرض الرسالة بخط واضح مع تمرير (scroll)، وتمنع الوصول للتطبيق.
// لا تمسّ أي بيانات؛ مجرد طبقة عرض تحجب المحتوى.
export default function LockScreen() {
  const info = DEFAULT_LOCK_INFO;

  const whatsappLink = `https://wa.me/${info.supportWhatsApp}`;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9999] bg-slate-900 text-white overflow-y-auto overscroll-contain"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      <div className="min-h-full w-full flex flex-col items-center px-4 py-8">
        <div className="w-full max-w-xl space-y-5">

          {/* الرأس */}
          <div className="text-center space-y-3">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-rose-600/90 flex items-center justify-center shadow-2xl">
              <Lock className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-3xl font-black text-rose-400 tracking-tight">{info.title}</h1>
            <span className="inline-block text-sm font-bold text-rose-200 bg-rose-900/40 border border-rose-700 rounded-full px-4 py-1">
              {info.badge}
            </span>
          </div>

          {/* المبلغ المطلوب */}
          <div className="rounded-2xl bg-rose-950/50 border-2 border-rose-700 p-4 text-center">
            <p className="text-xs font-bold text-rose-200 mb-1">المبلغ المطلوب لإعادة الفتح</p>
            <p className="text-4xl font-black text-white tracking-wider">{info.amount}</p>
          </div>

          {/* نص الرسالة الكامل — خط واضح وقابل للتمرير */}
          <div className="rounded-2xl bg-slate-800/80 border border-slate-700 p-5">
            <div className="flex items-center gap-2 mb-3 text-amber-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span className="font-black text-sm">رسالة مهمة</span>
            </div>
            <p className="text-[15px] leading-loose font-semibold text-slate-100 whitespace-pre-line">
              {info.message}
            </p>
          </div>

          {/* التواصل */}
          <div className="grid grid-cols-2 gap-3 pb-4">
            <a
              href={`tel:${info.supportPhone}`}
              className="py-3.5 bg-slate-700 hover:bg-slate-600 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-lg"
            >
              <Phone className="w-5 h-5" />
              <span>اتصال</span>
            </a>
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 shadow-lg"
            >
              <MessageCircle className="w-5 h-5" />
              <span>واتساب</span>
            </a>
          </div>

        </div>
      </div>
    </div>
  );
}
