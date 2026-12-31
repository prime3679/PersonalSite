// the long version of career.ts, as a document: sentence case, so it can be
// printed, forwarded, or pasted into someone else's system as it stands.
//
// it is public, so there is no phone number, email or home address in it.
// after changing anything here run `node scripts/resume/pdf.mjs`: the pdf is
// printed from the page, and resume.test.ts fails while the two disagree.

export interface Job {
  /** the same job in career.ts */
  readonly id: string;
  readonly employer: string;
  readonly dates: string;
  readonly titles: readonly string[];
  readonly points: readonly string[];
}

export const jobs: readonly Job[] = [
  {
    id: 'salesforce',
    employer: 'Salesforce',
    dates: 'December 2025 to present',
    titles: ['Director of Product Management, Emerging Technology'],
    points: [
      'Lead product for internal AI tools, working on what makes adoption stick after the first rollout.',
    ],
  },
  {
    id: 'siriusxm',
    employer: 'SiriusXM and Pandora',
    dates: 'October 2023 to December 2025',
    titles: ['Senior Director of Product Management'],
    points: [
      'Led product for partner experiences on the web and in the apps, including SiriusXM partnerships with Apple, Google, Tesla, ESPN, and Fox. Partnerships added 100,000 net new subscriptions.',
      'Rebuilt partner acquisition journeys for the SiriusXM app relaunched in December 2023, for a 20% gain in acquisition efficiency.',
      'Designed and launched a community content experience with partners including Audible, built to lift retention and engagement.',
      'Recruited and led product and design talent across growth, platform, and content.',
    ],
  },
  {
    id: 'ea-sports',
    employer: 'Electronic Arts',
    dates: 'May 2021 to October 2023',
    titles: ['Director of Product Management'],
    points: [
      'Ran a new live sports product for North America and Europe as its general manager, from vision and strategy to executive approval for full development.',
      'Led two betas of what became the EA Sports App, including a three-month closed beta with 3,000 people.',
      'Hired the heads of engineering and design and built the team.',
    ],
  },
  {
    id: 'hyperscience',
    employer: 'Hyperscience',
    dates: 'June 2020 to May 2021',
    titles: ['Senior Product Manager'],
    points: [
      'Led development and go-to-market for an ML deduplication product for document processing. It cut the time for a U.S. government fund distribution process by up to 50%.',
    ],
  },
  {
    id: 'disney-plus',
    employer: 'The Walt Disney Company',
    dates: 'December 2016 to June 2020',
    titles: ['Senior Product Manager, from April 2019', 'Product Manager, ESPN and Disney direct-to-consumer'],
    points: [
      'Product lead for the first Disney+ partner program: discovery, feature definition, billing, and commercial terms, leading a global cross-functional group of 40. It launched with more than 2 million subscribers and partners including Sky, O2, Telecom Italia, Movistar, and Deutsche Telekom.',
      'Built the commerce flow for ESPN+ inside the Disney Bundle.',
      'Helped teams launch and localize content, payments, and app copy in more than 60 markets.',
      'First product hire for Disney’s advertising businesses. Defined and scaled their CRM and ad technology platform.',
    ],
  },
];

export const earlier = {
  dates: '2012 to 2016',
  text: 'Systems, solution architecture, and consulting at SinglePlatform (later acquired by TripAdvisor), Birlasoft, PwC, Redkite, and Bluewolf.',
};

export const education: readonly { readonly what: string; readonly where: string; readonly year: string }[] = [
  { what: 'Executive MBA', where: 'Quantic School of Business and Technology', year: '2024' },
  { what: 'B.A. in Philosophy', where: 'St. John’s University', year: '2011' },
];

export const programs: readonly string[] = [
  'McKinsey Black Executive Leadership Program',
  'Black Venture Institute, UC Berkeley, 2021',
  'Certified Scrum Product Owner and Certified ScrumMaster',
];

export const pdf = '/adrian-lumley-resume.pdf';
