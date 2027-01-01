import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { blogService, postSortField, postSortOrder } from "@/lib/blogService"
import { NewCategoryButton } from "@/components/NewCategoryButton"
import { NewPostButton } from "@/components/NewPostButton"
import { BlogGitSyncButton } from "@/components/BlogGitSyncButton"
import { CategoryList } from "@/components/CategoryList"
import { PostCard } from "@/components/PostCard"
import { PostFilters } from "@/components/PostFilters"
import { BlogParticleField } from "@/components/BlogParticleField"
import { BookOpen, FolderTree } from "lucide-react"

export type BlogSearchParams = Promise<{
  page?: string
  q?: string
  sortBy?: string
  sortOrder?: string
}>

export async function BlogListing({ category, searchParams }: {
  category?: string
  searchParams: BlogSearchParams
}) {
  const {
    page: pageStr,
    q: searchQuery = '',
    sortBy = 'date',
    sortOrder = 'desc'
  } = await searchParams

  const currentPage = parseInt(pageStr || '1', 10)

  const categories = await blogService.getCategories()
  const queryArgs = [currentPage, 10, searchQuery, postSortField(sortBy), postSortOrder(sortOrder)] as const
  const isRoot = category === undefined
  const { posts, totalPages } = isRoot
    ? await blogService.getAllPosts(...queryArgs)
    : await blogService.getPostsByCategory(category, ...queryArgs)
  const activeCategory = categories.find((item) => item.directoryId === category)
  const totalPostCount = categories.reduce((total, item) => total + item.count, 0)

  function pageHref(page: number) {
    const params = new URLSearchParams({ page: String(page) })
    if (searchQuery) params.set("q", searchQuery)
    if (sortBy !== "date") params.set("sortBy", sortBy)
    if (sortOrder !== "desc") params.set("sortOrder", sortOrder)
    return `?${params}`
  }

  return (
    <>
      <BlogParticleField />
      <div className="site-page blog-page">
      <div className="blog-page__layout">
        <aside className="blog-sidebar">
          <div className="blog-sidebar__sticky">
            <CategoryList categories={categories} currentCategory={category ?? "all"} />
            <div className="blog-sidebar__primary-actions">
              <NewCategoryButton />
              <NewPostButton category={category ?? "all"} />
            </div>
            <BlogGitSyncButton />
            <div className="blog-sidebar__protocol">
              <BookOpen aria-hidden="true" />
              <span>{isRoot ? "READER'S PROTOCOL" : "TOPIC NOTES"}</span>
              <p>{isRoot ? "只记录验证过、可迁移的工作方法。" : "以 Markdown 为源，版本演进可追溯。"}</p>
              <div><FolderTree /> <small>{isRoot ? "CONTENT / GIT / MD" : activeCategory?.directoryId ?? category}</small></div>
            </div>
          </div>
        </aside>

        <main id="post-index" className="blog-feed">
          <div className="blog-feed__masthead">
            <div>
              <span>{isRoot ? "THE INDEX / 01" : `TOPIC INDEX / ${String((activeCategory?.order ?? 0) + 1).padStart(2, "0")}`}</span>
              <p>{searchQuery ? `检索：${searchQuery}` : isRoot ? "最新文章与实践记录" : "本主题的文章与实践记录"}</p>
            </div>
            {isRoot ? (
              <small>{String(totalPostCount).padStart(2, "0")} / ENTRIES</small>
            ) : (
              <div className="blog-feed__masthead-actions">
                <small>{String(activeCategory?.count ?? 0).padStart(2, "0")} ENTRIES</small>
              </div>
            )}
          </div>
          <PostFilters />

          <div className="blog-feed__list grid gap-6">
            {posts.length > 0 ? (
              posts.map((article) => (
                <PostCard key={isRoot ? `${article.category}-${article.id}` : article.id} article={article} />
              ))
            ) : (
              <div className="site-empty blog-feed__empty py-20 text-center border border-dashed">
                <p className="text-muted-foreground">
                  {searchQuery ? `未找到与 "${searchQuery}" 相关的文章` : isRoot ? "暂无文章" : "该分类下暂无文章"}
                </p>
              </div>
            )}
          </div>

          {/* 分页按钮 */}
          {totalPages > 1 && (
            <div className="mt-12">
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      href={currentPage > 1 ? pageHref(currentPage - 1) : "#"}
                      className={currentPage <= 1 ? "pointer-events-none opacity-50" : ""}
                    />
                  </PaginationItem>

                  {/* 小屏下显示当前页/总页数 */}
                  <PaginationItem className="sm:hidden">
                    <span className="flex items-center justify-center px-4 py-2 text-sm text-muted-foreground">
                      {currentPage} / {totalPages}
                    </span>
                  </PaginationItem>

                  {/* 大屏下显示所有页码 */}
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                    <PaginationItem key={pageNum} className="hidden sm:inline-block">
                      <PaginationLink
                        href={pageHref(pageNum)}
                        isActive={currentPage === pageNum}
                      >
                        {pageNum}
                      </PaginationLink>
                    </PaginationItem>
                  ))}

                  <PaginationItem>
                    <PaginationNext
                      href={currentPage < totalPages ? pageHref(currentPage + 1) : "#"}
                      className={currentPage >= totalPages ? "pointer-events-none opacity-50" : ""}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </main>
      </div>
      </div>
    </>
  )
}
