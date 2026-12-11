import { AuthGate } from '@/components/auth-gate';
import { Sidebar } from '@/components/sidebar';
import { GlobalChatWidget } from '@/components/global-chat-widget';
import { ToastProvider } from '@/components/toast';

export default function AppShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <ToastProvider>
        <div className="flex min-h-screen">
          <Sidebar />
          <main className="app-main flex min-h-screen flex-1 flex-col overflow-auto px-6 py-5 lg:px-8">
            {children}
          </main>
          <GlobalChatWidget />
        </div>
      </ToastProvider>
    </AuthGate>
  );
}
