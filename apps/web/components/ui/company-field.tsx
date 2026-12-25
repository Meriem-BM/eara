/** Tells an action which company the form was shown for: another may be open by then. */
export function CompanyField({ id }: { id: string }) {
  return <input type="hidden" name="workspaceId" value={id} />;
}
