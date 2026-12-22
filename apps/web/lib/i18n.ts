'use client';

export type Language = 'en' | 'ar';

export interface Translations {
  appName: string;
  appSubtitle: string;
  overview: string;
  accountingLedger: string;
  organization: string;
  usersRoles: string;
  securityMfa: string;
  auditLog: string;
  interactiveGridDemo: string;
  apiReference: string;
  signOut: string;
  signIn: string;
  search: string;
  filter: string;
  reset: string;
  save: string;
  cancel: string;
  delete: string;
  edit: string;
  open: string;
  close: string;
  confirm: string;
  create: string;
  actions: string;
  refresh: string;
  exportCsv: string;
  exportJson: string;
  
  // Oracle APEX Interactive Grid specific
  igSearchPlaceholder: string;
  igAddRow: string;
  igSave: string;
  igRevert: string;
  igDuplicate: string;
  igDeleteRow: string;
  igColumns: string;
  igFilter: string;
  igSort: string;
  igAggregate: string;
  igFormat: string;
  igDownload: string;
  igUnsavedChanges: string;
  igRowCount: string;
  igShowingRows: string;
  igNoRecords: string;
  igEditModeHint: string;
  igRowAdded: string;
  igRowModified: string;
  igRowDeleted: string;
  igTotalSum: string;
  igAverage: string;
  igBalanced: string;
  igOutOfBalance: string;

  // Ledger
  chartOfAccounts: string;
  journals: string;
  financialReports: string;
  periodsSettings: string;
  seedStarterCoA: string;
  newAccount: string;
  newJournalEntry: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  normalBalance: string;
  postingAllowed: string;
  status: string;
  debit: string;
  credit: string;
  balance: string;
  draft: string;
  submitted: string;
  approved: string;
  posted: string;
  reversed: string;
  submitForApproval: string;
  approve: string;
  reject: string;
  reverse: string;
  segregationOfDutiesWarning: string;

  // Security
  passwordVerificationTitle: string;
  passwordVerificationDesc: string;
  passwordPlaceholder: string;
  verifyAndApply: string;
  sessionTimeoutWarning: string;
  extendSession: string;
  secondsRemaining: string;
  hashChainVerified: string;
  verifyChainIntegrity: string;
}

export const translations: Record<Language, Translations> = {
  en: {
    appName: 'Momken Financial Core',
    appSubtitle: 'Enterprise Financial Platform & APEX Ledger',
    overview: 'Overview',
    accountingLedger: 'Accounting & Ledger',
    organization: 'Organization',
    usersRoles: 'Users & Roles',
    securityMfa: 'Security & MFA',
    auditLog: 'Audit Log',
    interactiveGridDemo: 'Interactive Grid Studio',
    apiReference: 'API Reference',
    signOut: 'Sign Out',
    signIn: 'Sign In',
    search: 'Search…',
    filter: 'Filter',
    reset: 'Reset',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    open: 'Open',
    close: 'Close',
    confirm: 'Confirm',
    create: 'Create',
    actions: 'Actions',
    refresh: 'Refresh',
    exportCsv: 'Export CSV',
    exportJson: 'Export JSON',

    igSearchPlaceholder: 'Search all columns…',
    igAddRow: 'Add Row',
    igSave: 'Save',
    igRevert: 'Revert',
    igDuplicate: 'Duplicate',
    igDeleteRow: 'Delete',
    igColumns: 'Columns',
    igFilter: 'Filter',
    igSort: 'Sort',
    igAggregate: 'Aggregate',
    igFormat: 'Format',
    igDownload: 'Download',
    igUnsavedChanges: 'unsaved change(s)',
    igRowCount: 'rows',
    igShowingRows: 'Showing',
    igNoRecords: 'No records found matching current criteria.',
    igEditModeHint: 'Double-click or press Enter on any cell to edit in-line. Tab advances.',
    igRowAdded: 'New',
    igRowModified: 'Modified',
    igRowDeleted: 'Marked for deletion',
    igTotalSum: 'Total',
    igAverage: 'Average',
    igBalanced: 'Balanced',
    igOutOfBalance: 'Out of balance by',

    chartOfAccounts: 'Chart of Accounts',
    journals: 'Journals',
    financialReports: 'Financial Reports',
    periodsSettings: 'Periods & Settings',
    seedStarterCoA: 'Seed Starter CoA',
    newAccount: 'New Account',
    newJournalEntry: 'New Journal Entry',
    accountCode: 'Code',
    accountName: 'Account Name',
    accountType: 'Type',
    normalBalance: 'Normal Balance',
    postingAllowed: 'Posting',
    status: 'Status',
    debit: 'Debit',
    credit: 'Credit',
    balance: 'Balance',
    draft: 'Draft',
    submitted: 'Submitted',
    approved: 'Approved',
    posted: 'Posted',
    reversed: 'Reversed',
    submitForApproval: 'Submit',
    approve: 'Approve',
    reject: 'Reject',
    reverse: 'Reverse',
    segregationOfDutiesWarning: 'Segregation of Duties: Creator cannot approve their own entry.',

    passwordVerificationTitle: 'Security Confirmation',
    passwordVerificationDesc: 'Please confirm your administrator password before applying changes to permissions.',
    passwordPlaceholder: 'Enter your password',
    verifyAndApply: 'Verify & Apply',
    sessionTimeoutWarning: 'Your active session will expire soon due to inactivity.',
    extendSession: 'Extend Session',
    secondsRemaining: 'seconds remaining',
    hashChainVerified: 'Cryptographic hash-chain verified',
    verifyChainIntegrity: 'Verify Chain Integrity',
  },
  ar: {
    appName: 'ممكن المالي الأساسي',
    appSubtitle: 'المنصة المالية المؤسسية وشبكة APEX التفاعلية',
    overview: 'نظرة عامة',
    accountingLedger: 'المحاسبة والأستاذ',
    organization: 'الهيكل التنظيمي',
    usersRoles: 'المستخدمون والأدوار',
    securityMfa: 'الأمان والمصادقة',
    auditLog: 'سجل التدقيق',
    interactiveGridDemo: 'استوديو الشبكة التفاعلية',
    apiReference: 'مرجع API',
    signOut: 'تسجيل الخروج',
    signIn: 'تسجيل الدخول',
    search: 'بحث…',
    filter: 'تصفية',
    reset: 'إعادة تعيين',
    save: 'حفظ',
    cancel: 'إلغاء',
    delete: 'حذف',
    edit: 'تعديل',
    open: 'فتح',
    close: 'إغلاق',
    confirm: 'تأكيد',
    create: 'إنشاء',
    actions: 'الإجراءات',
    refresh: 'تحديث',
    exportCsv: 'تصدير CSV',
    exportJson: 'تصدير JSON',

    igSearchPlaceholder: 'البحث في كافة الأعمدة…',
    igAddRow: 'إضافة صف',
    igSave: 'حفظ',
    igRevert: 'تراجع',
    igDuplicate: 'تكرار',
    igDeleteRow: 'حذف',
    igColumns: 'الأعمدة',
    igFilter: 'تصفية',
    igSort: 'ترتيب',
    igAggregate: 'تجميع الحسابات',
    igFormat: 'تنسيق',
    igDownload: 'تنزيل',
    igUnsavedChanges: 'تغيير غير محفوظ',
    igRowCount: 'صفوف',
    igShowingRows: 'عرض',
    igNoRecords: 'لا توجد سجلات تطابق المعايير المحددة.',
    igEditModeHint: 'انقر نقرًا مزدوجًا أو اضغط Enter لتحرير أي خلية مباشرة. اضغط Tab للتنقل.',
    igRowAdded: 'جديد',
    igRowModified: 'معدّل',
    igRowDeleted: 'محدد للحذف',
    igTotalSum: 'الإجمالي',
    igAverage: 'المتوسط',
    igBalanced: 'متوازن',
    igOutOfBalance: 'غير متوازن بمقدار',

    chartOfAccounts: 'دليل الحسابات',
    journals: 'القيود اليومية',
    financialReports: 'التقارير المالية',
    periodsSettings: 'الفترات والإعدادات',
    seedStarterCoA: 'توليد دليل الحسابات الأولي',
    newAccount: 'حساب جديد',
    newJournalEntry: 'قيد يومية جديد',
    accountCode: 'الرمز',
    accountName: 'اسم الحساب',
    accountType: 'النوع',
    normalBalance: 'الرصيد الطبيعي',
    postingAllowed: 'قابلية الترحيل',
    status: 'الحالة',
    debit: 'مدين',
    credit: 'دائن',
    balance: 'الرصيد',
    draft: 'مسودة',
    submitted: 'مقدم للاعتماد',
    approved: 'معتمد',
    posted: 'مرحل',
    reversed: 'معكوس',
    submitForApproval: 'تقديم',
    approve: 'اعتماد',
    reject: 'رفض',
    reverse: 'عكس القيد',
    segregationOfDutiesWarning: 'فصل المهام: لا يمكن لمنشئ القيد اعتماده بنفسه.',

    passwordVerificationTitle: 'تأكيد الأمان',
    passwordVerificationDesc: 'يرجى إدخال كلمة مرور المسؤول قبل تطبيق التغييرات على الصلاحيات الحساسة.',
    passwordPlaceholder: 'أدخل كلمة المرور',
    verifyAndApply: 'تحقق وتطبيق',
    sessionTimeoutWarning: 'ستنتهي صلاحية جلستك قريبًا بسبب عدم النشاط.',
    extendSession: 'تمديد الجلسة',
    secondsRemaining: 'ثانية متبقية',
    hashChainVerified: 'تم التحقق من سلامة السلسلة التشفيرية للتدقيق',
    verifyChainIntegrity: 'التحقق من سلامة السلسلة',
  },
};
