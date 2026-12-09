/**
 * What the floor plan workspace shows with no sign in. Its own wording rather
 * than the editing area's, since the people who reach it are not Ahmad.
 */
export function PlansSignedOut() {
  return (
    <div className="grid min-h-[60vh] place-items-center px-6">
      <main className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-neutral-900">You are not signed in</h1>
        <p className="mt-3 text-sm text-neutral-600">
          These floor plans are shared with a small group and sit behind a sign in. Open ahmadassi.ca/plans and
          Cloudflare will email you a code. If no code arrives, ask to be added to the list.
        </p>
      </main>
    </div>
  );
}
