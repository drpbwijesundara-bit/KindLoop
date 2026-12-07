export type LocaleCode = 'en' | 'es' | 'ar';

export interface LocaleConfig {
  code: LocaleCode;
  label: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LOCALES: LocaleConfig[] = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'ar', label: 'العربية (RTL)', dir: 'rtl' },
];

export const MESSAGES: Record<LocaleCode, Record<string, string>> = {
  en: {
    appName: 'KindLoop',
    tagline: 'Pay kindness forward',
    navTree: 'My Tree',
    navYear: 'Year in Kindness',
    navGlobal: 'Global Review',
    navInbox: 'Inbox',
    navSettings: 'Settings',
    ctaDidKind: 'I did something kind',
    ctaReceivedKind: 'I received a kindness',
    ctaTryDemo: 'Try the demo',
    ctaCreateAccount: 'Start your tree',
    ctaSignIn: 'Sign in',
    sampleDataBadge: 'Sample data · Read-only demo',
    emptyTreeLine: 'Your first branch starts with one kind act.',
    privacyNoticeShort:
      'Your name and email are private. Other users can never see them. In the app, you appear only as a random ID, and only counts are shown, never who is in your chain. We use your details only to run your account and help you sign back in. We never sell them, and we show no ads.',
    fullCircleMessage: 'A kindness from your chain has come back to you.',
    legacyPromptTitle: 'Add your details to secure your account',
    legacyPromptBody: 'Your tree works anonymously, and adding an email makes sign-in and recovery easier.',
    offlineBanner: 'You are offline. Manual codes entered now will be queued and redeemed when you reconnect.',
    accessibilitySummaryPrefix: 'Tree summary',
  },
  es: {
    appName: 'KindLoop',
    tagline: 'Pasa la bondad adelante',
    navTree: 'Mi Árbol',
    navYear: 'Año en Bondad',
    navGlobal: 'Resumen Global',
    navInbox: 'Bandeja',
    navSettings: 'Ajustes',
    ctaDidKind: 'Hice algo amable',
    ctaReceivedKind: 'Recibí un gesto amable',
    ctaTryDemo: 'Probar la demo',
    ctaCreateAccount: 'Empieza tu árbol',
    ctaSignIn: 'Iniciar sesión',
    sampleDataBadge: 'Datos de muestra · Demo de solo lectura',
    emptyTreeLine: 'Tu primera rama comienza con un acto amable.',
    privacyNoticeShort:
      'Tu nombre y correo son privados. Otras personas nunca pueden verlos. En la app apareces solo con un ID aleatorio y solo se muestran totales, nunca quién está en tu cadena. Usamos tus datos solo para operar tu cuenta y ayudarte a volver a entrar. Nunca los vendemos ni mostramos anuncios.',
    fullCircleMessage: 'Un gesto de bondad de tu cadena ha vuelto a ti.',
    legacyPromptTitle: 'Añade tus datos para proteger tu cuenta',
    legacyPromptBody: 'Tu árbol funciona de forma anónima; añadir un correo facilita el acceso.',
    offlineBanner: 'Estás sin conexión. Los códigos manuales se guardarán y canjearán al reconectar.',
    accessibilitySummaryPrefix: 'Resumen del árbol',
  },
  ar: {
    appName: 'KindLoop',
    tagline: 'مرّر اللطف إلى غيرك',
    navTree: 'شجرتي',
    navYear: 'عامك في اللطف',
    navGlobal: 'المراجعة العالمية',
    navInbox: 'الوارد',
    navSettings: 'الإعدادات',
    ctaDidKind: 'قمتُ بعمل لطيف',
    ctaReceivedKind: 'تلقّيتُ عملاً لطيفاً',
    ctaTryDemo: 'جرّب العرض التجريبي',
    ctaCreateAccount: 'ابدأ شجرتك',
    ctaSignIn: 'تسجيل الدخول',
    sampleDataBadge: 'بيانات تجريبية · عرض للقراءة فقط',
    emptyTreeLine: 'غصنك الأول يبدأ بعمل لطيف واحد.',
    privacyNoticeShort:
      'اسمك وبريدك الإلكتروني خاصان. لا يمكن للآخرين رؤيتهما أبداً. تظهر في التطبيق كمعرّف عشوائي فقط، وتُعرض الأرقام الإجمالية فقط دون كشف الأشخاص في سلسلتك. نستخدم بياناتك فقط لتشغيل حسابك ومساعدتك على تسجيل الدخول مجدداً. لا نبيعها أبداً ولا نعرض إعلانات.',
    fullCircleMessage: 'عاد إليك لطفٌ من سلسلتك.',
    legacyPromptTitle: 'أضف بياناتك لتأمين حسابك',
    legacyPromptBody: 'شجرتك تعمل بخصوصية تامة، وإضافة البريد الإلكتروني تسهل استعادة الحساب.',
    offlineBanner: 'أنت غير متصل بالإنترنت. سيتم حفظ الرموز اليدوية وإرسالها عند عودة الاتصال.',
    accessibilitySummaryPrefix: 'ملخص الشجرة',
  },
};

export function t(locale: LocaleCode, key: string): string {
  return MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
}
