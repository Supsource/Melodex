import { Navbar } from "@/components/landing";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-full bg-white text-[#1c2b33] [color-scheme:light]">
      <Navbar />
      {children}
    </div>
  );
}
