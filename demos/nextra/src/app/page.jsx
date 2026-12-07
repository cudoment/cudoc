import Link from 'next/link'
import { SkipNavContent } from 'nextra/components'
// The three cudoc features every host demo puts on its home page.
import features from '../../../content/features.json'
import styles from './page.module.css'

export const metadata = {
  description:
    'The cudoc host demo for Nextra: the official docs starter with a Markdown handbook and a feature tour.'
}

export default function IndexPage() {
  return (
    <main className={styles.home}>
      {/* Where the theme's skip link leads, as on its docs pages. */}
      <SkipNavContent />
      <section className={styles.hero}>
        <h1 className={styles.title}>cudoc on Nextra</h1>
        <p className={styles.tagline}>
          One Markdown handbook, with sections reused across pages, richer
          tables and checked links, built by Nextra.
        </p>
        <div className={styles.buttons}>
          <Link className={styles.primary} href="/docs/tour">
            Take the feature tour
          </Link>
          <Link className={styles.secondary} href="/docs">
            Read the handbook
          </Link>
        </div>
      </section>
      <section className={styles.features}>
        {features.map(({ title, description, tour, url }) => (
          <div className={styles.card} key={title}>
            <h2>{title}</h2>
            <p>{description}</p>
            <p>
              {tour ? (
                <Link href={`/docs/tour#${tour}`}>See it in the tour</Link>
              ) : (
                <a href={url}>Open the handbook as a PDF</a>
              )}
            </p>
          </div>
        ))}
      </section>
    </main>
  )
}
