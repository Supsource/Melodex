export type BlogPostMeta = {
  slug: string;
  title: string;
  subtitle: string | null;
  author: string;
  publishedLabel: string | null;
  excerpt: string;
  category: string;
  filename: string;
  seoTitle: string | null;
  metaDescription: string | null;
  coverImage: string | null;
  coverAlt: string | null;
  publishedAt: string | null;
};

export type BlogPost = BlogPostMeta & {
  content: string;
};
