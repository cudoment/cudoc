import clsx from 'clsx';
import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import styles from './styles.module.css';
// The three cudoc features every host demo puts on its home page.
import features from '../../../../content/features.json';

const pictures = [
  require('@site/static/img/undraw_docusaurus_mountain.svg').default,
  require('@site/static/img/undraw_docusaurus_tree.svg').default,
  require('@site/static/img/undraw_docusaurus_react.svg').default,
];

const FeatureList = features.map((feature, index) => ({
  ...feature,
  Svg: pictures[index],
}));

function Feature({Svg, title, description, tour, url}) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center">
        <Svg className={styles.featureSvg} role="img" />
      </div>
      <div className="text--center padding-horiz--md">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
        <p>
          {tour ? (
            <Link to={`/docs/tour#${tour}`}>See it in the tour</Link>
          ) : (
            <Link href={url}>Open the handbook as a PDF</Link>
          )}
        </p>
      </div>
    </div>
  );
}

export default function HomepageFeatures() {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
