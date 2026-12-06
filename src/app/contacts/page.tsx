'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  getLocalData, setLocalData, Contact, Product, Transaction, DebtPayment,
  createWhatsAppLink, generateAccountStatementText,
  printThermalReceipt, generateReceiptNumber, Receipt as ReceiptType,
  deleteReceipt, formatDateLatin, getReceipts, smartMatchText,
} from '@/lib/store';
import { queueDeletedContact, subscribeToCloudChanges, syncStoreWithVercelCloud } from '@/lib/cloud-sync';
import { compressImageFile } from '@/lib/image-compress';
import { toast } from '@/components/Toast';
import {
  Users, UserPlus, Phone, MessageCircle,
  Search, X, Camera, MapPin, Tag, AlertTriangle,
  Edit2, Trash2, Receipt, Copy, Check, ArrowRight, Zap, Printer, Eye, Pencil, RefreshCw
} from 'lucide-react';
import QuickSaleModal from '@/components/QuickSaleModal';
import ReceiptViewModal from '@/components/ReceiptViewModal';
import EditTransactionModal from '@/components/EditTransactionModal';

const fmt = (n: number) => n.toLocaleString('en-US');

const AVATAR_COLORS = [
  'linear-gradient(135deg, #10b981, #059669)',
  'linear-gradient(135deg, #6366f1, #4f46e5)',
  'linear-gradient(135deg, #f43f5e, #dc2626)',
  'linear-gradient(135deg, #f59e0b, #d97706)',
  'linear-gradient(135deg, #06b6d4, #0284c7)',
  'linear-gradient(135deg, #8b5cf6, #7c3aed)',
];
const avatarGrad = (name: string) => AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];

const QUICK_CATEGORIES = ['مواد غذائية', 'مواد تنظيف', 'أخرى'];

export default function ContactsPage() {
  const [contacts,     setContacts]     = useState<Contact[]>(() =>
    typeof window !== 'undefined' ? getLocalData('tajer_smart_contacts_v1', []) : []
  );
  const [products,     setProducts]     = useState<Product[]>(() =>
    typeof window !== 'undefined' ? getLocalData('tajer_smart_products_v1', []) : []
  );
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    typeof window !== 'undefined' ? getLocalData('tajer_smart_transactions_v1', []) : []
  );
  const [payments,     setPayments]     = useState<DebtPayment[]>(() =>
    typeof window !== 'undefined' ? getLocalData('tajer_smart_payments_v1', []) : []
  );
  const [receipts,     setReceipts]     = useState<ReceiptType[]>(() =>
    typeof window !== 'undefined' ? getReceipts() : []
  );

  const [filterType,     setFilterType]     = useState<'all' | 'customer' | 'supplier'>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchQuery,    setSearchQuery]    = useState('');

  // Modals & Dedicated Subpage
  const [showAddModal,       setShowAddModal]       = useState(false);
  const [showStatementModal, setShowStatementModal] = useState(false);
  const [editingContact,     setEditingContact]     = useState<Contact | null>(null);
  const [viewingContact,     setViewingContact]     = useState<Contact | null>(null);
  const [statementContact,   setStatementContact]   = useState<Contact | null>(null);
  const [editingTx,          setEditingTx]          = useState<Transaction | null>(null);

  // البيع السريع لزبون محدد ومعاينة الأوصال
  const [showQuickSale,          setShowQuickSale]          = useState(false);
  const [quickSaleCustomerId,    setQuickSaleCustomerId]    = useState<string>('');
  const [copiedStatement,       setCopiedStatement]       = useState(false);
  const [viewingReceiptForModal, setViewingReceiptForModal] = useState<ReceiptType | null>(null);

  // Form states
  const [name,             setName]             = useState('');
  const [phone,            setPhone]            = useState('');
  const [photoUrl,         setPhotoUrl]         = useState('');
  const [location,         setLocation]         = useState('');
  const [category,         setCategory]         = useState('مواد غذائية');
  const [customCategory,   setCustomCategory]   = useState('');
  const [creditLimit,      setCreditLimit]      = useState(0);
  const [type,             setType]             = useState<'customer' | 'supplier'>('customer');
  const [notes,            setNotes]            = useState('');
  const [balanceDirection, setBalanceDirection] = useState<'customer_owes' | 'we_owe_customer'>('customer_owes');
  const [initialBalance,   setInitialBalance]   = useState(0);

  useEffect(() => {
    const refreshData = () => {
      setContacts(getLocalData('tajer_smart_contacts_v1', []));
      setProducts(getLocalData('tajer_smart_products_v1', []));
      setTransactions(getLocalData('tajer_smart_transactions_v1', []));
      setPayments(getLocalData('tajer_smart_payments_v1', []));
      setReceipts(getReceipts());
    };
    refreshData();
    // مزامنة تلقائية مع السحابة لجلب أي أوصال أو معاملات جديدة تم تسجيلها
    syncStoreWithVercelCloud();
    const unsubscribe = subscribeToCloudChanges(refreshData);
    return () => unsubscribe();
  }, []);

  const handleDeleteReceipt = (txId: string) => {
    if (!confirm('⚠️ هل أنت متأكد من حذف هذا الوصل؟ سيتم إلغاء تأثيره على المخزون والدين ورصيد الشخص.')) return;
    deleteReceipt(txId);
    toast('✅ تم حذف الوصل وإلغاء تأثيره بنجاح', 'success');
    const freshTransactions: Transaction[] = getLocalData('tajer_smart_transactions_v1', []);
    const freshContacts: Contact[] = getLocalData('tajer_smart_contacts_v1', []);
    setTransactions(freshTransactions);
    setContacts(freshContacts);
    setReceipts(getReceipts());
    if (viewingContact) {
      setViewingContact(freshContacts.find(c => c.id === viewingContact.id) || null);
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('حجم الصورة كبير جداً', 'warning'); return; }

    try {
      const compressed = await compressImageFile(file);
      setPhotoUrl(compressed);
      toast('تم رفع وضغط الصورة بنجاح! 📷', 'success');
    } catch {
      toast('تعذّر معالجة الصورة، حاول مجدداً', 'error');
    }
  };

  const openAddModal = () => {
    setEditingContact(null);
    setName(''); setPhone(''); setPhotoUrl(''); setLocation('');
    setCategory('مواد غذائية'); setCustomCategory(''); setCreditLimit(0);
    setType('customer'); setNotes(''); setInitialBalance(0);
    setBalanceDirection('customer_owes');
    setShowAddModal(true);
  };

  const openEditModal = (c: Contact, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingContact(c);
    setName(c.name); setPhone(c.phone || ''); setPhotoUrl(c.photo_url || '');
    setLocation(c.location || ''); setType(c.type); setNotes(c.notes || '');
    setCreditLimit(c.credit_limit || 0);

    if (QUICK_CATEGORIES.includes(c.category || '')) {
      setCategory(c.category || 'مواد غذائية');
      setCustomCategory('');
    } else {
      setCategory('أخرى');
      setCustomCategory(c.category || '');
    }

    if (c.balance >= 0) {
      setBalanceDirection('customer_owes');
      setInitialBalance(c.balance);
    } else {
      setBalanceDirection('we_owe_customer');
      setInitialBalance(Math.abs(c.balance));
    }
    setShowAddModal(true);
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast('يرجى إدخال الاسم', 'error'); return; }

    const finalCategory = category === 'أخرى' ? customCategory.trim() || 'أخرى' : category;
    const calculatedBalance = balanceDirection === 'customer_owes'
      ? Math.abs(+initialBalance)
      : -Math.abs(+initialBalance);

    if (editingContact) {
      const updated = contacts.map(c => c.id === editingContact.id ? {
        ...c,
        name: name.trim(), phone: phone.trim(), photo_url: photoUrl.trim() || undefined,
        location: location.trim() || undefined, category: finalCategory,
        credit_limit: creditLimit > 0 ? creditLimit : undefined,
        type, notes: notes.trim() || undefined, balance: calculatedBalance,
      } : c);
      setContacts(updated);
      setLocalData('tajer_smart_contacts_v1', updated);
      toast('✅ تم تحديث بيانات الشخص بنجاح', 'success');
      if (viewingContact?.id === editingContact.id) {
        setViewingContact(updated.find(x => x.id === editingContact.id) || null);
      }
    } else {
      const nc: Contact = {
        id: 'c_' + Date.now(),
        name: name.trim(), phone: phone.trim(), photo_url: photoUrl.trim() || undefined,
        location: location.trim() || undefined, category: finalCategory,
        credit_limit: creditLimit > 0 ? creditLimit : undefined,
        type, notes: notes.trim() || undefined, balance: calculatedBalance,
        created_at: new Date().toISOString(),
      };
      const updated = [nc, ...contacts];
      setContacts(updated);
      setLocalData('tajer_smart_contacts_v1', updated);
      toast('✅ تمت إضافة الشخص بنجاح', 'success');
    }

    setShowAddModal(false);
  };

  const handleDeleteContact = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (confirm('هل أنت تأكد من حذف هذا الشخص من القائمة؟')) {
      queueDeletedContact(id);
      const updated = contacts.filter(c => c.id !== id);
      setContacts(updated);
      setLocalData('tajer_smart_contacts_v1', updated);
      syncStoreWithVercelCloud();
      toast('تم حذف الشخص من القائمة ومن السحابة بنجاح', 'info');
      if (viewingContact?.id === id) setViewingContact(null);
    }
  };

  const openStatement = (c: Contact, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setStatementContact(c);
    setCopiedStatement(false);
    setShowStatementModal(true);
  };

  const printStatementThermal = () => {
    if (!statementContact) return;
    printThermalReceipt({
      id:            generateReceiptNumber(),
      receipt_type:  'ACCOUNT_STATEMENT',
      contact_id:    statementContact.id,
      contact_name:  statementContact.name,
      contact_phone: statementContact.phone,
      balance_after: statementContact.balance,
      created_at:    new Date().toISOString(),
    });
    toast('🖨️ جارٍ فتح نافذة الطباعة الحرارية...', 'success');
  };

  const copyStatementText = () => {
    if (!statementContact) return;
    const text = generateAccountStatementText(statementContact.name, statementContact.balance, []);
    navigator.clipboard.writeText(text);
    setCopiedStatement(true);
    toast('✅ تم نسخ نص كشف الحساب للحافظة', 'success');
    setTimeout(() => setCopiedStatement(false), 3000);
  };

  const availableCategories = Array.from(new Set(contacts.map(c => c.category).filter(Boolean)));

  const filtered = contacts
    .filter(c => {
      const matchType =
        filterType === 'all' ? true :
        filterType === 'customer' ? c.type === 'customer' :
        c.type === 'supplier';

      const matchCat = filterCategory === 'all' ? true : c.category === filterCategory;

      const matchSearch =
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.phone && c.phone.includes(searchQuery)) ||
        (c.location && c.location.toLowerCase().includes(searchQuery.toLowerCase()));

      return matchType && matchCat && matchSearch;
    })
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

  // ─── 🧾 تجميع كافة تعاملات وأوصال هذا الشخص (معاملات + أرشيف الأوصال) مع المطابقة المزدوجة بالمعرّف والاسم ───
  const viewingContactRecords = useMemo(() => {
    if (!viewingContact) return [];
    const vId = viewingContact.id;
    const vName = viewingContact.name?.trim() || '';

    const matchesContact = (itemContactId?: string, itemContactName?: string) => {
      if (itemContactId && itemContactId === vId) return true;
      if (itemContactName && vName) {
        if (itemContactName.trim().toLowerCase() === vName.toLowerCase()) return true;
        if (smartMatchText(itemContactName, vName) || smartMatchText(vName, itemContactName)) return true;
      }
      return false;
    };

    const map = new Map<string, {
      id: string;
      rawTx?: Transaction;
      receipt: ReceiptType;
      date: string;
    }>();

    // 1. من جدول المعاملات
    transactions
      .filter(t => matchesContact(t.contact_id, t.contact_name))
      .forEach(tx => {
        const rObj: ReceiptType = {
          id: tx.id,
          receipt_type: tx.tx_type === 'SALE' ? 'SALE' : 'PURCHASE',
          contact_id: viewingContact.id,
          contact_name: viewingContact.name,
          contact_phone: viewingContact.phone,
          items: tx.items,
          subtotal_amount: tx.subtotal_amount,
          total_discount: tx.total_discount,
          items_count: tx.items_count,
          total_amount: tx.total_amount,
          paid_amount: tx.paid_amount,
          debt_amount: tx.debt_amount,
          previous_balance: tx.previous_balance,
          final_balance: tx.final_balance,
          note: tx.notes,
          created_at: tx.created_at,
        };
        map.set(tx.id, { id: tx.id, rawTx: tx, receipt: rObj, date: tx.created_at });
      });

    // 2. من أرشيف الأوصال الحرارية المحفوظة (حتى لا يضيع أي وصل طُبع)
    receipts
      .filter(r => matchesContact(r.contact_id, r.contact_name))
      .forEach(r => {
        if (map.has(r.id)) {
          const existing = map.get(r.id)!;
          if (r.items && r.items.length > 0 && (!existing.receipt.items || existing.receipt.items.length === 0)) {
            existing.receipt.items = r.items;
          }
          return;
        }

        // فحص إذا كانت مسجلة مسبقاً بنفس التوقيت والمبلغ لتفادي أي تكرار
        let isDuplicate = false;
        for (const val of map.values()) {
          const timeDiff = Math.abs(new Date(val.date).getTime() - new Date(r.created_at).getTime());
          if (val.receipt.total_amount === r.total_amount && timeDiff < 15000) {
            isDuplicate = true;
            break;
          }
        }
        if (isDuplicate) return;

        map.set(r.id, {
          id: r.id,
          receipt: {
            ...r,
            contact_id: viewingContact.id,
            contact_name: viewingContact.name,
          },
          date: r.created_at,
        });
      });

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [viewingContact, transactions, receipts]);

  return (
    <div className="space-y-4">

      {/* ══ 🏛️ الصفحة الفرعية الكاملة للشخص ══ */}
      {viewingContact ? (
        <div className="space-y-4">
          <button
            onClick={() => setViewingContact(null)}
            className="flex items-center gap-2 px-3 py-2 bg-slate-900 text-white rounded-xl text-xs font-black shadow-sm touch-active"
          >
            <ArrowRight className="w-4 h-4" />
            العودة لقائمة الأشخاص 👥
          </button>

          <div className="glass-card p-5 space-y-4 border-2 border-emerald-500/30">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-white font-black text-2xl shadow-md" style={{ background: avatarGrad(viewingContact.name) }}>
                {viewingContact.photo_url ? <img src={viewingContact.photo_url} alt="" className="w-full h-full rounded-2xl object-cover" /> : viewingContact.name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="font-black text-xl text-slate-900 leading-tight truncate">{viewingContact.name}</h2>
                <p className="text-xs text-slate-500 font-bold mt-1 flex items-center gap-1">
                  <Phone size={13} className="text-slate-400" />
                  {viewingContact.phone || 'بدون رقم هاتف'}
                </p>
                {viewingContact.location && (
                  <p className="text-xs text-emerald-700 font-bold mt-0.5 flex items-center gap-1">
                    <MapPin size={13} />
                    {viewingContact.location}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {viewingContact.category && (
                <div className="bg-slate-100 p-2.5 rounded-xl font-bold text-slate-700 flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-emerald-600" />
                  <span>النشاط: {viewingContact.category}</span>
                </div>
              )}
              <div className="bg-slate-100 p-2.5 rounded-xl font-bold text-slate-700 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>الصفة: {viewingContact.type === 'customer' ? 'زبون' : viewingContact.type === 'supplier' ? 'مورد' : 'زبون ومورد'}</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-300 font-bold">حالة الرصيد والديون المالية</span>
                {viewingContact.credit_limit && (
                  <span className="text-[11px] bg-slate-700 px-2 py-0.5 rounded font-bold">
                    سقف الدين: {fmt(viewingContact.credit_limit)} د.ج
                  </span>
                )}
              </div>
              <p className="text-2xl font-black tabnum">
                {fmt(Math.abs(viewingContact.balance))} <span className="text-xs">د.ج</span>
                <span className="text-xs font-semibold mr-2">
                  ({viewingContact.balance > 0 ? 'نطالبه بمبلغ 📥' : viewingContact.balance < 0 ? 'يطالبنا بمبلغ 📤' : 'مصفى ✅'})
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuickSaleCustomerId(viewingContact.id);
                  setShowQuickSale(true);
                }}
                className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 shadow-md touch-active"
              >
                <Zap size={16} className="fill-amber-300 text-amber-300 inline-block" />
                <span>⚡ بيع سريع فوري لهذا الزبون (مباشر دون مغادرة الصفحة)</span>
              </button>

              <Link
                href={`/quick-sale?customerId=${viewingContact.id}&returnTo=/contacts`}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-[11px] flex items-center justify-center gap-1 text-center transition-all"
              >
                <span>أو فتح شاشة البيع الواسعة مع حفظ مسار العودة ↗</span>
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {viewingContact.phone && (
                <a href={`tel:${viewingContact.phone}`} className="py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl font-black text-xs flex items-center justify-center gap-1 border border-blue-200">
                  <Phone size={14} /> اتصال 📞
                </a>
              )}
              <button onClick={() => openStatement(viewingContact)} className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1 shadow-sm">
                <MessageCircle size={14} /> كشف حساب 📜
              </button>
              <button
                onClick={() => {
                  setStatementContact(viewingContact);
                  setTimeout(() => printStatementThermal(), 50);
                }}
                className="py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1"
              >
                🖨️ طباعة حرارية
              </button>
              <button onClick={(e) => openEditModal(viewingContact, e)} className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-black text-xs flex items-center justify-center gap-1 border">
                <Edit2 size={14} /> تعديل ✏️
              </button>
            </div>
          </div>

          <div className="glass-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-800 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600" />
                سجل الأوصال والتعاملات المباشرة ({viewingContactRecords.length} وصل)
              </h3>
              <button
                type="button"
                onClick={async () => {
                  toast('🔄 جارٍ جلب وتحديث الأوصال من السحابة...', 'info');
                  const res = await syncStoreWithVercelCloud();
                  if (res && res.success) {
                    toast('✅ تم تحديث الأوصال بنجاح!', 'success');
                    const freshContacts: Contact[] = getLocalData('tajer_smart_contacts_v1', []);
                    const freshTx: Transaction[]   = getLocalData('tajer_smart_transactions_v1', []);
                    setContacts(freshContacts);
                    setTransactions(freshTx);
                    setReceipts(getReceipts());
                    if (viewingContact) {
                      const updated = freshContacts.find(c => c.id === viewingContact.id);
                      if (updated) setViewingContact(updated);
                    }
                  }
                }}
                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-black flex items-center gap-1 transition-all shadow-sm"
                title="تحديث الأوصال من السحابة"
              >
                <RefreshCw size={12} />
                <span>تحديث السحاب 🔄</span>
              </button>
            </div>

            {viewingContactRecords.length === 0 ? (
              <p className="text-xs text-slate-400 font-bold p-4 bg-slate-50 rounded-xl text-center">لا توجد عمليات بيع أو شراء مدونة بعد لهذا الشخص</p>
            ) : (
              <div className="space-y-3">
                {viewingContactRecords.map(record => {
                  const rObj = record.receipt;
                  const isSale = rObj.receipt_type === 'SALE';
                  const isPurchase = rObj.receipt_type === 'PURCHASE';
                  const isDirectDebt = rObj.receipt_type === 'DIRECT_DEBT';
                  const isPayment = rObj.receipt_type === 'DEBT_PAYMENT';

                  const badgeClass = isSale
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    : isPurchase
                    ? 'text-indigo-700 bg-indigo-50 border-indigo-200'
                    : isDirectDebt
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : isPayment
                    ? 'text-amber-700 bg-amber-50 border-amber-200'
                    : 'text-slate-700 bg-slate-50 border-slate-200';

                  const badgeText = isSale
                    ? '🧾 وصل بيع'
                    : isPurchase
                    ? '🧾 وصل شراء'
                    : isDirectDebt
                    ? '📌 دين مباشر'
                    : isPayment
                    ? '💵 تسديد دين'
                    : '🧾 وصل';

                  return (
                    <div key={record.id} className="p-3.5 rounded-2xl bg-white border-2 border-slate-200 shadow-sm space-y-2.5">
                      {/* رأس الوصل الحراري */}
                      <div className="border-b border-slate-200 pb-2.5 space-y-2">
                        {/* السطر الأول: نوع الوصل، رقمه وتاريخه */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 font-black text-xs min-w-0">
                            <span className={`${badgeClass} px-2 py-0.5 rounded-md border shrink-0 text-[11px]`}>
                              {badgeText}
                            </span>
                            <span className="font-mono text-slate-600 text-[11px] font-bold truncate">
                              #{record.id.length > 14 ? record.id.slice(-10) : record.id}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-bold bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 shrink-0">
                            📅 {formatDateLatin(record.date)}
                          </span>
                        </div>

                        {/* السطر الثاني: أزرار الإجراءات الأربعة تملأ العرض بنظام مرن داخل حدود الشاشة 100% */}
                        <div className="flex items-center gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={() => printThermalReceipt(rObj)}
                            className="flex-1 py-1.5 px-1 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-black flex items-center justify-center gap-1 shadow-sm transition-all touch-active"
                            title="طباعة الوصل الحراري"
                          >
                            <Printer size={13} className="shrink-0" />
                            <span>طباعة 🖨️</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewingReceiptForModal(rObj)}
                            className="flex-1 py-1.5 px-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 shadow-sm transition-all touch-active"
                            title="معاينة الوصل"
                          >
                            <Eye size={13} className="shrink-0" />
                            <span>معاينة 👁️</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const txToEdit: Transaction = record.rawTx || {
                                id: record.id,
                                tx_type: rObj.receipt_type === 'PURCHASE' ? 'PURCHASE' : 'SALE',
                                contact_id: viewingContact.id,
                                contact_name: viewingContact.name,
                                total_amount: rObj.total_amount || 0,
                                paid_amount: rObj.paid_amount || 0,
                                debt_amount: rObj.debt_amount || 0,
                                previous_balance: rObj.previous_balance,
                                final_balance: rObj.final_balance,
                                status: (rObj.debt_amount || 0) === 0 ? 'PAID' : (rObj.paid_amount || 0) > 0 ? 'PARTIAL' : 'DEBT',
                                notes: rObj.note,
                                items: rObj.items || [],
                                created_at: rObj.created_at || record.date,
                              };
                              setEditingTx(txToEdit);
                            }}
                            className="flex-1 py-1.5 px-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 shadow-sm transition-all touch-active"
                            title="تعديل الوصل"
                          >
                            <Pencil size={13} className="shrink-0" />
                            <span>تعديل ✏️</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReceipt(record.id)}
                            className="flex-1 py-1.5 px-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 shadow-sm transition-all touch-active"
                            title="حذف الوصل"
                          >
                            <Trash2 size={13} className="shrink-0" />
                            <span>حذف 🗑️</span>
                          </button>
                        </div>
                      </div>

                      {/* 📊 جدول تفاصيل المواد 5 أعمدة إذا وجدت */}
                      {rObj.items && rObj.items.length > 0 ? (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 max-w-full">
                          <table className="w-full text-right text-[11px]">
                            <thead className="bg-slate-100/80 text-slate-700 font-black border-b border-slate-200">
                              <tr>
                                <th className="p-1.5 text-right">المنتج</th>
                                <th className="p-1.5 text-center">كرتونة</th>
                                <th className="p-1.5 text-center">حبة</th>
                                <th className="p-1.5 text-center">السعر</th>
                                <th className="p-1.5 text-left">المجموع</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-semibold text-slate-800">
                              {rObj.items.map((item, idx) => {
                                const cap = item.pack_quantity || 1;
                                const isPack = item.unit_type === 'pack' || (item.packs_count !== undefined && item.packs_count > 0) || cap > 1;
                                const packs = isPack ? (item.packs_count ?? Math.floor((item.quantity || 0) / cap)) : 0;
                                const loose = isPack ? (item.loose_count ?? ((item.quantity || 0) % cap)) : item.quantity;
                                const loosePrice = isPack ? ((item.unit_price || 0) / cap) : item.unit_price;
                                const lineTotal = isPack
                                  ? (packs * (item.unit_price || 0)) + (loose * loosePrice)
                                  : ((item.quantity || 0) * (item.unit_price || 0));

                                return (
                                  <tr key={idx} className="hover:bg-slate-50/50">
                                    <td className="p-1.5 font-bold text-slate-900">{item.product_name}</td>
                                    <td className="p-1.5 text-center font-black tabnum text-indigo-700">{isPack ? `${packs} 📦` : '-'}</td>
                                    <td className="p-1.5 text-center font-black tabnum text-emerald-700">{loose > 0 || !isPack ? `${loose} 🥛` : '-'}</td>
                                    <td className="p-1.5 text-center font-black tabnum">{fmt(item.unit_price || 0)}</td>
                                    <td className="p-1.5 text-left font-black tabnum text-slate-900">{fmt(lineTotal)} د.ج</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : isPayment ? (
                        <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 font-bold">
                          💵 وصل تسديد دين بقيمة: {fmt(rObj.paid_amount || rObj.total_amount || 0)} د.ج
                          {rObj.note ? ` — ملاحظة: ${rObj.note}` : ''}
                        </div>
                      ) : isDirectDebt ? (
                        <div className="p-2.5 bg-rose-50 rounded-xl border border-rose-200 text-xs text-rose-900 font-bold">
                          📌 وصل دين مباشر بقيمة: {fmt(rObj.debt_amount || rObj.total_amount || 0)} د.ج
                          {rObj.note ? ` — ملاحظة: ${rObj.note}` : ''}
                        </div>
                      ) : null}

                      {/* ملخص الحساب والأرقام */}
                      <div className="flex items-center justify-between pt-1 text-xs border-t border-slate-100 font-bold bg-slate-50 p-2 rounded-xl flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <span className="text-slate-600">الإجمالي: <strong className="tabnum text-slate-900 text-sm">{fmt(rObj.total_amount ?? 0)} د.ج</strong></span>
                          <span className="text-emerald-700">المدفوع: <strong className="tabnum">{fmt(rObj.paid_amount ?? 0)} د.ج</strong></span>
                        </div>
                        {(rObj.debt_amount ?? 0) > 0 && (
                          <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                            الدين: <strong className="tabnum">{fmt(rObj.debt_amount ?? 0)} د.ج</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ══ 👥 القائمة الرئيسية للأشخاص ══ */
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" strokeWidth={2.5} />
              <input type="text" placeholder="ابحث بالاسم، الهاتف، المكان..."
                value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="form-input pr-9" />
            </div>
            <button onClick={openAddModal} className="btn btn-primary shrink-0 gap-1.5 py-2.5 px-4">
              <UserPlus size={18} strokeWidth={2.5} />
              <span className="hidden sm:inline">إضافة</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setFilterType('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${filterType === 'all' ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-600'}`}>
                الكل ({contacts.length})
              </button>
              <button onClick={() => setFilterType('customer')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${filterType === 'customer' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600'}`}>
                الزبائن 👥
              </button>
              <button onClick={() => setFilterType('supplier')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${filterType === 'supplier' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600'}`}>
                الموردين 🚚
              </button>
            </div>

            {availableCategories.length > 0 && (
              <div className="flex flex-wrap gap-1 items-center">
                <span className="text-[10px] font-bold text-slate-400 ml-1">النشاط:</span>
                <button onClick={() => setFilterCategory('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${filterCategory === 'all' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                  كل الأنشطة
                </button>
                {availableCategories.map(cat => (
                  <button key={cat} onClick={() => setFilterCategory(cat!)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${filterCategory === cat ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── شبكة كروت الأشخاص متجاوبة مع الهواتف والتابلات والكمبيوتر ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.length === 0 ? (
              <div className="empty-state">
                <Users size={40} className="opacity-25" />
                <p className="font-bold text-sm">
                  {searchQuery ? 'لا يوجد شخص مطابق للبحث' : 'لا يوجد أشخاص بعد — أضف أول شخص!'}
                </p>
              </div>
            ) : (
              filtered.map(c => {
                const isSupplier  = c.type === 'supplier';
                const hasDebt     = c.balance > 0;
                const hasCredit   = c.balance < 0;
                const isSettled   = c.balance === 0;
                const isOverLimit = c.credit_limit && c.balance > c.credit_limit;

                return (
                  <div
                    key={c.id}
                    onClick={() => setViewingContact(c)}
                    className="glass-card p-4 space-y-3 cursor-pointer hover:border-emerald-400 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="avatar w-13 h-13 text-xl relative"
                        style={{ width: 52, height: 52, background: avatarGrad(c.name) }}
                      >
                        {c.photo_url
                          ? <img src={c.photo_url} alt={c.name} className="w-full h-full object-cover rounded-full" />
                          : c.name.charAt(0)
                        }
                        <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full bg-white border flex items-center justify-center text-[10px]">
                          {isSupplier ? '🚚' : '👥'}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-black text-slate-900 text-base leading-snug break-words">{c.name}</h3>
                          {c.category && (
                            <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-bold shrink-0">
                              {c.category}
                            </span>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-2 mt-1">
                          <p className="text-xs text-slate-500 font-semibold flex items-center gap-1">
                            <Phone size={11} className="text-slate-400 shrink-0" />
                            {c.phone || 'بدون هاتف'}
                          </p>
                          {c.location && (
                            <p className="text-xs text-emerald-700 font-bold flex items-center gap-0.5 truncate bg-emerald-50 px-1.5 py-0.5 rounded">
                              <MapPin size={10} className="shrink-0" />
                              {c.location}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-left">
                        {hasDebt && (
                          <div className="px-2.5 py-1 rounded-xl bg-rose-50 border border-rose-200 text-center">
                            <p className="text-[10px] font-black text-rose-700">نطالبه بمبلغ 📥</p>
                            <p className="font-black text-sm tabnum text-rose-800">{fmt(c.balance)} <span className="text-[9px]">د.ج</span></p>
                          </div>
                        )}
                        {hasCredit && (
                          <div className="px-2.5 py-1 rounded-xl bg-blue-50 border border-blue-200 text-center">
                            <p className="text-[10px] font-black text-blue-700">يطالبنا بمبلغ 📤</p>
                            <p className="font-black text-sm tabnum text-blue-800">{fmt(Math.abs(c.balance))} <span className="text-[9px]">د.ج</span></p>
                          </div>
                        )}
                        {isSettled && <span className="badge badge-success">✅ مصفى</span>}
                      </div>
                    </div>

                    {isOverLimit && (
                      <div className="bg-amber-50 border border-amber-300 p-2 rounded-xl flex items-center gap-2 text-amber-800 text-xs font-bold">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>تجاوز سقف الدين المحدد ({fmt(c.credit_limit!)} د.ج)!</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs font-bold text-emerald-600">
                      <div className="flex items-center gap-2">
                        <button onClick={(e) => openEditModal(c, e)} className="p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 flex items-center gap-1">
                          <Edit2 size={13} /> تعديل
                        </button>
                        <button onClick={(e) => handleDeleteContact(c.id, e)} className="p-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 flex items-center gap-1">
                          <Trash2 size={13} /> حذف
                        </button>
                      </div>
                      <span>فتح الملف الكامل والحركة 👈</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ══ Modal إضافة / تعديل شخص ══ */}
      {showAddModal && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setShowAddModal(false); }}>
          <div className="modal-sheet">
            <div className="modal-handle" />
            <div className="modal-header">
              <h3 className="font-black text-slate-800 text-base">
                {editingContact ? 'تعديل بيانات الشخص' : 'إضافة زبون أو مورد جديد'}
              </h3>
              <button onClick={() => setShowAddModal(false)} className="btn btn-ghost p-2 rounded-xl">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveContact} className="modal-body space-y-4">
              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">👤 الاسم الكامل *</label>
                <input type="text" required placeholder="مثال: أحمد علي..."
                  value={name} onChange={e => setName(e.target.value)} className="form-input" />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">📱 رقم الهاتف</label>
                <input type="tel" placeholder="0550123456"
                  value={phone} onChange={e => setPhone(e.target.value)} className="form-input" />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">🏷️ نوع التجارة / النشاط</label>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  {QUICK_CATEGORIES.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`py-2 px-2 rounded-xl text-xs font-black border transition-all ${category === cat ? 'bg-emerald-600 text-white border-transparent' : 'bg-slate-100 text-slate-700 border-slate-200'}`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                {category === 'أخرى' && (
                  <input
                    type="text"
                    required
                    placeholder="اكتب نوع النشاط (مثلاً: خردوات، أواني...)"
                    value={customCategory}
                    onChange={e => setCustomCategory(e.target.value)}
                    className="form-input mt-1"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">📍 مكان المحل / العنوان (اختياري)</label>
                <input type="text" placeholder="السوق المركزي، المحل 14..."
                  value={location} onChange={e => setLocation(e.target.value)} className="form-input" />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">⚠️ سقف الدين المسموح به (د.ج)</label>
                <input type="number" min="0" placeholder="مثال: 50,000"
                  value={creditLimit || ''} onChange={e => setCreditLimit(+e.target.value)} className="form-input tabnum" />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-1.5">📷 صورة الشخص / المحل</label>
                <div className="flex items-center gap-3">
                  <label htmlFor="contact-photo-upload" className="flex-1 py-3 px-3 border-2 border-dashed border-emerald-300 rounded-2xl bg-emerald-50 text-emerald-800 text-xs font-black flex items-center justify-center gap-2 cursor-pointer touch-active">
                    <Camera className="w-4 h-4 text-emerald-600" />
                    <span>التقاط أو اختيار صورة من المعرض</span>
                  </label>
                  <input id="contact-photo-upload" type="file" accept="image/*" onChange={handleImageFileChange} className="hidden" />
                  {photoUrl && <img src={photoUrl} alt="معاينة" className="w-12 h-12 rounded-xl object-cover border shrink-0" />}
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-600 mb-2">نوع الجهة *</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { val: 'customer' as const, label: 'زبون 👤', emoji: '👥' },
                    { val: 'supplier' as const, label: 'مورد 🚚', emoji: '🚚' },
                  ].map(t => (
                    <button key={t.val} type="button" onClick={() => setType(t.val)}
                      className={`py-2.5 rounded-xl font-black text-xs border ${type === t.val ? 'bg-emerald-600 text-white border-transparent' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <label className="block text-xs font-black text-slate-700">💰 الرصيد الابتدائي (إن وجد)</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setBalanceDirection('customer_owes')}
                    className={`py-2 px-2 rounded-xl text-xs font-black border ${balanceDirection === 'customer_owes' ? 'bg-rose-600 text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'}`}>
                    🟢 نطالبه بمبلغ (يدفع لي 📥)
                  </button>
                  <button type="button" onClick={() => setBalanceDirection('we_owe_customer')}
                    className={`py-2 px-2 rounded-xl text-xs font-black border ${balanceDirection === 'we_owe_customer' ? 'bg-blue-600 text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'}`}>
                    🔴 يطالبنا بمبلغ (أسدد له 📤)
                  </button>
                </div>
                <input type="number" min="0" placeholder="المبلغ (د.ج)"
                  value={initialBalance || ''} onChange={e => setInitialBalance(Math.abs(+e.target.value))}
                  className="form-input text-center font-black text-lg tabnum" />
              </div>

              <button type="submit" className="btn btn-primary w-full py-4 text-base shadow-md">
                حفظ بيانات الشخص 💾
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══ Modal معاينة كشف الحساب ══ */}
      {showStatementModal && statementContact && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setShowStatementModal(false); }}>
          <div className="modal-sheet">
            <div className="modal-handle" />
            <div className="modal-header">
              <h3 className="font-black text-slate-800 text-base">معاينة كشف الحساب</h3>
              <button onClick={() => setShowStatementModal(false)} className="btn btn-ghost p-2 rounded-xl">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body space-y-4">
              <div className="p-4 bg-slate-900 text-slate-100 rounded-2xl font-mono text-xs leading-relaxed whitespace-pre-wrap shadow-inner border border-slate-800">
                {generateAccountStatementText(statementContact.name, statementContact.balance, [])}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={printStatementThermal}
                  className="col-span-2 py-3 bg-slate-900 text-white rounded-xl font-black text-xs flex items-center justify-center gap-2"
                >
                  🖨️ طباعة كشف الحساب حرارياً (بلوتوث / POS)
                </button>
                {statementContact.phone ? (
                  <a
                    href={createWhatsAppLink(statementContact.phone, generateAccountStatementText(statementContact.name, statementContact.balance, []))}
                    target="_blank" rel="noreferrer"
                    className="py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 touch-active shadow-md"
                  >
                    <MessageCircle size={16} />
                    إرسال واتساب 📲
                  </a>
                ) : (
                  <p className="col-span-2 text-xs text-rose-600 font-bold text-center p-2 bg-rose-50 rounded-xl">
                    ⚠️ أضف رقم هاتف للشخص لتمكين الإرسال المباشر
                  </p>
                )}

                <button
                  onClick={copyStatementText}
                  className="py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 touch-active border border-slate-200"
                >
                  {copiedStatement ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                  {copiedStatement ? 'تم النسخ!' : 'نسخ النص 📋'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ══ مودال البيع السريع لزبون محدد ══ */}
      <QuickSaleModal
        isOpen={showQuickSale}
        initialCustomerId={quickSaleCustomerId}
        onClose={() => setShowQuickSale(false)}
        onSuccess={() => {
          setContacts(getLocalData('tajer_smart_contacts_v1', []));
          setTransactions(getLocalData('tajer_smart_transactions_v1', []));
          setReceipts(getReceipts());
          if (viewingContact) {
            const updated = getLocalData('tajer_smart_contacts_v1', []).find((x: Contact) => x.id === viewingContact.id);
            if (updated) setViewingContact(updated);
          }
        }}
      />

      {/* ══ مودال تعديل الوصل ══ */}
      {editingTx && (
        <EditTransactionModal
          transaction={editingTx}
          products={products}
          onClose={() => setEditingTx(null)}
          onSaved={() => {
            const freshProducts: Product[] = getLocalData('tajer_smart_products_v1', []);
            const freshContacts: Contact[] = getLocalData('tajer_smart_contacts_v1', []);
            const freshTx: Transaction[]   = getLocalData('tajer_smart_transactions_v1', []);
            setProducts(freshProducts);
            setContacts(freshContacts);
            setTransactions(freshTx);
            setReceipts(getReceipts());
            if (viewingContact) {
              const updated = freshContacts.find(x => x.id === viewingContact.id);
              if (updated) setViewingContact(updated);
            }
          }}
        />
      )}

      {/* ══ مودال معاينة الوصل الحراري ══ */}
      {viewingReceiptForModal && (
        <ReceiptViewModal
          receipt={viewingReceiptForModal}
          onClose={() => setViewingReceiptForModal(null)}
        />
      )}
    </div>
  );
}
