import { currentRole, pastEmployers } from './career';

export const siteMetadata = {
  siteName: 'Adrian Lumley',
  title: 'Adrian Lumley',
  description: `director of product at salesforce. previously ${pastEmployers.toLowerCase()}. building ai systems hands-on in nyc.`,
  author: 'Adrian Lumley',
  url: 'https://adrianlumley.co',
  image: '/images/adrian-lumley.jpg',
  jobTitle: 'Director of Product Management',
  personDescription: `Director of product management at ${currentRole.company} on the emerging technology team, working on enterprise AI adoption. Previously ${pastEmployers}.`,
  city: 'New York City',
  conversation: 'deciding whether to expand an AI pilot, launch in a new market, or cut a feature you love? i’m happy to compare notes on what to test next.',
  alumniOf: [
    "St. John's University",
    'Quantic School of Business and Technology',
  ],
  knowsAbout: [
    'Product management',
    'Enterprise AI adoption',
    'Enterprise software',
    'AI agents',
  ],
  social: [
    'https://www.linkedin.com/in/adrianlumley/',
    'https://github.com/prime3679',
  ],
};
