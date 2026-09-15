import { Navbar } from "@/components/landing";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-full bg-mdx-canvas text-mdx-ink">
      <Navbar />
      {children}
    </div>
  );
}
