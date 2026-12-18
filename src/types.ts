export interface CertificateData {
  id?: string;
  certificateId?: string;
  studentName: string;
  courseTitle: string;
  issuedAt?: string;
  issueDate?: string;
  certificateNumber?: string;
  serialNumber?: string;
  directorName?: string;
  platformName?: string;
  scoreAverage?: number;
  gradeText?: string;
  customNote?: string;
  notes?: string;
  logoUrl?: string;
}

export interface StudentUser {
  id: string;
  name: string;
  email: string;
  password: string;
  daysAllowed: number;
  isUnlimited?: boolean;
  subscriptionStartDate?: string;
  subscriptionEndDate?: string;
  isIndividuallyBlocked?: boolean;
  blockedReason?: 'maintenance' | 'subscription' | 'supervisor';
  blockedCustomMessage?: string;
  isIndividuallyWhitelisted?: boolean;
  watchedVideoIds?: string[];
  watchedVideoStates?: Record<string, boolean>;
  totalExamsTaken?: number;
  averageScore?: number;
  nationalId?: string;
  phone?: string;
  createdAt: string;
  lastLoginAt?: string;
  updatedAt?: string;
  enrolledCourseIds?: string[]; // معرّفات الكورسات المفعلة والمدفوعة لهذا الطالب
  adminEnrolledUpdatedAt?: string; // تاريخ آخر تعديل إداري للكورسات المفعلة
  customRedMessage?: string; // رسالة مخصصة لكل طالب تظهر له باللون الأحمر
  isRedMessageActive?: boolean; // حالة تفعيل أو إيقاف التنبيه الأحمر (تشغيل / إيقاف)
  certificateIssued?: CertificateData | null; // شهادة الطالب المعتمدة والمصدرة من الإدارة
  telegramId?: string | number;
  telegramUsername?: string;
  telegramChatId?: string;
  googleUid?: string;
  authProvider?: 'email' | 'telegram' | 'google';
  hasCustomDisplayName?: boolean;
  photoUrl?: string;
  avatarUrl?: string;
  telegramPhotoUrl?: string;
  isDeleted?: boolean; // علامة الحذف لتسجيل الخروج الفوري للطالب في وقتها
  deletedAt?: string;
  blockedAt?: string;
  keptBannedAfterReset?: boolean;
  status?: string;
  isVip?: boolean; // حساب VIP ماسي
  subscriptionStatus?: 'unspecified' | 'active' | 'paused' | 'expired' | 'vip'; // حالة الاشتراك في المنصة
  isCounterPaused?: boolean; // هل تم قفل وتجميد العداد مؤقتاً
  pausedRemainingDays?: number; // عدد الأيام المتبقية المحفوظة عند قفل العداد
  pausedAt?: string; // تاريخ ووقت قفل العداد
  preferredThemeColor?: CourseThemeColor; // ثيم ولون الكورس المخصص المختار من الطالب
  preferredCustomThemeHex?: string; // اللون المخصص الذي يختاره الطالب بحرية
  preferredBackgroundTheme?: string; // ثيم الخلفية المفضل للطالب
  preferredCustomBackgroundHex?: string; // لون الخلفية المخصص (Hex)
  preferredBorderRadius?: 'rounded' | 'sharp'; // نمط الحواف المفضل
  preferredDarkMode?: boolean; // تفضيل الوضع الليلي/النهاري
  preferencesUpdatedAt?: string; // وقت آخر تعديل لإعدادات المظهر
  passedLessonIds?: string[]; // معرّفات الدروس التي حقق فيها الطالب 100% في اختبارها
  unlockedLessonIds?: string[]; // معرّفات الدروس المفتوحة بالتسلسل
  examCountdownDate?: string | null; // تاريخ موعد الاختبار المحدد من الطالب
  examCountdownStartDate?: string | null; // تاريخ بدء العد التنازلي للاختبار
  readNotificationIds?: string[]; // معرّفات الإشعارات التي قرأها الطالب لمنع عودتها كغير مقروءة بعد تسجيل الخروج
  preferredAttachmentsPlacement?: AttachmentsPlacement; // مكان ظهور الملحقات (داخل الزر | تحت الفيديو)
  preferredExamSystemThemes?: Partial<Record<ExamSystemType, 'dark' | 'light'>>; // ثيم كل نظام اختبار بشكل مستقل
  lastStudyBookmarks?: Record<string, StudyBookmarkEntry>; // آخر مصدر وفيديو لكل كورس
}

export type AttachmentsPlacement = 'inside_button' | 'below_video';

export interface StudyBookmarkEntry {
  sectionId?: string;
  resourceId?: string;
  videoId?: string;
  tab?: 'videos' | 'exams' | 'files';
  updatedAt?: string;
}

export type CourseThemeColor = 'default' | 'red' | 'green' | 'blue' | 'purple' | 'pink' | 'orange' | 'black' | 'custom';

export type ExamSystemType = 'nimr' | 'standard' | 'blue';

export interface CourseItem {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  imageVersion?: number;
  isLocked: boolean; // مقفول أو مفتوح
  price?: string; // تفاصيل سعر الكورس
  bankAccountImage1?: string; // صورة رقم الحساب 1
  bankAccountImage2?: string; // صورة رقم الحساب 2
  paymentMessage?: string; // رسالة تحت صور الحساب
  introLesson?: IntroLessonConfig;
  features?: FeaturesConfig;
  order: number;
  createdAt: string;
  updatedAt?: string;
}

export interface BannedEmail {
  id: string;
  email: string;
  bannedAt: string;
  reason?: string;
  name?: string;
  telegramId?: string;
  userId?: string;
  keptBannedAfterReset?: boolean;
  keptBannedAt?: string;
}

export interface ExamQuestion {
  id: string;
  questionText: string;
  imageUrl?: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string;
  difficulty?: string;
}

export interface SectionItem {
  id: string;
  courseId?: string; // الكورس التابع له هذا القسم
  title: string;
  description?: string;
  order: number;
  createdAt?: string;
}

export interface ResourceItem {
  id: string;
  courseId?: string;
  sectionId: string;
  title: string;
  description?: string;
  order: number;
  colorMode?: 'default' | 'solid' | 'gradient';
  colorPrimary?: string;
  colorSecondary?: string;
  imageUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ContentItem {
  id: string;
  resourceId: string;
  type: 'video' | 'file' | 'exam';
  title: string;
  description?: string;
  url?: string;
  backupUrl?: string;
  mediaId?: string;
  fileId?: string;
  fileData?: string; // base64 or upload data
  fileName?: string;
  fileSize?: string;
  isExternal?: boolean;
  questions?: ExamQuestion[];
  durationMinutes?: number;
  showAsEducationalVideo?: boolean;
  targetPercentage?: number;
  linkedExamIds?: string[];
  linkedFileIds?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface FolderItem {
  id: string;
  userId: string;
  courseId?: string; // معرّف الكورس التابع له المجلد
  title: string;
  color?: string; // لون مخصص للمجلد (Hex أو اسم لون)
  isDefaultMistakesFolder?: boolean;
  createdAt: string;
}

export interface FolderQuestionItem {
  id: string;
  folderId: string;
  userId: string;
  courseId?: string; // معرّف الكورس التابع له السؤال
  originalQuestionId?: string;
  questionText: string;
  imageUrl?: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string;
  sourceExamTitle?: string;
  createdAt: string;
}

export interface ExamAttempt {
  id: string;
  userId: string;
  studentName: string;
  examId: string;
  examTitle: string;
  examSystem?: ExamSystemType;
  sectionId?: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  isTimed: boolean;
  durationSeconds: number;
  targetPercentage?: number;
  createdAt: string;
}

export interface ThemeConfig {
  id: string;
  name: string;
  primary: string; // Tailwind hex or class
  secondary: string;
  accent: string;
  bgGradient: string;
  cardBg: string;
  headerBg: string;
  accentBorder: string;
  badgeBg: string;
  buttonGradient: string;
}

export type NotificationColor = 'blue' | 'emerald' | 'amber' | 'rose' | 'purple' | 'cyan';

export interface PlatformNotification {
  id: string;
  title?: string;
  message: string;
  color: NotificationColor;
  isPinned: boolean;
  targetUserId?: string; // عند التوجيه لطالب محدد فقط (يترك فارغاً للجميع)
  targetStudentName?: string;
  targetCourseId?: string; // عند توجيه الإشعار لكورس معين فقط (يترك فارغاً لكل المنصة)
  targetCourseTitle?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SystemAnnouncement {
  isActive: boolean;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'urgent';
  updatedAt?: string;
}

export interface SystemLiveStream {
  isActive: boolean;
  title: string;
  streamUrl: string;
  hostName: string;
  notes?: string;
  color?: 'green' | 'red'; // لون شريط البث عند الطالب (أخضر أو أحمر)
  targetCourseId?: string; // نطاق البث (الكل أو كورس محدد)
  targetCourseTitle?: string;
  updatedAt?: string;
}

export interface IntroLessonConfig {
  isActive: boolean;
  title: string;
  videoUrl: string;
  backupUrl?: string;
  mediaId?: string;
  fileId?: string;
  description?: string;
  updatedAt?: string;
}

export interface FeaturesConfig {
  telegramMainGroupUrl: string;
  telegramDiscussionGroupUrl: string;
  telegramMainGroupTitle?: string;
  telegramDiscussionGroupTitle?: string;
  topAchieversUrl?: string;
  isDiagnosticEnabled?: boolean;
  isFriendsChallengeEnabled?: boolean;
  updatedAt?: string;
}

export interface FriendChallengeParticipant {
  userId: string;
  name: string;
  score: number;
  correctAnswers: number;
  wrongAnswers: number;
  answers: Record<number, number>;
  isFinished: boolean;
  finishedAt?: string;
}

export interface FriendChallengeQuestionRef {
  examId: string;
  questionIndex: number;
  questionId?: string;
}

export interface FriendChallengeDoc {
  id: string;
  code: string;
  hostId: string;
  hostName: string;
  guestId?: string;
  guestName?: string;
  status: 'waiting' | 'active' | 'finished';
  examCount: number;
  selectedExamIds: string[];
  isTimed?: boolean;
  durationMinutes?: number;
  examSystem?: ExamSystemType;
  questionRefs?: FriendChallengeQuestionRef[];
  questions?: ExamQuestion[];
  participants: {
    [userId: string]: FriendChallengeParticipant;
  };
  winnerId?: string | 'tie';
  winnerName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuthImagesConfig {
  landingHeroImageUrl?: string;
  loginStudioImageUrl?: string;
  loginCardBannerUrl?: string;
  loginBackgroundImageUrl?: string;
  loginLogoUrl?: string;
  updatedAt?: string;
}

export interface SystemSettings {
  isPlatformLocked: boolean;
  lockReason: 'maintenance' | 'subscription' | 'none';
  maintenanceStyle?: 'normal' | 'not_found';
  lockMessage: string;
  maintenanceMessage?: string;
  subscriptionMessage?: string;
  whatsappNumber?: string;
  telegramUsername?: string;
  followUsUrl?: string;
  topAchieversUrl?: string;
  announcement: SystemAnnouncement;
  notifications?: PlatformNotification[];
  liveStream: SystemLiveStream;
  activeTheme: ThemeConfig;
  introLesson?: IntroLessonConfig;
  features?: FeaturesConfig;
  authImages?: AuthImagesConfig;
  logoUrl?: string;
  catalogUpdatedAt?: number;
  cachedStudentsCount?: number;
  studentsResetAt?: number;
  examsPurgedVersion?: number;
  updatedAt?: string;
}
