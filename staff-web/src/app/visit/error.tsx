"use client";

export default function VisitError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="auth-shell">
      <section className="panel narrow">
        <div className="brand">
          <span className="mark" aria-hidden="true">✧</span>
          <span>SILA <span lang="ar" dir="rtl">صِلَة</span></span>
        </div>
        <div className="section">
          <p className="eyebrow">SERVICE UNAVAILABLE · الخدمة غير متاحة حاليًا</p>
          <h1>Public schedule is temporarily unavailable.</h1>
          <p className="small">
            We could not verify live mosque information right now. No placeholder or outdated schedule is displayed.
          </p>
          <p className="small" lang="ar" dir="rtl">
            تعذّر التحقق من بيانات المسجد المباشرة حاليًا. لا تُعرض أي مواقيت تجريبية أو غير محدّثة.
          </p>
        </div>
        <div className="actions">
          <button type="button" className="primary" onClick={reset}>
            Try again · إعادة المحاولة
          </button>
          <a className="secondary" href="/download">
            Mobile app · تطبيق الجوال
          </a>
        </div>
        <p className="small section">
          <a href="/">Staff sign in</a>
        </p>
      </section>
    </main>
  );
}
