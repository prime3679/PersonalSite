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
  conversation: 'working on the same question? write to me. i’d like to hear what people kept using.',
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
