/* eslint-env node */
import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Banner, Head } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import '@cudoment/cudoc/styles.css'
import './demo.css'

// What next.config.mjs says about the demo, for the notice bar.
const demo = JSON.parse(process.env.CUDOC_DEMO)

export const metadata = {
  title: {
    default: demo.title,
    template: '%s - cudoc on Nextra'
  },
  description:
    'The cudoc host demo for Nextra: the official docs starter with a Markdown handbook and a feature tour.',
  applicationName: 'cudoc on Nextra',
  generator: 'Next.js',
  appleWebApp: {
    title: 'cudoc on Nextra'
  },
  other: {
    'msapplication-TileImage': '/ms-icon-144x144.png',
    'msapplication-TileColor': '#fff'
  }
}

export default async function RootLayout({ children }) {
  const navbar = (
    <Navbar
      logo={
        <div>
          <b>cudoc</b>{' '}
          <span style={{ opacity: '60%' }}>on Nextra {demo.version}</span>
        </div>
      }
      projectLink="https://github.com/cudoment/cudoc"
    />
  )
  const pageMap = await getPageMap()
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <Head faviconGlyph="✦" />
      <body>
        <Layout
          banner={
            <Banner dismissible={false}>
              {demo.notice}:{' '}
              {demo.links.map((link, index) => (
                <span key={link.url}>
                  {index ? ', ' : ''}
                  <a href={link.url} className="demo-banner-link">
                    {link.text}
                  </a>
                </span>
              ))}
            </Banner>
          }
          navbar={navbar}
          footer={
            <Footer>
              The Northlight handbook is fictional. Built with Nextra and cudoc.
            </Footer>
          }
          editLink={null}
          feedback={{ content: null }}
          docsRepositoryBase="https://github.com/cudoment/cudoc/tree/main/demos/nextra"
          sidebar={{ defaultMenuCollapseLevel: 1 }}
          pageMap={pageMap}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
