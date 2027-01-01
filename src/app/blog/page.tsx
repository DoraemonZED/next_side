import { BlogListing, type BlogSearchParams } from "@/components/BlogListing"

export default function BlogRootPage({ searchParams }: { searchParams: BlogSearchParams }) {
  return <BlogListing searchParams={searchParams} />
}
