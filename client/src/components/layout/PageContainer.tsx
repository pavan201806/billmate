interface PageContainerProps {
  children: React.ReactNode;
}

export function PageContainer({ children }: PageContainerProps) {
  return (
    <div className="flex-1 p-gutter-md lg:p-gutter-xl flex flex-col gap-gutter-lg max-w-[1600px] w-full mx-auto min-w-0">
      {children}
    </div>
  );
}
