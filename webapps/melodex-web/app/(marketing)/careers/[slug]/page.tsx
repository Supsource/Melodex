import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JobPage } from "@/components/content/job-page";
import { Footer } from "@/components/landing";
import {
  CAREERS_APPLY_HREF,
  careerJobSlugs,
  getCareerJob,
  jobDescriptionHtml,
} from "@/lib/content/careers";
import {
  absoluteUrl,
  breadcrumbSchema,
  createPageMetadata,
  JsonLd,
  siteName,
  siteUrl,
} from "@/lib/seo";

type CareerSlug = (typeof careerJobSlugs)[number];

export function generateStaticParams() {
  return careerJobSlugs.map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: PageProps<"/careers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const job = getCareerJob(slug);

  if (!job) {
    return createPageMetadata({
      title: "Role Not Found",
      description: "This Melodex Studio role is no longer listed.",
      path: `/careers/${slug}`,
      noIndex: true,
    });
  }

  return createPageMetadata({
    title: job.seoTitle,
    description: job.description,
    path: `/careers/${job.slug}`,
  });
}

export default async function CareerJobRoute({
  params,
}: PageProps<"/careers/[slug]">) {
  const { slug } = await params;
  const job = getCareerJob(slug);

  if (!job || !careerJobSlugs.includes(slug as CareerSlug)) {
    notFound();
  }

  const path = `/careers/${job.slug}`;
  const jobPostingSchema = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: jobDescriptionHtml(job),
    datePosted: "2026-09-21",
    employmentType: "FULL_TIME",
    identifier: {
      "@type": "PropertyValue",
      name: siteName,
      value: job.slug,
    },
    hiringOrganization: {
      "@type": "Organization",
      name: siteName,
      sameAs: [siteUrl, CAREERS_APPLY_HREF],
      url: siteUrl,
    },
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: {
      "@type": "Country",
      name: "Anywhere",
    },
    experienceRequirements: {
      "@type": "OccupationalExperienceRequirements",
      monthsOfExperience: 12,
    },
    url: absoluteUrl(path),
    directApply: false,
  };

  return (
    <>
      <JsonLd data={jobPostingSchema} />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Careers", path: "/careers" },
          { name: job.title, path },
        ])}
      />
      <JobPage job={job} />
      <Footer />
    </>
  );
}
