import { CareersPage } from "@/components/content/careers-page";
import { Footer } from "@/components/landing";
import { careerJobs } from "@/lib/content/careers";
import { absoluteUrl, createPageMetadata, JsonLd } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Careers",
  description:
    "Join Melodex Studio. Remote roles in desktop product and AI/ML. Competitive pay, a home setup budget, and applications by DM on X.",
  path: "/careers",
});

export default function CareersRoute() {
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Melodex Studio careers",
    description: metadata.description,
    url: absoluteUrl("/careers"),
    hasPart: careerJobs.map((job) => ({
      "@type": "JobPosting",
      title: job.title,
      url: absoluteUrl(`/careers/${job.slug}`),
    })),
  };

  return (
    <>
      <JsonLd data={collectionSchema} />
      <CareersPage />
      <Footer />
    </>
  );
}
