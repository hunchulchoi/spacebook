import { AppNav } from "@/components/app-nav";
import { ToastHost } from "@/components/toast";
import { CUSTOMER_NAV } from "@/lib/nav";

export default function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AppNav items={CUSTOMER_NAV} maxWidth={1280} search />
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-20 pt-6 sm:px-6 sm:pb-8 lg:px-8">
        {children}
      </main>
      <ToastHost />
    </>
  );
}
