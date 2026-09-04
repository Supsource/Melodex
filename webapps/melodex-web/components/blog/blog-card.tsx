import Image from "next/image";
import Link from "next/link";

import type { BlogPostMeta } from "@/lib/blogs/types";

const STORY_SHOTS = [
  "/product/arrangement.png",
  "/product/copilot.png",
  "/product/piano-roll.png",
  "/product/projects.png",
];

export function BlogCard({
  post,
  index = 0,
  featured = false,
}: {
  post: BlogPostMeta;
  index?: number;
  featured?: boolean;
}) {
  const shot = STORY_SHOTS[index % STORY_SHOTS.length];

  if (featured) {
    return (
      <article className="overflow-hidden rounded-[24px] bg-black ring-1 ring-white/12">
        <Link href={`/blog/${post.slug}`} className="block">
          <Image
            src={shot}
            alt=""
            width={2940}
            height={1809}
            className="h-auto w-full object-cover object-top"
            sizes="(min-width: 1440px) 1440px, 100vw"
            priority
          />
        </Link>
        <div className="px-8 py-10 md:px-12 md:py-12">
          <p className="text-[14px] font-medium tracking-[-0.14px] text-[#b28735]">
            {post.category}
          </p>
          <h2
            className="mt-3 max-w-3xl font-medium tracking-tight text-white"
            style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)", lineHeight: 1.2 }}
          >
            <Link href={`/blog/${post.slug}`} className="hover:underline">
              {post.title}
            </Link>
          </h2>
          {post.subtitle ? (
            <p className="mt-4 max-w-2xl text-[18px] leading-[1.44] text-white/70">
              {post.subtitle}
            </p>
          ) : (
            <p className="mt-4 max-w-2xl text-[18px] leading-[1.44] text-white/70">
              {post.excerpt}
            </p>
          )}
          <p className="mt-6 text-[14px] text-white/50">By {post.author}</p>
          <Link
            href={`/blog/${post.slug}`}
            className="mt-8 inline-flex h-11 items-center rounded-full bg-[#b28735] px-[22px] text-[14px] text-white hover:bg-[#946b24]"
          >
            Read
          </Link>
        </div>
      </article>
    );
  }

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-[24px] bg-white">
      <Link href={`/blog/${post.slug}`} className="block overflow-hidden">
        <Image
          src={shot}
          alt=""
          width={1470}
          height={900}
          className="aspect-[16/10] h-auto w-full object-cover object-top"
          sizes="(min-width: 1024px) 50vw, 100vw"
        />
      </Link>
      <div className="flex flex-1 flex-col p-8">
        <p className="text-[14px] font-medium tracking-[-0.14px] text-[#5d6c7b]">
          {post.category}
        </p>
        <h2 className="mt-3 text-[22px] font-medium tracking-tight text-[#1c2b33] md:text-[28px]">
          <Link href={`/blog/${post.slug}`} className="hover:underline">
            {post.title}
          </Link>
        </h2>
        <p className="mt-3 line-clamp-3 flex-1 text-[15px] leading-relaxed text-[#5d6c7b]">
          {post.excerpt}
        </p>
        <div className="mt-8 flex items-center justify-between gap-4">
          <p className="text-[14px] text-[#5d6c7b]">By {post.author}</p>
          <Link
            href={`/blog/${post.slug}`}
            className="text-[14px] font-medium text-[#b28735] hover:underline"
          >
            Read
          </Link>
        </div>
      </div>
    </article>
  );
}
