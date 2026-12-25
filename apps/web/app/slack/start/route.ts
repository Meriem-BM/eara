import { redirect } from 'next/navigation';
import { newSlackInstall } from '@web/data/channels.ts';
import { companyOf } from '@web/data/membership.ts';

/** Off to Slack's consent screen in a new tab, which a server action can't open. */
export async function POST(request: Request): Promise<Response> {
  const company = await companyOf(await request.formData());
  if (company === null) redirect('/home/channels');
  const { url } = await newSlackInstall(company.workspaceId);
  // 303, so the browser asks Slack for the page instead of posting this form there.
  return Response.redirect(url, 303);
}
