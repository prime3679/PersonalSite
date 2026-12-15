export interface Role {
  readonly id: string;
  readonly company: string;
  readonly summary: string;
}

export const currentRole: Role = {
  id: 'salesforce',
  company: 'Salesforce',
  summary: 'director of product management, emerging technology. since 2025, i’ve worked on how teams adopt AI and what makes it stick after the first rollout.',
};

export const pastRoles: readonly Role[] = [
  {
    id: 'siriusxm',
    company: 'SiriusXM',
    summary: 'we focused on growing subscribers through partnerships with Apple, Google, Tesla, ESPN, and Fox, and on how they listened across phones, browsers, and cars. daily sessions rose 18%, and voluntary churn fell 12% in the first 90 days.',
  },
  {
    id: 'disney-plus',
    company: 'Disney/ESPN',
    summary: 'i helped teams adapt content, payments, and app copy for 60+ markets. localization ran 35% faster and we launched with the same features in every market.',
  },
  {
    id: 'hyperscience',
    company: 'Hyperscience',
    summary: 'i led an ML deduplication product for document processing, including a multimillion-dollar project with the U.S. government that cut their fund distribution process by up to 50%.',
  },
  {
    id: 'ea-sports',
    company: 'EA Sports',
    summary: 'i led two betas of what became the EA Sports App. the betas had 90% customer satisfaction and 86% weekly retention.',
  },
];

export const pastEmployers: string = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  pastRoles.map((role) => role.company),
);
