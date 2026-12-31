// The public privacy notice (docs/privacy.md). Plain facts about what Murmur holds; it makes no legal
// compliance claim. Meta's App Review needs it as the privacy policy and data deletion URL.
import type {Metadata} from 'next';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';

export const metadata: Metadata = {title: 'Privacy | Murmur'};

const CONTACT = 'pxlshelf@gmail.com';

const sections: {title: string; id?: string; items: string[]}[] = [
  {title: 'Who runs Murmur', items: [
    'Murmur is a social listening service run by Pixel Shelf. Businesses use it to find public posts that mention their product, their market or their competitors.',
  ]},
  {title: 'What we collect', items: [
    'From people who use Murmur: an email address to sign in, and the Topics, keywords, settings and feedback they enter.',
    'From public sources (Hacker News, Bluesky, Threads, and public RSS feeds): public posts that match a Topic\u2019s keywords. For each post we keep its text, title, link, publication time, the author\u2019s public handle and any public counts such as likes.',
    'We never collect direct messages, private profiles, or anything behind a login that the author did not make public.',
  ]},
  {title: 'How we use it', items: [
    'To show each workspace the public posts that match its own Topics, ranked by how useful they look, and to send the alerts it asked for.',
    'We do not build profiles of the people who wrote the posts, we do not combine their posts across sources to track them, and we do not sell or share the data.',
  ]},
  {title: 'Threads data', items: [
    'Posts from Threads come only through Meta\u2019s official Threads API keyword search. They are used only to show matches to the workspace whose keywords found them.',
    'We delete Threads data when the author or Meta asks, and when we no longer need it under the limits below.',
  ]},
  {title: 'How long we keep it', items: [
    'Raw responses from sources: 7 days.',
    'Posts that matched no Topic: 7 days.',
    'Matched posts, with their scores and labels: 90 days from when they were posted.',
    'Account and workspace data: until the account or workspace is deleted.',
  ]},
  {title: 'Who processes it for us', items: [
    'Supabase hosts the database and sign-in. Vercel hosts the website. Resend sends sign-in and alert emails. Slack receives alerts a workspace sets up.',
    'If AI labelling is turned on, the text and title of matched posts, with the Topic\u2019s words, go to Anthropic\u2019s Claude API to label them. Nothing else about anyone is sent.',
  ]},
  {title: 'How to ask us to delete your data', id: 'deletion', items: [
    `Email ${CONTACT} with the link to your post, or your handle and the platform (for example, your Threads username). We delete the posts we hold from you and reply to confirm.`,
    `People who use Murmur can ask the same way to delete their account and workspace.`,
    'If you remove a post from the platform, ask us too: we don\u2019t yet check every source for removed posts.',
  ]},
  {title: 'Questions', items: [`Write to ${CONTACT}. If this notice changes, the date below changes.`]},
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-overlay flex-col gap-8 px-(--gutter-sm) py-20">
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Privacy at Murmur</PageHeaderTitle>
            <PageHeaderDescription>What Murmur holds, why, for how long, and how to have it deleted. Last updated 31 December 2026.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      {sections.map(s => (
        <section key={s.title} id={s.id} className="flex flex-col gap-3">
          <h2 className="type-heading">{s.title}</h2>
          {s.items.map(item => <p key={item} className="type-body text-text-2">{item}</p>)}
        </section>
      ))}
    </main>
  );
}
