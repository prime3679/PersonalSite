import type { APIRoute } from 'astro';
import { currentRole, pastRoles } from '../data/career';
import { pastThePilot } from '../data/ledger';
import { siteMetadata } from '../data/siteMetadata';
import { getPublishedPosts, postHref } from '../lib/content';
import { absoluteUrl } from '../lib/seo';

// A public reading guide built from the same profile and published posts as the site.
export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const about = absoluteUrl('/about/');
  const lines = [
    `# ${siteMetadata.author}`,
    '',
    `> ${siteMetadata.personDescription} Based in ${siteMetadata.city}.`,
    '',
    '## Connect',
    '',
    `- [About](${about}): ${siteMetadata.conversation}`,
    `- [Contact form](${absoluteUrl('/contact/')})`,
    `- [LinkedIn](${siteMetadata.social[0]})`,
    `- [GitHub](${siteMetadata.social[1]})`,
    '',
    '## Work',
    '',
    ...[currentRole, ...pastRoles].map(role => `- [${role.company}](${about}#${role.id}): ${role.summary}`),
    '',
    '## Personal projects',
    '',
    `- [${pastThePilot.title}](${pastThePilot.href}): ${pastThePilot.finding}`,
    `- [Lab](${absoluteUrl('/lab/')}): Small tools and experiments.`,
    '',
    '## Writing',
    '',
    ...posts.map(post => `- [${post.data.title}](${absoluteUrl(postHref(post.id))}): ${post.data.description}`),
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
