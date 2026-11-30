import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

export type DialectId = 'eg' | 'sa' | 'fusha';

export const DIALECT_STORAGE_KEY = 'raad_platform_dialect';

export interface DialectOption {
  id: DialectId;
  label: string;
}

export const DIALECT_OPTIONS: DialectOption[] = [
  { id: 'eg', label: 'المصرية' },
  { id: 'sa', label: 'السعودية' },
  { id: 'fusha', label: 'فصحى' },
];

export interface DialectDictionary {
  dialectLabel: string;
  // Core platform vocabulary
  coursesWord: string;
  coursesEnrolledTitle: string;
  coursesAvailableTitle: string;
  myEnrolledCoursesLabel: string;
  portalTitle: string;
  portalBadge: string;
  backToCourses: string;
  goToCoursesSub: string;
  courseCardTag: string;
  // Primary action CTAs
  startNowWord: string;
  startExamBtn: string;
  retakeExamBtn: string;
  enterCourseBtn: string;
  activateFreeBtn: string;
  activatePaidBtn: string;
  watchIntroBtn: string;
  showingOnLeftBtn: string;
  confirmWatchBtn: string;
  cancelWatchBtn: string;
  continueToTimeBtnPrefix: string;
  startTimedExamPrefix: string;
  startUntimedExamPrefix: string;
  // Landing page
  landingNavHome: string;
  landingNavExcellence: string;
  landingNavTech: string;
  landingNavContact: string;
  landingHeroSubtitle: string;
  landingLoginCta: string;
  landingExcellenceSubtitle: string;
  landingTechSubtitle: string;
  landingTechCallout: string;
  landingDiscoverCta: string;
  landingContactSubtitle: string;
  // Auth view
  authGateSubtitle: string;
  authLoginTitle: string;
  authSignupTitle: string;
  authLoginSub: string;
  authSignupSub: string;
  authLoginSubmit: string;
  authSignupSubmit: string;
  // Courses Portal
  welcomeGreeting: string;
  welcomeShort: string;
  portalMainMenuTitle: string;
  portalEnrolledDesc: string;
  portalAvailableDesc: string;
  portalEnrolledBannerSub: string;
  portalAvailableBannerSub: string;
  portalAvailableTag: string;
  portalEmptyBadge: string;
  portalEmptyTitle: string;
  portalEmptyDesc: string;
  portalEmptyBtn: string;
  portalStepsTitle: string;
  portalStepsDesc: string;
  portalContactTitle: string;
  portalContactDesc: string;
  portalBrowseAvailableBtn: string;
  portalBrowsePaidBtn: string;
  // Student Home & Features
  sectionsHeader: string;
  resourcesHeader: string;
  pickVideoTitle: string;
  pickVideoDesc: string;
  videosTab: string;
  examsTab: string;
  filesTab: string;
  noVideosMsg: string;
  noExamsMsg: string;
  noFilesMsg: string;
  featuresBtn: string;
  statsBtn: string;
  foldersBtn: string;
  startDiagnosticBtn: string;
  enterChallengeBtn: string;
  readyForFullMarkBadge: string;
  // Footer
  footerTitle: string;
  footerTagline: string;
  footerFollowUs: string;
  footerQuickLinksTitle: string;
  footerPoliciesTitle: string;
  footerLinkHome: string;
  footerLinkUsage: string;
  footerLinkTopAchievers: string;
  footerLinkSupport: string;
  footerTermsLink: string;
  footerPrivacyLink: string;
  footerDialectTitle: string;
  // Full-Screen Exam Selector & Dark/Light Switch
  examSelectorStep1Badge: string;
  examSelectorStep2Badge: string;
  examSelectorTitle: string;
  examSelectorSubtitle: string;
  examThemeSwitchLabel: string;
  examThemeDarkOption: string;
  examThemeLightOption: string;
  examThemeAutoHint: string;
  examThemeSavedHint: string;
  examSystemNimrTitle: string;
  examSystemNimrTag: string;
  examSystemNimrDesc: string;
  examSystemNimrBullet1: string;
  examSystemNimrBullet2: string;
  examSystemBlueTitle: string;
  examSystemBlueTag: string;
  examSystemBlueDesc: string;
  examSystemBlueBullet1: string;
  examSystemBlueBullet2: string;
  examSystemStandardTitle: string;
  examSystemStandardTag: string;
  examSystemStandardDesc: string;
  examSystemStandardBullet1: string;
  examSystemStandardBullet2: string;
  examResultQuestion: string;
  examResultImmediateTitle: string;
  examResultImmediateDesc: string;
  examResultMyResultsTitle: string;
  examResultMyResultsDesc: string;
  examStep2Title: string;
  examStep2EditSystemBtn: string;
  examTimedTitle: string;
  examTimedDesc: string;
  examUntimedTitle: string;
  examUntimedDesc: string;
  examSelectorCancelBtn: string;
  // Interactive Pen & Whiteboard inside Exam
  penToolBtn: string;
  penMenuOverlay: string;
  penMenuOverlayDesc: string;
  penMenuWhiteboard: string;
  penMenuWhiteboardDesc: string;
  penToolPen: string;
  penToolEraser: string;
  penToolUndo: string;
  penToolClear: string;
  penToolTempHide: string;
  penToolTempShow: string;
  penToolPassthroughOn: string;
  penToolPassthroughOff: string;
  penToolClose: string;
  // Smart Exam Date Countdown Card
  examCountdownSetTitle: string;
  examCountdownSetBtn: string;
  examCountdownRemainingPrefix: string;
  examCountdownDayUnit: string;
  examCountdownTodayMsg: string;
  examCountdownPassedLabel: string;
  examCountdownSetNewBtn: string;
  examCountdownEditTitle: string;
  examCountdownModalTitle: string;
  examCountdownModalSubtitle: string;
  examCountdownInputLabel: string;
  examCountdownSaveBtn: string;
  examCountdownDeleteBtn: string;
  examCountdownCancelBtn: string;
  examCountdownPreviewLabel: string;
}

const DICTIONARIES: Record<DialectId, DialectDictionary> = {
  eg: {
    dialectLabel: 'المصرية',
    coursesWord: 'الكورسات',
    coursesEnrolledTitle: 'الكورسات المتفعلة',
    coursesAvailableTitle: 'الكورسات المتاحة',
    myEnrolledCoursesLabel: 'كورساتي المفعلة',
    portalTitle: 'واجهة الكورسات',
    portalBadge: 'بوابة الكورسات 🎓',
    backToCourses: 'الرجوع إلى الكورسات',
    goToCoursesSub: 'الانتقال لواجهة الكورسات',
    courseCardTag: 'كورس',
    startNowWord: 'يلا نبدأ',
    startExamBtn: 'يلا نبدأ الاختبار ⚡',
    retakeExamBtn: 'إعادة الاختبار',
    enterCourseBtn: 'دخول لمحتوى الكورس ⚡',
    activateFreeBtn: 'تفعيل مجاني ✨',
    activatePaidBtn: 'تفعيل والدفع 💳',
    watchIntroBtn: 'يلا شوف الحصة 🎬',
    showingOnLeftBtn: 'شغالة عاليسار ◀',
    confirmWatchBtn: 'أكد المشاهدة دلوقتي',
    cancelWatchBtn: 'إلغاء التقدم والمشاهدة ✕',
    continueToTimeBtnPrefix: 'يلا نكمل لتحديد الوقت',
    startTimedExamPrefix: 'يلا نبدأ الاختبار بوقت',
    startUntimedExamPrefix: 'يلا نبدأ التدريب بدون وقت',
    landingNavHome: 'الرئيسية',
    landingNavExcellence: 'محور الـ 100%',
    landingNavTech: 'تقنيات المنصة',
    landingNavContact: 'تواصل معنا',
    landingHeroSubtitle:
      'منظومة تعليمية وتدريبية متكاملة بتجمع بين الشرح البسيط، والاختبارات المحاكية لأنظمة قياس، ومتابعة أخطائك لحد ما توصل للـ 100%.',
    landingLoginCta: 'يلا نبدأ — سجل دخولك للمنصة ⚡',
    landingExcellenceSubtitle:
      'أربع خطوات مترابطة اتعملت مخصوص عشان توصّلك للـ 100% بثقة',
    landingTechSubtitle:
      'أدوات متطورة هتديك تجربة تدريب ومراجعة احترافية جوه المنصة',
    landingTechCallout: 'ودي لسة البداية.. المنصة فيها تقنيات أكثر وأكثر',
    landingDiscoverCta: 'اكتشف بنفسك',
    landingContactSubtitle:
      'كلم فريق منصة أقسام رعد مباشرة لأي استفسار أو دعم فني',
    authGateSubtitle: 'بوابة دخول الطلاب السريعة',
    authLoginTitle: 'سجّل دخولك للمنصة',
    authSignupTitle: 'اعمل حساب جديد ويلا نبدأ',
    authLoginSub: 'اكتب نفس البريد وكلمة المرور اللي مسجل بيهم',
    authSignupSub: 'دخل بياناتك عشان تنضم فوراً لتدريبات وشروحات رعد',
    authLoginSubmit: 'ادخل للمنصة دلوقتي',
    authSignupSubmit: 'اعمل الحساب ويلا نبدأ ⚡',
    welcomeGreeting: 'أهلاً بيك',
    welcomeShort: 'أهلاً بيك،',
    portalMainMenuTitle: 'قائمة المنصة الرئيسية',
    portalEnrolledDesc: 'كورساتك المتفعلة وجاهزة تدخل عليها علطول',
    portalAvailableDesc: 'كل الكورسات المفتوحة والمدفوعة',
    portalEnrolledBannerSub: 'الكورسات المتفعلة في حسابك؛ اضغط على "دخول لمحتوى الكورس" ويلا نبدأ',
    portalAvailableBannerSub: 'استعرض كل الكورسات المتاحة؛ تقدر تفعل الكورسات المجانية فوراً أو تشترك في المدفوعة',
    portalAvailableTag: 'متاحة للدخول ⚡',
    portalEmptyBadge: 'لسه مفعلتش أي كورس',
    portalEmptyTitle: 'يلا نبدأ! روح للكورسات المتاحة وفعل دورتك دلوقتي ⚡',
    portalEmptyDesc: 'اختار الكورس المناسب ليك واضغط تفعيل عشان تبدأ الفيديوهات والاختبارات التفاعلية بنظام نمر فوراً!',
    portalEmptyBtn: 'روح للكورسات المتاحة وفعل دورتك دلوقتي',
    portalStepsTitle: 'خطوات التسجيل والتفعيل',
    portalStepsDesc: 'شرح بسيط لتفعيل المجاني والمدفوع',
    portalContactTitle: 'تواصل معنا',
    portalContactDesc: 'واتساب وتليجرام المشرف علطول',
    portalBrowseAvailableBtn: 'يلا نشوف الكورسات المتاحة 📚',
    portalBrowsePaidBtn: 'شوف الكورسات وفعلها دلوقتي 💳',
    sectionsHeader: 'الأقسام التعليمية:',
    resourcesHeader: 'المصادر المتاحة',
    pickVideoTitle: 'اختار فيديو عشان نبدأ',
    pickVideoDesc: 'اضغط على أي فيديو من القائمة عاليمين للمشاهدة وحل التمارين المربوطة بيه',
    videosTab: 'فيديوهات',
    examsTab: 'اختبارات',
    filesTab: 'ملفات',
    noVideosMsg: 'مفيش فيديوهات في المصدر ده لسه',
    noExamsMsg: 'مفيش اختبارات في المصدر ده لسه',
    noFilesMsg: 'مفيش ملفات في المصدر ده لسه',
    featuresBtn: 'المميزات',
    statsBtn: 'احصائياتي',
    foldersBtn: 'مجلداتي',
    startDiagnosticBtn: 'يلا نبدأ تحديد المستوى 🎯',
    enterChallengeBtn: 'يلا ندخل تحدي الأصدقاء ⚔️',
    readyForFullMarkBadge: 'كافية للتقفيل التام 🎯',
    footerTitle: 'رعد للقدرات | أقسام',
    footerTagline: 'بنجهّز طريقك للمئوية في القدرات، خطوة بخطوة',
    footerFollowUs: 'تابعنا',
    footerQuickLinksTitle: 'روابط سريعة',
    footerPoliciesTitle: 'سياسات المنصة',
    footerLinkHome: 'الرئيسية',
    footerLinkUsage: 'طريقة الاستخدام',
    footerLinkTopAchievers: 'تجارب المتفوقين',
    footerLinkSupport: 'تواصل مع الدعم',
    footerTermsLink: 'شروط الاستخدام',
    footerPrivacyLink: 'سياسة الخصوصية',
    footerDialectTitle: 'اللهجة',
    examSelectorStep1Badge: 'الخطوة 1 من 2 · اختيار نظام الاختبار والمظهر',
    examSelectorStep2Badge: 'الخطوة 2 من 2 · تحديد وضع الوقت',
    examSelectorTitle: 'جهّز بيئة اختبارك على ذوقك',
    examSelectorSubtitle: 'اختار النظام اللي يريحك والمظهر المناسب لعينك قبل ما تبدأ',
    examThemeSwitchLabel: 'مظهر الاختبار:',
    examThemeDarkOption: 'الوضع الليلي',
    examThemeLightOption: 'الوضع النهاري',
    examThemeAutoHint: 'بيتحدد تلقائي حسب النظام — تقدر تغيره وهيحفظ اختيارك',
    examThemeSavedHint: 'اختيارك محفوظ على جهازك لكل الاختبارات الجاية',
    examSystemNimrTitle: 'نظام نمر',
    examSystemNimrTag: 'محاكي قياس الفعلي',
    examSystemNimrDesc: 'شريط أخضر مريح وقائمة جانبية لمتابعة أرقام الأسئلة وإحصائياتك لحظة بلحظة.',
    examSystemNimrBullet1: 'قائمة جانبية ذكية لحالة كل سؤال',
    examSystemNimrBullet2: 'بيانات الطالب والرقم المرجعي بوضوح',
    examSystemBlueTitle: 'النظام الأزرق',
    examSystemBlueTag: 'واجهة قياس الكلاسيكية',
    examSystemBlueDesc: 'تقسيمة عمودين نضيفة ومرتبة تفصل السؤال والخيارات عن مساحة التركيز.',
    examSystemBlueBullet1: 'تقسيم متوازن عمودين بدون أي تشتيت',
    examSystemBlueBullet2: 'تحكم سريع في حجم الخط والتمييز',
    examSystemStandardTitle: 'النظام الافتراضي للمنصة',
    examSystemStandardTag: 'النظام المرن السريع',
    examSystemStandardDesc: 'شريط أرقام أفقي سريع مع سبورة جانبية مفتوحة دايماً للحل والشرح.',
    examSystemStandardBullet1: 'تنقل أفقي فوري بين كل الأسئلة',
    examSystemStandardBullet2: 'سبورة جانبية متكاملة في نفس الشاشة',
    examResultQuestion: 'تحب تشوف نتيجتك إمتى بعد التسليم؟',
    examResultImmediateTitle: 'اعرض النتيجة فوراً بعد التسليم',
    examResultImmediateDesc: 'تشوف درجتك ونسبتك ومراجعة كل الأسئلة والصح والغلط في لحظتها.',
    examResultMyResultsTitle: 'احفظها في قسم «نتائجي» في المميزات',
    examResultMyResultsDesc: 'تتحفظ نتيجتك وتقرأها براحتك جوه قسم «نتائجي» بدون ما تظهر علطول.',
    examStep2Title: 'اختار نظام الوقت المناسب ليك',
    examStep2EditSystemBtn: 'رجوع وتعديل النظام',
    examTimedTitle: 'اختبار بوقت محدد',
    examTimedDesc: 'عد تنازلي حقيقي عشان تعيش جو قاعة الاختبار وتقيس سرعتك بالثانية.',
    examUntimedTitle: 'تدريب هادئ بدون وقت',
    examUntimedDesc: 'حل على مهلك وجرّب بالقلم والسبورة من غير أي ضغط وقت.',
    examSelectorCancelBtn: 'إلغاء والرجوع للكورس',
    penToolBtn: 'القلم والسبورة',
    penMenuOverlay: 'الكتابة على صورة السؤال',
    penMenuOverlayDesc: 'ارسم واكتب مباشرة فوق السؤال والصورة',
    penMenuWhiteboard: 'الكتابة على سبورة فارغة',
    penMenuWhiteboardDesc: 'مساحة حرة للحل مع زر إخفاء مؤقت',
    penToolPen: 'قلم',
    penToolEraser: 'ممحاة',
    penToolUndo: 'تراجع',
    penToolClear: 'مسح الكل',
    penToolTempHide: 'إخفاء مؤقت',
    penToolTempShow: 'إظهار السبورة',
    penToolPassthroughOn: 'اختيار إجابة',
    penToolPassthroughOff: 'متابعة الرسم',
    penToolClose: 'إغلاق القلم',
    examCountdownSetTitle: 'تحديد موعد اختبارك 🎯',
    examCountdownSetBtn: 'اختار التاريخ',
    examCountdownRemainingPrefix: 'متبقي على اختبارك:',
    examCountdownDayUnit: 'يوم',
    examCountdownTodayMsg: 'اليوم يوم اختبارك.. استعن بالله وفالك المئوية! ⚡',
    examCountdownPassedLabel: 'انتهى الموعد السابق',
    examCountdownSetNewBtn: 'تحديد موعد اختبار جديد',
    examCountdownEditTitle: 'تعديل أو حذف موعد الاختبار',
    examCountdownModalTitle: 'تحديد موعد اختبارك القادم 🎯',
    examCountdownModalSubtitle: 'اختار تاريخ اختبارك من التقويم وهنحسبلك الأيام المتبقية تلقائي كل يوم على جهازك',
    examCountdownInputLabel: 'تاريخ الاختبار:',
    examCountdownSaveBtn: 'حفظ الموعد',
    examCountdownDeleteBtn: 'حذف الموعد',
    examCountdownCancelBtn: 'إلغاء',
    examCountdownPreviewLabel: 'الموعد المختار:',
  },
  sa: {
    dialectLabel: 'السعودية',
    coursesWord: 'الدورات',
    coursesEnrolledTitle: 'الدورات المفعّلة',
    coursesAvailableTitle: 'الدورات المتاحة',
    myEnrolledCoursesLabel: 'دوراتي المفعّلة',
    portalTitle: 'بوابة الدورات',
    portalBadge: 'بوابة الدورات 🎓',
    backToCourses: 'الرجوع للدورات',
    goToCoursesSub: 'الانتقال لبوابة الدورات',
    courseCardTag: 'دورة',
    startNowWord: 'ابدأ الحين وفالك المئوية',
    startExamBtn: 'ابدأ الحين وفالك المئوية ⚡',
    retakeExamBtn: 'إعادة الاختبار الحين',
    enterCourseBtn: 'ادخل الحين وفالك المئوية ⚡',
    activateFreeBtn: 'فعّلها مجاناً الحين ✨',
    activatePaidBtn: 'فعّل الدورة الحين 💳',
    watchIntroBtn: 'شاهد الحصة الحين 🎬',
    showingOnLeftBtn: 'معروضة باليسار ◀',
    confirmWatchBtn: 'أكّد المشاهدة الحين',
    cancelWatchBtn: 'إلغاء التقدم والمشاهدة ✕',
    continueToTimeBtnPrefix: 'كمّل الحين لتحديد الوقت',
    startTimedExamPrefix: 'ابدأ الاختبار بوقت الحين',
    startUntimedExamPrefix: 'ابدأ التدريب بدون وقت الحين',
    landingNavHome: 'الرئيسية',
    landingNavExcellence: 'محور الـ 100%',
    landingNavTech: 'تقنيات المنصة',
    landingNavContact: 'تواصل معنا',
    landingHeroSubtitle:
      'منصة تعليمية وتدريبية متكاملة تجمع لك الشرح الواضح، والاختبارات المحاكية لنظام قياس، ومتابعة أخطائك لين تجيب المئوية بإذن الله.',
    landingLoginCta: 'ابدأ الحين وفالك المئوية — سجّل دخولك ⚡',
    landingExcellenceSubtitle:
      'أربعة أركان مترابطة صُمّمت عشان توصلك للدرجة الكاملة بإذن الله',
    landingTechSubtitle:
      'أدوات متطورة تعطيك تجربة تدريب ومراجعة احترافية داخل المنصة',
    landingTechCallout: 'وهذي توّها البداية.. المنصة فيها تقنيات أكثر وأكثر تخدمك',
    landingDiscoverCta: 'اكتشفها بنفسك الحين',
    landingContactSubtitle:
      'تواصل مباشرة مع فريق منصة أقسام رعد لأي استفسار أو دعم فني',
    authGateSubtitle: 'بوابة دخول الطلاب — فالك المئوية',
    authLoginTitle: 'سجّل دخولك للمنصة',
    authSignupTitle: 'سجّل حساب جديد وابدأ الحين',
    authLoginSub: 'اكتب نفس البريد وكلمة المرور المسجلين عندك',
    authSignupSub: 'أدخل بياناتك وانضم على طول لتدريبات وشروحات رعد',
    authLoginSubmit: 'سجّل دخول الحين',
    authSignupSubmit: 'سجّل حسابك وابدأ الحين ⚡',
    welcomeGreeting: 'حياك الله',
    welcomeShort: 'حياك الله،',
    portalMainMenuTitle: 'قائمة المنصة الرئيسية',
    portalEnrolledDesc: 'دوراتك مفعّلة وجاهزة تدخلها الحين وفالك المئوية',
    portalAvailableDesc: 'جميع الدورات المفتوحة والمدفوعة',
    portalEnrolledBannerSub: 'الدورات المفعّلة بحسابك؛ اضغط على "ادخل الحين وفالك المئوية" وابدأ مباشرة',
    portalAvailableBannerSub: 'استعرض جميع الدورات المتاحة؛ تقدر تفعّل الدورات المجانية على طول أو تشترك بالمدفوعة',
    portalAvailableTag: 'جاهزة للدخول ⚡',
    portalEmptyBadge: 'ما فعّلت أي دورة للحين',
    portalEmptyTitle: 'ابدأ الحين وفالك المئوية! ادخل الدورات المتاحة وفعّل دورتك ⚡',
    portalEmptyDesc: 'اختر الدورة المناسبة لك واضغط تفعيل عشان تبدأ الشروحات والاختبارات التفاعلية بنظام نمر على طول!',
    portalEmptyBtn: 'انتقل للدورات المتاحة وفعّل دورتك الحين',
    portalStepsTitle: 'طريقة التسجيل والتفعيل',
    portalStepsDesc: 'شرح واضح لتفعيل المجاني والمدفوع',
    portalContactTitle: 'تواصل معنا',
    portalContactDesc: 'واتساب وتليجرام المشرف مباشرة',
    portalBrowseAvailableBtn: 'تصفّح الدورات المتاحة الحين 📚',
    portalBrowsePaidBtn: 'شوف الدورات وفعّل الحين 💳',
    sectionsHeader: 'الأقسام التعليمية:',
    resourcesHeader: 'المصادر المتاحة',
    pickVideoTitle: 'اختر فيديو عشان تبدأ الحين',
    pickVideoDesc: 'اضغط على أي فيديو من القائمة باليمين للمشاهدة وحل الاختبارات المرتبطة فيه',
    videosTab: 'فيديوهات',
    examsTab: 'اختبارات',
    filesTab: 'ملفات',
    noVideosMsg: 'ما فيه فيديوهات بهذا المصدر للحين',
    noExamsMsg: 'ما فيه اختبارات بهذا المصدر للحين',
    noFilesMsg: 'ما فيه ملفات بهذا المصدر للحين',
    featuresBtn: 'المميزات',
    statsBtn: 'إحصائياتي',
    foldersBtn: 'مجلداتي',
    startDiagnosticBtn: 'ابدأ تحديد المستوى الحين 🎯',
    enterChallengeBtn: 'ادخل تحدي الأصدقاء الحين ⚔️',
    readyForFullMarkBadge: 'كافية للمئوية بإذن الله 🎯',
    footerTitle: 'رعد للقدرات | أقسام',
    footerTagline: 'بنجهّز طريقك للمئوية في القدرات، خطوة بخطوة',
    footerFollowUs: 'تابعنا',
    footerQuickLinksTitle: 'روابط سريعة',
    footerPoliciesTitle: 'سياسات المنصة',
    footerLinkHome: 'الرئيسية',
    footerLinkUsage: 'طريقة الاستخدام',
    footerLinkTopAchievers: 'تجارب المتفوقين',
    footerLinkSupport: 'تواصل مع الدعم',
    footerTermsLink: 'شروط الاستخدام',
    footerPrivacyLink: 'سياسة الخصوصية',
    footerDialectTitle: 'اللهجة',
    examSelectorStep1Badge: 'الخطوة 1 من 2 · اختر نظام الاختبار والمظهر',
    examSelectorStep2Badge: 'الخطوة 2 من 2 · حدّد وضع الوقت',
    examSelectorTitle: 'جهّز بيئة اختبارك وفالك المئوية',
    examSelectorSubtitle: 'اختر النظام اللي يناسبك والمظهر المريح لعينك قبل ما تبدأ الحين',
    examThemeSwitchLabel: 'مظهر الاختبار:',
    examThemeDarkOption: 'الوضع الليلي',
    examThemeLightOption: 'الوضع النهاري',
    examThemeAutoHint: 'يتحدد تلقائي حسب النظام — تقدر تغيّره ويحفظ اختيارك',
    examThemeSavedHint: 'اختيارك محفوظ على جهازك لكل الاختبارات الجاية',
    examSystemNimrTitle: 'نظام نمر',
    examSystemNimrTag: 'محاكي قياس الفعلي',
    examSystemNimrDesc: 'شريط أخضر أنيق وقائمة جانبية لمتابعة أرقام الأسئلة وإحصائياتك أول بأول.',
    examSystemNimrBullet1: 'قائمة جانبية واضحة لحالة كل سؤال',
    examSystemNimrBullet2: 'بيانات الطالب ورقم الهوية بأعلى الشاشة',
    examSystemBlueTitle: 'النظام الأزرق',
    examSystemBlueTag: 'تصميم العمودين الكلاسيكي',
    examSystemBlueDesc: 'تقسيم عمودين مرتب يفصل السؤال والخيارات عن مساحة التركيز والهدوء.',
    examSystemBlueBullet1: 'تنظيم عمودين متوازن بدون تشتيت',
    examSystemBlueBullet2: 'تحكم سريع بحجم الخط وتمييز الأسئلة',
    examSystemStandardTitle: 'النظام الافتراضي للمنصة',
    examSystemStandardTag: 'العرض السريع المرن',
    examSystemStandardDesc: 'شريط أرقام أفقي سريع مع سبورة جانبية مفتوحة دايماً للحل والشرح.',
    examSystemStandardBullet1: 'تنقل أفقي سريع بين الأسئلة',
    examSystemStandardBullet2: 'سبورة حل جانبية بنفس الشاشة',
    examResultQuestion: 'وش تفضّل لعرض نتيجتك بعد التسليم؟',
    examResultImmediateTitle: 'اعرض النتيجة مباشرة بعد الاختبار',
    examResultImmediateDesc: 'تطلع لك الدرجة والنسبة ومراجعة الأسئلة مباشرة فور الانتهاء.',
    examResultMyResultsTitle: 'احفظها في قسم «نتائجي» بالمميزات',
    examResultMyResultsDesc: 'تُحفظ نتيجتك وتستعرضها بهدوء داخل قسم «نتائجي» بدون كشفها فوراً.',
    examStep2Title: 'اختر وضع الوقت المناسب لك الحين',
    examStep2EditSystemBtn: 'رجوع وتعديل النظام',
    examTimedTitle: 'اختبار بوقت محدد',
    examTimedDesc: 'عدّ تنازلي فعلي يعيّشك أجواء قاعة قياس ويقيس سرعتك بدقة.',
    examUntimedTitle: 'تدريب هادئ بدون وقت',
    examUntimedDesc: 'خذ راحتك بالتفكير والحل بالقلم والسبورة بدون أي ضغط وقت.',
    examSelectorCancelBtn: 'إلغاء والرجوع للدورة',
    penToolBtn: 'القلم والسبورة',
    penMenuOverlay: 'الكتابة على صورة السؤال',
    penMenuOverlayDesc: 'اكتب وارسم مباشرة فوق السؤال والصورة',
    penMenuWhiteboard: 'الكتابة على سبورة فارغة',
    penMenuWhiteboardDesc: 'مساحة حرة للحل مع زر إخفاء مؤقت',
    penToolPen: 'قلم',
    penToolEraser: 'ممحاة',
    penToolUndo: 'تراجع',
    penToolClear: 'مسح الكل',
    penToolTempHide: 'إخفاء مؤقت',
    penToolTempShow: 'إظهار السبورة',
    penToolPassthroughOn: 'اختيار إجابة',
    penToolPassthroughOff: 'متابعة الرسم',
    penToolClose: 'إغلاق القلم',
    examCountdownSetTitle: 'تحديد موعد اختبارك 🎯',
    examCountdownSetBtn: 'حدّد التاريخ',
    examCountdownRemainingPrefix: 'متبقي على اختبارك:',
    examCountdownDayUnit: 'يوم',
    examCountdownTodayMsg: 'اليوم يوم اختبارك.. استعن بالله وفالك المئوية! ⚡',
    examCountdownPassedLabel: 'انتهى الموعد السابق',
    examCountdownSetNewBtn: 'تحديد موعد اختبار جديد',
    examCountdownEditTitle: 'تعديل أو حذف موعد الاختبار',
    examCountdownModalTitle: 'تحديد موعد اختبارك القادم 🎯',
    examCountdownModalSubtitle: 'اختر تاريخ اختبارك من التقويم وبنحسب لك الأيام المتبقية تلقائياً كل يوم على جهازك',
    examCountdownInputLabel: 'تاريخ الاختبار:',
    examCountdownSaveBtn: 'حفظ الموعد الحين',
    examCountdownDeleteBtn: 'حذف الموعد',
    examCountdownCancelBtn: 'إلغاء',
    examCountdownPreviewLabel: 'الموعد المحدّد:',
  },
  fusha: {
    dialectLabel: 'فصحى',
    coursesWord: 'المقررات',
    coursesEnrolledTitle: 'المقررات المفعّلة',
    coursesAvailableTitle: 'المقررات المتاحة',
    myEnrolledCoursesLabel: 'مقرراتي المفعّلة',
    portalTitle: 'بوابة المقررات',
    portalBadge: 'بوابة المقررات 🎓',
    backToCourses: 'العودة إلى المقررات',
    goToCoursesSub: 'الانتقال إلى بوابة المقررات',
    courseCardTag: 'مقرر',
    startNowWord: 'ابدأ الاختبار الآن',
    startExamBtn: 'ابدأ الاختبار الآن ⚡',
    retakeExamBtn: 'إعادة الاختبار',
    enterCourseBtn: 'الدخول إلى محتوى المقرر ⚡',
    activateFreeBtn: 'تفعيل مجاني الآن ✨',
    activatePaidBtn: 'التفعيل والاشتراك 💳',
    watchIntroBtn: 'مشاهدة الحصة التعريفية 🎬',
    showingOnLeftBtn: 'معروضة في اليسار ◀',
    confirmWatchBtn: 'تأكيد المشاهدة الآن',
    cancelWatchBtn: 'إلغاء التقدم والمشاهدة ✕',
    continueToTimeBtnPrefix: 'المتابعة لتحديد وقت الاختبار',
    startTimedExamPrefix: 'بدء الاختبار بوقت الآن',
    startUntimedExamPrefix: 'بدء التدريب الحر الآن',
    landingNavHome: 'الرئيسية',
    landingNavExcellence: 'محور الـ 100%',
    landingNavTech: 'تقنيات المنصة',
    landingNavContact: 'تواصل معنا',
    landingHeroSubtitle:
      'منظومة تعليمية وتدريبية متكاملة تجمع بين الشروحات الواضحة، والاختبارات المحاكية لأنظمة قياس، ومتابعة الأخطاء حتى الوصول إلى الدرجة الكاملة.',
    landingLoginCta: 'ابدأ الآن — سجّل دخولك إلى المنصة ⚡',
    landingExcellenceSubtitle:
      'أربعة أركان مترابطة صُمّمت بعناية لتقودك بثبات نحو التقفيل التام',
    landingTechSubtitle:
      'أدوات متطورة تمنحك تجربة تدريب ومراجعة احترافية داخل المنصة',
    landingTechCallout: 'وهذه مجرد البداية.. تضم المنصة المزيد من التقنيات المتقدمة',
    landingDiscoverCta: 'استكشف المزايا الآن',
    landingContactSubtitle:
      'تواصل مباشرة مع فريق منصة أقسام رعد لأي استفسار أو دعم فني',
    authGateSubtitle: 'بوابة تسجيل الدخول للطلاب',
    authLoginTitle: 'تسجيل الدخول إلى المنصة',
    authSignupTitle: 'إنشاء حساب جديد',
    authLoginSub: 'أدخل البريد الإلكتروني وكلمة المرور المسجلين لديك',
    authSignupSub: 'أدخل بياناتك للانضمام فوراً إلى تدريبات وشروحات رعد',
    authLoginSubmit: 'تسجيل الدخول',
    authSignupSubmit: 'إنشاء حساب والبدء الآن ⚡',
    welcomeGreeting: 'مرحباً بك',
    welcomeShort: 'مرحباً،',
    portalMainMenuTitle: 'قائمة المنصة الرئيسية',
    portalEnrolledDesc: 'مقرراتك المفعّلة جاهزة للدخول الفوري',
    portalAvailableDesc: 'جميع المقررات المفتوحة والمدفوعة',
    portalEnrolledBannerSub: 'المقررات المفعّلة والمربوطة بحسابك؛ انقر على "الدخول إلى محتوى المقرر" للبدء الفوري',
    portalAvailableBannerSub: 'استعرض جميع المقررات المتاحة؛ يمكنك تفعيل المقررات المجانية فوراً أو الاشتراك في المدفوعة',
    portalAvailableTag: 'متاحة للدخول ⚡',
    portalEmptyBadge: 'لم تقم بتفعيل أي مقرر بعد',
    portalEmptyTitle: 'ابدأ الآن! انتقل إلى المقررات المتاحة وفعّل مقررك ⚡',
    portalEmptyDesc: 'اختر المقرر المناسب لك واضغط على تفعيل للبدء الفوري في دراسة المحاضرات والاختبارات التفاعلية بنظام نمر!',
    portalEmptyBtn: 'انتقل إلى المقررات المتاحة وفعّل مقررك الآن',
    portalStepsTitle: 'خطوات التسجيل والتفعيل',
    portalStepsDesc: 'دليل تفعيل المجاني والمدفوع',
    portalContactTitle: 'تواصل معنا',
    portalContactDesc: 'واتساب وتليجرام المشرف المباشر',
    portalBrowseAvailableBtn: 'استعراض المقررات المتاحة الآن 📚',
    portalBrowsePaidBtn: 'استعراض المقررات والتفعيل الآن 💳',
    sectionsHeader: 'الأقسام التعليمية:',
    resourcesHeader: 'المصادر المتاحة',
    pickVideoTitle: 'اختر درساً للبدء',
    pickVideoDesc: 'اضغط على أي درس مرئي من القائمة اليمنى للمشاهدة والاستفادة من الملحقات التفاعلية',
    videosTab: 'فيديوهات',
    examsTab: 'اختبارات',
    filesTab: 'ملفات',
    noVideosMsg: 'لا توجد فيديوهات في هذا المصدر بعد',
    noExamsMsg: 'لا توجد اختبارات في هذا المصدر بعد',
    noFilesMsg: 'لا توجد ملفات في هذا المصدر بعد',
    featuresBtn: 'المميزات',
    statsBtn: 'إحصائياتي',
    foldersBtn: 'مجلداتي',
    startDiagnosticBtn: 'بدء اختبار تحديد المستوى الآن 🎯',
    enterChallengeBtn: 'الدخول إلى تحدي الأصدقاء ⚔️',
    readyForFullMarkBadge: 'كافية لتحقيق الدرجة الكاملة 🎯',
    footerTitle: 'رعد للقدرات | أقسام',
    footerTagline: 'بنجهّز طريقك للمئوية في القدرات، خطوة بخطوة',
    footerFollowUs: 'تابعنا',
    footerQuickLinksTitle: 'روابط سريعة',
    footerPoliciesTitle: 'سياسات المنصة',
    footerLinkHome: 'الرئيسية',
    footerLinkUsage: 'طريقة الاستخدام',
    footerLinkTopAchievers: 'تجارب المتفوقين',
    footerLinkSupport: 'تواصل مع الدعم',
    footerTermsLink: 'شروط الاستخدام',
    footerPrivacyLink: 'سياسة الخصوصية',
    footerDialectTitle: 'اللهجة',
    examSelectorStep1Badge: 'الخطوة 1 من 2 · اختيار نظام الاختبار والمظهر',
    examSelectorStep2Badge: 'الخطوة 2 من 2 · تحديد وضع الوقت',
    examSelectorTitle: 'تهيئة بيئة الاختبار التفاعلي',
    examSelectorSubtitle: 'اختر نظام المحاكاة ومظهر الشاشة الأنسب لك قبل الانطلاق',
    examThemeSwitchLabel: 'مظهر الاختبار:',
    examThemeDarkOption: 'الوضع الليلي',
    examThemeLightOption: 'الوضع النهاري',
    examThemeAutoHint: 'يتحدد تلقائياً حسب النظام المختار، ويمكنك تخصيصه وحفظه',
    examThemeSavedHint: 'تم حفظ اختيارك الشخصي لجميع اختباراتك القادمة',
    examSystemNimrTitle: 'نظام نمر',
    examSystemNimrTag: 'محاكي قياس الفعلي',
    examSystemNimrDesc: 'شريط علوي أخضر وقائمة جانبية منظمة لمتابعة أرقام الأسئلة والإحصائيات بدقة.',
    examSystemNimrBullet1: 'قائمة جانبية تفصيلية لحالة كل سؤال',
    examSystemNimrBullet2: 'بطاقة بيانات الطالب والرقم المرجعي',
    examSystemBlueTitle: 'النظام الأزرق',
    examSystemBlueTag: 'تصميم العمودين القياسي',
    examSystemBlueDesc: 'تقسيم متوازن من عمودين يفصل منطقة السؤال والخيارات عن مساحة التركيز.',
    examSystemBlueBullet1: 'تنظيم ثنائي الأعمدة خالٍ من التشتيت',
    examSystemBlueBullet2: 'تبديل فوري لحجم الخط وتمييز الأسئلة',
    examSystemStandardTitle: 'النظام الافتراضي للمنصة',
    examSystemStandardTag: 'الواجهة القياسية المرنة',
    examSystemStandardDesc: 'شريط تنقل أفقي سريع بين الأسئلة مع سبورة جانبية مفتوحة للحل.',
    examSystemStandardBullet1: 'شريط أرقام أفقي سريع الوصول',
    examSystemStandardBullet2: 'سبورة حل جانبية مدمجة في الواجهة',
    examResultQuestion: 'كيف تفضل عرض نتيجتك بعد تسليم الاختبار؟',
    examResultImmediateTitle: 'عرض النتيجة مباشرة بعد الاختبار',
    examResultImmediateDesc: 'تظهر لك الدرجة والنسبة المئوية ومراجعة الإجابات فور التسليم.',
    examResultMyResultsTitle: 'حفظ النتيجة في قسم «نتائجي» في المميزات',
    examResultMyResultsDesc: 'تُحفظ النتيجة لعرضها لاحقاً في قسم «نتائجي» دون كشفها مباشرة.',
    examStep2Title: 'اختر نظام الوقت المناسب لجلستك',
    examStep2EditSystemBtn: 'تعديل النظام والمظهر',
    examTimedTitle: 'اختبار بوقت محدد',
    examTimedDesc: 'مؤقت تنازلي دقيق يحاكي أجواء قاعات قياس ويقيس سرعة استجابتك.',
    examUntimedTitle: 'تدريب هادئ بدون وقت',
    examUntimedDesc: 'استغرق وقتك في التحليل والكتابة بالقلم والسبورة دون أي ضغط زمني.',
    examSelectorCancelBtn: 'إلغاء والعودة',
    penToolBtn: 'القلم والسبورة',
    penMenuOverlay: 'الكتابة على صورة السؤال',
    penMenuOverlayDesc: 'ارسم واكتب مباشرة فوق السؤال والصورة',
    penMenuWhiteboard: 'الكتابة على سبورة فارغة',
    penMenuWhiteboardDesc: 'مساحة حرة للحل مع زر إخفاء مؤقت',
    penToolPen: 'قلم',
    penToolEraser: 'ممحاة',
    penToolUndo: 'تراجع',
    penToolClear: 'مسح الكل',
    penToolTempHide: 'إخفاء مؤقت',
    penToolTempShow: 'إظهار السبورة',
    penToolPassthroughOn: 'اختيار إجابة',
    penToolPassthroughOff: 'متابعة الرسم',
    penToolClose: 'إغلاق القلم',
    examCountdownSetTitle: 'تحديد موعد اختبارك 🎯',
    examCountdownSetBtn: 'تحديد التاريخ',
    examCountdownRemainingPrefix: 'متبقي على اختبارك:',
    examCountdownDayUnit: 'يوم',
    examCountdownTodayMsg: 'اليوم يوم اختبارك.. استعن بالله وفالك المئوية! ⚡',
    examCountdownPassedLabel: 'انقضى الموعد السابق',
    examCountdownSetNewBtn: 'تحديد موعد اختبار جديد',
    examCountdownEditTitle: 'تعديل أو حذف موعد الاختبار',
    examCountdownModalTitle: 'تحديد موعد اختبارك القادم 🎯',
    examCountdownModalSubtitle: 'اختر تاريخ اختبارك من التقويم ليتم احتساب الأيام المتبقية تلقائياً كل يوم على جهازك',
    examCountdownInputLabel: 'تاريخ الاختبار:',
    examCountdownSaveBtn: 'حفظ الموعد',
    examCountdownDeleteBtn: 'حذف الموعد',
    examCountdownCancelBtn: 'إلغاء',
    examCountdownPreviewLabel: 'الموعد المحدد:',
  },
};

export function loadSavedDialect(): DialectId {
  if (typeof window === 'undefined') return 'eg';
  try {
    const raw = window.localStorage.getItem(DIALECT_STORAGE_KEY);
    if (raw === 'eg' || raw === 'sa' || raw === 'fusha') {
      return raw;
    }
  } catch {}
  return 'eg';
}

export function saveDialectLocally(dialect: DialectId): DialectId {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DIALECT_STORAGE_KEY, dialect);
    } catch {}
  }
  return dialect;
}

interface DialectContextValue {
  dialect: DialectId;
  setDialect: (next: DialectId) => void;
  t: DialectDictionary;
}

const DialectContext = createContext<DialectContextValue>({
  dialect: 'eg',
  setDialect: () => {},
  t: DICTIONARIES.eg,
});

export const DialectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialect, setDialectState] = useState<DialectId>(() => loadSavedDialect());

  const setDialect = useCallback((next: DialectId) => {
    const valid = saveDialectLocally(next);
    setDialectState(valid);
  }, []);

  const value = useMemo(
    () => ({
      dialect,
      setDialect,
      t: DICTIONARIES[dialect] || DICTIONARIES.eg,
    }),
    [dialect, setDialect]
  );

  return <DialectContext.Provider value={value}>{children}</DialectContext.Provider>;
};

export function useDialect(): DialectContextValue {
  return useContext(DialectContext);
}
