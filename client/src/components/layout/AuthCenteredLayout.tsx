interface AuthCenteredLayoutProps {
  children: React.ReactNode;
  centeredText?: boolean;
}

export function AuthCenteredLayout({ children, centeredText = false }: AuthCenteredLayoutProps) {
  return (
    <main className="min-h-screen flex items-center justify-center p-gutter-md lg:p-gutter-xl bg-light-background text-light-on-surface">
      <div
        className={`w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-sm flex flex-col ${
          centeredText ? 'items-center text-center gap-gutter-md' : 'gap-gutter-lg'
        }`}
      >
        {children}
      </div>
    </main>
  );
}
