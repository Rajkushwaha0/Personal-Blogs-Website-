import { Suspense } from 'react'
import type { PostContentBlock } from '../../types/post'
import { slugifyHeading } from '../../utils/slugify'
import { LazyMount } from '../LazyMount'
import { diagramRegistry } from '../diagrams'
import { demoRegistry } from '../interactive'
import { CodeBlock } from './CodeBlock'
import { ImageFigure } from './ImageFigure'
import { InlineText } from './InlineText'

type ContentBlockProps = {
  block: PostContentBlock
  isFirstMedia?: boolean
}

function BlockFallback({ label }: { label: string }) {
  return (
    <div className="block-fallback" aria-busy="true">
      Loading {label}…
    </div>
  )
}

export function ContentBlock({ block, isFirstMedia }: ContentBlockProps) {
  switch (block.type) {
    case 'heading': {
      const id = slugifyHeading(block.text)
      const Tag = block.level === 3 ? 'h3' : 'h2'
      return (
        <Tag
          id={id}
          className={block.level === 3 ? 'post-subsection-heading' : 'post-section-heading'}
        >
          <a href={`#${id}`} className="heading-anchor" aria-label={`Link to ${block.text}`}>
            #
          </a>
          {block.text}
        </Tag>
      )
    }
    case 'paragraph':
      return (
        <p>
          <InlineText text={block.text} />
        </p>
      )
    case 'list': {
      const List = block.ordered ? 'ol' : 'ul'
      return (
        <List>
          {block.items.map((item, index) => (
            <li key={index}>
              <InlineText text={item} />
            </li>
          ))}
        </List>
      )
    }
    case 'callout':
      return (
        <aside className={`post-callout tone-${block.tone ?? 'insight'}`}>
          <strong>{block.title}</strong>
          <p>
            <InlineText text={block.text} />
          </p>
        </aside>
      )
    case 'image':
      return (
        <ImageFigure
          src={block.src}
          alt={block.alt}
          caption={block.caption}
          width={block.width}
          height={block.height}
          eager={isFirstMedia}
        />
      )
    case 'table':
      return (
        <figure className="post-table-wrap">
          <div className="post-table-scroll" tabIndex={0}>
            <table className="post-table">
              <thead>
                <tr>
                  {block.headers.map((header, index) => (
                    <th key={index} scope="col">
                      <InlineText text={header} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex} data-label={block.headers[cellIndex]}>
                        <InlineText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {block.caption && <figcaption>{block.caption}</figcaption>}
        </figure>
      )
    case 'code':
      return <CodeBlock code={block.code} language={block.language} caption={block.caption} />
    case 'diagram': {
      const Diagram = diagramRegistry[block.id]
      return (
        <figure className="post-diagram">
          <LazyMount
            eager={isFirstMedia}
            minHeight="14rem"
            fallback={<BlockFallback label="diagram" />}
          >
            <Suspense fallback={<BlockFallback label="diagram" />}>
              <Diagram />
            </Suspense>
          </LazyMount>
          {block.caption && <figcaption>{block.caption}</figcaption>}
        </figure>
      )
    }
    case 'interactive': {
      const Demo = demoRegistry[block.id]
      return (
        <figure id={`demo-${block.id}`} className="post-demo">
          <div className="post-demo-badge">Try it</div>
          {/* Demos are heavy — always wait until near viewport, even if first media. */}
          <LazyMount minHeight="22rem" fallback={<BlockFallback label="interactive demo" />}>
            <Suspense fallback={<BlockFallback label="interactive demo" />}>
              <Demo />
            </Suspense>
          </LazyMount>
          {block.caption && <figcaption>{block.caption}</figcaption>}
        </figure>
      )
    }
  }
}
