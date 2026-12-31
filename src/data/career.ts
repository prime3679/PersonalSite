// the work record, newest first. the homepage, about, llms.txt and the site
// descriptions are all built from it. the longer version is resume.ts.

/** the question on the homepage, put to one launch of his own */
export interface Answer {
  readonly text: string;
  /** the words in `text` that link to where anyone can check it */
  readonly link?: { readonly words: string; readonly href: string };
}

export interface Role {
  readonly id: string;
  readonly company: string;
  readonly title: string;
  readonly years: string;
  /** one fact each (Adrian, 2026-12-15) */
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
  still: {
    text: 'i can’t publish numbers from a job i’m in. ask me what i’ve learned.',
    link: { words: 'ask me what i’ve learned', href: '/contact/?about=salesforce' },
  },
};

export const pastRoles: readonly Role[] = [
  {
    id: 'siriusxm',
    company: 'SiriusXM',
    title: 'senior director of product management',
    years: '2023 to 2025',
    summary: 'grew subscribers through partnerships with Apple, Google, Tesla, ESPN, and Fox.',
    still: {
      text: 'yes. there’s a free month waiting in your Tesla.',
      link: { words: 'a free month waiting in your Tesla', href: 'https://www.siriusxm.com/tesla' },
    },
  },
  {
    id: 'ea-sports',
    company: 'EA Sports',
    title: 'director of product management',
    years: '2021 to 2023',
    summary: 'took a new live sports app from zero through two betas. it became the EA Sports App.',
    still: {
      // the store page says "limited territory launch" and "updated on Dec 14, 2026"
      text: 'yes. the app is in a limited launch, last updated in December 2026.',
      link: { words: 'the app', href: 'https://play.google.com/store/apps/details?id=com.ea.gp.brooklyn' },
    },
  },
  {
    id: 'hyperscience',
    company: 'Hyperscience',
    title: 'senior product manager',
    years: '2020 to 2021',
    summary: 'led an ML deduplication product for document processing. it cut the time for a U.S. government fund distribution process by up to 50%.',
    still: {
      text: 'i can’t tell from here. government projects don’t come with a link, but you can ask me.',
      link: { words: 'ask me', href: '/contact/?about=hyperscience' },
    },
  },
  {
    id: 'disney-plus',
    company: 'Disney/ESPN',
    title: 'product manager, then senior product manager',
    years: '2016 to 2020',
    summary: 'product lead for the Disney+ partner program, from zero to launch with Sky, O2, Telecom Italia, Movistar, and Deutsche Telekom.',
    still: {
      text: 'yes. in December 2026, Deutsche Telekom signed on for several more years.',
      link: {
        words: 'signed on for several more years',
        href: 'https://www.telekom.com/de/newsroom/aktuelles/medieninformationen/2026/12/magentatv-und-disney-setzen-ihre-langjaehrige-erfolgreiche-vertriebspartnerschaft-in-deutschland-fort',
      },
    },
  },
];

export const roles: readonly Role[] = [currentRole, ...pastRoles];

export const pastEmployers: string = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  pastRoles.map((role) => role.company),
);
