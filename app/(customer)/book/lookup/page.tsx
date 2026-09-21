import { LookupForm } from "@/components/lookup-form";

export default function LookupPage() {
  return (
    <div className="rounded-card border border-border bg-surface p-6 shadow-card">
      <h1 className="text-[22px] font-semibold text-ink">예약 조회</h1>
      <p className="mt-2 mb-6 text-[14px] text-muted">
        예약할 때 입력한 휴대폰 번호와 6자리 인증 코드로 조회합니다.
        로그인 없이 이용할 수 있습니다.
      </p>
      <LookupForm />
    </div>
  );
}
