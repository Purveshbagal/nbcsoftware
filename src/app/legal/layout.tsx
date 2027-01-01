// Public pages linked from the Google Play listing of the NBC Labs field app.
// They must load without a session: see the /legal exception in src/proxy.ts.

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 text-[15px] leading-7 text-foreground [&_h1]:mb-1 [&_h1]:text-3xl [&_h1]:font-semibold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:my-3 [&_table]:my-4 [&_table]:w-full [&_td]:border [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:bg-muted [&_th]:p-2 [&_th]:text-left [&_a]:text-primary [&_a]:underline">
      {children}
    </main>
  );
}
