// the work record, newest first. the homepage, about, llms.txt and the site
// descriptions are all built from it. the longer version is resume.ts.

/** the question on the homepage, put to one launch of his own. the words that are links go to where anyone can check them */
export type Answer = readonly (string | { readonly words: string; readonly href: string; readonly lang?: string })[];

export interface Role {
  readonly id: string;
  readonly company: string;
  readonly title: string;
  readonly years: string;
  /** short: the names people know and the scale, no percentages but the one he kept (Adrian, 2026-12-15). figures are the résumé's */
  readonly summary: string;
  readonly still: Answer;
}

/** the day every answer below was last looked up. change it only after looking again */
export const checked = new Date('2026-12-31T00:00:00Z');

export const currentRole: Role = {
  id: 'salesforce',
  company: 'Salesforce',
  title: 'director of product management, emerging technology',
  years: 'since December 2025',
  summary: 'working on what makes AI adoption stick after the first rollout.',
  still: ['in progress, and not mine to publish.'],
};

export const pastRoles: readonly Role[] = [
  {
    id: 'siriusxm',
    company: 'SiriusXM',
    title: 'senior director of product management',
    years: '2023 to 2025',
    summary: 'led product for partnerships with Apple, Google, Tesla, ESPN, and Fox. in all, partnerships added 100,000 net new subscriptions.',
    // the tesla page: "FREE for one month", and three for some cars. the fox one: "This offer is no longer available for purchase". espn had to be claimed by august 2025
    still: [
      'partly. of three offers you can check, the ',
      { words: 'free trial in Teslas', href: 'https://www.siriusxm.com/tesla' },
      ' is still on. the ',
      { words: 'Fox Nation', href: 'https://listenercare.siriusxm.com/prweb/autoredirect/app/ExternalKM/help/SupportCenter/article/KC-441215/SiriusXM-All-Access-%28App-Only%29-and-Fox-Nation-bundle' },
      ' and ',
      { words: 'ESPN+', href: 'https://cordcuttersnews.com/siriusxm-platinum-vip-members-score-free-espn-for-six-months/' },
      ' ones have ended.',
    ],
  },
  {
    id: 'ea-sports',
    company: 'EA Sports',
    title: 'director of product management',
    years: '2021 to 2023',
    summary: 'built the team for a new live sports app and took it from zero through two betas. it became the EA Sports App, announced the year after i\u00a0left.',
    // the store page says "limited territory launch" and "updated on Dec 14, 2026"
    still: [
      'yes, but only in some countries. ',
      { words: 'the app', href: 'https://play.google.com/store/apps/details?id=com.ea.gp.brooklyn' },
      ' was last updated in December 2026.',
    ],
  },
  {
    id: 'hyperscience',
    company: 'Hyperscience',
    title: 'senior product manager',
    years: '2020 to 2021',
    summary: 'led a machine learning product that finds duplicate documents. it cut the time for a U.S. government fund distribution process by up to 50%.',
    still: [
      'Hyperscience ',
      { words: 'still sells deduplication', href: 'https://www.hyperscience.ai/solutions/deduplication/' },
      '. whether the U.S. government project is still running, i can’t tell from here.',
    ],
  },
  {
    id: 'disney-plus',
    company: 'Disney/ESPN',
    title: 'product manager, then senior product manager',
    years: '2016 to 2020',
    summary: 'product lead for the Disney+ partner program, from zero to launch with Sky, O2, Telecom Italia, Movistar, and Deutsche Telekom.',
    still: [
      'yes, through all five: ',
      { words: 'Sky TV', href: 'https://skygroup.sky/en-gb/article/disney-included-in-the-sky-tv-subscription-from-today-bringing-customers-more-of-the-best-entertainment-in-one-place' },
      ', ',
      { words: 'O2 plans', href: 'https://www.o2.co.uk/extras/disney-plus' },
      ', ',
      { words: 'Telecom Italia', href: 'https://www.tim.it/offerte-tv/timvision-disney', lang: 'it' },
      ', ',
      { words: 'Movistar', href: 'https://www.movistarplus.es/planes', lang: 'es' },
      ', and ',
      {
        words: 'Deutsche Telekom',
        href: 'https://www.telekom.com/de/newsroom/aktuelles/medieninformationen/2026/12/magentatv-und-disney-setzen-ihre-langjaehrige-erfolgreiche-vertriebspartnerschaft-in-deutschland-fort',
        lang: 'de',
      },
      ', which signed on for several more years in December 2026. (the last three pages aren’t in English.)',
    ],
  },
];

export const roles: readonly Role[] = [currentRole, ...pastRoles];

export const pastEmployers: string = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  pastRoles.map((role) => role.company),
);
