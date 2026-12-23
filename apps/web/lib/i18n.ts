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
  journalWorkbench: string;
  apiReference: string;
  signOut: string;
  signingOut: string;
  signIn: string;
  search: string;
  filter: string;
  reset: string;
  save: string;
  saving: string;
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
  printPdf: string;
  home: string;
  loading: string;
  activeCompany: string;
  allStatuses: string;
  clearAll: string;
  viewDetails: string;
  apply: string;
  none: string;
  total: string;
  totals: string;
  period: string;
  allPeriods: string;
  fromDate: string;
  toDate: string;

  // Oracle APEX Interactive Grid
  igSearchPlaceholder: string;
  igAddRow: string;
  igSave: string;
  igRevert: string;
  igDuplicate: string;
  igDeleteRow: string;
  igRestoreRow: string;
  igColumns: string;
  igFilter: string;
  igSavedViews: string;
  igSaveView: string;
  igViewNamePlaceholder: string;
  igDefaultView: string;
  igDeleteView: string;
  igSort: string;
  igAggregate: string;
  igFormat: string;
  igDownload: string;
  igUnsavedChanges: string;
  igRowCount: string;
  igShowingRows: string;
  igOf: string;
  igNoRecords: string;
  igEditModeHint: string;
  igRowAdded: string;
  igRowModified: string;
  igRowDeleted: string;
  igTotalSum: string;
  igAverage: string;
  igBalanced: string;
  igOutOfBalance: string;
  igValidationErrors: string;
  igVisibleColumns: string;
  igFilterBy: string;
  igMatchingText: string;
  igApplyFilter: string;
  igContains: string;

  // Dashboard
  dashboardTitle: string;
  dashboardSubtitle: string;
  netIncome: string;
  totalRevenue: string;
  totalExpenses: string;
  totalAssets: string;
  totalLiabilities: string;
  totalEquity: string;
  openPeriods: string;
  pendingReview: string;
  revenueExpenseTrend: string;
  revenueExpenseTrendSubtitle: string;
  noTrendData: string;
  recentJournals: string;
  quickActions: string;
  manageLedger: string;
  openWorkbench: string;
  fiscalYearLabel: string;

  // Ledger
  ledgerPageTitle: string;
  ledgerPageSubtitle: string;
  chartOfAccounts: string;
  journals: string;
  financialReports: string;
  periodsSettings: string;
  seedStarterCoA: string;
  seeding: string;
  newAccount: string;
  newJournalEntry: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  normalBalance: string;
  postingAllowed: string;
  postable: string;
  headerOnly: string;
  active: string;
  archived: string;
  status: string;
  debit: string;
  credit: string;
  balance: string;
  openingBalance: string;
  closingBalance: string;
  runningBalance: string;
  draft: string;
  submitted: string;
  approved: string;
  posted: string;
  reversed: string;
  submitForApproval: string;
  approve: string;
  reject: string;
  post: string;
  reverse: string;
  editDraft: string;
  deleteDraft: string;
  segregationOfDutiesWarning: string;
  journalRegister: string;
  journalDetailTitle: string;
  journalLines: string;
  journalAuditTrail: string;
  journalEntryDate: string;
  journalDescription: string;
  journalReference: string;
  currency: string;
  linesCount: string;
  saveDraft: string;
  saveAndSubmit: string;
  updateDraft: string;
  addLine: string;
  autoBalance: string;
  balanceDiff: string;
  selectedCount: string;
  bulkSubmit: string;
  bulkApprove: string;
  bulkPost: string;
  clearSelection: string;
  rejectReasonLabel: string;
  reversalReasonLabel: string;
  reversalDateLabel: string;
  confirmReject: string;
  confirmReverse: string;
  confirmDeleteDraft: string;
  workbenchTitle: string;
  workbenchSubtitle: string;
  editingDraftBanner: string;
  backToNewEntry: string;
  noJournalsFound: string;
  trialBalance: string;
  incomeStatement: string;
  balanceSheet: string;
  generalLedgerDrilldown: string;
  selectAccountPrompt: string;
  noMovements: string;
  accountingEquation: string;
  balancedBadge: string;
  outOfBalanceBadge: string;
  financeSettings: string;
  baseCurrency: string;
  decimalPlaces: string;
  fiscalYearStartMonth: string;
  requireJournalApproval: string;
  generateFiscalYear: string;
  generating: string;
  reopen: string;
  lock: string;
  viewLedger: string;
  noAuditEvents: string;
  rejectionReason: string;
  createdBy: string;
  submittedAt: string;
  approvedAt: string;
  postedAt: string;

  // Other pages headings
  orgTitle: string;
  orgSubtitle: string;
  usersTitle: string;
  usersSubtitle: string;
  securityTitle: string;
  securitySubtitle: string;
  auditTitle: string;
  auditSubtitle: string;

  // Security & Session
  passwordVerificationTitle: string;
  passwordVerificationDesc: string;
  passwordPlaceholder: string;
  verifyAndApply: string;
  sessionTimeoutWarning: string;
  extendSession: string;
  secondsRemaining: string;
  hashChainVerified: string;
  verifyChainIntegrity: string;

  // Keyboard shortcuts
  scTitle: string;
  scSubtitle: string;
  scCategoryWorkbench: string;
  scCategoryRows: string;
  scCategoryNavigation: string;
  scHelp: string;
  scEditCell: string;
  scSearch: string;
  scAddRow: string;
  scDuplicateRow: string;
  scAutoBalance: string;
  scDeleteRow: string;
  scSaveDraft: string;
  scSaveSubmit: string;
  scNavigate: string;
  scCommitDown: string;
  scNextCell: string;
  scCancel: string;
  scButtonLabel: string;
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
    interactiveGridDemo: 'Journal Workbench',
    journalWorkbench: 'Journal Workbench',
    apiReference: 'API Reference',
    signOut: 'Sign Out',
    signingOut: 'Signing out…',
    signIn: 'Sign In',
    search: 'Search…',
    filter: 'Filter',
    reset: 'Reset',
    save: 'Save',
    saving: 'Saving…',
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
    printPdf: 'Print / PDF',
    home: 'Home',
    loading: 'Loading…',
    activeCompany: 'Active company',
    allStatuses: 'All statuses',
    clearAll: 'Clear all',
    viewDetails: 'Details',
    apply: 'Apply',
    none: 'None',
    total: 'Total',
    totals: 'Totals',
    period: 'Period',
    allPeriods: 'All periods',
    fromDate: 'From date',
    toDate: 'To date',

    igSearchPlaceholder: 'Search all columns…',
    igAddRow: 'Add Row',
    igSave: 'Save',
    igRevert: 'Revert',
    igDuplicate: 'Duplicate',
    igDeleteRow: 'Delete',
    igRestoreRow: 'Restore',
    igColumns: 'Columns',
    igFilter: 'Filter',
    igSavedViews: 'Views',
    igSaveView: 'Save View',
    igViewNamePlaceholder: 'View name (e.g. Open Assets)',
    igDefaultView: 'Default View',
    igDeleteView: 'Remove',
    igSort: 'Sort',
    igAggregate: 'Aggregate',
    igFormat: 'Format',
    igDownload: 'Export',
    igUnsavedChanges: 'unsaved change(s)',
    igRowCount: 'rows',
    igShowingRows: 'Showing',
    igOf: 'of',
    igNoRecords: 'No records found matching current criteria.',
    igEditModeHint: 'Use arrow keys to navigate, Enter to edit/commit, Tab to advance, Esc to cancel.',
    igRowAdded: 'New',
    igRowModified: 'Modified',
    igRowDeleted: 'Marked for deletion',
    igTotalSum: 'Total',
    igAverage: 'Average',
    igBalanced: 'Balanced',
    igOutOfBalance: 'Diff',
    igValidationErrors: 'Please fix highlighted validation errors before saving.',
    igVisibleColumns: 'Visible Columns',
    igFilterBy: 'Filter by',
    igMatchingText: 'Matching text…',
    igApplyFilter: 'Apply Filter',
    igContains: 'contains',

    dashboardTitle: 'Financial Command Center',
    dashboardSubtitle: 'Real-time multi-company ledger snapshot, approvals queue, and monthly performance.',
    netIncome: 'Net Income',
    totalRevenue: 'Revenue',
    totalExpenses: 'Expenses',
    totalAssets: 'Total Assets',
    totalLiabilities: 'Total Liabilities',
    totalEquity: 'Total Equity',
    openPeriods: 'Open Periods',
    pendingReview: 'Pending Review',
    revenueExpenseTrend: 'Revenue vs. Expense Trend',
    revenueExpenseTrendSubtitle: 'Monthly posted and reversed ledger activity for the selected fiscal year.',
    noTrendData: 'Post revenue or expense journals to populate monthly trends.',
    recentJournals: 'Recent Journal Entries',
    quickActions: 'Quick Actions',
    manageLedger: 'Open Ledger',
    openWorkbench: 'New Multi-Line Journal',
    fiscalYearLabel: 'Fiscal Year',

    ledgerPageTitle: 'Double-Entry Accounting & Ledger',
    ledgerPageSubtitle: 'Manage chart of accounts, balanced multi-line journals, maker-checker approvals, financial statements, and fiscal periods.',
    chartOfAccounts: 'Chart of Accounts',
    journals: 'Journals & Lines',
    financialReports: 'Reports & GL',
    periodsSettings: 'Periods & Settings',
    seedStarterCoA: 'Seed Starter CoA',
    seeding: 'Seeding…',
    newAccount: 'New Account',
    newJournalEntry: 'New Journal Entry',
    accountCode: 'Code',
    accountName: 'Account Name',
    accountType: 'Type',
    normalBalance: 'Normal Balance',
    postingAllowed: 'Posting',
    postable: 'Postable',
    headerOnly: 'Header only',
    active: 'Active',
    archived: 'Archived',
    status: 'Status',
    debit: 'Debit',
    credit: 'Credit',
    balance: 'Balance',
    openingBalance: 'Opening Balance',
    closingBalance: 'Closing Balance',
    runningBalance: 'Running Balance',
    draft: 'Draft',
    submitted: 'Submitted',
    approved: 'Approved',
    posted: 'Posted',
    reversed: 'Reversed',
    submitForApproval: 'Submit',
    approve: 'Approve',
    reject: 'Reject',
    post: 'Post',
    reverse: 'Reverse',
    editDraft: 'Edit Draft',
    deleteDraft: 'Delete Draft',
    segregationOfDutiesWarning: 'Segregation of Duties: Creator cannot approve their own entry.',
    journalRegister: 'Journal Register',
    journalDetailTitle: 'Journal Entry Details',
    journalLines: 'Journal Lines',
    journalAuditTrail: 'Audit Trail',
    journalEntryDate: 'Entry Date',
    journalDescription: 'Description',
    journalReference: 'Reference',
    currency: 'Currency',
    linesCount: 'lines',
    saveDraft: 'Save Draft',
    saveAndSubmit: 'Save & Submit',
    updateDraft: 'Update Draft',
    addLine: 'Add Line',
    autoBalance: 'Auto-Balance',
    balanceDiff: 'Difference',
    selectedCount: 'selected',
    bulkSubmit: 'Bulk Submit',
    bulkApprove: 'Bulk Approve',
    bulkPost: 'Bulk Post',
    clearSelection: 'Clear',
    rejectReasonLabel: 'Rejection reason',
    reversalReasonLabel: 'Reversal reason',
    reversalDateLabel: 'Reversal date',
    confirmReject: 'Confirm Reject',
    confirmReverse: 'Create Reversal',
    confirmDeleteDraft: 'Delete this draft journal permanently?',
    workbenchTitle: 'Multi-Line Journal Entry Workbench',
    workbenchSubtitle: 'Enter balanced double-entry journals directly in an Oracle APEX-style Interactive Grid with keyboard navigation and live validation.',
    editingDraftBanner: 'Editing existing draft journal',
    backToNewEntry: 'Cancel Edit',
    noJournalsFound: 'No journal entries match this filter.',
    trialBalance: 'Trial Balance',
    incomeStatement: 'Income Statement (P&L)',
    balanceSheet: 'Balance Sheet',
    generalLedgerDrilldown: 'General Ledger Activity Drilldown',
    selectAccountPrompt: 'Click any account in the Trial Balance or Chart of Accounts to inspect chronological movements and running balances.',
    noMovements: 'No posted movements found for this account and filter range.',
    accountingEquation: 'Accounting equation',
    balancedBadge: 'BALANCED',
    outOfBalanceBadge: 'OUT OF BALANCE',
    financeSettings: 'Finance Settings',
    baseCurrency: 'Base Currency',
    decimalPlaces: 'Minor Decimal Places',
    fiscalYearStartMonth: 'Fiscal Year Start Month',
    requireJournalApproval: 'Enforce Maker-Checker approval before posting journals',
    generateFiscalYear: 'Generate FY',
    generating: 'Generating…',
    reopen: 'Reopen',
    lock: 'Lock',
    viewLedger: 'GL Activity',
    noAuditEvents: 'No audit events recorded for this journal yet.',
    rejectionReason: 'Rejection reason',
    createdBy: 'Created',
    submittedAt: 'Submitted',
    approvedAt: 'Approved',
    postedAt: 'Posted',

    orgTitle: 'Organization Hierarchy',
    orgSubtitle: 'Manage companies, legal entities, and operating branches within your installation.',
    usersTitle: 'Users, Roles & Access Control',
    usersSubtitle: 'Manage company memberships, role permissions, invitations, and branch-level access scopes.',
    securityTitle: 'Security, MFA & Licensing',
    securitySubtitle: 'Manage multi-factor authentication, active sessions, password policies, and platform license.',
    auditTitle: 'Tamper-Evident Audit Log',
    auditSubtitle: 'Inspect chronologically chained events, verify cryptographic integrity, and export records.',

    passwordVerificationTitle: 'Security Confirmation',
    passwordVerificationDesc: 'Please confirm your administrator password before applying changes to permissions.',
    passwordPlaceholder: 'Enter your password',
    verifyAndApply: 'Verify & Apply',
    sessionTimeoutWarning: 'Your active session will expire soon due to inactivity.',
    extendSession: 'Extend Session',
    secondsRemaining: 'seconds remaining',
    hashChainVerified: 'Cryptographic hash-chain verified',
    verifyChainIntegrity: 'Verify Chain Integrity',

    scTitle: 'Keyboard Shortcuts',
    scSubtitle: 'Fast function-key workflows for multi-line journal entry.',
    scCategoryWorkbench: 'Journal Actions',
    scCategoryRows: 'Grid & Lines',
    scCategoryNavigation: 'Cell Editing & Navigation',
    scHelp: 'Show or close keyboard shortcuts',
    scEditCell: 'Edit active cell',
    scSearch: 'Focus quick search box',
    scAddRow: 'Add new journal line',
    scDuplicateRow: 'Duplicate active line below',
    scAutoBalance: 'Auto-balance debit & credit',
    scDeleteRow: 'Delete active line',
    scSaveDraft: 'Save draft / Update draft',
    scSaveSubmit: 'Save & submit for approval',
    scNavigate: 'Move between grid cells',
    scCommitDown: 'Edit cell / Commit & move down',
    scNextCell: 'Next / previous editable cell',
    scCancel: 'Cancel edit / Close dialog',
    scButtonLabel: 'Shortcuts',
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
    interactiveGridDemo: 'منصة القيود اليومية',
    journalWorkbench: 'منصة القيود اليومية',
    apiReference: 'مرجع API',
    signOut: 'تسجيل الخروج',
    signingOut: 'جارٍ الخروج…',
    signIn: 'تسجيل الدخول',
    search: 'بحث…',
    filter: 'تصفية',
    reset: 'إعادة تعيين',
    save: 'حفظ',
    saving: 'جارٍ الحفظ…',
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
    printPdf: 'طباعة / PDF',
    home: 'الرئيسية',
    loading: 'جارٍ التحميل…',
    activeCompany: 'الشركة النشطة',
    allStatuses: 'جميع الحالات',
    clearAll: 'مسح الكل',
    viewDetails: 'التفاصيل',
    apply: 'تطبيق',
    none: 'لا يوجد',
    total: 'الإجمالي',
    totals: 'الإجماليات',
    period: 'الفترة المحاسبية',
    allPeriods: 'جميع الفترات',
    fromDate: 'من تاريخ',
    toDate: 'إلى تاريخ',

    igSearchPlaceholder: 'البحث في كافة الأعمدة…',
    igAddRow: 'إضافة صف',
    igSave: 'حفظ',
    igRevert: 'تراجع',
    igDuplicate: 'تكرار',
    igDeleteRow: 'حذف',
    igRestoreRow: 'استعادة',
    igColumns: 'الأعمدة',
    igFilter: 'تصفية',
    igSavedViews: 'العروض',
    igSaveView: 'حفظ العرض',
    igViewNamePlaceholder: 'اسم العرض (مثال: الأصول النشطة)',
    igDefaultView: 'العرض الافتراضي',
    igDeleteView: 'إزالة',
    igSort: 'ترتيب',
    igAggregate: 'تجميع الحسابات',
    igFormat: 'تنسيق',
    igDownload: 'تصدير',
    igUnsavedChanges: 'تغيير غير محفوظ',
    igRowCount: 'صفوف',
    igShowingRows: 'عرض',
    igOf: 'من',
    igNoRecords: 'لا توجد سجلات تطابق المعايير المحددة.',
    igEditModeHint: 'استخدم الأسهم للتنقل، Enter للتحرير والحفظ، Tab للانتقال، Esc للإلغاء.',
    igRowAdded: 'جديد',
    igRowModified: 'معدّل',
    igRowDeleted: 'محدد للحذف',
    igTotalSum: 'الإجمالي',
    igAverage: 'المتوسط',
    igBalanced: 'متوازن',
    igOutOfBalance: 'الفرق',
    igValidationErrors: 'يرجى تصحيح أخطاء التحقق المحددة قبل الحفظ.',
    igVisibleColumns: 'الأعمدة الظاهرة',
    igFilterBy: 'تصفية حسب',
    igMatchingText: 'نص المطابقة…',
    igApplyFilter: 'تطبيق التصفية',
    igContains: 'يحتوي على',

    dashboardTitle: 'مركز القيادة المالية',
    dashboardSubtitle: 'ملخص فوري للأستاذ متعدد الشركات، طابور الاعتمادات، والأداء الشهري.',
    netIncome: 'صافي الدخل',
    totalRevenue: 'الإيرادات',
    totalExpenses: 'المصروفات',
    totalAssets: 'إجمالي الأصول',
    totalLiabilities: 'إجمالي الالتزامات',
    totalEquity: 'إجمالي حقوق الملكية',
    openPeriods: 'الفترات المفتوحة',
    pendingReview: 'بانتظار المراجعة',
    revenueExpenseTrend: 'اتجاه الإيرادات مقابل المصروفات',
    revenueExpenseTrendSubtitle: 'النشاط الشهري المرحّل والمعكوس للسنة المالية المحددة.',
    noTrendData: 'رحّل قيود إيرادات أو مصروفات لإظهار الرسم البياني الشهري.',
    recentJournals: 'أحدث القيود اليومية',
    quickActions: 'إجراءات سريعة',
    manageLedger: 'فتح الأستاذ',
    openWorkbench: 'قيد متعدد الأسطر جديد',
    fiscalYearLabel: 'السنة المالية',

    ledgerPageTitle: 'المحاسبة بالقيد المزدوج والأستاذ العام',
    ledgerPageSubtitle: 'إدارة دليل الحسابات، القيود متعددة الأسطر المتوازنة، اعتمادات فصل المهام، التقارير المالية والفترات.',
    chartOfAccounts: 'دليل الحسابات',
    journals: 'القيود والأسطر',
    financialReports: 'التقارير والأستاذ العام',
    periodsSettings: 'الفترات والإعدادات',
    seedStarterCoA: 'توليد دليل الحسابات الأولي',
    seeding: 'جارٍ التوليد…',
    newAccount: 'حساب جديد',
    newJournalEntry: 'قيد يومية جديد',
    accountCode: 'الرمز',
    accountName: 'اسم الحساب',
    accountType: 'النوع',
    normalBalance: 'الرصيد الطبيعي',
    postingAllowed: 'قابلية الترحيل',
    postable: 'قابل للترحيل',
    headerOnly: 'عنوان فقط',
    active: 'نشط',
    archived: 'مؤرشف',
    status: 'الحالة',
    debit: 'مدين',
    credit: 'دائن',
    balance: 'الرصيد',
    openingBalance: 'الرصيد الافتتاحي',
    closingBalance: 'الرصيد الختامي',
    runningBalance: 'الرصيد التراكمي',
    draft: 'مسودة',
    submitted: 'مقدم للاعتماد',
    approved: 'معتمد',
    posted: 'مرحل',
    reversed: 'معكوس',
    submitForApproval: 'تقديم',
    approve: 'اعتماد',
    reject: 'رفض',
    post: 'ترحيل',
    reverse: 'عكس القيد',
    editDraft: 'تعديل المسودة',
    deleteDraft: 'حذف المسودة',
    segregationOfDutiesWarning: 'فصل المهام: لا يمكن لمنشئ القيد اعتماده بنفسه.',
    journalRegister: 'سجل القيود اليومية',
    journalDetailTitle: 'تفاصيل القيد اليومي',
    journalLines: 'أسطر القيد',
    journalAuditTrail: 'سجل التدقيق',
    journalEntryDate: 'تاريخ القيد',
    journalDescription: 'البيان',
    journalReference: 'المرجع',
    currency: 'العملة',
    linesCount: 'أسطر',
    saveDraft: 'حفظ كمسودة',
    saveAndSubmit: 'حفظ وتقديم',
    updateDraft: 'تحديث المسودة',
    addLine: 'إضافة سطر',
    autoBalance: 'موازنة تلقائية',
    balanceDiff: 'الفرق',
    selectedCount: 'محدد',
    bulkSubmit: 'تقديم جماعي',
    bulkApprove: 'اعتماد جماعي',
    bulkPost: 'ترحيل جماعي',
    clearSelection: 'إلغاء التحديد',
    rejectReasonLabel: 'سبب الرفض',
    reversalReasonLabel: 'سبب العكس',
    reversalDateLabel: 'تاريخ العكس',
    confirmReject: 'تأكيد الرفض',
    confirmReverse: 'إنشاء قيد عكسي',
    confirmDeleteDraft: 'هل تريد حذف مسودة القيد هذه نهائيًا؟',
    workbenchTitle: 'منصة إدخال القيود متعددة الأسطر',
    workbenchSubtitle: 'أدخل قيودًا متوازنة مباشرة عبر شبكة تفاعلية بنمط Oracle APEX مع التنقل بلوحة المفاتيح والتحقق الفوري.',
    editingDraftBanner: 'تعديل مسودة قيد حالية',
    backToNewEntry: 'إلغاء التعديل',
    noJournalsFound: 'لا توجد قيود يومية تطابق هذا الفلتر.',
    trialBalance: 'ميزان المراجعة',
    incomeStatement: 'قائمة الدخل (الأرباح والخسائر)',
    balanceSheet: 'الميزانية العمومية',
    generalLedgerDrilldown: 'تفاصيل حركة الحساب (الأستاذ العام)',
    selectAccountPrompt: 'انقر على أي حساب في ميزان المراجعة أو دليل الحسابات لعرض الحركات الزمنية والرصيد التراكمي.',
    noMovements: 'لا توجد حركات مرحلة لهذا الحساب في النطاق المحدد.',
    accountingEquation: 'المعادلة المحاسبية',
    balancedBadge: 'متوازن',
    outOfBalanceBadge: 'غير متوازن',
    financeSettings: 'إعدادات المالية',
    baseCurrency: 'العملة الأساسية',
    decimalPlaces: 'الخانات العشرية',
    fiscalYearStartMonth: 'شهر بداية السنة المالية',
    requireJournalApproval: 'إلزام اعتماد فصل المهام قبل ترحيل القيود',
    generateFiscalYear: 'توليد فترات السنة',
    generating: 'جارٍ التوليد…',
    reopen: 'إعادة فتح',
    lock: 'قفل نهائي',
    viewLedger: 'حركة الحساب',
    noAuditEvents: 'لا توجد أحداث تدقيق مسجلة لهذا القيد بعد.',
    rejectionReason: 'سبب الرفض',
    createdBy: 'تاريخ الإنشاء',
    submittedAt: 'تاريخ التقديم',
    approvedAt: 'تاريخ الاعتماد',
    postedAt: 'تاريخ الترحيل',

    orgTitle: 'الهيكل التنظيمي',
    orgSubtitle: 'إدارة الشركات والكيانات القانونية والفروع التشغيلية ضمن التثبيت.',
    usersTitle: 'المستخدمون والأدوار والصلاحيات',
    usersSubtitle: 'إدارة العضويات والأدوار والدعوات ونطاقات الوصول حسب الفرع.',
    securityTitle: 'الأمان والمصادقة والترخيص',
    securitySubtitle: 'إدارة المصادقة الثنائية والجلسات النشطة وسياسات الأمان وترخيص المنصة.',
    auditTitle: 'سجل التدقيق المقاوم للعبث',
    auditSubtitle: 'استعراض الأحداث المتسلسلة تشفيريًا والتحقق من السلامة وتصدير السجلات.',

    passwordVerificationTitle: 'تأكيد الأمان',
    passwordVerificationDesc: 'يرجى إدخال كلمة مرور المسؤول قبل تطبيق التغييرات على الصلاحيات الحساسة.',
    passwordPlaceholder: 'أدخل كلمة المرور',
    verifyAndApply: 'تحقق وتطبيق',
    sessionTimeoutWarning: 'ستنتهي صلاحية جلستك قريبًا بسبب عدم النشاط.',
    extendSession: 'تمديد الجلسة',
    secondsRemaining: 'ثانية متبقية',
    hashChainVerified: 'تم التحقق من سلامة السلسلة التشفيرية للتدقيق',
    verifyChainIntegrity: 'التحقق من سلامة السلسلة',

    scTitle: 'اختصارات لوحة المفاتيح',
    scSubtitle: 'إجراءات سريعة بمفاتيح الوظائف لإدخال القيود متعددة الأسطر.',
    scCategoryWorkbench: 'إجراءات القيد',
    scCategoryRows: 'الشبكة والأسطر',
    scCategoryNavigation: 'تحرير الخلايا والتنقل',
    scHelp: 'عرض أو إغلاق اختصارات لوحة المفاتيح',
    scEditCell: 'تحرير الخلية النشطة',
    scSearch: 'التركيز على مربع البحث السريع',
    scAddRow: 'إضافة سطر قيد جديد',
    scDuplicateRow: 'تكرار السطر النشط أدناه',
    scAutoBalance: 'موازنة تلقائية للمدين والدائن',
    scDeleteRow: 'حذف السطر النشط',
    scSaveDraft: 'حفظ كمسودة / تحديث المسودة',
    scSaveSubmit: 'حفظ وتقديم للاعتماد',
    scNavigate: 'التنقل بين خلايا الشبكة',
    scCommitDown: 'تحرير الخلية / حفظ والانتقال للأسفل',
    scNextCell: 'الخلية القابلة للتحرير التالية / السابقة',
    scCancel: 'إلغاء التحرير / إغلاق النافذة',
    scButtonLabel: 'الاختصارات',
  },
};
