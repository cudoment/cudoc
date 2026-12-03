import { generateStaticParamsFor, importPage } from 'nextra/pages'
import { useMDXComponents as getMDXComponents } from '../../../../mdx-components'

export const generateStaticParams = generateStaticParamsFor('mdxPath')

export async function generateMetadata(props) {
  const params = await props.params
  const { metadata } = await importPage(params.mdxPath)
  return metadata
}

const { wrapper: Wrapper, a: Anchor } = getMDXComponents()

// Nextra turns a `.md` link into a relative address, which a browser reads
// from the page's own address: right for a page beside its target, one
// folder too high on a folder's index page such as /docs. Each relative
// link is spelled from /docs here instead, as the page's file sits in the
// content folder, so it opens the page it names on every page.
const fromContent = (href, page) => {
  if (!href || /^(?:[a-z][\w+.-]*:|\/|#)/i.test(href)) return href
  const url = new URL(href, `http://site${page}`)
  return `${url.pathname.replace(/\/index$/, '') || '/'}${url.search}${url.hash}`
}

export default async function Page(props) {
  const params = await props.params
  const {
    default: MDXContent,
    toc,
    metadata,
    sourceCode
  } = await importPage(params.mdxPath)
  const segments = ['docs', ...(params.mdxPath ?? [])]
  const index = /(?:^|\/)index\.mdx?$/.test(metadata.filePath ?? '')
  const page = `/${segments.join('/')}${index ? '/' : ''}`
  const components = {
    a: ({ href, ...rest }) => <Anchor href={fromContent(href, page)} {...rest} />
  }
  return (
    <Wrapper toc={toc} metadata={metadata} sourceCode={sourceCode}>
      <MDXContent {...props} params={params} components={components} />
    </Wrapper>
  )
}
