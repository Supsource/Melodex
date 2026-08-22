export type BlogPostMeta = {
  slug: string;
  title: string;
  subtitle: string | null;
  author: string;
  excerpt: string;
  category: string;
  filename: string;
};

export type BlogPost = BlogPostMeta & {
  content: string;
};
