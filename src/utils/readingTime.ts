import type { Post, PostContentBlock } from '../types/post'

const WORDS_PER_MINUTE = 220
const CODE_WORDS_PER_MINUTE = 120
const MEDIA_SECONDS = 15
const DEMO_SECONDS = 45

function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function blockSeconds(block: PostContentBlock): number {
  switch (block.type) {
    case 'paragraph':
      return (countWords(block.text) / WORDS_PER_MINUTE) * 60
    case 'heading':
      return 2
    case 'list':
      return (block.items.reduce((sum, item) => sum + countWords(item), 0) / WORDS_PER_MINUTE) * 60
    case 'callout':
      return ((countWords(block.title) + countWords(block.text)) / WORDS_PER_MINUTE) * 60
    case 'table':
      return (
        ((block.headers.length + block.rows.flat().reduce((sum, cell) => sum + countWords(cell), 0)) /
          WORDS_PER_MINUTE) *
        60
      )
    case 'code':
      return (countWords(block.code) / CODE_WORDS_PER_MINUTE) * 60
    case 'image':
    case 'diagram':
      return MEDIA_SECONDS
    case 'interactive':
      return DEMO_SECONDS
  }
}

export function getReadingMinutes(post: Pick<Post, 'content'>): number {
  if (typeof post.content === 'string') {
    return Math.max(1, Math.round(countWords(post.content) / WORDS_PER_MINUTE))
  }
  const seconds = post.content.reduce((sum, block) => sum + blockSeconds(block), 0)
  return Math.max(1, Math.round(seconds / 60))
}
