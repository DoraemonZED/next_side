import React from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { markdownHeadings } from '@/lib/markdownHeadings'

interface BlogMarkdownProps {
  content: string
  category: string
  postId: string
  imageDimensions?: Record<string, { width: number; height: number }>
}

const assetUrl = (src: string, category: string, postId: string) => {
  if (!src.startsWith('./')) return src
  const filename = src.slice(2)
  if (!filename || filename.includes('/')) return src
  return `/blog/${encodeURIComponent(category)}/${encodeURIComponent(postId)}/${filename}`
}

/** Renders blog Markdown as a fully styleable React tree. */
export function BlogMarkdown({ content, category, postId, imageDimensions = {} }: BlogMarkdownProps) {
  const headingIds = new Map<number, string>(markdownHeadings(content).map((heading) => [heading.line, heading.id]))
  const heading = (tag: 'h1' | 'h2' | 'h3') => {
    const Heading = ({ node, children, ...props }: { node?: { position?: { start?: { line?: number } } }; children?: React.ReactNode }) => {
      const line = node?.position?.start?.line
      return React.createElement(tag, { ...props, id: line === undefined ? undefined : headingIds.get(line) }, children)
    }
    Heading.displayName = `Markdown${tag.toUpperCase()}`
    return Heading
  }

  return (
    <div className="article-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          // Render math code nodes before syntax highlighting; KaTeX supplies accessible MathML.
          [rehypeKatex, { output: 'htmlAndMathml', trust: false, maxExpand: 1000, maxSize: 20 }],
          [rehypeHighlight, { detect: true, subset: ['bash', 'css', 'html', 'java', 'javascript', 'json', 'sql', 'typescript'] }],
        ]}
        components={{
          a: ({ href, children, ...props }) => (
            <a href={typeof href === 'string' ? assetUrl(href, category, postId) : href} {...(typeof href === 'string' && href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})} {...props}>
              {children}
            </a>
          ),
          table: ({ children, ...props }) => (
            <div className="article-markdown__table-wrap">
              <table {...props}>{children}</table>
            </div>
          ),
          h1: heading('h1'),
          h2: heading('h2'),
          h3: heading('h3'),
          // Markdown can point to local files and arbitrary remote URLs, so Next/Image cannot safely infer dimensions here.
          img: ({ src, alt = '', ...props }) => {
            const dimensions = typeof src === 'string' ? imageDimensions[src] : undefined
            // eslint-disable-next-line @next/next/no-img-element
            return <img src={typeof src === 'string' ? assetUrl(src, category, postId) : undefined} alt={alt} loading="lazy" decoding="async" {...dimensions} {...props} />
          },
          pre: ({ node, children, ...props }) => {
            // Syntax highlighting nests text in span nodes. Count the original
            // text lines, not the highlighted spans, to reserve code height.
            type TextNode = { type: string; value?: string; children?: TextNode[] }
            const textOf = (n: TextNode): string => n.type === 'text' ? n.value || '' : (n.children || []).map(textOf).join('')
            const lines = node ? Math.max(1, textOf(node).replace(/\n$/, '').split('\n').length) : 0
            return <pre {...props} {...(lines ? { 'data-code-lines': lines, style: { '--code-lines': lines } as React.CSSProperties } : {})}>{children}</pre>
          },
          code: ({ className, children, ...props }) => {
            const language = /language-([\w-]+)/.exec(className || '')?.[1]
            return <code className={className} data-language={language} {...props}>{children}</code>
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
