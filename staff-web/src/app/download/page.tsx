import type { Metadata } from "next";
import { visitHref, visitLanguage } from "@/lib/visit-i18n";
import "./download.css";

export const dynamic = "force-dynamic";

function resolveMobileUrl(): string {
  const fallback = "https://sila-masjid-mobile.vercel.app";
  const candidate = process.env.NEXT_PUBLIC_MOBILE_WEB_URL?.trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:") return parsed.origin;
  } catch {
    // Fall back to canonical production mobile web URL on invalid config.
  }
  return fallback;
}

type PageProps = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const lang = visitLanguage((await searchParams).lang);
  return {
    title: (lang === "ar" ? "تثبيت تطبيق الجوال" : "Install Mobile App") + " | SILA",
    description:
      lang === "ar"
        ? "افتح تطبيق صِلَة للجوال أو امسح رمز QR لتثبيته على الشاشة الرئيسية."
        : "Open the SILA mobile web app or scan the QR code to install it on your phone.",
  };
}

export default async function DownloadPage({ searchParams }: PageProps) {
  const lang = visitLanguage((await searchParams).lang);
  const ar = lang === "ar";
  const mobileUrl = resolveMobileUrl();

  return (
    <main className="download-page" lang={lang} dir={ar ? "rtl" : "ltr"}>
      <header className="download-header">
        <a href={visitHref("/visit", lang)} className="download-brand">
          <span className="mark" aria-hidden="true">✧</span>
          <span>
            SILA <span lang="ar" dir="rtl">صِلَة</span>
          </span>
        </a>
        <nav className="download-nav" aria-label={ar ? "التنقل" : "Navigation"}>
          <a href={visitHref("/visit", lang)}>{ar ? "الموقع العام" : "Public website"}</a>
          {!process.env.SILA_STAFF_PORTAL_KEY?.trim() ? (
            <a href="/">{ar ? "دخول الموظفين" : "Staff sign in"}</a>
          ) : null}
          <a href={visitHref("/download", ar ? "en" : "ar")} lang={ar ? "en" : "ar"} dir={ar ? "ltr" : "rtl"}>
            {ar ? "English" : "العربية"}
          </a>
        </nav>
      </header>

      <div className="download-wrap">
        <section className="download-hero" aria-labelledby="download-heading">
          <div>
            <p className="eyebrow">{ar ? "تطبيق الجوال والويب · صِلَة" : "SILA · MOBILE WEB APP"}</p>
            <h1 id="download-heading">
              {ar ? "احصل على صِلَة على هاتفك." : "Keep your mosque close on any phone."}
            </h1>
            <p className="download-lead">
              {ar
                ? "امسح رمز QR بكاميرا هاتفك أو افتح الرابط أدناه لتثبيت تطبيق الويب التقدمي (PWA) مباشرةً على الشاشة الرئيسية دون انتظار متاجر التطبيقات."
                : "Scan the QR code with your phone camera or open the link below to launch and install the SILA progressive web app (PWA) right on your home screen."}
            </p>
            <div className="download-cta-row">
              <a className="download-btn download-btn-primary" href={mobileUrl} rel="noopener noreferrer">
                {ar ? "فتح تطبيق الجوال" : "Open mobile web app"}
              </a>
              <a className="download-btn download-btn-secondary" href={visitHref("/visit", lang)}>
                {ar ? "زيارة الموقع العام" : "View public website"}
              </a>
            </div>
            <p className="download-url">
              {ar ? "الرابط المباشر:" : "Direct link:"}{" "}
              <a href={mobileUrl} rel="noopener noreferrer" dir="ltr">
                {mobileUrl}
              </a>
            </p>
          </div>

          <aside className="download-qr-card" aria-label={ar ? "رمز QR لتطبيق الجوال" : "QR code for the mobile app"}>
            <div className="download-qr-frame">
              <img
                src="/qr-mobile.png"
                width={240}
                height={240}
                alt={
                  ar
                    ? "رمز QR يفتح تطبيق صِلَة للجوال على " + mobileUrl
                    : "QR code opening the SILA mobile web app at " + mobileUrl
                }
              />
            </div>
            <p className="download-qr-caption">
              {ar ? "امسح الرمز لفتح التطبيق على الهاتف" : "Scan to open on iPhone or Android"}
            </p>
            <div className="download-qr-links">
              <a href="/qr-mobile.png" download="sila-mobile-qr.png">
                {ar ? "تنزيل PNG" : "Download PNG"}
              </a>
              <a href="/qr-mobile.svg" download="sila-mobile-qr.svg">
                {ar ? "تنزيل SVG (للطباعة)" : "Download SVG (print)"}
              </a>
            </div>
          </aside>
        </section>

        <section className="download-grid" aria-label={ar ? "خطوات التثبيت" : "Install instructions"}>
          <article className="download-card">
            <h2>{ar ? "iPhone و iPad (Safari)" : "iPhone & iPad (Safari)"}</h2>
            <ol>
              <li>{ar ? "افتح الرابط أعلاه باستخدام متصفح Safari." : "Open the mobile app link in Safari."}</li>
              <li>{ar ? "اضغط على زر المشاركة (مربع بسهم لأعلى)." : "Tap the Share button in the toolbar."}</li>
              <li>{ar ? "اختر «إضافة إلى الشاشة الرئيسية»." : "Choose “Add to Home Screen”."}</li>
              <li>{ar ? "اضغط «إضافة» ليظهر التطبيق كأيقونة مستقلة." : "Tap “Add” to launch SILA like an app."}</li>
            </ol>
          </article>

          <article className="download-card">
            <h2>{ar ? "Android (Chrome)" : "Android (Chrome)"}</h2>
            <ol>
              <li>{ar ? "افتح الرابط أعلاه باستخدام متصفح Chrome." : "Open the mobile app link in Chrome."}</li>
              <li>{ar ? "اضغط على القائمة (⋮) في أعلى المتصفح." : "Tap the menu icon (⋮) in the browser bar."}</li>
              <li>{ar ? "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»." : "Select “Install app” or “Add to Home screen”."}</li>
              <li>{ar ? "أكّد التثبيت لفتحه بملء الشاشة." : "Confirm to install and launch full-screen."}</li>
            </ol>
          </article>

          <article className="download-card">
            <h2>{ar ? "الحاسوب (Chrome / Edge)" : "Desktop (Chrome / Edge)"}</h2>
            <ol>
              <li>{ar ? "افتح رابط تطبيق الجوال في المتصفح." : "Open the mobile app link in your browser."}</li>
              <li>{ar ? "اضغط على أيقونة التثبيت في شريط العنوان." : "Click the install icon in the address bar."}</li>
              <li>{ar ? "سيُفتح التطبيق في نافذة آمنة ومستقلة." : "SILA will run in its own standalone window."}</li>
            </ol>
          </article>
        </section>

        <section className="download-note" aria-labelledby="native-build-note">
          <h2 id="native-build-note">
            {ar ? "ملاحظة حول نسخ المتاجر الأصلية (APK / IPA)" : "About native APK & App Store (IPA) packages"}
          </h2>
          <p>
            {ar
              ? "يوفّر هذا الرابط تطبيق الويب التقدمي القابل للتثبيت فورًا باستخدام HTTPS وحماية CORS صارمة ومصادقة Bearer دون تخزين مواقيت قديمة دون اتصال. أما ملفات التثبيت الأصلية الموقّعة (Android APK و iOS IPA) فتتطلب البناء عبر Expo EAS (باستخدام ملف masjid-mobile/eas.json) وحسابات التوقيع الخاصة بمالك المشروع في Expo و Apple و Google، ولا تُعرض هنا إلا بعد اكتمال التوقيع والمراجعة."
              : "This link provides the live installable Progressive Web App over HTTPS with strict CORS and Bearer-only web authentication, and intentionally never caches stale prayer times or emergency notices offline. Signed native Android (.apk) and iOS (.ipa) store binaries require Expo EAS (configured in masjid-mobile/eas.json) with the owner's Expo, Apple Developer, and Google Play signing credentials; they are not presented as published until signed and reviewed."}
          </p>
        </section>

        <footer className="download-footer">
          <span>{ar ? "صِلَة · المجتمع والتواصل" : "SILA · Community and connection"}</span>
          <span>{ar ? "يستخدم اتصال HTTPS فقط · بدون بيانات تجريبية" : "HTTPS only · No fabricated prayer or payment data"}</span>
        </footer>
      </div>
    </main>
  );
}
