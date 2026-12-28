export interface Role {
  readonly id: string;
  readonly company: string;
  readonly summary: string;
}

export const currentRole: Role = {
  id: 'salesforce',
  company: 'Salesforce',
  summary: 'director of product management, emerging technology. since 2025, i’ve worked on what makes AI adoption stick after the first rollout.',
};

export const pastRoles: readonly Role[] = [
  {
    id: 'siriusxm',
    company: 'SiriusXM',
    summary: 'grew subscribers through partnerships with Apple, Google, Tesla, ESPN, and Fox.',
  },
  {
    id: 'disney-plus',
    company: 'Disney/ESPN',
    summary: 'helped teams launch and localize content, payments, and app copy in 60+ markets.',
  },
  {
    id: 'hyperscience',
    company: 'Hyperscience',
    summary: 'led an ML deduplication product for document processing. it cut the time for a U.S. government fund distribution process by up to 50%.',
  },
  {
    id: 'ea-sports',
    company: 'EA Sports',
    summary: 'led two betas of what became the EA Sports App.',
  },
];

export const pastEmployers: string = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  pastRoles.map((role) => role.company),
);
