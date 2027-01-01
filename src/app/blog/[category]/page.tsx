import { BlogListing, type BlogSearchParams } from "@/components/BlogListing"

export default async function BlogCategoryPage({ params, searchParams }: {
  params: Promise<{ category: string }>
  searchParams: BlogSearchParams
}) {
  const { category } = await params
  return <BlogListing category={category} searchParams={searchParams} />
}
