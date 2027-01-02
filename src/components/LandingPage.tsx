import React from 'react';
import {
  Sun,
  Moon,
  ArrowLeft,
  Video,
  FileCheck2,
  Cpu,
  FolderKanban,
  Layers,
} from 'lucide-react';
import { SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { PlatformFooter } from './PlatformFooter';
import { useDialect } from '../utils/dialect';

interface LandingPageProps {
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onGoToLogin: () => void;
  onSecretTriggerAdmin: () => void;
}

/* ==================== Custom Expressive Illustrations for the 4 Tech Cards ==================== */

const FriendsChallengeIllustration: React.FC<{ isDarkMode: boolean }> = ({ isDarkMode }) => (
  <svg
    viewBox="0 0 320 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-36 select-none"
    aria-hidden="true"
  >
    <rect
      x="12"
      y="14"
      width="296"
      height="122"
      rx="10"
      fill={isDarkMode ? '#142645' : '#F4F8FC'}
      stroke={isDarkMode ? '#27406B' : '#DCE7F3'}
    />
    {/* Right Player Card */}
    <rect
      x="196"
      y="30"
      width="96"
      height="90"
      rx="8"
      fill={isDarkMode ? '#1E293B' : '#FFFFFF'}
      stroke="#10B981"
      strokeWidth="1.5"
    />
    <circle cx="244" cy="56" r="14" fill="#10B981" fillOpacity="0.18" stroke="#10B981" strokeWidth="1.5" />
    <circle cx="244" cy="53" r="5" fill="#10B981" />
    <path d="M234 66C236 61 252 61 254 66" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
    <rect x="218" y="79" width="52" height="7" rx="3.5" fill={isDarkMode ? '#334155' : '#E2E8F0'} />
    <text x="244" y="106" textAnchor="middle" fill="#10B981" fontSize="14" fontWeight="900">
      100%
    </text>

    {/* Left Player Card */}
    <rect
      x="28"
      y="30"
      width="96"
      height="90"
      rx="8"
      fill={isDarkMode ? '#1E293B' : '#FFFFFF'}
      stroke="#3B82F6"
      strokeWidth="1.5"
    />
    <circle cx="76" cy="56" r="14" fill="#3B82F6" fillOpacity="0.18" stroke="#3B82F6" strokeWidth="1.5" />
    <circle cx="76" cy="53" r="5" fill="#3B82F6" />
    <path d="M66 66C68 61 84 61 86 66" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
    <rect x="50" y="79" width="52" height="7" rx="3.5" fill={isDarkMode ? '#334155' : '#E2E8F0'} />
    <text x="76" y="106" textAnchor="middle" fill="#3B82F6" fontSize="14" fontWeight="900">
      95%
    </text>

    {/* Center Trophy & VS Medallion */}
    <circle
      cx="160"
      cy="75"
      r="24"
      fill={isDarkMode ? '#1E293B' : '#FFFBEB'}
      stroke="#F59E0B"
      strokeWidth="2"
    />
    {/* Trophy */}
    <path d="M150 64H170V72C170 77.5 165.5 82 160 82C154.5 82 150 77.5 150 72V64Z" fill="#F59E0B" />
    <path d="M150 66H145C145 71 147 74 150 74" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M170 66H175C175 71 173 74 170 74" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
    <rect x="157" y="82" width="6" height="5" fill="#D97706" />
    <rect x="152" y="87" width="16" height="3.5" rx="1.5" fill="#D97706" />
    {/* Connection lines */}
    <path d="M124 75H136" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="3 3" />
    <path d="M184 75H196" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="3 3" />
  </svg>
);

const DualExamSystemsIllustration: React.FC<{ isDarkMode: boolean }> = ({ isDarkMode }) => (
  <svg
    viewBox="0 0 320 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-36 select-none"
    aria-hidden="true"
  >
    <rect
      x="20"
      y="14"
      width="280"
      height="112"
      rx="10"
      fill={isDarkMode ? '#142645' : '#FFFFFF'}
      stroke={isDarkMode ? '#2B4470' : '#CBD5E1'}
      strokeWidth="2"
    />
    <rect x="142" y="126" width="36" height="8" fill={isDarkMode ? '#334155' : '#94A3B8'} />
    <rect x="120" y="134" width="80" height="5" rx="2.5" fill={isDarkMode ? '#475569' : '#64748B'} />

    <rect x="163" y="22" width="129" height="96" rx="6" fill={isDarkMode ? '#0B2828' : '#F0FDFA'} stroke="#00A59A" strokeWidth="1.5" />
    <rect x="163" y="22" width="129" height="18" rx="4" fill="#00A59A" />
    <text x="227" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800">
      نظام نمر (قياس)
    </text>
    <rect x="172" y="48" width="16" height="14" rx="2" fill="#2E7D32" />
    <rect x="192" y="48" width="16" height="14" rx="2" fill="#2E7D32" />
    <rect x="212" y="48" width="16" height="14" rx="2" fill="#4A90E2" />
    <rect x="232" y="48" width="16" height="14" rx="2" fill="#FF5722" />
    <rect x="252" y="48" width="32" height="14" rx="2" fill={isDarkMode ? '#134E4A' : '#CCFBF1'} />
    <rect x="172" y="70" width="112" height="8" rx="3" fill={isDarkMode ? '#134E4A' : '#99F6E4'} />
    <rect x="172" y="84" width="90" height="8" rx="3" fill={isDarkMode ? '#115E59' : '#CCFBF1'} />
    <rect x="172" y="99" width="54" height="12" rx="3" fill="#00A59A" />

    <rect x="28" y="22" width="129" height="96" rx="6" fill={isDarkMode ? '#0B1E33' : '#F0F9FF'} stroke="#005A8C" strokeWidth="1.5" />
    <rect x="28" y="22" width="129" height="18" rx="4" fill="#005A8C" />
    <text x="92" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800">
      النظام الأزرق المحوسب
    </text>
    <rect x="37" y="48" width="110" height="10" rx="3" fill="#4A148C" fillOpacity="0.22" />
    <circle cx="46" cy="70" r="4.5" stroke="#005A8C" strokeWidth="1.5" fill="#005A8C" />
    <rect x="56" y="66" width="84" height="7" rx="3" fill={isDarkMode ? '#1E3A5F' : '#BAE6FD'} />
    <circle cx="46" cy="86" r="4.5" stroke="#005A8C" strokeWidth="1.5" />
    <rect x="56" y="82" width="72" height="7" rx="3" fill={isDarkMode ? '#1E293B' : '#E2E8F0'} />
    <rect x="37" y="99" width="54" height="12" rx="3" fill="#005A8C" />
  </svg>
);

const LevelAssessmentIllustration: React.FC<{ isDarkMode: boolean }> = ({ isDarkMode }) => (
  <svg
    viewBox="0 0 320 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-36 select-none"
    aria-hidden="true"
  >
    <rect
      x="14"
      y="14"
      width="292"
      height="122"
      rx="10"
      fill={isDarkMode ? '#142645' : '#F4F8FC'}
      stroke={isDarkMode ? '#27406B' : '#DCE7F3'}
    />
    <line x1="36" y1="112" x2="180" y2="112" stroke={isDarkMode ? '#334155' : '#CBD5E1'} strokeWidth="1.5" />
    <line x1="36" y1="34" x2="36" y2="112" stroke={isDarkMode ? '#334155' : '#CBD5E1'} strokeWidth="1.5" />
    <rect x="48" y="86" width="18" height="26" rx="3" fill="#3B82F6" fillOpacity="0.45" />
    <rect x="76" y="72" width="18" height="40" rx="3" fill="#3B82F6" fillOpacity="0.65" />
    <rect x="104" y="56" width="18" height="56" rx="3" fill="#10B981" fillOpacity="0.8" />
    <rect x="132" y="38" width="18" height="74" rx="3" fill="#10B981" />
    <path
      d="M57 82 L85 68 L113 52 L141 34 L168 28"
      stroke="#F59E0B"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="141" cy="34" r="4" fill="#F59E0B" />
    <circle cx="168" cy="28" r="4.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />

    <circle
      cx="244"
      cy="75"
      r="36"
      stroke={isDarkMode ? '#1E293B' : '#E2E8F0'}
      strokeWidth="8"
    />
    <circle
      cx="244"
      cy="75"
      r="36"
      stroke="#10B981"
      strokeWidth="8"
      strokeLinecap="round"
      strokeDasharray="226"
      strokeDashoffset="22"
      transform="rotate(-90 244 75)"
    />
    <text
      x="244"
      y="74"
      textAnchor="middle"
      fill={isDarkMode ? '#FFFFFF' : '#0F172A'}
      fontSize="17"
      fontWeight="900"
    >
      96%
    </text>
    <text
      x="244"
      y="90"
      textAnchor="middle"
      fill="#10B981"
      fontSize="9"
      fontWeight="800"
    >
      ممتاز
    </text>
  </svg>
);

const QuestionFoldersIllustration: React.FC<{ isDarkMode: boolean }> = ({ isDarkMode }) => (
  <svg
    viewBox="0 0 320 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-36 select-none"
    aria-hidden="true"
  >
    <rect
      x="14"
      y="14"
      width="292"
      height="122"
      rx="10"
      fill={isDarkMode ? '#142645' : '#F4F8FC'}
      stroke={isDarkMode ? '#27406B' : '#DCE7F3'}
    />
    <path
      d="M32 42C32 38.5 34.5 36 38 36H76L84 44H136C139.5 44 142 46.5 142 50V110C142 113.5 139.5 116 136 116H38C34.5 116 32 113.5 32 110V42Z"
      fill={isDarkMode ? '#1E3A8A' : '#DBEAFE'}
      stroke="#3B82F6"
      strokeWidth="1.5"
    />
    <rect x="44" y="60" width="84" height="12" rx="3" fill={isDarkMode ? '#1E293B' : '#FFFFFF'} />
    <rect x="44" y="78" width="64" height="8" rx="3" fill="#3B82F6" fillOpacity="0.65" />
    <text x="87" y="104" textAnchor="middle" fill={isDarkMode ? '#93C5FD' : '#1E40AF'} fontSize="10" fontWeight="800">
      مجلداتي الخاصة
    </text>

    <path
      d="M178 42C178 38.5 180.5 36 184 36H222L230 44H282C285.5 44 288 46.5 288 50V110C288 113.5 285.5 116 282 116H184C180.5 116 178 113.5 178 110V42Z"
      fill={isDarkMode ? '#451A03' : '#FEF3C7'}
      stroke="#F59E0B"
      strokeWidth="1.5"
    />
    <rect x="190" y="60" width="84" height="12" rx="3" fill={isDarkMode ? '#1E293B' : '#FFFFFF'} />
    <rect x="190" y="78" width="60" height="8" rx="3" fill="#F59E0B" fillOpacity="0.75" />
    <text x="233" y="104" textAnchor="middle" fill={isDarkMode ? '#FCD34D' : '#92400E'} fontSize="10" fontWeight="800">
      مجلد الأخطاء التراكمي
    </text>

    <circle cx="160" cy="76" r="14" fill="#10B981" />
    <path d="M155 71H165V83L160 79.5L155 83V71Z" fill="#FFFFFF" />
  </svg>
);

export const LandingPage: React.FC<LandingPageProps> = ({
  systemSettings,
  isDarkMode,
  toggleDarkMode,
  onGoToLogin,
  onSecretTriggerAdmin,
}) => {
  const { t } = useDialect();
  const activeTheme = systemSettings.activeTheme;
  const effectiveLogoUrl = systemSettings.authImages?.loginLogoUrl?.trim() || systemSettings.logoUrl;

  const rawWhatsapp = systemSettings.whatsappNumber || '966500000000';
  const cleanWhatsapp = rawWhatsapp.replace(/[^0-9]/g, '') || '966500000000';
  const whatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
    'السلام عليكم، أتواصل معكم بخصوص منصة أقسام رعد'
  )}`;

  const rawTelegram = systemSettings.telegramUsername || '@raad_aksam';
  const cleanTelegram =
    rawTelegram.replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '').trim() || 'raad_aksam';
  const telegramUrl = `https://t.me/${cleanTelegram}`;

  const excellenceBoxes = [
    {
      num: '01',
      title: 'شرح أقسام رعد',
      desc: 'شروحات تأسيسية مركزة تبسط القوانين وتكشف لك أسرع طرق الحل في القدرات.',
      icon: Video,
      iconTone: isDarkMode ? 'text-sky-400' : 'text-sky-700',
    },
    {
      num: '02',
      title: 'اختبار أقسام رعد',
      desc: 'اختبارات تفاعلية شاملة ومحدثة بتوقيت حقيقي وتصحيح فوري مع التوضيح.',
      icon: FileCheck2,
      iconTone: isDarkMode ? 'text-emerald-400' : 'text-emerald-700',
    },
    {
      num: '03',
      title: 'نظام أقسام رعد',
      desc: 'أنظمة اختبار محاكية لبيئة الاختبار الفعلية تضمن جاهزيتك الكاملة بدون مفاجآت.',
      icon: Cpu,
      iconTone: isDarkMode ? 'text-amber-400' : 'text-amber-700',
    },
    {
      num: '04',
      title: 'مجلدات أقسام رعد',
      desc: 'تجميع ذكي وتراكمي للأخطاء مع حفظ الأسئلة المهمة وتصديرها بصيغة PDF.',
      icon: FolderKanban,
      iconTone: isDarkMode ? 'text-indigo-400' : 'text-indigo-700',
    },
  ];

  const techCards = [
    {
      num: '01',
      title: 'تحدي الأصدقاء',
      desc: 'نافس أصدقاءك في اختبارات مباشرة، قارن نتائجك وسرعتك، وعزّز حماسك للوصول إلى القمة.',
      illustration: <FriendsChallengeIllustration isDarkMode={isDarkMode} />,
    },
    {
      num: '02',
      title: 'الاختبار بالنظام الأزرق ونظام نمر',
      desc: 'تجربة محوسبة مطابقة لأنظمة الاختبار الرسمية بتصميم النظام الأزرق ونظام نمر مع مراجعة كاملة قبل التسليم.',
      illustration: <DualExamSystemsIllustration isDarkMode={isDarkMode} />,
    },
    {
      num: '03',
      title: 'تحديد مستوى الطالب',
      desc: 'تحليل فوري ودقيق لنسبتك ومستواك في كل قسم لترصد نقاط قوتك وترفع درجتك خطوة بخطوة.',
      illustration: <LevelAssessmentIllustration isDarkMode={isDarkMode} />,
    },
    {
      num: '04',
      title: 'مجلدات لحفظ الأسئلة',
      desc: 'مجلد أخطاء تراكمي ومجلدات مخصصة تحفظ فيها الأسئلة الصعبة وتعيد التدرب عليها أو تطبعها كملف PDF.',
      illustration: <QuestionFoldersIllustration isDarkMode={isDarkMode} />,
    },
  ];

  return (
    <div
      dir="rtl"
      style={{
        background: isDarkMode
          ? 'linear-gradient(155deg, #12213b 0%, #152b47 36%, #133548 70%, #172744 100%)'
          : 'linear-gradient(155deg, #eef5fb 0%, #eaf6f3 48%, #f1f4fb 100%)',
      }}
      className={`relative min-h-screen flex flex-col justify-between transition-colors overflow-x-hidden ${
        isDarkMode ? 'text-slate-100' : 'text-slate-900'
      }`}
    >
      {/* Calm Ambient Color Washes & Translucent Academic Vector Artwork */}
      <div
        data-transparent-overlay="true"
        className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
        {/* Soft Radial Ambient Color Blooms */}
        <div
          className="absolute -top-28 -right-24 w-[36rem] h-[36rem] rounded-full blur-3xl"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(45, 212, 191, 0.14) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(20, 184, 166, 0.13) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute top-1/3 -left-28 w-[34rem] h-[34rem] rounded-full blur-3xl"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(96, 165, 250, 0.15) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(56, 189, 248, 0.14) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-32 right-1/4 w-[38rem] h-[30rem] rounded-full blur-3xl"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(165, 180, 252, 0.12) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(129, 140, 248, 0.10) 0%, transparent 70%)',
          }}
        />

        {/* Full-Viewport Translucent Academic & Geometric Line Artwork */}
        <svg
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className={`w-full h-full ${
            isDarkMode ? 'text-sky-200/90' : 'text-teal-900/75'
          }`}
        >
          <defs>
            <radialGradient id="landingArtCenterFade" cx="50%" cy="46%" r="58%">
              <stop offset="0%" stopColor="white" stopOpacity="0.22" />
              <stop offset="65%" stopColor="white" stopOpacity="0.72" />
              <stop offset="100%" stopColor="white" stopOpacity="1" />
            </radialGradient>
            <mask id="landingArtMask">
              <rect width="1440" height="900" fill="url(#landingArtCenterFade)" />
            </mask>
          </defs>

          <g mask="url(#landingArtMask)">
            {/* Subtle Corner Blueprint Dots */}
            <g opacity={isDarkMode ? '0.14' : '0.11'}>
              {[64, 92, 120, 148].map((cx) =>
                [112, 140, 168].map((cy) => (
                  <circle key={`ltl_${cx}_${cy}`} cx={cx} cy={cy} r="2" fill="currentColor" />
                ))
              )}
              {[1292, 1320, 1348, 1376].map((cx) =>
                [718, 746, 774].map((cy) => (
                  <circle key={`lbr_${cx}_${cy}`} cx={cx} cy={cy} r="2" fill="currentColor" />
                ))
              )}
            </g>

            {/* Top-Right Composition: Orbital Compass Rings + Open Study Book */}
            <g opacity={isDarkMode ? '0.15' : '0.11'}>
              <circle cx="1295" cy="175" r="158" stroke="currentColor" strokeWidth="1.4" strokeDasharray="8 6" />
              <circle cx="1295" cy="175" r="116" stroke="currentColor" strokeWidth="1.1" />
              <circle cx="1295" cy="175" r="74" stroke="currentColor" strokeWidth="1" strokeDasharray="3 6" />
              <g transform="translate(1202 108) rotate(8)">
                <path
                  d="M0 24C0 12 9 4 21 4H66C80 4 88 12 88 26V132C88 122 79 116 66 116H21C9 116 0 108 0 96V24Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.08"
                />
                <path
                  d="M176 24C176 12 167 4 155 4H110C96 4 88 12 88 26V132C88 122 97 116 110 116H155C167 116 176 108 176 96V24Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.05"
                />
                <path d="M18 34H68M18 52H62M18 70H52" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <rect x="108" y="30" width="46" height="16" rx="4" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.2" />
                <path d="M108 64H154M108 82H146" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M130 -6V26L138 18L146 26V-6" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />
              </g>
            </g>

            {/* Top-Left Composition: Graduation Cap + Mastery Steps + Sparkles */}
            <g opacity={isDarkMode ? '0.14' : '0.11'}>
              <circle cx="155" cy="195" r="140" stroke="currentColor" strokeWidth="1.3" strokeDasharray="6 6" />
              <circle cx="155" cy="195" r="96" stroke="currentColor" strokeWidth="1.1" />
              <g transform="translate(88 94) rotate(-10)">
                <polygon
                  points="75,6 146,38 75,70 4,38"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.11"
                  strokeLinejoin="round"
                />
                <path
                  d="M32 52V84C32 95 51 104 75 104C99 104 118 95 118 84V52"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  fill="currentColor"
                  fillOpacity="0.06"
                />
                <path d="M138 42V80" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="138" cy="84" r="4" fill="currentColor" fillOpacity="0.4" />
              </g>
              <rect x="78" y="264" width="16" height="34" rx="4" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.2" />
              <rect x="102" y="248" width="16" height="50" rx="4" fill="currentColor" fillOpacity="0.19" stroke="currentColor" strokeWidth="1.2" />
              <rect x="126" y="230" width="16" height="68" rx="4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.2" />
              <rect x="150" y="208" width="16" height="90" rx="4" fill="currentColor" fillOpacity="0.30" stroke="currentColor" strokeWidth="1.2" />
              <path d="M250 108L255 122L269 127L255 132L250 146L245 132L231 127L245 122L250 108Z" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.15" />
            </g>

            {/* Bottom-Left Composition: Sacred Hexagon + Study Sheet + Raad Bolt */}
            <g opacity={isDarkMode ? '0.14' : '0.11'}>
              <circle cx="165" cy="705" r="150" stroke="currentColor" strokeWidth="1.3" strokeDasharray="7 5" />
              <polygon
                points="165,602 254,653 254,756 165,808 76,756 76,653"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="currentColor"
                fillOpacity="0.05"
              />
              <g transform="translate(86 642) rotate(-9)">
                <rect x="0" y="0" width="96" height="122" rx="14" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.08" />
                <rect x="16" y="18" width="44" height="8" rx="4" fill="currentColor" fillOpacity="0.24" />
                <path d="M16 44H80M16 62H72M16 80H56" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </g>
              <g transform="translate(216 662)">
                <path
                  d="M22 0L4 32H20L12 62L40 24H22L22 0Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  fill="currentColor"
                  fillOpacity="0.18"
                  strokeLinejoin="round"
                />
              </g>
            </g>

            {/* Bottom-Right Composition: Set-Square Triangle & Fountain Pen Nib */}
            <g opacity={isDarkMode ? '0.14' : '0.11'}>
              <circle cx="1275" cy="710" r="144" stroke="currentColor" strokeWidth="1.3" strokeDasharray="5 6" />
              <g transform="translate(1152 624) rotate(12)">
                <polygon
                  points="0,124 138,124 0,0"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  fill="currentColor"
                  fillOpacity="0.07"
                  strokeLinejoin="round"
                />
                <polygon
                  points="22,102 80,102 22,50"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  fill="none"
                  strokeLinejoin="round"
                />
              </g>
              <g transform="translate(1292 608) rotate(28)">
                <path
                  d="M24 0L46 42L32 70H16L2 42L24 0Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  fill="currentColor"
                  fillOpacity="0.14"
                  strokeLinejoin="round"
                />
                <line x1="24" y1="0" x2="24" y2="36" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="24" cy="40" r="4" fill="currentColor" />
              </g>
            </g>

            {/* Flowing Mid-Canvas Ribbons */}
            <g opacity={isDarkMode ? '0.10' : '0.08'}>
              <path
                d="M-40 475C220 335 460 575 740 435C1020 295 1240 495 1480 385"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeDasharray="8 8"
              />
              <path
                d="M-40 515C240 380 480 610 760 470C1040 330 1250 530 1480 425"
                stroke="currentColor"
                strokeWidth="1"
              />
            </g>
          </g>
        </svg>
      </div>

      {/* ================= CLEAN 3-ZONE EDITORIAL TOP NAVIGATION ================= */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
          isDarkMode
            ? 'bg-[#12223d]/80 border-sky-200/15 text-white'
            : 'bg-white/80 border-sky-200/70 text-slate-900'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 sm:h-[74px] flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#hero"
            className="flex items-center gap-3 whitespace-nowrap shrink-0 min-w-0"
          >
            <BrandLogo
              customLogoUrl={effectiveLogoUrl}
              size="md"
              primaryColor={activeTheme?.primary || '#059669'}
            />
            <span className="text-base sm:text-lg font-extrabold tracking-tight truncate">
              منصة أقسام رعد
            </span>
          </a>

          {/* Zone 2: Minimal Text Links */}
          <nav
            className={`hidden md:flex items-center gap-7 text-sm font-semibold ${
              isDarkMode ? 'text-slate-200' : 'text-slate-600'
            }`}
          >
            <a
              href="#hero"
              className="hover:text-emerald-400 whitespace-nowrap shrink-0 transition"
            >
              {t.landingNavHome}
            </a>
            <a
              href="#excellence-100"
              className="hover:text-emerald-400 whitespace-nowrap shrink-0 transition"
            >
              {t.landingNavExcellence}
            </a>
            <a
              href="#platform-tech"
              className="hover:text-emerald-400 whitespace-nowrap shrink-0 transition"
            >
              {t.landingNavTech}
            </a>
            <a
              href="#contact-us"
              className="hover:text-emerald-400 whitespace-nowrap shrink-0 transition"
            >
              {t.landingNavContact}
            </a>
          </nav>

          {/* Zone 3: Compact Theme Toggle + Primary Login Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-white/10 border-sky-200/20 text-amber-300 hover:bg-white/15'
                  : 'bg-white/80 border-sky-200/80 text-slate-800 hover:bg-white'
              }`}
              title={isDarkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
              aria-label={isDarkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              data-preserve-colors="true"
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>دخول الطالب</span>
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* Clean Mobile Sub-Nav */}
        <nav
          className={`md:hidden border-t px-4 py-2 flex items-center justify-around gap-3 text-xs font-semibold overflow-x-auto ${
            isDarkMode
              ? 'border-sky-200/12 bg-[#112039]/85 text-slate-200'
              : 'border-sky-200/60 bg-[#f3f8fc]/90 text-slate-700'
          }`}
        >
          <a href="#hero" className="whitespace-nowrap px-1.5 py-0.5 hover:text-emerald-400">
            {t.landingNavHome}
          </a>
          <a href="#excellence-100" className="whitespace-nowrap px-1.5 py-0.5 hover:text-emerald-400">
            {t.landingNavExcellence}
          </a>
          <a href="#platform-tech" className="whitespace-nowrap px-1.5 py-0.5 hover:text-emerald-400">
            {t.landingNavTech}
          </a>
          <a href="#contact-us" className="whitespace-nowrap px-1.5 py-0.5 hover:text-emerald-400">
            {t.landingNavContact}
          </a>
        </nav>
      </header>

      <main className="relative z-10 flex-1">
        {/* ================= 1. ASYMMETRIC ARCHITECTURAL HERO ================= */}
        <section
          id="hero"
          className={`relative border-b ${
            isDarkMode ? 'border-sky-200/15' : 'border-sky-200/65'
          }`}
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-12 sm:py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
              {/* Right Column: Clean Editorial Typography & Direct Actions (no duplicate logo) */}
              <div className="lg:col-span-6 space-y-7 sm:space-y-8 text-right">
                <h1
                  className={`text-3xl sm:text-[2.75rem] lg:text-[3.15rem] font-extrabold tracking-normal leading-[1.48] sm:leading-[1.42] [word-spacing:0.05em] text-balance ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  طريقك الواضح لإتقان أقسام القدرات والوصول إلى 100%
                </h1>

                <p
                  className={`text-[15px] sm:text-base lg:text-[1.08rem] leading-[1.95] tracking-[0.005em] [word-spacing:0.02em] max-w-xl font-medium ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {t.landingHeroSubtitle}
                </p>

                {/* Primary + Secondary Action */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 sm:gap-4 pt-2">
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={onGoToLogin}
                    className="inline-flex items-center justify-center gap-3 px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm sm:text-base leading-normal shadow-lg shadow-emerald-600/20 transition cursor-pointer whitespace-nowrap"
                  >
                    <span>{t.landingLoginCta}</span>
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                  </button>

                  <a
                    href="#platform-tech"
                    className={`inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl border font-bold text-sm sm:text-base leading-normal transition whitespace-nowrap ${
                      isDarkMode
                        ? 'bg-white/5 border-sky-200/20 text-slate-100 hover:bg-white/10'
                        : 'bg-white/80 border-sky-200/85 text-slate-800 hover:bg-white'
                    }`}
                  >
                    <Layers className="w-4 h-4 shrink-0 text-emerald-500" />
                    <span>استكشف أنظمة التدريب</span>
                  </a>
                </div>

                {/* Calm Unboxed Summary Line */}
                <div
                  className={`pt-5 border-t flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm font-semibold leading-relaxed ${
                    isDarkMode
                      ? 'border-sky-200/15 text-slate-300'
                      : 'border-sky-200/75 text-slate-600'
                  }`}
                >
                  <span>شروحات مركّزة</span>
                  <span aria-hidden="true" className={isDarkMode ? 'text-sky-300/50' : 'text-sky-500/60'}>
                    ·
                  </span>
                  <span>بنوك أسئلة محدثة</span>
                  <span aria-hidden="true" className={isDarkMode ? 'text-sky-300/50' : 'text-sky-500/60'}>
                    ·
                  </span>
                  <span>تصحيح فوري وتحليل دقيق</span>
                </div>
              </div>

              {/* Left Column: Large Animated Platform Logo & 4 Balanced Floating Training Badges */}
              <div className="lg:col-span-6 flex items-center justify-center">
                <div className="relative w-full max-w-[540px] flex flex-col items-center justify-center gap-6 sm:gap-0 sm:min-h-[452px] py-6 px-2 sm:py-8 sm:px-4">
                  {/* Static subtle radial halo (no animated blur for 4GB RAM smoothness) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 sm:top-1/2 sm:-translate-y-1/2 w-[300px] h-[300px] sm:w-[420px] sm:h-[420px] rounded-full"
                    style={{
                      background: isDarkMode
                        ? 'radial-gradient(circle, rgba(16, 185, 129, 0.20) 0%, rgba(56, 189, 248, 0.12) 44%, transparent 72%)'
                        : 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, rgba(14, 165, 233, 0.10) 46%, transparent 74%)',
                    }}
                  />

                  {/* Subtle static concentric architectural guide rings */}
                  <div
                    aria-hidden="true"
                    className={`hidden sm:block pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] lg:w-[324px] lg:h-[324px] rounded-full border ${
                      isDarkMode ? 'border-sky-200/14' : 'border-sky-900/10'
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`hidden sm:block pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[372px] h-[372px] lg:w-[404px] lg:h-[404px] rounded-full border border-dashed ${
                      isDarkMode ? 'border-emerald-300/15' : 'border-emerald-700/12'
                    }`}
                  />

                  {/* Large Gently Floating Platform Logo (GPU transform only) */}
                  <div className="raad-hero-logo-float relative z-10 flex items-center justify-center">
                    <div
                      className={`w-48 h-48 sm:w-52 sm:h-52 lg:w-56 lg:h-56 rounded-[2rem] flex items-center justify-center p-4 border transition-colors ${
                        isDarkMode
                          ? 'bg-[#122442]/82 border-sky-200/20 shadow-[0_24px_56px_-18px_rgba(4,12,28,0.75)]'
                          : 'bg-white/92 border-sky-200/85 shadow-[0_22px_50px_-18px_rgba(15,23,42,0.18)]'
                      }`}
                    >
                      <BrandLogo
                        customLogoUrl={effectiveLogoUrl}
                        size="3xl"
                        primaryColor={activeTheme?.primary || '#059669'}
                      />
                    </div>
                  </div>

                  {/* 4 Balanced Badges: 2x2 Grid on Mobile, 4 Corners Around Logo on Desktop/Tablet */}
                  <div className="relative z-20 w-full max-w-[420px] grid grid-cols-2 gap-3 sm:contents">
                    {/* Floating Badge 1 (Top-Right): 100% */}
                    <div
                      className={`raad-hero-badge-drift-a sm:absolute sm:top-2 sm:right-2 sm:z-20 rounded-2xl border px-3.5 py-2.5 sm:px-5 sm:py-3 text-right ${
                        isDarkMode
                          ? 'bg-[#10203a]/92 border-emerald-400/35 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.55)]'
                          : 'bg-white/95 border-emerald-200 shadow-[0_10px_24px_-10px_rgba(15,23,42,0.16)]'
                      }`}
                    >
                      <div
                        className={`text-base sm:text-xl font-extrabold tabular-nums leading-snug ${
                          isDarkMode ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                        dir="ltr"
                      >
                        100%
                      </div>
                      <div
                        className={`text-[11px] font-semibold leading-normal mt-0.5 sm:whitespace-nowrap ${
                          isDarkMode ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        هدف الإتقان الشامل
                      </div>
                    </div>

                    {/* Floating Badge 2 (Top-Left): رعد AI */}
                    <div
                      className={`raad-hero-badge-drift-d sm:absolute sm:top-2 sm:left-2 sm:z-20 rounded-2xl border px-3.5 py-2.5 sm:px-5 sm:py-3 text-right ${
                        isDarkMode
                          ? 'bg-[#10203a]/92 border-blue-400/35 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.55)]'
                          : 'bg-white/95 border-blue-200 shadow-[0_10px_24px_-10px_rgba(15,23,42,0.16)]'
                      }`}
                    >
                      <div
                        className={`text-sm sm:text-base font-extrabold leading-snug whitespace-nowrap ${
                          isDarkMode ? 'text-blue-300' : 'text-blue-700'
                        }`}
                      >
                        رعد AI
                      </div>
                      <div
                        className={`text-[11px] font-semibold leading-normal mt-0.5 sm:whitespace-nowrap ${
                          isDarkMode ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        اختبارات ذكية وتحديد مستوى
                      </div>
                    </div>

                    {/* Floating Badge 3 (Bottom-Right): نمر + الأزرق */}
                    <div
                      className={`raad-hero-badge-drift-b sm:absolute sm:bottom-2 sm:right-2 sm:z-20 rounded-2xl border px-3.5 py-2.5 sm:px-5 sm:py-3 text-right ${
                        isDarkMode
                          ? 'bg-[#10203a]/92 border-sky-300/30 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.55)]'
                          : 'bg-white/95 border-sky-200 shadow-[0_10px_24px_-10px_rgba(15,23,42,0.16)]'
                      }`}
                    >
                      <div
                        className={`text-sm sm:text-base font-extrabold leading-snug whitespace-nowrap ${
                          isDarkMode ? 'text-sky-200' : 'text-sky-900'
                        }`}
                      >
                        نمر + الأزرق
                      </div>
                      <div
                        className={`text-[11px] font-semibold leading-normal mt-0.5 sm:whitespace-nowrap ${
                          isDarkMode ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        محاكاة قياس الحقيقية
                      </div>
                    </div>

                    {/* Floating Badge 4 (Bottom-Left): PDF ذكي */}
                    <div
                      className={`raad-hero-badge-drift-c sm:absolute sm:bottom-2 sm:left-2 sm:z-20 rounded-2xl border px-3.5 py-2.5 sm:px-5 sm:py-3 text-right ${
                        isDarkMode
                          ? 'bg-[#10203a]/92 border-amber-300/30 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.55)]'
                          : 'bg-white/95 border-amber-200 shadow-[0_10px_24px_-10px_rgba(15,23,42,0.16)]'
                      }`}
                    >
                      <div
                        className={`text-sm sm:text-base font-extrabold leading-snug whitespace-nowrap ${
                          isDarkMode ? 'text-amber-200' : 'text-amber-800'
                        }`}
                      >
                        PDF ذكي
                      </div>
                      <div
                        className={`text-[11px] font-semibold leading-normal mt-0.5 sm:whitespace-nowrap ${
                          isDarkMode ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        مجلد أخطاء تراكمي
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 2. EDITORIAL EXCELLENCE INDEX (100% MASTERY) ================= */}
        <section
          id="excellence-100"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16 lg:py-20"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-10">
            <div className="space-y-2 max-w-2xl">
              <div className={`text-xs font-extrabold tracking-wide ${isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>
                منهجية التفوق الدراسي
              </div>
              <h2
                className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight ${
                  isDarkMode ? 'text-white' : 'text-slate-950'
                }`}
              >
                محور التميز والوصول إلى 100%
              </h2>
            </div>
            <p
              className={`text-xs sm:text-sm max-w-md font-medium leading-relaxed ${
                isDarkMode ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {t.landingExcellenceSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Editorial 100% Pillar Card */}
            <div
              data-preserve-colors="true"
              className="lg:col-span-4 rounded-2xl p-7 sm:p-8 bg-gradient-to-br from-[#0f766e] via-[#125d70] to-[#1d3c6e] text-white flex flex-col justify-between gap-8 border border-teal-300/25 shadow-xl shadow-[#0b1a33]/35"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-emerald-200 tracking-wide">
                  المعيار الذهبي
                </span>
                <BrandLogo
                  customLogoUrl={effectiveLogoUrl}
                  size="sm"
                  primaryColor="#10b981"
                />
              </div>

              <div>
                <div
                  className="text-6xl sm:text-7xl font-extrabold tabular-nums tracking-tight leading-none text-white"
                  dir="ltr"
                >
                  100%
                </div>
                <h3 className="text-xl font-extrabold mt-4 text-white">
                  هدفنا الدرجة الكاملة
                </h3>
                <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed mt-2">
                  كل أداة داخل المنصة — من الفيديو التأسيسي حتى مجلد الأخطاء — صُممت لبناء سرعتك ودقتك يوم الاختبار الفعلي.
                </p>
              </div>

              <button
                type="button"
                data-preserve-colors="true"
                onClick={onGoToLogin}
                className="w-full py-3 px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>ابدأ رحلتك الآن</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Clean Architectural 2x2 Grid with Hairline Dividers */}
            <div
              className={`lg:col-span-8 rounded-2xl border overflow-hidden grid grid-cols-1 sm:grid-cols-2 backdrop-blur-md ${
                isDarkMode
                  ? 'bg-[#162949]/68 border-sky-200/18 divide-y sm:divide-y-0'
                  : 'bg-white/78 border-sky-200/75 shadow-sm'
              }`}
            >
              {excellenceBoxes.map((box, index) => {
                const IconComp = box.icon;
                const borderClasses = `${
                  index % 2 === 0
                    ? isDarkMode
                      ? 'sm:border-l sm:border-sky-200/15'
                      : 'sm:border-l sm:border-sky-200/70'
                    : ''
                } ${
                  index < 2
                    ? isDarkMode
                      ? 'sm:border-b sm:border-sky-200/15'
                      : 'sm:border-b sm:border-sky-200/70'
                    : ''
                }`;
                return (
                  <div
                    key={box.num}
                    className={`p-6 sm:p-7 flex flex-col justify-between gap-4 transition-colors ${borderClasses} ${
                      isDarkMode ? 'hover:bg-white/5' : 'hover:bg-sky-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          isDarkMode ? 'text-sky-200/60' : 'text-slate-400'
                        }`}
                      >
                        {box.num}
                      </span>
                      <IconComp className={`w-5 h-5 ${box.iconTone}`} />
                    </div>
                    <div>
                      <h3
                        className={`text-lg font-extrabold mb-1.5 ${
                          isDarkMode ? 'text-white' : 'text-slate-950'
                        }`}
                      >
                        {box.title}
                      </h3>
                      <p
                        className={`text-xs sm:text-sm leading-relaxed ${
                          isDarkMode ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {box.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================= 3. PLATFORM TECHNOLOGIES GALLERY ================= */}
        <section
          id="platform-tech"
          className={`border-y backdrop-blur-[2px] ${
            isDarkMode
              ? 'bg-[#101f37]/38 border-sky-200/14'
              : 'bg-white/42 border-sky-200/65'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-10">
              <div className="space-y-2 max-w-2xl">
                <div className={`text-xs font-extrabold tracking-wide ${isDarkMode ? 'text-sky-300' : 'text-sky-700'}`}>
                  تقنيات التدريب والتقييم
                </div>
                <h2
                  className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  تقنيات منصة أقسام رعد
                </h2>
              </div>
              <p
                className={`text-xs sm:text-sm max-w-md font-medium leading-relaxed ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {t.landingTechSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
              {techCards.map((card) => (
                <article
                  key={card.num}
                  className={`raad-card-interactive rounded-2xl border p-5 sm:p-6 flex flex-col gap-4 backdrop-blur-md ${
                    isDarkMode
                      ? 'bg-[#172b4d]/72 border-sky-200/18'
                      : 'bg-white/82 border-sky-200/75 shadow-sm'
                  }`}
                >
                  <div className="overflow-hidden rounded-xl">{card.illustration}</div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        className={`text-base sm:text-lg font-extrabold ${
                          isDarkMode ? 'text-white' : 'text-slate-950'
                        }`}
                      >
                        {card.title}
                      </h3>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          isDarkMode ? 'text-sky-200/60' : 'text-slate-400'
                        }`}
                      >
                        {card.num}
                      </span>
                    </div>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${
                        isDarkMode ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {card.desc}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {/* Sleek Action Strip */}
            <div
              className={`mt-8 sm:mt-10 rounded-2xl border p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-5 backdrop-blur-md ${
                isDarkMode
                  ? 'bg-[#172b4d]/72 border-sky-200/18'
                  : 'bg-white/82 border-sky-200/75 shadow-sm'
              }`}
            >
              <p
                className={`text-base sm:text-lg font-extrabold text-center md:text-right leading-relaxed ${
                  isDarkMode ? 'text-white' : 'text-slate-950'
                }`}
              >
                {t.landingTechCallout}
              </p>
              <button
                type="button"
                data-preserve-colors="true"
                onClick={onGoToLogin}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm sm:text-base transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{t.landingDiscoverCta}</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* ================= 4. CONTACT US SECTION ================= */}
        <section
          id="contact-us"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div className="space-y-1.5">
              <div className={`text-xs font-extrabold ${isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>قنوات التواصل المباشر</div>
              <h2
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isDarkMode ? 'text-white' : 'text-slate-950'
                }`}
              >
                تواصل معنا
              </h2>
            </div>
            <p
              className={`text-xs sm:text-sm font-medium max-w-md ${
                isDarkMode ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {t.landingContactSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="raad-card-interactive group rounded-2xl p-5 sm:p-7 bg-[#0F766E]/92 hover:bg-[#0D655E] border border-teal-300/20 text-white flex items-center justify-between gap-4 backdrop-blur-sm"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 32 32" className="w-7 h-7 fill-white" aria-hidden="true">
                    <path d="M16 3C8.82 3 3 8.82 3 16c0 2.48.7 4.88 2.02 6.96L3.3 29l6.24-1.64A12.93 12.93 0 0 0 16 29c7.18 0 13-5.82 13-13S23.18 3 16 3zm0 23.6c-2.06 0-4.08-.56-5.84-1.62l-.42-.25-3.7.97.99-3.6-.27-.44A10.56 10.56 0 0 1 5.4 16c0-5.85 4.75-10.6 10.6-10.6S26.6 10.15 26.6 16 21.85 26.6 16 26.6zm5.82-7.93c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.71.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.71-1.72-.98-2.35-.26-.62-.52-.54-.71-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.11 1.08-1.11 2.64 0 1.56 1.14 3.07 1.3 3.28.16.21 2.24 3.42 5.42 4.79.76.33 1.35.52 1.81.67.76.24 1.45.21 2 .13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.18-1.51-.08-.13-.29-.21-.61-.37z" />
                  </svg>
                </div>
                <div className="text-right min-w-0">
                  <h3 className="text-base sm:text-lg font-extrabold text-white">
                    تواصل عبر واتساب
                  </h3>
                  <p className="text-xs sm:text-sm text-white/85 font-medium mt-0.5 truncate">
                    رد سريع للاستفسارات والاشتراكات
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-5 h-5 text-white shrink-0 transition-transform group-hover:-translate-x-1" />
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="raad-card-interactive group rounded-2xl p-5 sm:p-7 bg-[#0c7ab0]/92 hover:bg-[#096491] border border-sky-300/20 text-white flex items-center justify-between gap-4 backdrop-blur-sm"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 32 32" className="w-7 h-7 fill-white" aria-hidden="true">
                    <path d="M27.7 5.2a1.4 1.4 0 0 0-1.46-.22L4.2 13.78a1.4 1.4 0 0 0 .06 2.62l5.6 1.87 2.1 6.72a1.2 1.2 0 0 0 2.02.48l3.15-3.22 5.95 4.41a1.4 1.4 0 0 0 2.2-.84l3.7-19.04a1.4 1.4 0 0 0-1.28-1.58zm-4.12 4.35-9.78 8.92a.8.8 0 0 0-.24.46l-.48 3.43-1.46-4.66 11.96-8.15z" />
                  </svg>
                </div>
                <div className="text-right min-w-0">
                  <h3 className="text-base sm:text-lg font-extrabold text-white">
                    تواصل عبر تليجرام
                  </h3>
                  <p className="text-xs sm:text-sm text-white/85 font-medium mt-0.5 truncate">
                    الدعم المباشر ومتابعة التحديثات
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-5 h-5 text-white shrink-0 transition-transform group-hover:-translate-x-1" />
            </a>
          </div>
        </section>
      </main>

      <PlatformFooter
        isDarkMode={isDarkMode}
        systemSettings={systemSettings}
        surfaceClassName={
          isDarkMode
            ? 'bg-[#12223d]/82 backdrop-blur-md border-sky-200/15 text-slate-300'
            : 'bg-white/78 backdrop-blur-md border-sky-200/70 text-slate-700'
        }
        onSecretTriggerAdmin={onSecretTriggerAdmin}
        onNavigateHome={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onNavigateCourses={onGoToLogin}
        onNavigateSupport={() => {
          const el = document.getElementById('contact-us');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />
    </div>
  );
};
