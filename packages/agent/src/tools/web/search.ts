import { EaraError, type WebPage } from '@eara/core';
import { z } from 'zod';
import type { WebItem } from '../citable.ts';
import { defineReadTool, type ToolContext, type WebAccess } from '../definition.ts';
import { knownLink, repeatsPrivate } from './allowed.ts';

// Looks things up on the public web. The query and the link leave Eara, so both are checked
// before anything is sent.

export const searchWebTool = defineReadTool({
  name: 'search_web',
  description:
    'Search the public web, for facts outside the team: news, prices, companies, products, documentation. Never for what the team said or decided. The words you search for leave the company, so use only the public topic.',
  input: z.object({
    query: z.string().min(2).max(200).describe('The public topic, in a few words.'),
  }),
  surfaces: ['chat', 'email'],
  usesWeb: true,
  run: async (ctx, { query }) => {
    const web = webOf(ctx);
    if (repeatsPrivate(query, web.found(), web.words)) {
      throw new EaraError(
        'invalid_input',
        'That repeats something private, so it was not sent. Search only for the public topic, without anything the team said.',
      );
    }
    await web.mayLookUp(ctx.scope);
    return { receipts: (await web.service.search(query)).map(itemOf) };
  },
});

export const readPageTool = defineReadTool({
  name: 'read_page',
  description:
    'Read one public web page: a link the asker sent, or one `search_web` returned when its excerpt is not enough.',
  input: z.object({ url: z.string().min(4).max(2000).describe('The link, exactly as given.') }),
  surfaces: ['chat', 'email'],
  usesWeb: true,
  run: async (ctx, { url }) => {
    const web = webOf(ctx);
    const link = knownLink(url, web.found(), web.words);
    if (link === null) {
      throw new EaraError(
        'not_found',
        'You can only open a link the asker wrote in this request, or one a search returned.',
      );
    }
    await web.mayLookUp(ctx.scope);
    const page = await web.service.read(link);
    if (page === null) throw new EaraError('not_found', "That page can't be read.");
    return { receipts: [itemOf(page)] };
  },
});

function webOf({ web }: ToolContext): WebAccess {
  if (web === null) throw new EaraError('forbidden', "The web can't be searched here.");
  return web;
}

const itemOf = ({ url, title, text }: WebPage): WebItem => ({
  type: 'web',
  id: url,
  text: [title, url, text].filter((line) => line !== null).join('\n'),
});
