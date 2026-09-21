import { AppNav } from "@/components/app-nav";
import { ToastHost } from "@/components/toast";
import { ADMIN_NAV } from "@/lib/nav";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AppNav items={ADMIN_NAV} brand="Spacebook Admin" />
      <main className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-6 sm:pb-6">
        {children}
      </main>
      <ToastHost />
    </>
  );
}
